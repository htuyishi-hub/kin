import { sql } from "drizzle-orm";
import { pgTable, uuid, text, timestamp, unique, index, check } from "drizzle-orm/pg-core";
import { profilesTable } from "./profiles";
import { matchesTable } from "./matching";

export const datingGroupsTable = pgTable("dating_groups", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  groupType: text("group_type").notNull().default("pair"),
  activity: text("activity"),
  activityAt: timestamp("activity_at", { withTimezone: true }),
  activityLocation: text("activity_location"),
  description: text("description").notNull().default(""),
  city: text("city").notNull(),
  vibe: text("vibe").notNull().default("friends-first"),
  status: text("status").notNull().default("active"),
  createdBy: uuid("created_by").notNull().references(() => profilesTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("idx_dating_groups_city_status").on(table.city, table.status),
]);

export const datingGroupMembersTable = pgTable("dating_group_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  groupId: uuid("group_id").notNull().references(() => datingGroupsTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => profilesTable.id, { onDelete: "cascade" }),
  role: text("role").notNull().default("member"),
  status: text("status").notNull().default("active"),
  joinedAt: timestamp("joined_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique("unique_dating_group_member").on(table.groupId, table.userId),
  index("idx_dating_group_members_user").on(table.userId, table.status),
]);

export const datingGroupInvitesTable = pgTable("dating_group_invites", {
  id: uuid("id").primaryKey().defaultRandom(),
  groupId: uuid("group_id").notNull().references(() => datingGroupsTable.id, { onDelete: "cascade" }),
  inviteCode: uuid("invite_code").defaultRandom().notNull(),
  invitedBy: uuid("invited_by").notNull().references(() => profilesTable.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique("unique_dating_group_invite_code").on(table.inviteCode),
  index("idx_dating_group_invites_group").on(table.groupId, table.expiresAt),
]);

export const datingGroupLikesTable = pgTable("dating_group_likes", {
  id: uuid("id").primaryKey().defaultRandom(),
  fromGroupId: uuid("from_group_id").notNull().references(() => datingGroupsTable.id, { onDelete: "cascade" }),
  toGroupId: uuid("to_group_id").notNull().references(() => datingGroupsTable.id, { onDelete: "cascade" }),
  createdBy: uuid("created_by").notNull().references(() => profilesTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique("unique_dating_group_like_pair").on(table.fromGroupId, table.toGroupId),
]);

export const datingGroupMatchesTable = pgTable("dating_group_matches", {
  id: uuid("id").primaryKey().defaultRandom(),
  groupA: uuid("group_a").notNull().references(() => datingGroupsTable.id, { onDelete: "cascade" }),
  groupB: uuid("group_b").notNull().references(() => datingGroupsTable.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique("unique_dating_group_match_pair").on(table.groupA, table.groupB),
]);

export const datingGroupMessagesTable = pgTable("dating_group_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  groupMatchId: uuid("group_match_id").notNull().references(() => datingGroupMatchesTable.id, { onDelete: "cascade" }),
  senderId: uuid("sender_id").notNull().references(() => profilesTable.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("idx_dating_group_messages_match").on(table.groupMatchId, table.createdAt),
]);

export const groupDirectChatRequestsTable = pgTable("group_direct_chat_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  groupMatchId: uuid("group_match_id").notNull().references(() => datingGroupMatchesTable.id, { onDelete: "cascade" }),
  requesterId: uuid("requester_id").notNull().references(() => profilesTable.id, { onDelete: "cascade" }),
  recipientId: uuid("recipient_id").notNull().references(() => profilesTable.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("pending"),
  matchId: uuid("match_id").references(() => matchesTable.id, { onDelete: "set null" }),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique("unique_group_direct_chat_request").on(table.groupMatchId, table.requesterId, table.recipientId),
  index("idx_group_direct_chat_requests_recipient").on(table.recipientId, table.status),
  index("idx_group_direct_chat_requests_match").on(table.groupMatchId, table.createdAt),
  check("group_direct_chat_request_not_self", sql`${table.requesterId} <> ${table.recipientId}`),
  check("group_direct_chat_request_status_check", sql`${table.status} in ('pending', 'accepted', 'declined')`),
]);
