import { Router } from "express";
import { count, gte } from "drizzle-orm";
import { db, downloadEventsTable } from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
const router = Router();
const adminIds = new Set((process.env.ADMIN_USER_IDS ?? "").split(",").map((id) => id.trim()).filter(Boolean));
router.post("/download-events", async (_req, res) => { try { await db.insert(downloadEventsTable).values({}); res.status(202).json({ accepted: true }); } catch { res.status(503).json({ error: "download_event_unavailable" }); } });
router.get("/admin/analytics/downloads", requireAuth, async (req, res) => {
 if (!adminIds.has((req as AuthedRequest).userId)) { res.status(403).json({ error: "forbidden" }); return; }
 const now = new Date(), today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
 const weekStart = new Date(today); weekStart.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7));
 const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
 try { const [d,w,m] = await Promise.all([
  db.select({ total: count() }).from(downloadEventsTable).where(gte(downloadEventsTable.createdAt, today)),
  db.select({ total: count() }).from(downloadEventsTable).where(gte(downloadEventsTable.createdAt, weekStart)),
  db.select({ total: count() }).from(downloadEventsTable).where(gte(downloadEventsTable.createdAt, monthStart)),
 ]); res.json({ today: d[0]?.total ?? 0, thisWeek: w[0]?.total ?? 0, thisMonth: m[0]?.total ?? 0, updatedAt: new Date().toISOString() }); }
 catch { res.status(503).json({ error: "download_analytics_unavailable" }); }
});
export default router;
