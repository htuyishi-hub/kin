-- KINN Social video posts
-- Videos use a separate private bucket and a single optional video_path per post.
-- A post may contain up to 10 photos OR one video, never both.
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS video_path TEXT;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'post-videos',
  'post-videos',
  false,
  6291456,
  ARRAY['video/mp4', 'video/quicktime']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 6291456,
  allowed_mime_types = ARRAY['video/mp4', 'video/quicktime'];

CREATE INDEX IF NOT EXISTS idx_posts_video_path
  ON public.posts (video_path)
  WHERE video_path IS NOT NULL;
