import { Router } from "express";
import { eq, and, ne, ilike, desc, inArray, asc, gt, sql, or, notExists } from "drizzle-orm";
import {
  db,
  profilesTable,
  profilePhotosTable,
  nameSearchesTable,
  photoCommentsTable,
  reportsTable,
  hiddenProfilesTable,
} from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { containsExternalLink } from "../lib/contentPolicy.js";
import { getStorageAdmin } from "../lib/storage.js";

const router = Router();

// GET /people/search?q=Keza — Search members by name and log search
router.get("/people/search", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const q = typeof req.query["q"] === "string" ? req.query["q"].trim() : "";
  const isAnonymous = req.query["anonymous"] === "true";

  if (q.length < 2) {
    res.json({ results: [] });
    return;
  }

  const matched = await db
    .select({
      id: profilesTable.id,
      fullName: profilesTable.fullName,
      selfieStatus: profilesTable.selfieStatus,
      primaryIntent: profilesTable.primaryIntent,
    })
    .from(profilesTable)
    .where(
      and(
        ne(profilesTable.id, userId),
        eq(profilesTable.profileActive, true),
        eq(profilesTable.accountStatus, "active"),
        sql`(${profilesTable.profilePaused} IS FALSE OR ${profilesTable.profilePaused} IS NULL)`,
        sql`(${profilesTable.hideFromPeople} IS FALSE OR ${profilesTable.hideFromPeople} IS NULL)`,
        or(sql`${profilesTable.discoverySnoozedUntil} IS NULL`, sql`${profilesTable.discoverySnoozedUntil} <= now()`),
        sql`${profilesTable.dateOfBirth} <= CURRENT_DATE - INTERVAL '18 years'`,
        eq(profilesTable.isIncognito, false),
        notExists(db.select().from(reportsTable).where(or(
          and(eq(reportsTable.reporterId, userId), eq(reportsTable.reportedId, profilesTable.id)),
          and(eq(reportsTable.reporterId, profilesTable.id), eq(reportsTable.reportedId, userId)),
        ))),
        notExists(db.select().from(hiddenProfilesTable).where(or(
          and(eq(hiddenProfilesTable.userId, userId), eq(hiddenProfilesTable.hiddenUserId, profilesTable.id)),
          and(eq(hiddenProfilesTable.userId, profilesTable.id), eq(hiddenProfilesTable.hiddenUserId, userId)),
        ))),
        ilike(profilesTable.fullName, `%${q}%`)
      )
    )
    .limit(15);

  if (matched.length > 0) {
    await db.insert(nameSearchesTable).values(
      matched.map((m) => ({
        searcherId: userId,
        searchedQuery: q,
        targetProfileId: m.id,
        isAnonymous,
        isUnmasked: false,
      }))
    );
  }

  const matchedIds = matched.map((m) => m.id);
  const photos = matchedIds.length
    ? await db
        .select({
          userId: profilePhotosTable.userId,
          publicUrl: profilePhotosTable.publicUrl,
          storagePath: profilePhotosTable.storagePath,
        })
        .from(profilePhotosTable)
        .where(inArray(profilePhotosTable.userId, matchedIds))
        .orderBy(asc(profilePhotosTable.sortOrder))
    : [];

  const photoMap = new Map<string, string>();
  const storageAdmin = getStorageAdmin();
  for (const p of photos) {
    if (!photoMap.has(p.userId)) {
      let url: string | null = null;
      if (storageAdmin && p.storagePath) {
        const { data } = await storageAdmin.storage.from("profile-photos").createSignedUrl(p.storagePath, 300);
        url = data?.signedUrl ?? null;
      } else if (!p.storagePath && p.publicUrl) {
        url = p.publicUrl;
      }
      if (url) photoMap.set(p.userId, url);
    }
  }

  res.json({
    results: matched.map((m) => ({
      id: m.id,
      firstName: m.fullName?.trim().split(" ")[0] ?? "kinn Member",
      campus: "Across KINN",
      occupation: null,
      primaryIntent: m.primaryIntent ?? "Still figuring it out",
      isVerified: m.selfieStatus === "verified",
      photoUrl: photoMap.get(m.id) ?? null,
    })),
  });
});

// GET /notifications/searches — Count & list of who searched current user's name
router.get("/notifications/searches", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;

  const rows = await db
    .select({
      id: nameSearchesTable.id,
      searcherId: nameSearchesTable.searcherId,
      searchedQuery: nameSearchesTable.searchedQuery,
      isUnmasked: nameSearchesTable.isUnmasked,
      createdAt: nameSearchesTable.createdAt,
    })
    .from(nameSearchesTable)
    .where(
      and(
        eq(nameSearchesTable.targetProfileId, userId),
        eq(nameSearchesTable.isAnonymous, false)
      )
    )
    .orderBy(desc(nameSearchesTable.createdAt))
    .limit(25);

  const uniqueSearcherIds = Array.from(new Set(rows.map((r) => r.searcherId)));
  const isUnmasked = rows.some((r) => r.isUnmasked);

  if (!isUnmasked || uniqueSearcherIds.length === 0) {
    res.json({
      count: uniqueSearcherIds.length,
      isUnmasked: false,
      searchers: [],
    });
    return;
  }

  const profiles = await db
    .select({
      id: profilesTable.id,
      fullName: profilesTable.fullName,
    })
    .from(profilesTable)
    .where(inArray(profilesTable.id, uniqueSearcherIds));

  res.json({
    count: uniqueSearcherIds.length,
    isUnmasked: true,
    searchers: profiles.map((p) => ({
      id: p.id,
      firstName: p.fullName?.trim().split(" ")[0] ?? "kinn Member",
      campus: "Across KINN",
    })),
  });
});

// POST /notifications/searches/reveal — Reveal searches for free
router.post("/notifications/searches/reveal", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  await db
    .update(nameSearchesTable)
    .set({ isUnmasked: true })
    .where(and(eq(nameSearchesTable.targetProfileId, userId), eq(nameSearchesTable.isAnonymous, false)));
  res.json({ success: true, isUnmasked: true });
});

// POST /people/search/anonymous — Enable anonymous search for free
router.post("/people/search/anonymous", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  await db
    .update(nameSearchesTable)
    .set({ isAnonymous: true })
    .where(eq(nameSearchesTable.searcherId, userId));
  res.json({ success: true, isAnonymous: true });
});

// POST /photos/compliment — Send a free photo compliment
router.post("/photos/compliment", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { targetProfileId, photoUrl, commentText } = req.body as {
    targetProfileId?: string;
    photoUrl?: string;
    commentText?: string;
  };

  if (containsExternalLink(commentText ?? "")) {
    res.status(400).json({ error: "bad_request", code: "LINKS_NOT_ALLOWED" });
    return;
  }

  if (!targetProfileId || !commentText || !commentText.trim()) {
    res.status(400).json({ error: "bad_request", message: "targetProfileId and commentText are required" });
    return;
  }

  if (targetProfileId === userId || commentText.trim().length > 100) {
    res.status(400).json({ error: "bad_request", message: "Invalid target or comment" });
    return;
  }
  if (containsExternalLink(commentText)) {
    res.status(400).json({ error: "bad_request", code: "LINKS_NOT_ALLOWED" });
    return;
  }
  const [comment] = await db
    .insert(photoCommentsTable)
    .values({
      senderId: userId,
      targetProfileId,
      photoUrl: typeof photoUrl === "string" ? photoUrl.slice(0, 500) : null,
      commentText: commentText.trim().slice(0, 100),
      giftType: "comment",
      amountRwf: 0,
    })
    .returning({ id: photoCommentsTable.id });
  res.status(201).json({ success: true, id: comment!.id });
});

// GET /photos/compliments — Received photo compliments
router.get("/photos/compliments", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const rows = await db
    .select({
      id: photoCommentsTable.id,
      senderId: photoCommentsTable.senderId,
      photoUrl: photoCommentsTable.photoUrl,
      commentText: photoCommentsTable.commentText,
      giftType: photoCommentsTable.giftType,
      createdAt: photoCommentsTable.createdAt,
      senderName: profilesTable.fullName,
    })
    .from(photoCommentsTable)
    .innerJoin(profilesTable, eq(photoCommentsTable.senderId, profilesTable.id))
    .where(eq(photoCommentsTable.targetProfileId, userId))
    .orderBy(desc(photoCommentsTable.createdAt))
    .limit(20);

  res.json(
    rows.map((r) => ({
      id: r.id,
      senderId: r.senderId,
      senderFirstName: r.senderName?.trim().split(" ")[0] ?? "kinn Member",
      photoUrl: r.photoUrl,
      commentText: r.commentText,
      giftType: r.giftType ?? "comment",
      createdAt: r.createdAt.toISOString(),
    }))
  );
});

export default router;
