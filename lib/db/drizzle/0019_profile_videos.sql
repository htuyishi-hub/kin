CREATE TABLE IF NOT EXISTS "profile_videos" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "storage_path" text NOT NULL UNIQUE,
  "mime_type" text NOT NULL,
  "file_size_bytes" integer NOT NULL,
  "caption" varchar(140),
  "sort_order" smallint DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "profile_videos_file_size_check" CHECK ("file_size_bytes" > 0 AND "file_size_bytes" <= 52428800)
);
CREATE INDEX IF NOT EXISTS "profile_videos_user_sort_idx" ON "profile_videos" ("user_id", "sort_order", "created_at");

ALTER TABLE "profile_videos" ENABLE ROW LEVEL SECURITY;
