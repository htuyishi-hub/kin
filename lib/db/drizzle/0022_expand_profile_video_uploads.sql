-- Raise the profile video limit to a practical size for short mobile clips.
ALTER TABLE public.profile_videos
  DROP CONSTRAINT IF EXISTS profile_videos_file_size_check;

ALTER TABLE public.profile_videos
  ADD CONSTRAINT profile_videos_file_size_check
  CHECK (file_size_bytes > 0 AND file_size_bytes <= 26214400);

UPDATE storage.buckets
SET public = false,
    file_size_limit = 26214400,
    allowed_mime_types = ARRAY['video/mp4', 'video/quicktime', 'video/webm']
WHERE id = 'profile-videos';
