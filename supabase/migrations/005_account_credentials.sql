-- Migration 005: Self-service Admin/Staff username & password audit RPCs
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

REVOKE ALL ON FUNCTION public.change_own_username(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.log_own_password_change(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.change_own_username(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_own_password_change(text) TO authenticated;
