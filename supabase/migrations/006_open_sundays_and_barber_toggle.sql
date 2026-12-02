-- H BARBER Incremental Migration 006:
-- 1. Open Sundays (10:30 - 23:00, matching Saturday-Thursday schedule; Friday stays 15:00 - 23:00).
-- 2. Add staff RPC toggle_barber_availability so admins/cashiers can manually toggle barbers ON/OFF.

CREATE OR REPLACE FUNCTION public.validate_schedule_slot(p_date_id text, p_time text, p_duration integer)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SET search_path = public, extensions
AS $$
DECLARE
  v_now_ts timestamp := (now() AT TIME ZONE 'Africa/Algiers');
  v_now_date date := v_now_ts::date;
  v_now_mins integer := (extract(hour FROM v_now_ts)::integer * 60) + extract(minute FROM v_now_ts)::integer;
  v_target_date date;
  v_dow integer;
  v_open_mins integer;
  v_start_mins integer;
  v_safe_dur integer := greatest(15, coalesce(p_duration, 30));
BEGIN
  IF p_date_id IS NULL OR p_date_id !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid date.';
  END IF;
  v_target_date := p_date_id::date;
  IF v_target_date < v_now_date THEN
    RAISE EXCEPTION 'Past date.';
  END IF;
  IF v_target_date > (v_now_date + 14) THEN
    RAISE EXCEPTION 'Exceeds 14-day window.';
  END IF;
  v_dow := extract(dow FROM v_target_date)::integer;
  v_open_mins := CASE WHEN v_dow = 5 THEN 15 * 60 ELSE 10 * 60 + 30 END;
  v_start_mins := public.time_to_minutes(p_time);
  IF v_start_mins < 0 OR (v_start_mins % 15) <> 0 THEN
    RAISE EXCEPTION 'Invalid time slot.';
  END IF;
  IF v_target_date = v_now_date AND v_start_mins <= (v_now_mins + 10) THEN
    RAISE EXCEPTION 'Past time slot.';
  END IF;
  IF v_start_mins < v_open_mins OR (v_start_mins + v_safe_dur) > (23 * 60) THEN
    RAISE EXCEPTION 'Outside business hours.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_barber_availability(
  p_tenant_id text,
  p_barber_id text,
  p_active boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_tenant text := lower(public.clean_text(p_tenant_id, 40));
  v_barber_id text := public.clean_text(p_barber_id, 64);
  v_active boolean := coalesce(p_active, true);
  v_staff public.staff_accounts%ROWTYPE;
  v_barber public.staff%ROWTYPE;
  v_now bigint := (extract(epoch FROM now()) * 1000)::bigint;
BEGIN
  IF NOT public.is_staff(v_tenant) THEN
    RAISE EXCEPTION 'Insufficient privileges.';
  END IF;

  IF v_barber_id = '' THEN
    RAISE EXCEPTION 'Barber ID required.';
  END IF;

  SELECT * INTO v_staff
  FROM public.staff_accounts
  WHERE uid = auth.uid() AND tenant_id = v_tenant;

  UPDATE public.staff
  SET active = v_active
  WHERE tenant_id = v_tenant AND id = v_barber_id
  RETURNING * INTO v_barber;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Barber not found.';
  END IF;

  INSERT INTO public.security_audit_logs (tenant_id, action, target_id, actor_uid, actor_name, actor_role, details, created_at)
  VALUES (
    v_tenant,
    'BARBER_AVAILABILITY_TOGGLED',
    v_barber.id,
    auth.uid()::text,
    coalesce(v_staff.name, 'Staff'),
    coalesce(v_staff.role, 'staff'),
    jsonb_build_object('name', v_barber.name, 'active', v_barber.active),
    v_now
  );

  RETURN jsonb_build_object('id', v_barber.id, 'name', v_barber.name, 'active', v_barber.active);
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_barber_availability(text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.toggle_barber_availability(text, text, boolean) TO authenticated;
