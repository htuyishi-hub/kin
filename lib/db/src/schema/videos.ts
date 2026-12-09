import { pgTable, text, smallint, uuid, timestamp, integer, varchar, index } from "drizzle-orm/pg-core";
import { profilesTable } from "./profiles";

export const profileVideosTable = pgTable("profile_videos", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => profilesTable.id, { onDelete: "cascade" }),
  storagePath: text("storage_path").notNull().unique(),
  mimeType: text("mime_type").notNull(),
  fileSizeBytes: integer("file_size_bytes").notNull(),
  caption: varchar("caption", { length: 140 }),
  sortOrder: smallint("sort_order").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("profile_videos_user_sort_idx").on(table.userId, table.sortOrder, table.createdAt),
]);

export type ProfileVideo = typeof profileVideosTable.$inferSelect;
export type InsertProfileVideo = typeof profileVideosTable.$inferInsert;
