-- Device-scoped public keys and recipient-specific wrapped match keys.
-- Private device secrets and conversation keys never leave the clients.
CREATE TABLE IF NOT EXISTS public.chat_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  device_id text NOT NULL,
  public_key text NOT NULL,
  key_algorithm text NOT NULL CHECK (key_algorithm = 'X25519'),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (user_id, device_id)
);

CREATE INDEX IF NOT EXISTS chat_devices_user_active_idx
  ON public.chat_devices(user_id, created_at)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.match_key_envelopes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  recipient_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_device_id text NOT NULL,
  key_version integer NOT NULL CHECK (key_version > 0),
  wrapped_key text NOT NULL,
  wrapping_algorithm text NOT NULL CHECK (wrapping_algorithm = 'X25519-HKDF-SHA256-A256GCM'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, recipient_user_id, recipient_device_id, key_version)
);

CREATE INDEX IF NOT EXISTS match_key_envelopes_recipient_idx
  ON public.match_key_envelopes(match_id, recipient_user_id, key_version DESC);

ALTER TABLE public.chat_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_key_envelopes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.chat_devices FROM anon, authenticated;
REVOKE ALL ON TABLE public.match_key_envelopes FROM anon, authenticated;
