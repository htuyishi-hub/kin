import { Router } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";

const router = Router();
const SUPER_ADMIN_USER_ID = process.env.SUPER_ADMIN_USER_ID ?? "cec4c60c-9899-4605-929a-7ed95db21ee0";

function isSuperAdmin(userId: string): boolean {
  return userId === SUPER_ADMIN_USER_ID;
}

router.get("/admin/system/overview", requireAuth, async (req, res) => {
  if (!isSuperAdmin((req as AuthedRequest).userId)) {
    res.status(403).json({ error: "super_admin_only" });
    return;
  }

  const checkedAt = new Date().toISOString();
  const databaseStarted = Date.now();
  let database: { status: "healthy" | "unavailable"; sizeBytes: number | null; latencyMs: number | null } = {
    status: "unavailable", sizeBytes: null, latencyMs: null,
  };
  let onlineUsers = 0;
  let totalUsers = 0;

  try {
    const result = await db.execute(sql`
      SELECT
        pg_database_size(current_database())::bigint AS database_bytes,
        (SELECT count(*)::int FROM profiles) AS total_users,
        (SELECT count(*)::int FROM profiles
          WHERE last_active >= now() - interval '2 minutes'
            AND account_status = 'active') AS online_users
    `);
    const row = result.rows[0] as { database_bytes: string | number; total_users: number; online_users: number };
    database = {
      status: "healthy",
      sizeBytes: Number(row.database_bytes),
      latencyMs: Date.now() - databaseStarted,
    };
    totalUsers = Number(row.total_users);
    onlineUsers = Number(row.online_users);
  } catch {
    database = { status: "unavailable", sizeBytes: null, latencyMs: Date.now() - databaseStarted };
  }

  let storage: {
    status: "healthy" | "unavailable";
    sizeBytes: number | null;
    objectCount: number | null;
    buckets: Array<{ name: string; sizeBytes: number; objectCount: number }>;
  } = { status: "unavailable", sizeBytes: null, objectCount: null, buckets: [] };

  try {
    const result = await db.execute(sql`
      SELECT bucket_id AS name,
        COALESCE(SUM(CASE WHEN (metadata->>'size') ~ '^[0-9]+$'
          THEN (metadata->>'size')::bigint ELSE 0 END), 0)::bigint AS size_bytes,
        count(*)::int AS object_count
      FROM storage.objects
      GROUP BY bucket_id
      ORDER BY size_bytes DESC
    `);
    const buckets = result.rows as Array<{ name: string; size_bytes: string | number; object_count: number }>;
    storage = {
      status: "healthy",
      sizeBytes: buckets.reduce((sum, bucket) => sum + Number(bucket.size_bytes), 0),
      objectCount: buckets.reduce((sum, bucket) => sum + Number(bucket.object_count), 0),
      buckets: buckets.map(bucket => ({
        name: bucket.name,
        sizeBytes: Number(bucket.size_bytes),
        objectCount: Number(bucket.object_count),
      })),
    };
  } catch {
    storage = { status: "unavailable", sizeBytes: null, objectCount: null, buckets: [] };
  }

  const memory = process.memoryUsage();
  const snapshot = {
    status: database.status === "healthy" && storage.status === "healthy" ? "healthy" : "degraded",
    checkedAt,
    onlineUsers,
    totalUsers,
    database,
    storage,
    server: {
      status: "healthy",
      uptimeSeconds: Math.floor(process.uptime()),
      memoryRssBytes: memory.rss,
      memoryHeapUsedBytes: memory.heapUsed,
      memoryHeapTotalBytes: memory.heapTotal,
      nodeVersion: process.version,
    },
  };
  res.setHeader("Cache-Control", "no-store");
  res.json(snapshot);
});

export default router;
