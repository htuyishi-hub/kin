ALTER TABLE "call_sessions"
  ADD COLUMN IF NOT EXISTS "connected_at" timestamp with time zone;

ALTER TABLE "call_sessions"
  ADD COLUMN IF NOT EXISTS "disconnected_at" timestamp with time zone;

-- Preserve already-running calls created before the connected-time lifecycle.
UPDATE "call_sessions"
SET "connected_at" = "started_at"
WHERE "status" = 'active' AND "connected_at" IS NULL;

ALTER TABLE "call_sessions"
  ALTER COLUMN "status" SET DEFAULT 'ringing';

DROP INDEX IF EXISTS "idx_call_sessions_one_active_match";
CREATE UNIQUE INDEX "idx_call_sessions_one_active_match"
  ON "call_sessions" ("match_id")
  WHERE "status" IN ('active', 'ringing');
