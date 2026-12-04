ALTER TABLE "dating_groups"
  ADD COLUMN IF NOT EXISTS "group_type" text NOT NULL DEFAULT 'pair',
  ADD COLUMN IF NOT EXISTS "activity" text,
  ADD COLUMN IF NOT EXISTS "activity_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "activity_location" text;

ALTER TABLE "dating_groups"
  ADD CONSTRAINT "dating_groups_group_type_check"
  CHECK ("group_type" IN ('pair', 'hangout'));

ALTER TABLE "dating_groups"
  ADD CONSTRAINT "dating_groups_hangout_details_check"
  CHECK ("group_type" <> 'hangout' OR ("activity" IS NOT NULL AND "activity_at" IS NOT NULL));
