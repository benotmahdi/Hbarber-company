-- Migration 004: Update H BARBER shop phone/WhatsApp number (020068346 -> +21320068346)
-- and add 9-digit Algerian landline support (02/03/04) in normalize_phone & is_valid_phone.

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

ALTER TABLE public.public_settings
  ALTER COLUMN whatsapp SET DEFAULT '+21320068346';

UPDATE public.public_settings
SET whatsapp = '+21320068346',
    updated_at = (extract(epoch FROM now()) * 1000)::bigint
WHERE tenant_id = 'hbarber' AND id = 'main';
