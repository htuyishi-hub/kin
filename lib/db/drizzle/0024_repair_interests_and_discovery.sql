-- Repair the live interests schema to match the Drizzle model and API.
-- All additions are nullable/defaulted and preserve existing interest rows.
ALTER TABLE public.interests
  ADD COLUMN IF NOT EXISTS reaction_type text,
  ADD COLUMN IF NOT EXISTS is_golden_bid boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS introduction text,
  ADD COLUMN IF NOT EXISTS seen_at timestamptz;

CREATE INDEX IF NOT EXISTS interests_to_user_created_at_idx
  ON public.interests (to_user, created_at DESC);
CREATE INDEX IF NOT EXISTS interests_from_user_created_at_idx
  ON public.interests (from_user, created_at DESC);
