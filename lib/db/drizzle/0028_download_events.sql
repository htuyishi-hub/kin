CREATE TABLE IF NOT EXISTS public.download_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_download_events_created_at ON public.download_events (created_at DESC);
ALTER TABLE public.download_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.download_events FROM PUBLIC, anon, authenticated;
