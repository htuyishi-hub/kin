import { eq } from "drizzle-orm";
import { db, profilesTable } from "@workspace/db";

const ACTIVITY_WRITE_INTERVAL_MS = 30_000;
const lastWriteByUser = new Map<string, number>();

export async function touchUserActivity(userId: string): Promise<void> {
  const now = Date.now();
  const previous = lastWriteByUser.get(userId) ?? 0;
  if (now - previous < ACTIVITY_WRITE_INTERVAL_MS) return;
  lastWriteByUser.set(userId, now);\n  if (lastWriteByUser.size > 10_000) {\n    for (const [id, writtenAt] of lastWriteByUser) {\n      if (now - writtenAt > 5 * 60_000) lastWriteByUser.delete(id);\n    }\n  }
  try {
    await db.update(profilesTable)
      .set({ lastActive: new Date(now) })
      .where(eq(profilesTable.id, userId));
  } catch {
    // Activity telemetry must never interrupt a member request or socket.
    if (lastWriteByUser.get(userId) === now) lastWriteByUser.delete(userId);
  }
}
