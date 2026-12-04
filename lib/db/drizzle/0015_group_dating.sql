CREATE TABLE IF NOT EXISTS "dating_groups" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "city" text NOT NULL,
  "vibe" text NOT NULL DEFAULT 'friends-first',
  "status" text NOT NULL DEFAULT 'active',
  "created_by" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "idx_dating_groups_city_status" ON "dating_groups" ("city", "status");

CREATE TABLE IF NOT EXISTS "dating_group_members" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "group_id" uuid NOT NULL REFERENCES "dating_groups"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "role" text NOT NULL DEFAULT 'member',
  "status" text NOT NULL DEFAULT 'active',
  "joined_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "unique_dating_group_member" UNIQUE ("group_id", "user_id")
);
CREATE INDEX IF NOT EXISTS "idx_dating_group_members_user" ON "dating_group_members" ("user_id", "status");

CREATE TABLE IF NOT EXISTS "dating_group_invites" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "group_id" uuid NOT NULL REFERENCES "dating_groups"("id") ON DELETE CASCADE,
  "invite_code" uuid NOT NULL DEFAULT gen_random_uuid(),
  "invited_by" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "expires_at" timestamptz NOT NULL,
  "accepted_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "unique_dating_group_invite_code" UNIQUE ("invite_code")
);
CREATE INDEX IF NOT EXISTS "idx_dating_group_invites_group" ON "dating_group_invites" ("group_id", "expires_at");

CREATE TABLE IF NOT EXISTS "dating_group_likes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "from_group_id" uuid NOT NULL REFERENCES "dating_groups"("id") ON DELETE CASCADE,
  "to_group_id" uuid NOT NULL REFERENCES "dating_groups"("id") ON DELETE CASCADE,
  "created_by" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "unique_dating_group_like_pair" UNIQUE ("from_group_id", "to_group_id"),
  CONSTRAINT "dating_group_like_not_self" CHECK ("from_group_id" <> "to_group_id")
);

CREATE TABLE IF NOT EXISTS "dating_group_matches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "group_a" uuid NOT NULL REFERENCES "dating_groups"("id") ON DELETE CASCADE,
  "group_b" uuid NOT NULL REFERENCES "dating_groups"("id") ON DELETE CASCADE,
  "status" text NOT NULL DEFAULT 'active',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "unique_dating_group_match_pair" UNIQUE ("group_a", "group_b"),
  CONSTRAINT "dating_group_match_not_self" CHECK ("group_a" <> "group_b")
);

CREATE TABLE IF NOT EXISTS "dating_group_messages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "group_match_id" uuid NOT NULL REFERENCES "dating_group_matches"("id") ON DELETE CASCADE,
  "sender_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "text" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "idx_dating_group_messages_match" ON "dating_group_messages" ("group_match_id", "created_at");
