CREATE TABLE IF NOT EXISTS "group_direct_chat_requests" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "group_match_id" uuid NOT NULL REFERENCES "dating_group_matches"("id") ON DELETE CASCADE,
  "requester_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "recipient_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "status" text NOT NULL DEFAULT 'pending',
  "match_id" uuid REFERENCES "matches"("id") ON DELETE SET NULL,
  "responded_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "unique_group_direct_chat_request" UNIQUE ("group_match_id", "requester_id", "recipient_id"),
  CONSTRAINT "group_direct_chat_request_not_self" CHECK ("requester_id" <> "recipient_id"),
  CONSTRAINT "group_direct_chat_request_status_check" CHECK ("status" IN ('pending', 'accepted', 'declined'))
);
CREATE INDEX IF NOT EXISTS "idx_group_direct_chat_requests_recipient"
  ON "group_direct_chat_requests" ("recipient_id", "status");
CREATE INDEX IF NOT EXISTS "idx_group_direct_chat_requests_match"
  ON "group_direct_chat_requests" ("group_match_id", "created_at");