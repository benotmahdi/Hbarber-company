-- ============================================================================
-- H BARBER (Hydra, Algiers) — Full Supabase Schema, RLS Policies, RPCs & Seed
-- Architecture: Multi-tenant Salon Reservation & POS Engine (ECHO)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Core Multi-Tenant & Catalog Tables
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tenants (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,40}$'),
  name text NOT NULL DEFAULT 'H BARBER',
  active boolean NOT NULL DEFAULT true,
  created_at bigint NOT NULL DEFAULT ((extract(epoch FROM now()) * 1000)::bigint)
);

CREATE TABLE IF NOT EXISTS public.hostnames (
  hostname text PRIMARY KEY,
  tenant_id text NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  active boolean NOT NULL DEFAULT true,
  created_at bigint NOT NULL DEFAULT ((extract(epoch FROM now()) * 1000)::bigint)
);

CREATE TABLE IF NOT EXISTS public.public_settings (
  tenant_id text NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  id text NOT NULL DEFAULT 'main',
  salon_name text NOT NULL CHECK (char_length(salon_name) BETWEEN 1 AND 80),
  location text NOT NULL DEFAULT '' CHECK (char_length(location) <= 100),
  whatsapp text NOT NULL DEFAULT '+21320068346' CHECK (char_length(whatsapp) <= 30),
  updated_at bigint NOT NULL DEFAULT ((extract(epoch FROM now()) * 1000)::bigint),
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS public.services (
  tenant_id text NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  id text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  name_ar text NOT NULL DEFAULT '' CHECK (char_length(name_ar) <= 100),
  name_en text NOT NULL DEFAULT '' CHECK (char_length(name_en) <= 100),
  category text NOT NULL DEFAULT 'Coupes' CHECK (char_length(category) <= 50),
  duration integer NOT NULL CHECK (duration BETWEEN 15 AND 360),
  price integer NOT NULL CHECK (price BETWEEN 0 AND 1000000),
  comm_rate numeric(5,2) NOT NULL DEFAULT 50 CHECK (comm_rate >= 0 AND comm_rate <= 100),
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS public.staff (
  tenant_id text NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  id text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  color text NOT NULL DEFAULT '#00E676' CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  active boolean NOT NULL DEFAULT true,
  photo text NOT NULL DEFAULT '' CHECK (char_length(photo) <= 350000),
  sort_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS public.products (
  tenant_id text NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  id text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  category text NOT NULL DEFAULT 'Soins' CHECK (char_length(category) <= 50),
  price integer NOT NULL CHECK (price BETWEEN 0 AND 1000000),
  stock integer NOT NULL DEFAULT 0 CHECK (stock BETWEEN 0 AND 100000),
  updated_at bigint,
  updated_by text,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS public.banners (
  tenant_id text NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  id text NOT NULL,
  badge text NOT NULL DEFAULT 'OFFRE' CHECK (char_length(badge) <= 50),
  badge_ar text NOT NULL DEFAULT '' CHECK (char_length(badge_ar) <= 60),
  badge_en text NOT NULL DEFAULT '' CHECK (char_length(badge_en) <= 60),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
  title_ar text NOT NULL DEFAULT '' CHECK (char_length(title_ar) <= 100),
  title_en text NOT NULL DEFAULT '' CHECK (char_length(title_en) <= 100),
  subtitle text NOT NULL DEFAULT '' CHECK (char_length(subtitle) <= 160),
  subtitle_ar text NOT NULL DEFAULT '' CHECK (char_length(subtitle_ar) <= 160),
  subtitle_en text NOT NULL DEFAULT '' CHECK (char_length(subtitle_en) <= 160),
  price integer NOT NULL CHECK (price BETWEEN 0 AND 1000000),
  original_price integer CHECK (original_price IS NULL OR (original_price BETWEEN 0 AND 1000000)),
  service_ids jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(service_ids) = 'array' AND jsonb_array_length(service_ids) BETWEEN 1 AND 20),
  image text NOT NULL DEFAULT '' CHECK (char_length(image) <= 500000),
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (tenant_id, id)
);

ALTER TABLE public.banners ADD COLUMN IF NOT EXISTS image text NOT NULL DEFAULT '';

-- ----------------------------------------------------------------------------
-- 2. Staff Accounts, Reservations, Slot Locks, Transactions & Security Logs
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.staff_accounts (
  uid uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id text NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  username text NOT NULL CHECK (username ~ '^[a-z0-9._-]{3,32}$'),
  email text NOT NULL,
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('owner', 'cashier')),
  active boolean NOT NULL DEFAULT true,
  created_at bigint NOT NULL DEFAULT ((extract(epoch FROM now()) * 1000)::bigint),
  updated_at bigint
);
ALTER TABLE public.staff_accounts ADD COLUMN IF NOT EXISTS username text;
UPDATE public.staff_accounts SET username = lower(split_part(email, '@', 1)) WHERE coalesce(username, '') = '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_accounts_username ON public.staff_accounts (tenant_id, lower(username));
CREATE INDEX IF NOT EXISTS idx_staff_accounts_tenant ON public.staff_accounts (tenant_id, active);

CREATE TABLE IF NOT EXISTS public.reservations (
  tenant_id text NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  id text NOT NULL CHECK (id ~ '^HB-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$'),
  client_name text NOT NULL,
  client_phone text NOT NULL,
  service_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  service_names jsonb NOT NULL DEFAULT '[]'::jsonb,
  applied_banner_id text,
  applied_banner_title text,
  requested_products jsonb NOT NULL DEFAULT '[]'::jsonb,
  sold_products jsonb NOT NULL DEFAULT '[]'::jsonb,
  inventory_deducted boolean NOT NULL DEFAULT false,
  inventory_deduction_id text,
  barber_id text NOT NULL,
  barber_name text NOT NULL,
  date_id text NOT NULL,
  time text NOT NULL,
  slot_buckets jsonb NOT NULL DEFAULT '[]'::jsonb,
  raw_services_price integer NOT NULL DEFAULT 0,
  services_final_price integer NOT NULL DEFAULT 0,
  products_price integer NOT NULL DEFAULT 0,
  total_price integer NOT NULL DEFAULT 0,
  barber_share integer NOT NULL DEFAULT 0,
  salon_share integer NOT NULL DEFAULT 0,
  total_duration integer NOT NULL DEFAULT 30,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'arrived', 'completed', 'cancelled', 'no_show')),
  payment_status text NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid')),
  checkout_id text,
  paid_amount integer,
  paid_at bigint,
  created_at bigint NOT NULL,
  updated_at bigint,
  cancelled_at bigint,
  status_updated_at bigint,
  push_notified_at bigint,
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_reservations_phone ON public.reservations (tenant_id, client_phone, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reservations_created ON public.reservations (tenant_id, created_at DESC);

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
CREATE INDEX IF NOT EXISTS idx_push_subs_tenant ON public.push_subscriptions (tenant_id, active, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.slot_locks (
  tenant_id text NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  id text NOT NULL,
  reservation_id text NOT NULL,
  barber_id text NOT NULL,
  date_id text NOT NULL,
  bucket integer NOT NULL,
  status text NOT NULL DEFAULT 'active',
  created_at bigint NOT NULL,
  PRIMARY KEY (tenant_id, barber_id, date_id, bucket)
);
CREATE INDEX IF NOT EXISTS idx_slot_locks_res ON public.slot_locks (tenant_id, reservation_id);

CREATE TABLE IF NOT EXISTS public.slot_availability (
  tenant_id text NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  id text NOT NULL,
  barber_id text NOT NULL,
  date_id text NOT NULL,
  bucket integer NOT NULL,
  status text NOT NULL DEFAULT 'active',
  PRIMARY KEY (tenant_id, barber_id, date_id, bucket)
);

CREATE TABLE IF NOT EXISTS public.transactions (
  tenant_id text NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  id text NOT NULL,
  reservation_id text NOT NULL,
  business_date text NOT NULL,
  cashier_uid text NOT NULL,
  cashier_name text NOT NULL,
  barber_id text NOT NULL,
  barber_name text NOT NULL,
  services_amount integer NOT NULL,
  products_amount integer NOT NULL,
  barber_share integer NOT NULL,
  total_paid integer NOT NULL,
  sold_products jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at bigint NOT NULL,
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_transactions_created ON public.transactions (tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.security_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  action text NOT NULL,
  target_id text NOT NULL,
  actor_uid text NOT NULL,
  actor_name text NOT NULL,
  actor_role text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_tenant_created ON public.security_audit_logs (tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.rate_limits (
  tenant_id text NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  key text NOT NULL,
  count integer NOT NULL DEFAULT 1,
  reset_at bigint NOT NULL,
  PRIMARY KEY (tenant_id, key)
);

-- ----------------------------------------------------------------------------
-- 3. Security & Helper Functions (Authoritative DB Checks)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_staff(p_tenant_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.staff_accounts sa
      WHERE sa.uid = auth.uid()
        AND sa.tenant_id = p_tenant_id
        AND sa.active = true
        AND sa.role IN ('owner', 'cashier')
    );
$$;

CREATE OR REPLACE FUNCTION public.is_owner(p_tenant_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.staff_accounts sa
      WHERE sa.uid = auth.uid()
        AND sa.tenant_id = p_tenant_id
        AND sa.active = true
        AND sa.role = 'owner'
    );
$$;

CREATE OR REPLACE FUNCTION public.clean_text(p_val text, p_max integer DEFAULT 120)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT left(
    btrim(
      regexp_replace(
        regexp_replace(coalesce(p_val, ''), E'[\\x00-\\x1F\\x7F<>]', '', 'g'),
        '\s+',
        ' ',
        'g'
      )
    ),
    p_max
  );
$$;

CREATE OR REPLACE FUNCTION public.normalize_phone(p_raw text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_d text := regexp_replace(coalesce(p_raw, ''), '\D', '', 'g');
BEGIN
  IF v_d = '' THEN RETURN ''; END IF;
  IF left(v_d, 5) = '00213' THEN RETURN '+213' || substr(v_d, 6); END IF;
  IF left(v_d, 3) = '213' THEN RETURN '+213' || substr(v_d, 4); END IF;
  IF left(v_d, 1) = '0' AND length(v_d) = 10 THEN RETURN '+213' || substr(v_d, 2); END IF;
  IF v_d ~ '^0[2-4]\d{7}$' THEN RETURN '+213' || substr(v_d, 2); END IF;
  IF length(v_d) = 9 AND v_d ~ '^[567]' THEN RETURN '+213' || v_d; END IF;
  IF v_d ~ '^[2-4]\d{7}$' THEN RETURN '+213' || v_d; END IF;
  RETURN '+' || v_d;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_valid_phone(p_raw text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_n text := public.normalize_phone(p_raw);
BEGIN
  IF v_n = '' OR v_n ~ '^\+(\d)\1+$' THEN RETURN false; END IF;
  IF left(v_n, 4) = '+213' THEN RETURN v_n ~ '^\+213(?:[567]\d{8}|[2-4]\d{7})$'; END IF;
  RETURN v_n ~ '^\+[1-9]\d{7,14}$';
END;
$$;

CREATE OR REPLACE FUNCTION public.normalize_ticket_code(p_raw text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_compact text := regexp_replace(upper(coalesce(p_raw, '')), '[^A-Z0-9]', '', 'g');
BEGIN
  IF v_compact ~ '^HB[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$' THEN
    RETURN 'HB-' || substr(v_compact, 3);
  END IF;
  RETURN public.clean_text(upper(coalesce(p_raw, '')), 24);
END;
$$;

CREATE OR REPLACE FUNCTION public.time_to_minutes(p_time text)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_h integer;
  v_m integer;
BEGIN
  IF p_time IS NULL OR p_time !~ '^\d{2}:\d{2}$' THEN RETURN -1; END IF;
  v_h := split_part(p_time, ':', 1)::integer;
  v_m := split_part(p_time, ':', 2)::integer;
  IF v_h BETWEEN 0 AND 23 AND v_m BETWEEN 0 AND 59 THEN
    RETURN v_h * 60 + v_m;
  END IF;
  RETURN -1;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_time_buckets(p_start text, p_dur integer)
RETURNS integer[]
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_s integer := public.time_to_minutes(p_start);
  v_safe_dur integer := greatest(15, coalesce(p_dur, 30));
  v_from integer;
  v_to integer;
  v_out integer[] := '{}';
  v_b integer;
BEGIN
  IF v_s < 0 THEN RETURN v_out; END IF;
  v_from := v_s / 15;
  v_to := ((v_s + v_safe_dur + 14) / 15) - 1;
  FOR v_b IN v_from..v_to LOOP
    v_out := array_append(v_out, v_b);
  END LOOP;
  RETURN v_out;
END;
$$;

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

CREATE OR REPLACE FUNCTION public.generate_ticket_code()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_alpha constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_bytes bytea := gen_random_bytes(6);
  v_out text := 'HB-';
  i integer;
BEGIN
  FOR i IN 0..5 LOOP
    v_out := v_out || substr(v_alpha, (get_byte(v_bytes, i) % length(v_alpha)) + 1, 1);
  END LOOP;
  RETURN v_out;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_client_key(p_fallback text DEFAULT 'anon')
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_headers jsonb := NULLIF(current_setting('request.headers', true), '')::jsonb;
  v_ip text := '';
BEGIN
  IF v_headers IS NOT NULL THEN
    v_ip := btrim(split_part(coalesce(v_headers ->> 'x-forwarded-for', v_headers ->> 'cf-connecting-ip', ''), ',', 1));
  END IF;
  RETURN left(encode(digest(coalesce(NULLIF(v_ip, ''), coalesce(p_fallback, 'anon')), 'sha256'), 'hex'), 20);
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_rate_limit(p_tenant_id text, p_key text, p_max integer, p_window_ms bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_now bigint := (extract(epoch FROM now()) * 1000)::bigint;
  v_rec public.rate_limits%ROWTYPE;
BEGIN
  SELECT * INTO v_rec
  FROM public.rate_limits
  WHERE tenant_id = p_tenant_id AND key = p_key
  FOR UPDATE;

  IF NOT FOUND OR v_now > v_rec.reset_at THEN
    INSERT INTO public.rate_limits (tenant_id, key, count, reset_at)
    VALUES (p_tenant_id, p_key, 1, v_now + p_window_ms)
    ON CONFLICT (tenant_id, key) DO UPDATE
      SET count = 1, reset_at = v_now + p_window_ms;
    RETURN;
  END IF;

  IF v_rec.count >= p_max THEN
    RAISE EXCEPTION 'Trop de tentatives. Veuillez réessayer dans quelques minutes.';
  END IF;

  UPDATE public.rate_limits
  SET count = v_rec.count + 1
  WHERE tenant_id = p_tenant_id AND key = p_key;
END;
$$;

CREATE OR REPLACE FUNCTION public.format_public_reservation(p_res public.reservations)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT jsonb_build_object(
    'ticketCode', p_res.id,
    'clientName', p_res.client_name,
    'barberId', p_res.barber_id,
    'barberName', p_res.barber_name,
    'dateId', p_res.date_id,
    'time', p_res.time,
    'serviceNames', p_res.service_names,
    'requestedProducts', p_res.requested_products,
    'soldProducts', p_res.sold_products,
    'totalDuration', p_res.total_duration,
    'totalPrice', CASE WHEN p_res.payment_status = 'paid' THEN coalesce(p_res.paid_amount, p_res.total_price) ELSE p_res.total_price END,
    'status', p_res.status,
    'paymentStatus', p_res.payment_status
  );
$$;

-- ----------------------------------------------------------------------------
-- 4. Atomic Transactional RPCs (Client Booking, Lookup, Cancel, Reschedule & POS)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_reservation(
  p_tenant_id text,
  p_client_name text,
  p_client_phone text,
  p_date_id text,
  p_time text,
  p_barber_id text DEFAULT 'ANY',
  p_service_ids text[] DEFAULT '{}',
  p_banner_id text DEFAULT '',
  p_product_items jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_tenant text := lower(public.clean_text(p_tenant_id, 40));
  v_name text := public.clean_text(p_client_name, 80);
  v_phone text := public.normalize_phone(p_client_phone);
  v_date text := public.clean_text(p_date_id, 16);
  v_time text := public.clean_text(p_time, 8);
  v_req_barber text := public.clean_text(coalesce(NULLIF(p_barber_id, ''), 'ANY'), 64);
  v_banner_id text := public.clean_text(p_banner_id, 64);
  v_service_ids text[];
  v_srv_count integer;
  v_raw_s integer := 0;
  v_fin_s integer := 0;
  v_extra_s integer := 0;
  v_total_dur integer := 0;
  v_ratio numeric := 1;
  v_barber_share integer := 0;
  v_prod_p integer := 0;
  v_total_price integer := 0;
  v_banner public.banners%ROWTYPE;
  v_applied_banner_id text := NULL;
  v_applied_banner_title text := NULL;
  v_banner_sids text[] := '{}';
  v_srv_names jsonb := '[]'::jsonb;
  v_srv_id_json jsonb := '[]'::jsonb;
  v_req_prods jsonb := '[]'::jsonb;
  v_prod_item jsonb;
  v_prod_rec public.products%ROWTYPE;
  v_prod_map jsonb := '{}'::jsonb;
  v_pid text;
  v_pqty integer;
  v_buckets integer[];
  v_barber public.staff%ROWTYPE;
  v_chosen public.staff%ROWTYPE;
  v_found_barber boolean := false;
  v_code text;
  v_now bigint := (extract(epoch FROM now()) * 1000)::bigint;
  v_b integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = v_tenant AND active = true) THEN
    RAISE EXCEPTION 'Unrecognized salon tenant.';
  END IF;

  PERFORM public.enforce_rate_limit(v_tenant, 'book_' || public.request_client_key(v_phone), 10, 300000);

  SELECT coalesce(array_agg(DISTINCT s_id), '{}')
  INTO v_service_ids
  FROM unnest(coalesce(p_service_ids, '{}')) AS s_id
  WHERE public.clean_text(s_id, 64) <> '';

  IF char_length(v_name) < 2 OR NOT public.is_valid_phone(v_phone) OR array_length(v_service_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'Invalid booking payload.';
  END IF;

  SELECT count(*),
         coalesce(sum(greatest(15, duration)), 0),
         coalesce(sum(greatest(0, price)), 0),
         coalesce(jsonb_agg(name ORDER BY sort_order, id), '[]'::jsonb),
         coalesce(jsonb_agg(id ORDER BY sort_order, id), '[]'::jsonb)
  INTO v_srv_count, v_total_dur, v_raw_s, v_srv_names, v_srv_id_json
  FROM public.services
  WHERE tenant_id = v_tenant AND id = ANY(v_service_ids) AND active = true;

  IF v_srv_count <> array_length(v_service_ids, 1) THEN
    RAISE EXCEPTION 'Service unavailable.';
  END IF;
  v_total_dur := greatest(15, v_total_dur);

  PERFORM public.validate_schedule_slot(v_date, v_time, v_total_dur);

  -- Parse & validate requested lounge products (without deducting stock until checkout)
  IF jsonb_typeof(p_product_items) = 'array' THEN
    FOR v_prod_item IN SELECT * FROM jsonb_array_elements(p_product_items) LOOP
      v_pid := public.clean_text(v_prod_item ->> 'id', 64);
      IF v_pid = '' THEN CONTINUE; END IF;
      v_pqty := coalesce((v_prod_item ->> 'qty')::integer, 1);
      IF v_pqty < 1 OR v_pqty > 20 THEN
        RAISE EXCEPTION 'Invalid product quantity.';
      END IF;
      v_prod_map := jsonb_set(v_prod_map, ARRAY[v_pid], to_jsonb(least(20, coalesce((v_prod_map ->> v_pid)::integer, 0) + v_pqty)));
    END LOOP;
  END IF;

  FOR v_pid, v_pqty IN SELECT key, (value)::integer FROM jsonb_each_text(v_prod_map) LOOP
    SELECT * INTO v_prod_rec FROM public.products WHERE tenant_id = v_tenant AND id = v_pid;
    IF NOT FOUND OR v_prod_rec.stock < v_pqty THEN
      RAISE EXCEPTION 'Product unavailable or out of stock.';
    END IF;
    v_prod_p := v_prod_p + (greatest(0, v_prod_rec.price) * v_pqty);
    v_req_prods := v_req_prods || jsonb_build_array(jsonb_build_object(
      'id', v_prod_rec.id,
      'name', v_prod_rec.name,
      'qty', v_pqty,
      'unitPrice', greatest(0, v_prod_rec.price)
    ));
  END LOOP;

  -- Authoritative server-side offer pricing
  v_fin_s := v_raw_s;
  IF v_banner_id <> '' THEN
    SELECT * INTO v_banner FROM public.banners WHERE tenant_id = v_tenant AND id = v_banner_id;
    IF NOT FOUND OR v_banner.active = false THEN
      RAISE EXCEPTION 'Selected offer is no longer active.';
    END IF;
    SELECT coalesce(array_agg(x), '{}') INTO v_banner_sids FROM jsonb_array_elements_text(v_banner.service_ids) AS x;
    IF array_length(v_banner_sids, 1) IS NULL OR NOT (v_banner_sids <@ v_service_ids) THEN
      RAISE EXCEPTION 'Selected services do not match the offer.';
    END IF;
    SELECT coalesce(sum(greatest(0, price)), 0)
    INTO v_extra_s
    FROM public.services
    WHERE tenant_id = v_tenant AND id = ANY(v_service_ids) AND NOT (id = ANY(v_banner_sids));
    v_fin_s := greatest(0, v_banner.price) + v_extra_s;
    v_applied_banner_id := v_banner.id;
    v_applied_banner_title := v_banner.title;
  END IF;

  v_ratio := CASE WHEN v_raw_s > 0 THEN v_fin_s::numeric / v_raw_s::numeric ELSE 1 END;
  SELECT coalesce(sum(round((greatest(0, price) * v_ratio * comm_rate) / 100.0)::integer), 0)
  INTO v_barber_share
  FROM public.services
  WHERE tenant_id = v_tenant AND id = ANY(v_service_ids);

  v_total_price := v_fin_s + v_prod_p;
  v_buckets := public.get_time_buckets(v_time, v_total_dur);

  -- Lock & allocate barber slot atomically
  FOR v_barber IN
    SELECT * FROM public.staff
    WHERE tenant_id = v_tenant AND active = true AND (v_req_barber = 'ANY' OR id = v_req_barber)
    ORDER BY sort_order, id
  LOOP
    PERFORM pg_advisory_xact_lock(hashtext(v_tenant || ':' || v_barber.id || ':' || v_date));
    IF NOT EXISTS (
      SELECT 1 FROM public.slot_locks sl
      WHERE sl.tenant_id = v_tenant
        AND sl.barber_id = v_barber.id
        AND sl.date_id = v_date
        AND sl.bucket = ANY(v_buckets)
        AND sl.status = 'active'
    ) THEN
      v_chosen := v_barber;
      v_found_barber := true;
      EXIT;
    END IF;
  END LOOP;

  IF NOT v_found_barber THEN
    RAISE EXCEPTION 'Slot already booked.';
  END IF;

  -- Generate unique ticket code
  FOR v_b IN 1..8 LOOP
    v_code := public.generate_ticket_code();
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.reservations WHERE tenant_id = v_tenant AND id = v_code);
    v_code := NULL;
  END LOOP;
  IF v_code IS NULL THEN
    RAISE EXCEPTION 'Ticket allocation failed.';
  END IF;

  FOREACH v_b IN ARRAY v_buckets LOOP
    INSERT INTO public.slot_locks (tenant_id, id, reservation_id, barber_id, date_id, bucket, status, created_at)
    VALUES (v_tenant, v_chosen.id || '_' || v_date || '_' || v_b, v_code, v_chosen.id, v_date, v_b, 'active', v_now);

    INSERT INTO public.slot_availability (tenant_id, id, barber_id, date_id, bucket, status)
    VALUES (v_tenant, v_chosen.id || '_' || v_date || '_' || v_b, v_chosen.id, v_date, v_b, 'active');
  END LOOP;

  INSERT INTO public.reservations (
    tenant_id, id, client_name, client_phone, service_ids, service_names,
    applied_banner_id, applied_banner_title, requested_products, sold_products,
    inventory_deducted, inventory_deduction_id, barber_id, barber_name,
    date_id, time, slot_buckets, raw_services_price, services_final_price,
    products_price, total_price, barber_share, salon_share, total_duration,
    status, payment_status, created_at
  ) VALUES (
    v_tenant, v_code, v_name, v_phone, v_srv_id_json, v_srv_names,
    v_applied_banner_id, v_applied_banner_title, v_req_prods, '[]'::jsonb,
    false, NULL, v_chosen.id, v_chosen.name,
    v_date, v_time, to_jsonb(v_buckets), v_raw_s, v_fin_s,
    v_prod_p, v_total_price, v_barber_share, greatest(0, v_fin_s - v_barber_share), v_total_dur,
    'confirmed', 'unpaid', v_now
  );

  RETURN jsonb_build_object(
    'ticketCode', v_code,
    'clientName', v_name,
    'barberId', v_chosen.id,
    'barberName', v_chosen.name,
    'dateId', v_date,
    'time', v_time,
    'serviceNames', v_srv_names,
    'requestedProducts', v_req_prods,
    'totalDuration', v_total_dur,
    'servicesFinalPrice', v_fin_s,
    'totalPrice', v_total_price,
    'status', 'confirmed',
    'paymentStatus', 'unpaid'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.lookup_customer_reservation(
  p_tenant_id text,
  p_ticket_code text DEFAULT '',
  p_phone text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_tenant text := lower(public.clean_text(p_tenant_id, 40));
  v_raw_code text := public.clean_text(p_ticket_code, 24);
  v_raw_phone text := public.clean_text(p_phone, 32);
  v_code text := '';
  v_phone text := '';
  v_res public.reservations%ROWTYPE;
  v_list jsonb := '[]'::jsonb;
  v_pub jsonb;
BEGIN
  IF v_raw_code = '' AND v_raw_phone = '' THEN
    RAISE EXCEPTION 'Ticket code or phone number required.';
  END IF;

  PERFORM public.enforce_rate_limit(v_tenant, 'lookup_' || public.request_client_key(coalesce(NULLIF(v_raw_phone, ''), v_raw_code)), 8, 300000);

  IF v_raw_code <> '' THEN
    v_code := public.normalize_ticket_code(v_raw_code);
    IF v_code !~ '^HB-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$' THEN
      RAISE EXCEPTION 'No reservation found matching these details.';
    END IF;
  END IF;

  IF v_raw_phone <> '' THEN
    v_phone := public.normalize_phone(v_raw_phone);
    IF NOT public.is_valid_phone(v_phone) THEN
      RAISE EXCEPTION 'No reservation found matching these details.';
    END IF;
  END IF;

  IF v_code <> '' THEN
    SELECT * INTO v_res FROM public.reservations WHERE tenant_id = v_tenant AND id = v_code;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No reservation found matching these details.';
    END IF;
    IF v_raw_phone <> '' AND v_res.client_phone <> v_phone THEN
      RAISE EXCEPTION 'No reservation found matching these details.';
    END IF;
    v_pub := public.format_public_reservation(v_res);
    RETURN v_pub || jsonb_build_object('bookings', jsonb_build_array(v_pub));
  END IF;

  SELECT coalesce(jsonb_agg(sub.pub), '[]'::jsonb)
  INTO v_list
  FROM (
    SELECT public.format_public_reservation(r) AS pub
    FROM public.reservations r
    WHERE r.tenant_id = v_tenant AND r.client_phone = v_phone
    ORDER BY r.created_at DESC
    LIMIT 10
  ) sub;

  IF jsonb_array_length(v_list) = 0 THEN
    RAISE EXCEPTION 'No reservation found matching these details.';
  END IF;

  RETURN (v_list -> 0) || jsonb_build_object('bookings', v_list);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_reservation(
  p_tenant_id text,
  p_ticket_code text,
  p_phone text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_tenant text := lower(public.clean_text(p_tenant_id, 40));
  v_code text := public.normalize_ticket_code(p_ticket_code);
  v_raw_phone text := public.clean_text(p_phone, 32);
  v_is_staff boolean := public.is_staff(v_tenant);
  v_staff public.staff_accounts%ROWTYPE;
  v_res public.reservations%ROWTYPE;
  v_now bigint := (extract(epoch FROM now()) * 1000)::bigint;
BEGIN
  IF v_code = '' THEN RAISE EXCEPTION 'Ticket required.'; END IF;

  IF v_is_staff THEN
    SELECT * INTO v_staff FROM public.staff_accounts WHERE uid = auth.uid() AND tenant_id = v_tenant;
  ELSE
    PERFORM public.enforce_rate_limit(v_tenant, 'cancel_' || public.request_client_key(v_code), 8, 300000);
  END IF;

  SELECT * INTO v_res FROM public.reservations WHERE tenant_id = v_tenant AND id = v_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No reservation found.'; END IF;

  IF NOT v_is_staff THEN
    IF v_raw_phone <> '' AND v_res.client_phone <> public.normalize_phone(v_raw_phone) THEN
      RAISE EXCEPTION 'No reservation found.';
    END IF;
    IF v_raw_phone = '' AND v_code !~ '^HB-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$' THEN
      RAISE EXCEPTION 'No reservation found.';
    END IF;
  END IF;

  IF v_res.payment_status = 'paid' OR v_res.checkout_id IS NOT NULL THEN
    RAISE EXCEPTION 'Paid bookings cannot be cancelled.';
  END IF;

  IF v_res.status = 'cancelled' THEN
    RETURN jsonb_build_object('ticketCode', v_code, 'status', 'cancelled');
  END IF;

  DELETE FROM public.slot_locks WHERE tenant_id = v_tenant AND reservation_id = v_code;
  DELETE FROM public.slot_availability sa
  WHERE sa.tenant_id = v_tenant
    AND sa.barber_id = v_res.barber_id
    AND sa.date_id = v_res.date_id
    AND sa.bucket IN (SELECT (x)::integer FROM jsonb_array_elements_text(v_res.slot_buckets) AS x);

  UPDATE public.reservations
  SET status = 'cancelled', cancelled_at = v_now
  WHERE tenant_id = v_tenant AND id = v_code;

  INSERT INTO public.security_audit_logs (tenant_id, action, target_id, actor_uid, actor_name, actor_role, details, created_at)
  VALUES (
    v_tenant,
    'RESERVATION_CANCELLED',
    v_code,
    CASE WHEN v_is_staff THEN auth.uid()::text ELSE 'public' END,
    CASE WHEN v_is_staff THEN v_staff.name ELSE 'Customer' END,
    CASE WHEN v_is_staff THEN v_staff.role ELSE 'customer' END,
    jsonb_build_object('barberId', v_res.barber_id, 'dateId', v_res.date_id, 'time', v_res.time),
    v_now
  );

  RETURN jsonb_build_object('ticketCode', v_code, 'status', 'cancelled');
END;
$$;

CREATE OR REPLACE FUNCTION public.reschedule_reservation(
  p_tenant_id text,
  p_ticket_code text,
  p_new_date_id text,
  p_new_time text,
  p_new_barber_id text,
  p_phone text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_tenant text := lower(public.clean_text(p_tenant_id, 40));
  v_code text := public.normalize_ticket_code(p_ticket_code);
  v_raw_phone text := public.clean_text(p_phone, 32);
  v_is_staff boolean := public.is_staff(v_tenant);
  v_staff public.staff_accounts%ROWTYPE;
  v_res public.reservations%ROWTYPE;
  v_next_date text := public.clean_text(p_new_date_id, 16);
  v_next_time text := public.clean_text(p_new_time, 8);
  v_next_barber text := public.clean_text(p_new_barber_id, 64);
  v_barber public.staff%ROWTYPE;
  v_dur integer;
  v_new_buckets integer[];
  v_key1 text;
  v_key2 text;
  v_b integer;
  v_now bigint := (extract(epoch FROM now()) * 1000)::bigint;
BEGIN
  IF v_code = '' THEN RAISE EXCEPTION 'Ticket required.'; END IF;

  IF v_is_staff THEN
    SELECT * INTO v_staff FROM public.staff_accounts WHERE uid = auth.uid() AND tenant_id = v_tenant;
  ELSE
    PERFORM public.enforce_rate_limit(v_tenant, 'resched_' || public.request_client_key(v_code), 8, 300000);
  END IF;

  SELECT * INTO v_res FROM public.reservations WHERE tenant_id = v_tenant AND id = v_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No reservation found.'; END IF;

  IF NOT v_is_staff THEN
    IF v_raw_phone <> '' AND v_res.client_phone <> public.normalize_phone(v_raw_phone) THEN
      RAISE EXCEPTION 'No reservation found.';
    END IF;
    IF v_raw_phone = '' AND v_code !~ '^HB-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$' THEN
      RAISE EXCEPTION 'No reservation found.';
    END IF;
  END IF;

  IF v_res.status IN ('cancelled', 'completed', 'no_show') OR v_res.payment_status = 'paid' THEN
    RAISE EXCEPTION 'Reservation locked.';
  END IF;

  IF v_next_date = '' THEN v_next_date := v_res.date_id; END IF;
  IF v_next_time = '' THEN v_next_time := v_res.time; END IF;
  IF v_next_barber = '' THEN v_next_barber := v_res.barber_id; END IF;
  v_dur := greatest(15, v_res.total_duration);

  PERFORM public.validate_schedule_slot(v_next_date, v_next_time, v_dur);

  SELECT * INTO v_barber FROM public.staff WHERE tenant_id = v_tenant AND id = v_next_barber AND active = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Barber unavailable.'; END IF;

  v_new_buckets := public.get_time_buckets(v_next_time, v_dur);

  v_key1 := v_tenant || ':' || v_res.barber_id || ':' || v_res.date_id;
  v_key2 := v_tenant || ':' || v_next_barber || ':' || v_next_date;
  IF v_key1 = v_key2 THEN
    PERFORM pg_advisory_xact_lock(hashtext(v_key1));
  ELSIF v_key1 < v_key2 THEN
    PERFORM pg_advisory_xact_lock(hashtext(v_key1));
    PERFORM pg_advisory_xact_lock(hashtext(v_key2));
  ELSE
    PERFORM pg_advisory_xact_lock(hashtext(v_key2));
    PERFORM pg_advisory_xact_lock(hashtext(v_key1));
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.slot_locks sl
    WHERE sl.tenant_id = v_tenant
      AND sl.barber_id = v_next_barber
      AND sl.date_id = v_next_date
      AND sl.bucket = ANY(v_new_buckets)
      AND sl.status = 'active'
      AND sl.reservation_id <> v_code
  ) THEN
    RAISE EXCEPTION 'Slot occupied.';
  END IF;

  DELETE FROM public.slot_locks WHERE tenant_id = v_tenant AND reservation_id = v_code;
  DELETE FROM public.slot_availability sa
  WHERE sa.tenant_id = v_tenant
    AND sa.barber_id = v_res.barber_id
    AND sa.date_id = v_res.date_id
    AND sa.bucket IN (SELECT (x)::integer FROM jsonb_array_elements_text(v_res.slot_buckets) AS x);

  FOREACH v_b IN ARRAY v_new_buckets LOOP
    INSERT INTO public.slot_locks (tenant_id, id, reservation_id, barber_id, date_id, bucket, status, created_at)
    VALUES (v_tenant, v_next_barber || '_' || v_next_date || '_' || v_b, v_code, v_next_barber, v_next_date, v_b, 'active', v_now);

    INSERT INTO public.slot_availability (tenant_id, id, barber_id, date_id, bucket, status)
    VALUES (v_tenant, v_next_barber || '_' || v_next_date || '_' || v_b, v_next_barber, v_next_date, v_b, 'active');
  END LOOP;

  UPDATE public.reservations
  SET barber_id = v_next_barber,
      barber_name = v_barber.name,
      date_id = v_next_date,
      time = v_next_time,
      slot_buckets = to_jsonb(v_new_buckets),
      updated_at = v_now
  WHERE tenant_id = v_tenant AND id = v_code;

  IF v_is_staff THEN
    INSERT INTO public.security_audit_logs (tenant_id, action, target_id, actor_uid, actor_name, actor_role, details, created_at)
    VALUES (
      v_tenant, 'RESERVATION_RESCHEDULED', v_code, auth.uid()::text, v_staff.name, v_staff.role,
      jsonb_build_object('from', v_res.date_id || ' ' || v_res.time, 'to', v_next_date || ' ' || v_next_time, 'barberId', v_next_barber),
      v_now
    );
  END IF;

  RETURN jsonb_build_object('ticketCode', v_code, 'barberId', v_next_barber, 'barberName', v_barber.name, 'dateId', v_next_date, 'time', v_next_time);
END;
$$;

CREATE OR REPLACE FUNCTION public.update_reservation_status(
  p_tenant_id text,
  p_reservation_id text,
  p_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_tenant text := lower(public.clean_text(p_tenant_id, 40));
  v_code text := public.normalize_ticket_code(p_reservation_id);
  v_status text := public.clean_text(p_status, 20);
  v_staff public.staff_accounts%ROWTYPE;
  v_res public.reservations%ROWTYPE;
  v_now bigint := (extract(epoch FROM now()) * 1000)::bigint;
BEGIN
  IF NOT public.is_staff(v_tenant) THEN RAISE EXCEPTION 'Insufficient privileges.'; END IF;
  IF v_code = '' OR v_status NOT IN ('confirmed', 'arrived', 'completed', 'no_show') THEN
    RAISE EXCEPTION 'Invalid status.';
  END IF;

  SELECT * INTO v_staff FROM public.staff_accounts WHERE uid = auth.uid() AND tenant_id = v_tenant;
  SELECT * INTO v_res FROM public.reservations WHERE tenant_id = v_tenant AND id = v_code FOR UPDATE;
  IF NOT FOUND OR v_res.status = 'cancelled' THEN RAISE EXCEPTION 'Invalid reservation.'; END IF;

  IF v_res.status IN ('completed', 'no_show') AND v_status IN ('confirmed', 'arrived') THEN
    RAISE EXCEPTION 'Cannot revert completed or no-show reservation.';
  END IF;
  IF v_status = 'no_show' AND v_res.payment_status = 'paid' THEN
    RAISE EXCEPTION 'Paid bookings cannot be marked no-show.';
  END IF;

  IF v_status = 'no_show' THEN
    DELETE FROM public.slot_locks WHERE tenant_id = v_tenant AND reservation_id = v_code;
    DELETE FROM public.slot_availability sa
    WHERE sa.tenant_id = v_tenant
      AND sa.barber_id = v_res.barber_id
      AND sa.date_id = v_res.date_id
      AND sa.bucket IN (SELECT (x)::integer FROM jsonb_array_elements_text(v_res.slot_buckets) AS x);
  END IF;

  UPDATE public.reservations SET status = v_status, status_updated_at = v_now WHERE tenant_id = v_tenant AND id = v_code;

  INSERT INTO public.security_audit_logs (tenant_id, action, target_id, actor_uid, actor_name, actor_role, details, created_at)
  VALUES (v_tenant, 'RESERVATION_STATUS_UPDATED', v_code, auth.uid()::text, v_staff.name, v_staff.role, jsonb_build_object('from', v_res.status, 'to', v_status), v_now);

  RETURN jsonb_build_object('ticketCode', v_code, 'status', v_status, 'paymentStatus', v_res.payment_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_paid_checkout(
  p_tenant_id text,
  p_reservation_id text,
  p_sold_items jsonb DEFAULT '[]'::jsonb,
  p_mark_completed boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_tenant text := lower(public.clean_text(p_tenant_id, 40));
  v_code text := public.normalize_ticket_code(p_reservation_id);
  v_checkout_id text := 'TX-' || v_code;
  v_staff public.staff_accounts%ROWTYPE;
  v_res public.reservations%ROWTYPE;
  v_existing public.transactions%ROWTYPE;
  v_qty_map jsonb := '{}'::jsonb;
  v_item jsonb;
  v_pid text;
  v_qty integer;
  v_prod public.products%ROWTYPE;
  v_sold jsonb := '[]'::jsonb;
  v_sold_total integer := 0;
  v_services_amt integer;
  v_total_paid integer;
  v_next_status text;
  v_paid_at bigint := (extract(epoch FROM now()) * 1000)::bigint;
  v_business_date text := to_char(now() AT TIME ZONE 'Africa/Algiers', 'YYYY-MM-DD');
  v_tx_json jsonb;
BEGIN
  IF NOT public.is_staff(v_tenant) THEN RAISE EXCEPTION 'Insufficient privileges.'; END IF;
  IF v_code = '' THEN RAISE EXCEPTION 'reservationId required.'; END IF;

  SELECT * INTO v_staff FROM public.staff_accounts WHERE uid = auth.uid() AND tenant_id = v_tenant;
  SELECT * INTO v_existing FROM public.transactions WHERE tenant_id = v_tenant AND id = v_checkout_id;
  IF FOUND THEN
    v_tx_json := jsonb_build_object(
      'id', v_existing.id, 'tenantId', v_existing.tenant_id, 'reservationId', v_existing.reservation_id,
      'businessDate', v_existing.business_date, 'cashierUid', v_existing.cashier_uid, 'cashierName', v_existing.cashier_name,
      'barberId', v_existing.barber_id, 'barberName', v_existing.barber_name, 'servicesAmount', v_existing.services_amount,
      'productsAmount', v_existing.products_amount, 'barberShare', v_existing.barber_share, 'totalPaid', v_existing.total_paid,
      'soldProducts', v_existing.sold_products, 'createdAt', v_existing.created_at
    );
    RETURN jsonb_build_object('alreadyProcessed', true, 'transaction', v_tx_json);
  END IF;

  SELECT * INTO v_res FROM public.reservations WHERE tenant_id = v_tenant AND id = v_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reservation not found.'; END IF;
  IF v_res.status = 'cancelled' THEN RAISE EXCEPTION 'Cancelled.'; END IF;
  IF v_res.payment_status = 'paid' OR v_res.checkout_id IS NOT NULL OR v_res.inventory_deducted = true THEN
    RAISE EXCEPTION 'Already paid.';
  END IF;

  IF jsonb_typeof(p_sold_items) = 'array' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_sold_items) LOOP
      v_pid := public.clean_text(v_item ->> 'id', 64);
      IF v_pid = '' THEN CONTINUE; END IF;
      v_qty := (v_item ->> 'qty')::integer;
      IF v_qty < 0 OR v_qty > 100 THEN RAISE EXCEPTION 'Invalid qty.'; END IF;
      IF v_qty > 0 THEN
        v_qty_map := jsonb_set(v_qty_map, ARRAY[v_pid], to_jsonb(coalesce((v_qty_map ->> v_pid)::integer, 0) + v_qty));
      END IF;
    END LOOP;
  END IF;

  FOR v_pid, v_qty IN SELECT key, (value)::integer FROM jsonb_each_text(v_qty_map) ORDER BY key LOOP
    SELECT * INTO v_prod FROM public.products WHERE tenant_id = v_tenant AND id = v_pid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product not found.'; END IF;
    IF v_prod.stock < v_qty THEN RAISE EXCEPTION 'Insufficient stock for %.', v_prod.name; END IF;

    UPDATE public.products
    SET stock = v_prod.stock - v_qty, updated_at = v_paid_at, updated_by = auth.uid()::text
    WHERE tenant_id = v_tenant AND id = v_pid;

    v_sold_total := v_sold_total + (greatest(0, v_prod.price) * v_qty);
    v_sold := v_sold || jsonb_build_array(jsonb_build_object(
      'id', v_prod.id, 'name', v_prod.name, 'qty', v_qty, 'unitPrice', greatest(0, v_prod.price)
    ));
  END LOOP;

  v_services_amt := greatest(0, coalesce(v_res.services_final_price, v_res.raw_services_price, 0));
  v_total_paid := v_services_amt + v_sold_total;
  v_next_status := CASE WHEN p_mark_completed THEN 'completed' ELSE v_res.status END;

  INSERT INTO public.transactions (
    tenant_id, id, reservation_id, business_date, cashier_uid, cashier_name,
    barber_id, barber_name, services_amount, products_amount, barber_share,
    total_paid, sold_products, created_at
  ) VALUES (
    v_tenant, v_checkout_id, v_code, v_business_date, auth.uid()::text, v_staff.name,
    v_res.barber_id, v_res.barber_name, v_services_amt, v_sold_total, v_res.barber_share,
    v_total_paid, v_sold, v_paid_at
  );

  UPDATE public.reservations
  SET status = v_next_status,
      payment_status = 'paid',
      checkout_id = v_checkout_id,
      paid_amount = v_total_paid,
      products_price = v_sold_total,
      total_price = v_total_paid,
      salon_share = greatest(0, v_total_paid - coalesce(v_res.barber_share, 0)),
      paid_at = v_paid_at,
      sold_products = v_sold,
      inventory_deducted = (jsonb_array_length(v_sold) > 0),
      inventory_deduction_id = CASE WHEN jsonb_array_length(v_sold) > 0 THEN v_checkout_id ELSE NULL END
  WHERE tenant_id = v_tenant AND id = v_code;

  INSERT INTO public.security_audit_logs (tenant_id, action, target_id, actor_uid, actor_name, actor_role, details, created_at)
  VALUES (
    v_tenant, 'CHECKOUT_PAID', v_code, auth.uid()::text, v_staff.name, v_staff.role,
    jsonb_build_object('checkoutId', v_checkout_id, 'totalPaid', v_total_paid, 'soldCount', jsonb_array_length(v_sold)),
    v_paid_at
  );

  v_tx_json := jsonb_build_object(
    'id', v_checkout_id, 'tenantId', v_tenant, 'reservationId', v_code,
    'businessDate', v_business_date, 'cashierUid', auth.uid()::text, 'cashierName', v_staff.name,
    'barberId', v_res.barber_id, 'barberName', v_res.barber_name, 'servicesAmount', v_services_amt,
    'productsAmount', v_sold_total, 'barberShare', v_res.barber_share, 'totalPaid', v_total_paid,
    'soldProducts', v_sold, 'createdAt', v_paid_at
  );

  RETURN jsonb_build_object(
    'alreadyProcessed', false,
    'appointmentStatus', v_next_status,
    'paymentStatus', 'paid',
    'transaction', v_tx_json
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.adjust_product_stock(
  p_tenant_id text,
  p_product_id text,
  p_delta integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_tenant text := lower(public.clean_text(p_tenant_id, 40));
  v_pid text := public.clean_text(p_product_id, 64);
  v_prod public.products%ROWTYPE;
  v_next_stock integer;
  v_now bigint := (extract(epoch FROM now()) * 1000)::bigint;
BEGIN
  IF NOT public.is_staff(v_tenant) THEN RAISE EXCEPTION 'Insufficient privileges.'; END IF;
  SELECT * INTO v_prod FROM public.products WHERE tenant_id = v_tenant AND id = v_pid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found.'; END IF;

  v_next_stock := greatest(0, least(100000, v_prod.stock + coalesce(p_delta, 0)));
  UPDATE public.products
  SET stock = v_next_stock, updated_at = v_now, updated_by = auth.uid()::text
  WHERE tenant_id = v_tenant AND id = v_pid;

  RETURN jsonb_build_object('id', v_pid, 'stock', v_next_stock);
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_staff_login_email(
  p_tenant_id text,
  p_username text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_tenant text := lower(public.clean_text(p_tenant_id, 40));
  v_uname text := lower(public.clean_text(p_username, 32));
  v_email text := NULL;
BEGIN
  IF v_uname !~ '^[a-z0-9._-]{3,32}$' THEN
    RETURN NULL;
  END IF;

  PERFORM public.enforce_rate_limit(v_tenant, 'login_' || public.request_client_key(v_uname), 15, 300000);

  SELECT sa.email INTO v_email
  FROM public.staff_accounts sa
  WHERE sa.tenant_id = v_tenant
    AND lower(sa.username) = v_uname
    AND sa.active = true
  LIMIT 1;

  RETURN v_email;
END;
$$;

CREATE OR REPLACE FUNCTION public.change_own_username(
  p_tenant_id text,
  p_new_username text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_tenant text := lower(public.clean_text(p_tenant_id, 40));
  v_new text := lower(regexp_replace(public.clean_text(p_new_username, 32), '[^a-zA-Z0-9._-]', '', 'g'));
  v_cur public.staff_accounts%ROWTYPE;
  v_now bigint := (extract(epoch FROM now()) * 1000)::bigint;
BEGIN
  IF NOT public.is_staff(v_tenant) THEN
    RAISE EXCEPTION 'Insufficient privileges.';
  END IF;
  IF v_new !~ '^[a-z0-9._-]{3,32}$' THEN
    RAISE EXCEPTION 'Nom d’utilisateur invalide (3-32 caractères: a-z, 0-9, ., _, -).';
  END IF;

  SELECT * INTO v_cur
  FROM public.staff_accounts
  WHERE uid = auth.uid() AND tenant_id = v_tenant
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Compte staff introuvable.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.staff_accounts sa
    WHERE sa.tenant_id = v_tenant
      AND lower(sa.username) = v_new
      AND sa.uid <> auth.uid()
  ) THEN
    RAISE EXCEPTION 'Ce nom d’utilisateur est déjà utilisé.';
  END IF;

  UPDATE public.staff_accounts
  SET username = v_new, updated_at = v_now
  WHERE uid = auth.uid() AND tenant_id = v_tenant;

  INSERT INTO public.security_audit_logs (tenant_id, action, target_id, actor_uid, actor_name, actor_role, details, created_at)
  VALUES (
    v_tenant,
    'STAFF_USERNAME_UPDATED',
    auth.uid()::text,
    auth.uid()::text,
    v_cur.name,
    v_cur.role,
    jsonb_build_object('from', v_cur.username, 'to', v_new),
    v_now
  );

  RETURN jsonb_build_object('uid', auth.uid()::text, 'username', v_new);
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

CREATE OR REPLACE FUNCTION public.log_own_password_change(
  p_tenant_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_tenant text := lower(public.clean_text(p_tenant_id, 40));
  v_cur public.staff_accounts%ROWTYPE;
  v_now bigint := (extract(epoch FROM now()) * 1000)::bigint;
BEGIN
  IF NOT public.is_staff(v_tenant) THEN
    RAISE EXCEPTION 'Insufficient privileges.';
  END IF;

  SELECT * INTO v_cur
  FROM public.staff_accounts
  WHERE uid = auth.uid() AND tenant_id = v_tenant;

  IF FOUND THEN
    INSERT INTO public.security_audit_logs (tenant_id, action, target_id, actor_uid, actor_name, actor_role, details, created_at)
    VALUES (
      v_tenant,
      'STAFF_PASSWORD_CHANGED',
      auth.uid()::text,
      auth.uid()::text,
      v_cur.name,
      v_cur.role,
      jsonb_build_object('username', v_cur.username),
      v_now
    );
  END IF;
END;
$$;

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

-- Restrict and grant execute privileges cleanly
REVOKE ALL ON FUNCTION public.create_reservation(text, text, text, text, text, text, text[], text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.lookup_customer_reservation(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_reservation(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reschedule_reservation(text, text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_reservation_status(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.complete_paid_checkout(text, text, jsonb, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adjust_product_stock(text, text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.resolve_staff_login_email(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.change_own_username(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.toggle_barber_availability(text, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.log_own_password_change(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.upsert_push_subscription(text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.remove_push_subscription(text, uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_reservation(text, text, text, text, text, text, text[], text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_customer_reservation(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_reservation(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reschedule_reservation(text, text, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_reservation_status(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_paid_checkout(text, text, jsonb, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock(text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_staff_login_email(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.change_own_username(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_barber_availability(text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_own_password_change(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_push_subscription(text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_push_subscription(text, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Strict Row-Level Security (RLS) Policies
-- ----------------------------------------------------------------------------

ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hostnames ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.banners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.slot_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.slot_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "push_subscriptions_owner_select" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_owner_select" ON public.push_subscriptions FOR SELECT TO authenticated USING (public.is_owner(tenant_id) OR uid = auth.uid());

DROP POLICY IF EXISTS "tenants_staff_select" ON public.tenants;
CREATE POLICY "tenants_staff_select" ON public.tenants FOR SELECT TO authenticated USING (public.is_staff(id));

DROP POLICY IF EXISTS "hostnames_public_select" ON public.hostnames;
CREATE POLICY "hostnames_public_select" ON public.hostnames FOR SELECT TO anon, authenticated USING (active = true);

DROP POLICY IF EXISTS "settings_public_select" ON public.public_settings;
CREATE POLICY "settings_public_select" ON public.public_settings FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "settings_owner_insert" ON public.public_settings;
CREATE POLICY "settings_owner_insert" ON public.public_settings FOR INSERT TO authenticated WITH CHECK (public.is_owner(tenant_id));
DROP POLICY IF EXISTS "settings_owner_update" ON public.public_settings;
CREATE POLICY "settings_owner_update" ON public.public_settings FOR UPDATE TO authenticated USING (public.is_owner(tenant_id)) WITH CHECK (public.is_owner(tenant_id));

DROP POLICY IF EXISTS "services_public_select" ON public.services;
CREATE POLICY "services_public_select" ON public.services FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "services_owner_all" ON public.services;
CREATE POLICY "services_owner_all" ON public.services FOR ALL TO authenticated USING (public.is_owner(tenant_id)) WITH CHECK (public.is_owner(tenant_id));

DROP POLICY IF EXISTS "staff_public_select" ON public.staff;
CREATE POLICY "staff_public_select" ON public.staff FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "staff_owner_all" ON public.staff;
CREATE POLICY "staff_owner_all" ON public.staff FOR ALL TO authenticated USING (public.is_owner(tenant_id)) WITH CHECK (public.is_owner(tenant_id));

DROP POLICY IF EXISTS "products_public_select" ON public.products;
CREATE POLICY "products_public_select" ON public.products FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "products_owner_all" ON public.products;
CREATE POLICY "products_owner_all" ON public.products FOR ALL TO authenticated USING (public.is_owner(tenant_id)) WITH CHECK (public.is_owner(tenant_id));

DROP POLICY IF EXISTS "banners_public_select" ON public.banners;
CREATE POLICY "banners_public_select" ON public.banners FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "banners_owner_all" ON public.banners;
CREATE POLICY "banners_owner_all" ON public.banners FOR ALL TO authenticated USING (public.is_owner(tenant_id)) WITH CHECK (public.is_owner(tenant_id));

DROP POLICY IF EXISTS "slot_availability_public_select" ON public.slot_availability;
CREATE POLICY "slot_availability_public_select" ON public.slot_availability FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "slot_locks_staff_select" ON public.slot_locks;
CREATE POLICY "slot_locks_staff_select" ON public.slot_locks FOR SELECT TO authenticated USING (public.is_staff(tenant_id));

DROP POLICY IF EXISTS "reservations_staff_select" ON public.reservations;
CREATE POLICY "reservations_staff_select" ON public.reservations FOR SELECT TO authenticated USING (public.is_staff(tenant_id));

DROP POLICY IF EXISTS "transactions_staff_select" ON public.transactions;
CREATE POLICY "transactions_staff_select" ON public.transactions FOR SELECT TO authenticated USING (public.is_staff(tenant_id));

DROP POLICY IF EXISTS "staff_accounts_select" ON public.staff_accounts;
CREATE POLICY "staff_accounts_select" ON public.staff_accounts FOR SELECT TO authenticated USING (public.is_owner(tenant_id) OR uid = auth.uid());

DROP POLICY IF EXISTS "audit_logs_owner_select" ON public.security_audit_logs;
CREATE POLICY "audit_logs_owner_select" ON public.security_audit_logs FOR SELECT TO authenticated USING (public.is_owner(tenant_id));

-- ----------------------------------------------------------------------------
-- 6. Enable Realtime Publication
-- ----------------------------------------------------------------------------

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'public_settings', 'services', 'staff', 'products', 'banners',
    'slot_availability', 'reservations', 'transactions', 'staff_accounts', 'security_audit_logs'
  ] LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 7. Initial Tenant & Salon Catalog Seed (Idempotent)
-- ----------------------------------------------------------------------------

INSERT INTO public.tenants (id, name, active)
VALUES ('hbarber', 'H BARBER', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.hostnames (hostname, tenant_id, active)
VALUES
  ('hbarber.echosoft.online', 'hbarber', true),
  ('localhost', 'hbarber', true),
  ('127.0.0.1', 'hbarber', true)
ON CONFLICT (hostname) DO NOTHING;

INSERT INTO public.public_settings (tenant_id, id, salon_name, location, whatsapp)
VALUES ('hbarber', 'main', 'H BARBER', 'Hydra, Alger • 4.7 ★', '+21320068346')
ON CONFLICT (tenant_id, id) DO NOTHING;

INSERT INTO public.services (tenant_id, id, name, name_ar, name_en, category, duration, price, comm_rate, active, sort_order)
VALUES
  ('hbarber', 'srv-40', 'Coupe Complète', 'حلاقة كاملة', 'Full Haircut', 'Coupes', 30, 1200, 50, true, 1),
  ('hbarber', 'srv-41', 'Coupe RDV', 'حلاقة بموعد', 'Appointment Haircut', 'Coupes', 30, 1700, 50, true, 2),
  ('hbarber', 'srv-50', 'Coupe Enfant', 'حلاقة أطفال', 'Kids Haircut', 'Coupes', 30, 800, 50, true, 3),
  ('hbarber', 'srv-47', 'Coupe & Masque', 'حلاقة مع ماسك', 'Haircut & Mask', 'Coupes', 30, 3000, 33.3, true, 4),
  ('hbarber', 'srv-43', 'Lissage', 'تمليس الشعر', 'Hair Straightening', 'Coupes', 60, 4000, 37.5, true, 5),
  ('hbarber', 'srv-51', 'Barbe', 'تحديد اللحية', 'Beard Trim', 'Barbe', 30, 500, 50, true, 6),
  ('hbarber', 'srv-52', 'Brushing', 'بروشينغ', 'Blow-Dry Styling', 'Lissage', 30, 500, 50, true, 7),
  ('hbarber', 'srv-44', 'Protéine 6000', 'بروتين 6000', 'Protein 6000', 'Lissage', 60, 6000, 41.7, true, 8),
  ('hbarber', 'srv-45', 'Protéine 7000', 'بروتين 7000', 'Protein 7000', 'Lissage', 60, 7000, 35.7, true, 9),
  ('hbarber', 'srv-46', 'Protéine 8000', 'بروتين 8000', 'Protein 8000', 'Lissage', 90, 8000, 37.5, true, 10),
  ('hbarber', 'srv-48', 'Soin de Visage', 'عناية بالبشرة', 'Facial Care', 'Soin du Visage', 30, 1500, 33.3, true, 11),
  ('hbarber', 'srv-49', 'Nettoyage de Peau', 'تنظيف عميق للبشرة', 'Deep Skin Cleansing', 'Soin du Visage', 30, 4000, 37.5, true, 12),
  ('hbarber', 'srv-54', 'Coloration Tiramisu', 'صبغة تيراميسو', 'Tiramisu Color', 'Colorations', 30, 500, 50, true, 13),
  ('hbarber', 'srv-55', 'Mèche Caramel', 'ميش كراميل', 'Caramel Highlights', 'Colorations', 30, 3000, 40, true, 14),
  ('hbarber', 'srv-53', 'Coloration Complète', 'صبغة كاملة', 'Full Coloration', 'Colorations', 30, 6000, 33.3, true, 15)
ON CONFLICT (tenant_id, id) DO NOTHING;

INSERT INTO public.staff (tenant_id, id, name, color, active, photo, sort_order)
VALUES
  ('hbarber', 'barber-6', 'Hicham', '#D81B82', true, '', 1),
  ('hbarber', 'barber-7', 'Djaafar', '#1D7AE2', true, '', 2),
  ('hbarber', 'barber-8', 'Moh', '#795548', true, '', 3),
  ('hbarber', 'barber-9', 'Amine', '#E63946', true, '', 4),
  ('hbarber', 'barber-10', 'Anis', '#264653', true, '', 5),
  ('hbarber', 'barber-11', 'Mahdi', '#F4A261', true, '', 6),
  ('hbarber', 'barber-12', 'Younes', '#7CB342', true, '', 7)
ON CONFLICT (tenant_id, id) DO NOTHING;

INSERT INTO public.products (tenant_id, id, name, category, price, stock)
VALUES
  ('hbarber', 'prod-48', 'CIRE BENDIDO', 'Soins', 700, 5),
  ('hbarber', 'prod-49', 'Crème BENDIDO', 'Soins', 900, 3),
  ('hbarber', 'prod-47', 'Crème REDONE', 'Soins', 1200, 0),
  ('hbarber', 'prod-46', 'Shampoing Flux Care', 'Soins', 1000, 5),
  ('hbarber', 'prod-45', 'Shampoing Kératine', 'Soins', 1500, 3),
  ('hbarber', 'prod-44', 'Gel Crème', 'Soins', 1000, 5),
  ('hbarber', 'prod-50', 'Eau Minérale', 'Boissons', 50, 12),
  ('hbarber', 'prod-51', 'IZEM', 'Boissons', 150, 8),
  ('hbarber', 'prod-52', 'IFRUIT', 'Boissons', 100, 10),
  ('hbarber', 'prod-53', 'ICE TEA', 'Boissons', 100, 8),
  ('hbarber', 'prod-55', 'WHEY BAR', 'Boissons', 250, 4),
  ('hbarber', 'prod-56', 'Crêpe', 'Boissons', 250, 0),
  ('hbarber', 'prod-54', 'Red Bull', 'Boissons', 700, 6)
ON CONFLICT (tenant_id, id) DO NOTHING;

INSERT INTO public.banners (tenant_id, id, badge, badge_ar, badge_en, title, title_ar, title_en, subtitle, subtitle_ar, subtitle_en, price, original_price, service_ids, active)
VALUES
  ('hbarber', 'ad-1', 'OFFRE EXECUTIVE', 'عرض خاص', 'EXECUTIVE PACK', 'Pack Royal Hydra', 'باقة حيدرة الملكية', 'Hydra Royal Pack', 'Coupe RDV + Barbe + Soin de Visage', 'حلاقة بموعد + لحية + عناية بالبشرة', 'Appointment Cut + Beard + Facial Care', 3200, 3700, '["srv-41","srv-51","srv-48"]'::jsonb, true),
  ('hbarber', 'ad-2', 'LISSAGE PREMIUM', 'تمليس فاخر', 'PREMIUM SMOOTH', 'Pack Protéine + Coupe', 'باقة بروتين + حلاقة', 'Protein + Haircut Pack', 'Protéine 6000 + Coupe Complète', 'بروتين 6000 + حلاقة كاملة', 'Protein 6000 + Full Haircut', 6800, 7200, '["srv-44","srv-40"]'::jsonb, true)
ON CONFLICT (tenant_id, id) DO NOTHING;
