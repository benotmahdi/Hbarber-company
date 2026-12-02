-- Migration 003: Username-based Staff Authentication for /admin
ALTER TABLE public.staff_accounts ADD COLUMN IF NOT EXISTS username text;

UPDATE public.staff_accounts
SET username = lower(regexp_replace(split_part(email, '@', 1), '[^a-zA-Z0-9._-]', '', 'g'))
WHERE coalesce(username, '') = '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_accounts_username
  ON public.staff_accounts (tenant_id, lower(username));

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

REVOKE ALL ON FUNCTION public.resolve_staff_login_email(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_staff_login_email(text, text) TO anon, authenticated;
