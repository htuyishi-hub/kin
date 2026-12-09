-- Phase 1 security hardening: bind approval identity to the authenticated caller.
-- The caller-supplied approver ID is retained for API compatibility, but is no
-- longer trusted as proof of identity.
CREATE OR REPLACE FUNCTION public.approve_waitlisted_user(
  p_approver_id UUID,
  p_candidate_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_approver RECORD;
  v_candidate RECORD;
  v_weight INT;
  v_new_approval_score INT;
  v_approver_count INT;
  v_is_active BOOLEAN := false;
  v_recent_approvals INT;
  v_last_approval_time TIMESTAMPTZ;
  v_min_distinct_approvers CONSTANT INT := 2;
  v_approval_score_threshold CONSTANT INT := 5;
  v_authenticated_approver UUID;
  v_new_vouch_id UUID;
BEGIN
  v_authenticated_approver := auth.uid();

  IF v_authenticated_approver IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_approver_id IS DISTINCT FROM v_authenticated_approver THEN
    RAISE EXCEPTION 'Approver identity must match the authenticated user';
  END IF;

  IF p_approver_id = p_candidate_id THEN
    RAISE EXCEPTION 'Cannot approve yourself';
  END IF;

  SELECT * INTO v_approver FROM public.profiles WHERE id = v_authenticated_approver;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Approver profile not found';
  END IF;

  IF v_approver.profile_active = false
     OR (v_approver.account_status IS NOT NULL AND v_approver.account_status != 'active')
     OR v_approver.is_verified = false THEN
    RAISE EXCEPTION 'Approver must be an active, verified member';
  END IF;

  IF COALESCE(v_approver.trust_score, 1) < 10 THEN
    RAISE EXCEPTION 'Minimum Trust Score of 10 required to participate in community approvals';
  END IF;

  SELECT COUNT(*), MAX(confirmed_at)
  INTO v_recent_approvals, v_last_approval_time
  FROM public.vouches
  WHERE voucher = v_authenticated_approver
    AND confirmed_at > now() - interval '24 hours';

  IF v_recent_approvals >= 5 THEN
    RAISE EXCEPTION 'Daily approval limit reached';
  END IF;

  IF v_last_approval_time IS NOT NULL
     AND v_last_approval_time > now() - interval '10 seconds' THEN
    RAISE EXCEPTION 'Approval velocity too high';
  END IF;

  SELECT * INTO v_candidate FROM public.profiles WHERE id = p_candidate_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Candidate profile not found';
  END IF;

  IF v_candidate.account_status = 'active' THEN
    RETURN jsonb_build_object(
      'success', true,
      'message', 'Candidate is already active',
      'activated', true
    );
  END IF;

  v_weight := CASE
    WHEN v_approver.trust_score >= 80 THEN 3
    WHEN v_approver.trust_score >= 40 THEN 2
    ELSE 1
  END;

  INSERT INTO public.vouches (vouched_user, voucher, status, confirmed_at)
  VALUES (p_candidate_id, v_authenticated_approver, 'confirmed', now())
  ON CONFLICT (vouched_user, voucher) DO NOTHING
  RETURNING id INTO v_new_vouch_id;

  IF v_new_vouch_id IS NULL THEN
    RAISE EXCEPTION 'This approver has already approved this candidate';
  END IF;

  UPDATE public.profiles
  SET
    approval_score = COALESCE(approval_score, 0) + v_weight,
    vouch_count = COALESCE(vouch_count, 0) + 1
  WHERE id = p_candidate_id
  RETURNING approval_score INTO v_new_approval_score;

  SELECT COUNT(DISTINCT voucher) INTO v_approver_count
  FROM public.vouches
  WHERE vouched_user = p_candidate_id AND status = 'confirmed';

  IF v_approver_count >= v_min_distinct_approvers
     AND v_new_approval_score >= v_approval_score_threshold THEN
    UPDATE public.profiles
    SET account_status = 'active', is_verified = true, profile_active = true
    WHERE id = p_candidate_id;
    v_is_active := true;
  END IF;

  INSERT INTO public.trust_events (user_id, event_type, delta, source_id, created_at)
  VALUES (v_authenticated_approver, 'approved_candidate', 2, p_candidate_id, now());

  RETURN jsonb_build_object(
    'success', true,
    'approver_id', v_authenticated_approver,
    'candidate_id', p_candidate_id,
    'weight_added', v_weight,
    'new_approval_score', v_new_approval_score,
    'approver_count', v_approver_count,
    'min_approvers_needed', v_min_distinct_approvers,
    'activated', v_is_active
  );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_waitlisted_user(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.approve_waitlisted_user(UUID, UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.approve_waitlisted_user(UUID, UUID) TO authenticated;
