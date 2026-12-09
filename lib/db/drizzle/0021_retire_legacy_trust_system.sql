-- Retire the former vouch / trust-score / waitlist-approval automation.
-- Historical vouches and trust_events are deliberately retained for audit/history.
-- KINN access is now based on active account status and safety controls, not trust scores.

DROP TRIGGER IF EXISTS trg_interest_trust_score ON public.interests;
DROP TRIGGER IF EXISTS trg_penalize_voucher_on_bad_actor ON public.profiles;

DROP FUNCTION IF EXISTS public.trg_increment_trust_on_interest();
DROP FUNCTION IF EXISTS public.penalize_voucher_on_bad_actor();
DROP FUNCTION IF EXISTS public.increment_trust_score(uuid, integer);
DROP FUNCTION IF EXISTS public.execute_vouch(uuid, uuid);
DROP FUNCTION IF EXISTS public.approve_waitlisted_user(uuid, uuid);
