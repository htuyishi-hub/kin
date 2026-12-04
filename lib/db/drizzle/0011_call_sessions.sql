CREATE TABLE "call_sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "match_id" uuid NOT NULL REFERENCES "matches"("id") ON DELETE CASCADE,
  "initiated_by" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "room_name" text NOT NULL,
  "status" text NOT NULL DEFAULT 'active',
  "started_at" timestamp with time zone NOT NULL DEFAULT now(),
  "ended_at" timestamp with time zone,
  "duration_seconds" integer NOT NULL DEFAULT 0,
  "free_seconds_granted" integer NOT NULL DEFAULT 0,
  "paid_seconds_granted" integer NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX "idx_call_sessions_match" ON "call_sessions" ("match_id", "started_at");
--> statement-breakpoint
CREATE INDEX "idx_call_sessions_active" ON "call_sessions" ("match_id", "status");
--> statement-breakpoint
CREATE TABLE "call_entitlements" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "match_id" uuid NOT NULL REFERENCES "matches"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "seconds_remaining" integer NOT NULL DEFAULT 0,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "unique_call_entitlement_match_user" UNIQUE ("match_id", "user_id")
);
