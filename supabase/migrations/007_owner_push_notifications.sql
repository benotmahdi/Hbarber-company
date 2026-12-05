-- H BARBER Incremental Migration 007:
-- Add owner phone Web Push subscription storage + anti-spam notification stamp on reservations.

ALTER TABLE public.reservations
  ADD COLUMN IF NOT EXISTS push_notified_at bigint;

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  uid uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'owner',
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  device_label text NOT NULL DEFAULT 'Téléphone',
  active boolean NOT NULL DEFAULT true,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (tenant_id, endpoint)
);

CREATE INDEX IF NOT EXISTS idx_push_subs_tenant
  ON public.push_subscriptions (tenant_id, active, updated_at DESC);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "push_subscriptions_owner_select" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_owner_select"
  ON public.push_subscriptions
  FOR SELECT
  TO authenticated
  USING (public.is_owner(tenant_id) OR uid = auth.uid());

CREATE OR REPLACE FUNCTION public.upsert_push_subscription(
  p_tenant_id text,
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_device_label text DEFAULT 'Téléphone'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_tenant text := lower(public.clean_text(p_tenant_id, 40));
  v_endpoint text := trim(coalesce(p_endpoint, ''));
  v_p256dh text := trim(coalesce(p_p256dh, ''));
  v_auth text := trim(coalesce(p_auth, ''));
  v_label text := coalesce(nullif(public.clean_text(p_device_label, 80), ''), 'Téléphone');
  v_staff public.staff_accounts%ROWTYPE;
  v_now bigint := (extract(epoch FROM now()) * 1000)::bigint;
  v_sub_id uuid;
BEGIN
  IF NOT public.is_owner(v_tenant) THEN
    RAISE EXCEPTION 'Owner privileges required.';
  END IF;

  IF v_endpoint !~ '^https://' OR char_length(v_endpoint) > 2048 OR char_length(v_p256dh) < 10 OR char_length(v_auth) < 8 THEN
    RAISE EXCEPTION 'Invalid push subscription payload.';
  END IF;

  SELECT * INTO v_staff
  FROM public.staff_accounts
  WHERE uid = auth.uid() AND tenant_id = v_tenant;

  INSERT INTO public.push_subscriptions (
    tenant_id, uid, role, endpoint, p256dh, auth, device_label, active, created_at, updated_at
  ) VALUES (
    v_tenant, auth.uid(), coalesce(v_staff.role, 'owner'), v_endpoint, v_p256dh, v_auth, v_label, true, v_now, v_now
  )
  ON CONFLICT (tenant_id, endpoint)
  DO UPDATE SET
    uid = EXCLUDED.uid,
    role = EXCLUDED.role,
    p256dh = EXCLUDED.p256dh,
    auth = EXCLUDED.auth,
    device_label = EXCLUDED.device_label,
    active = true,
    updated_at = EXCLUDED.updated_at
  RETURNING id INTO v_sub_id;

  RETURN jsonb_build_object(
    'id', v_sub_id,
    'deviceLabel', v_label,
    'active', true
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_push_subscription(
  p_tenant_id text,
  p_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_tenant text := lower(public.clean_text(p_tenant_id, 40));
BEGIN
  IF NOT public.is_owner(v_tenant) THEN
    RAISE EXCEPTION 'Owner privileges required.';
  END IF;

  DELETE FROM public.push_subscriptions
  WHERE tenant_id = v_tenant AND id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_push_subscription(text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.remove_push_subscription(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_push_subscription(text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_push_subscription(text, uuid) TO authenticated;
