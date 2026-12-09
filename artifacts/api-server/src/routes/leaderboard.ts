import { Router } from "express";
import { and, asc, desc, eq, gt, gte, inArray, ne, sql } from "drizzle-orm";
import {
  db,
  profilesTable,
  profilePhotosTable,
  popularityVotesTable,
  photoCommentsTable,
} from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { containsExternalLink } from "../lib/contentPolicy.js";
import { getStorageAdmin } from "../lib/storage.js";

const router = Router();

// GET /leaderboard — Most Wanted Trending Leaderboard
router.get("/leaderboard", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const zone = String(req.query["zone"] ?? "All");
  const now = new Date();

  const conditions = [
    ne(profilesTable.id, userId),
    eq(profilesTable.profileActive, true),
    eq(profilesTable.onboardingComplete, true),
    eq(profilesTable.selfieStatus, "verified"),
    eq(profilesTable.isIncognito, false),
  ];

  if (zone && zone !== "All") {
    conditions.push(eq(profilesTable.campusZone, zone));
  }

  const allProfiles = await db
    .select({
      id: profilesTable.id,
      fullName: profilesTable.fullName,
      campusName: profilesTable.campusName,
      campusZone: profilesTable.campusZone,
      city: profilesTable.city,
      popularityScore: profilesTable.popularityScore,
      spotlightUntil: profilesTable.spotlightUntil,
      selfieStatus: profilesTable.selfieStatus,
    })
    .from(profilesTable)
    .where(and(...conditions))
    .orderBy(desc(profilesTable.popularityScore))
    .limit(50);

  const ids = allProfiles.map((p) => p.id);
  const photos = ids.length
    ? await db
        .select({
          userId: profilePhotosTable.userId,
          publicUrl: profilePhotosTable.publicUrl,
          storagePath: profilePhotosTable.storagePath,
        })
        .from(profilePhotosTable)
        .where(and(eq(profilePhotosTable.isPrimary, true), inArray(profilePhotosTable.userId, ids)))
        .orderBy(asc(profilePhotosTable.sortOrder))
    : [];

  const photoMap = new Map<string, string>();
  const storageAdmin = getStorageAdmin();
  for (const ph of photos) {
    if (!photoMap.has(ph.userId)) {
      let url: string | null = null;
      if (storageAdmin && ph.storagePath) {
        const { data } = await storageAdmin.storage.from("profile-photos").createSignedUrl(ph.storagePath, 300);
        if (data?.signedUrl) url = data.signedUrl;
      } else if (!ph.storagePath && ph.publicUrl) {
        url = ph.publicUrl;
      }
      if (url) photoMap.set(ph.userId, url);
    }
  }

  const mapped = allProfiles.map((p, idx) => ({
    id: p.id,
    rank: idx + 1,
    firstName: p.fullName?.trim().split(" ")[0] ?? "kinn Member",
    zone: p.campusZone ?? p.campusName ?? p.city ?? "Your area",
    popularityScore: p.popularityScore ?? 0,
    isSpotlight: Boolean(p.spotlightUntil && p.spotlightUntil > now),
    isVerified: p.selfieStatus === "verified",
    photoUrl: photoMap.get(p.id) ?? null,
  }));

  const spotlight = mapped.filter((p) => p.isSpotlight);
  const topPodium = mapped.slice(0, 3);
  const rankings = mapped.slice(3, 25);
  const meIndex = mapped.findIndex((p) => p.id === userId);
  const currentUser =
    meIndex >= 0
      ? mapped[meIndex]
      : {
          id: userId,
          rank: null,
          firstName: "You",
          zone: "Your area",
          popularityScore: 0,
          isSpotlight: false,
          isVerified: false,
          photoUrl: photoMap.get(userId) ?? null,
        };

  res.json({
    spotlight,
    topPodium,
    rankings,
    currentUser,
  });
});

// POST /leaderboard/vote — Free daily vote
router.post("/leaderboard/vote", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { targetUserId } = req.body as {
    targetUserId?: string;
  };

  if (!targetUserId) {
    res.status(400).json({ error: "missing_target", message: "targetUserId required" });
    return;
  }

  const points = 1;

  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const existingToday = await db
    .select({ id: popularityVotesTable.id })
    .from(popularityVotesTable)
    .where(
      and(
        eq(popularityVotesTable.voterId, userId),
        gte(popularityVotesTable.createdAt, startOfDay)
      )
    )
    .limit(1);

  if (existingToday.length > 0) {
    res.status(429).json({ error: "daily_vote_used", message: "Daily vote already used" });
    return;
  }

  await db.insert(popularityVotesTable).values({
    voterId: userId,
    targetId: targetUserId,
    points,
  });

  const [updated] = await db
    .update(profilesTable)
    .set({
      popularityScore: sql`${profilesTable.popularityScore} + ${points}`,
    })
    .where(eq(profilesTable.id, targetUserId))
    .returning({ popularityScore: profilesTable.popularityScore });

  res.json({
    success: true,
    newScore: updated?.popularityScore ?? points,
  });
});

router.post("/leaderboard/comment", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { targetUserId, commentText } = req.body as { targetUserId?: string; commentText?: string };
  const text = typeof commentText === "string" ? commentText.trim() : "";
  if (!targetUserId || targetUserId === userId || !text || text.length > 200) {
    res.status(400).json({ error: "bad_request", message: "A target and a comment of up to 200 characters are required" });
    return;
  }
  if (containsExternalLink(text) || /[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?250)?\s*0?7\d{7,}/i.test(text)) {
    res.status(400).json({ error: "invalid_comment", message: "Contact details and links are not allowed" });
    return;
  }

  const [target] = await db
    .select({ id: profilesTable.id })
    .from(profilesTable)
    .where(and(
      eq(profilesTable.id, targetUserId),
      eq(profilesTable.profileActive, true),
      eq(profilesTable.selfieStatus, "verified"),
    ))
    .limit(1);
  if (!target) {
    res.status(404).json({ error: "not_found" });
    return;
  }

  const [comment] = await db
    .insert(photoCommentsTable)
    .values({
      senderId: userId,
      targetProfileId: targetUserId,
      commentText: text,
      amountRwf: 0,
      giftType: "comment",
    })
    .returning({ id: photoCommentsTable.id, createdAt: photoCommentsTable.createdAt });
  res.status(201).json({ id: comment!.id, createdAt: comment!.createdAt?.toISOString() ?? null });
});

// Paid spotlight is unavailable while core features remain free.
router.post("/leaderboard/spotlight", requireAuth, async (req, res) => {
  res.status(410).json({ error: "feature_unavailable", code: "PAID_SPOTLIGHT_DISABLED" });
});

export default router;
