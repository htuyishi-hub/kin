-- Supabase Auth's user-created trigger must not auto-verify accounts by
-- University of Rwanda email. Identity status is set only by selfie review.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_invite_code text;
BEGIN
  v_invite_code := 'KIN-' || UPPER(SUBSTRING(MD5(RANDOM()::text || clock_timestamp()::text) FROM 1 FOR 6));

  INSERT INTO public.profiles (
    id, phone_number, email, invite_code, institution,
    institution_verified, is_verified, verification_method,
    account_status, profile_active, created_at, last_active
  )
  VALUES (
    NEW.id, NEW.phone, NEW.email, v_invite_code, NULL,
    false, false, NULL, 'active', true, NOW(), NOW()
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$function$;

-- Trigger functions still run when their triggers fire. They should not be
-- callable as public RPC functions, and their search paths must be fixed.
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DO $secure_trigger_functions$
BEGIN
  IF to_regprocedure('public.protect_privileged_profile_columns()') IS NOT NULL THEN
    EXECUTE 'ALTER FUNCTION public.protect_privileged_profile_columns() SET search_path = public, auth, pg_temp';
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.protect_privileged_profile_columns() FROM PUBLIC, anon, authenticated';
  END IF;
  IF to_regprocedure('public.trg_cascade_report_confirmation()') IS NOT NULL THEN
    EXECUTE 'ALTER FUNCTION public.trg_cascade_report_confirmation() SET search_path = public, pg_temp';
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.trg_cascade_report_confirmation() FROM PUBLIC, anon, authenticated';
  END IF;
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    EXECUTE 'ALTER FUNCTION public.rls_auto_enable() SET search_path = pg_catalog';
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated';
  END IF;
END;
$secure_trigger_functions$;
