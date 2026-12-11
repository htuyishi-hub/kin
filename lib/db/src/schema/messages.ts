import { pgTable, text, smallint, boolean, uuid, timestamp, index, uniqueIndex, integer, jsonb } from "drizzle-orm/pg-core";
import { profilesTable } from "./profiles";
import { matchesTable } from "./matching";
import { promptDefinitionsTable } from "./prompts";

export const messagesTable = pgTable("messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  matchId: uuid("match_id").notNull().references(() => matchesTable.id, { onDelete: "cascade" }),
  senderId: uuid("sender_id").notNull().references(() => profilesTable.id, { onDelete: "cascade" }),
  // Stable client-generated key reused across retries to prevent duplicate messages.
  clientMessageId: text("client_message_id"),
  content: text("content").notNull(),
  phase: smallint("phase").default(1).notNull(),
  promptKey: text("prompt_key").references(() => promptDefinitionsTable.key),
  isSystem: boolean("is_system").default(false).notNull(),
  mediaType: text("media_type").default("text").notNull(), // text | voice | gift | game_prompt
  mediaUrl: text("media_url"),
  reactions: jsonb("reactions").$type<Record<string, string[]>>().default({}).notNull(),
  gameData: jsonb("game_data").$type<{ question: string; answers: Record<string, string> } | null>(),
  readAt: timestamp("read_at", { withTimezone: true }),
  replyToId: uuid("reply_to_id"),
  editedAt: timestamp("edited_at", { withTimezone: true }),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
}, (table) => [
  index("messages_match_id_idx").on(table.matchId),
  index("messages_match_created_idx").on(table.matchId, table.createdAt),
  index("messages_reply_to_id_idx").on(table.replyToId),
  uniqueIndex("messages_sender_match_client_id_uidx").on(table.senderId, table.matchId, table.clientMessageId),
]);

export const chatGiftsTable = pgTable("chat_gifts", {
  id: uuid("id").primaryKey().defaultRandom(),
  matchId: uuid("match_id").notNull().references(() => matchesTable.id, { onDelete: "cascade" }),
  senderId: uuid("sender_id").notNull().references(() => profilesTable.id, { onDelete: "cascade" }),
  recipientId: uuid("recipient_id").notNull().references(() => profilesTable.id, { onDelete: "cascade" }),
  giftType: text("gift_type").notNull(), // rose | champagne | crown
  amountRwf: integer("amount_rwf").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
}, (table) => [
  index("chat_gifts_match_id_idx").on(table.matchId),
]);

export const messageEditsTable = pgTable("message_edits", {
  id: uuid("id").primaryKey().defaultRandom(),
  messageId: uuid("message_id").notNull().references(() => messagesTable.id, { onDelete: "cascade" }),
  previousContent: text("previous_content").notNull(),
  editedAt: timestamp("edited_at", { withTimezone: true }).defaultNow(),
}, (table) => [
  index("message_edits_message_id_idx").on(table.messageId),
]);

export const exitSurveysTable = pgTable("exit_surveys", {
  id: uuid("id").primaryKey().defaultRandom(),
  matchId: uuid("match_id").notNull().references(() => matchesTable.id, { onDelete: "cascade" }),
  respondentId: uuid("respondent_id").notNull().references(() => profilesTable.id, { onDelete: "cascade" }),
  metInPerson: boolean("met_in_person"),
  wasRespectful: boolean("was_respectful"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).defaultNow(),
});

export type Message = typeof messagesTable.$inferSelect;
export type InsertMessage = typeof messagesTable.$inferInsert;
export type ChatGift = typeof chatGiftsTable.$inferSelect;
export type MessageEdit = typeof messageEditsTable.$inferSelect;
export type InsertMessageEdit = typeof messageEditsTable.$inferInsert;
export type ExitSurvey = typeof exitSurveysTable.$inferSelect;
