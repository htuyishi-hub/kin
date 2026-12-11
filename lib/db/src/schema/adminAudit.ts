import { pgTable, text, timestamp, uuid, jsonb } from "drizzle-orm/pg-core";

export const adminAuditTable = pgTable("admin_audit_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  actorId: uuid("actor_id").notNull(),
  subjectUserId: uuid("subject_user_id"),
  action: text("action").notNull(),
  reason: text("reason").notNull(),
  details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
