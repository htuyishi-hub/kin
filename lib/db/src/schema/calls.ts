import { sql } from "drizzle-orm";
import { pgTable, uuid, text, integer, timestamp, unique, index, uniqueIndex } from "drizzle-orm/pg-core";
import { profilesTable } from "./profiles";
import { matchesTable } from "./matching";

export const callSessionsTable = pgTable("call_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  matchId: uuid("match_id").notNull().references(() => matchesTable.id, { onDelete: "cascade" }),
  initiatedBy: uuid("initiated_by").notNull().references(() => profilesTable.id, { onDelete: "cascade" }),
  roomName: text("room_name").notNull(),
  callType: text("call_type").notNull().default("video"),
  status: text("status").notNull().default("ringing"),
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  connectedAt: timestamp("connected_at", { withTimezone: true }),
  disconnectedAt: timestamp("disconnected_at", { withTimezone: true }),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  durationSeconds: integer("duration_seconds").notNull().default(0),
  freeSecondsGranted: integer("free_seconds_granted").notNull().default(0),
  paidSecondsGranted: integer("paid_seconds_granted").notNull().default(0),
  paidSecondsOwnerId: uuid("paid_seconds_owner_id").references(() => profilesTable.id, { onDelete: "set null" }),
}, (table) => [
  index("idx_call_sessions_match").on(table.matchId, table.startedAt),
  index("idx_call_sessions_active").on(table.matchId, table.status),
  uniqueIndex("idx_call_sessions_one_active_match").on(table.matchId).where(sql`${table.status} IN ('active', 'ringing')`),
]);

export const callEntitlementsTable = pgTable("call_entitlements", {
  id: uuid("id").primaryKey().defaultRandom(),
  matchId: uuid("match_id").notNull().references(() => matchesTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => profilesTable.id, { onDelete: "cascade" }),
  secondsRemaining: integer("seconds_remaining").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique("unique_call_entitlement_match_user").on(table.matchId, table.userId),
]);

export type CallSession = typeof callSessionsTable.$inferSelect;
export type CallEntitlement = typeof callEntitlementsTable.$inferSelect;
