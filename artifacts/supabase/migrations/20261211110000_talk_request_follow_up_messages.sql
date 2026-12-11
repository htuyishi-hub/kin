-- Allow a member to attach a short personal note to a renewed talk request.
ALTER TABLE public.talk_requests
  ADD COLUMN IF NOT EXISTS message text;

COMMENT ON COLUMN public.talk_requests.message IS
  'Optional short text accompanying a follow-up request from someone the sender has liked.';
