ALTER TABLE "call_sessions" ADD COLUMN IF NOT EXISTS "paid_seconds_owner_id" uuid REFERENCES "profiles"("id") ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "idx_call_sessions_one_active_match" ON "call_sessions" ("match_id") WHERE "status" = 'active';
