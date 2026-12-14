import { Router } from "express";
import { eq, and, or, inArray, desc, gt, sql } from "drizzle-orm";
import { db, interestsTable, matchesTable, passesTable, profilePhotosTable, profilesTable } from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { getSwipeStatus } from "../lib/swipes.js";
import { containsExternalLink } from "../lib/contentPolicy.js";
import { sendPushNotification, sendWebPushNotification } from "../lib/notifications.js";

const router = Router();

async function notifyInterestUser(
  recipientId: string,
  senderId: string,
  kind: "interest" | "golden_bid" | "match",
) {
  try {
    const [recipient, sender] = await Promise.all([
      db.select({
        pushNotificationToken: profilesTable.pushNotificationToken,
        language: profilesTable.language,
        pushNotificationsEnabled: profilesTable.pushNotificationsEnabled,
        activityNotificationsEnabled: profilesTable.activityNotificationsEnabled,
      }).from(profilesTable).where(eq(profilesTable.id, recipientId)).limit(1),
      db.select({ fullName: profilesTable.fullName }).from(profilesTable).where(eq(profilesTable.id, senderId)).limit(1),
    ]);
    const target = recipient[0];
    if (!target || target.pushNotificationsEnabled === false || target.activityNotificationsEnabled === false) return;

    const language = target.language ?? "en";
    const senderName = sender[0]?.fullName?.trim().split(/\s+/)[0] || (language === "rw" ? "Umuntu" : "Someone");
    const title = kind === "match"
      ? (language === "rw" ? "Mwahuye!" : "It's a match!")
      : kind === "golden_bid"
        ? (language === "rw" ? "Wakiriye Golden Bid" : "You received a Golden Bid")
        : (language === "rw" ? "Hari umuntu wakugaragarije ko agushaka" : "Someone is interested in you");
    const body = kind === "match"
      ? (language === "rw" ? `Wowe na ${senderName} mwahujwe kuri KINN.` : `${senderName} and you connected on KINN.`)
      : kind === "golden_bid"
        ? (language === "rw" ? `${senderName} yakohereje icyifuzo cyihariye kuri KINN.` : `${senderName} sent you a priority like on KINN.`)
        : (language === "rw" ? `${senderName} yakugaragarije ko agushaka kuri KINN.` : `${senderName} sent you a like on KINN.`);
    const data = { type: kind, fromUserId: senderId, screen: kind === "match" ? "matches" : "likes" };
    const deliveries = await Promise.allSettled([
      target.pushNotificationToken
        ? sendPushNotification({ to: target.pushNotificationToken, title, body, data })
        : Promise.resolve(),
      sendWebPushNotification({
        userId: recipientId,
        title,
        body,
        url: kind === "match" ? "/app?tab=matches" : "/app?tab=likes",
        tag: `kinn-${kind}-${senderId}`,
      }),
    ]);
    for (const delivery of deliveries) {
      if (delivery.status === "rejected") {
        console.warn("[notifications] Activity push delivery failed.", delivery.reason instanceof Error ? delivery.reason.message : "Unknown error");
      }
    }
  } catch (error) {
    console.warn("[notifications] Interest alert failed.", error instanceof Error ? error.message : "Unknown error");
  }
}

const VALID_REACTIONS = ["campus", "coffee", "serious"] as const;
type ReactionType = typeof VALID_REACTIONS[number];

router.get("/interests/sent", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const rows = await db
    .select({
      targetUserId: interestsTable.toUser,
      seenAt: interestsTable.seenAt,
      createdAt: interestsTable.createdAt,
      fullName: profilesTable.fullName,
      lastActive: profilesTable.lastActive,
      popularityScore: profilesTable.popularityScore,
    })
    .from(interestsTable)
    .innerJoin(profilesTable, eq(interestsTable.toUser, profilesTable.id))
    .where(eq(interestsTable.fromUser, userId))
    .orderBy(desc(interestsTable.createdAt))
    .limit(50);

  if (rows.length === 0) {
    res.json([]);
    return;
  }
  const targetIds = rows.map((row) => row.targetUserId);
  const [photos, matches, rejected] = await Promise.all([
    db
      .select({
        userId: profilePhotosTable.userId,
        publicUrl: profilePhotosTable.publicUrl,
        storagePath: profilePhotosTable.storagePath,
      })
      .from(profilePhotosTable)
      .where(and(eq(profilePhotosTable.isPrimary, true), inArray(profilePhotosTable.userId, targetIds))),
    db
      .select({ id: matchesTable.id, userA: matchesTable.userA, userB: matchesTable.userB })
      .from(matchesTable)
      .where(or(eq(matchesTable.userA, userId), eq(matchesTable.userB, userId))),
    db
      .select({ userId: passesTable.userId })
      .from(passesTable)
      .where(and(
        inArray(passesTable.userId, targetIds),
        eq(passesTable.targetUserId, userId),
        eq(passesTable.type, "hard_reject"),
      )),
  ]);
  const photoByUser = new Map(photos.map((photo) => [photo.userId, photo.publicUrl || photo.storagePath]));
  const matchByUser = new Map<string, string>();
  for (const match of matches) {
    matchByUser.set(match.userA === userId ? match.userB : match.userA, match.id);
  }
  const rejectedIds = new Set(rejected.map((pass) => pass.userId));

  res.json(rows.map((row) => {
    const matchId = matchByUser.get(row.targetUserId);
    const isRejected = rejectedIds.has(row.targetUserId);
    const inactive = !row.lastActive || Date.now() - row.lastActive.getTime() > 15 * 60 * 1000;
    const status = matchId ? "matched" : isRejected ? "rejected" : row.seenAt ? "seen" : inactive ? "not_recently_active" : "unseen";
    return {
      id: row.targetUserId,
      firstName: row.fullName?.trim().split(/\s+/)[0] ?? "Member",
      photoUrl: photoByUser.get(row.targetUserId) ?? null,
      status,
      createdAt: row.createdAt?.toISOString() ?? null,
      matchId: matchId ?? null,
    };
  }));
});

// POST /interests — Record a free like and optional introduction
router.post("/interests", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { toUserId, reactionType, introduction, isGoldenBid } = req.body as {
    toUserId?: string;
    reactionType?: string;
    introduction?: string;
    isGoldenBid?: boolean;
    // Strictly forbid user-generated text comments
    comment?: unknown;
    text?: unknown;
    message?: unknown;
  };

  // Anti-Harassment Rule: strictly reject text comments on teaser profiles
  if (req.body.comment || req.body.text || req.body.message) {
    res.status(400).json({
      error: "forbidden_comment",
      message: "Text comments on teaser profiles are strictly forbidden. Use vibe reactions only.",
    });
    return;
  }

  if (!toUserId) {
    res.status(400).json({ error: "bad_request", message: "toUserId is required" });
    return;
  }

  if (toUserId === userId) {
    res.status(400).json({ error: "bad_request", message: "Cannot express interest in yourself" });
    return;
  }

  const cleanIntroduction = typeof introduction === "string" ? introduction.trim() : "";
  if (cleanIntroduction.length > 300 || containsExternalLink(cleanIntroduction)) {
    res.status(400).json({ error: "bad_request", code: "INVALID_INTRODUCTION" });
    return;
  }

  const swipeStatus = await getSwipeStatus(userId);
  if (swipeStatus.remaining <= 0) {
    res.status(429).json({
      code: "SWIPE_DAILY_LIMIT",
      error: "rate_limited",
      message: "Daily swipe limit reached.",
      ...swipeStatus,
    });
    return;
  }

  const selectedReaction: ReactionType = VALID_REACTIONS.includes(reactionType as any)
    ? (reactionType as ReactionType)
    : "campus";

  // Check duplicate interest
  const existing = await db
    .select()
    .from(interestsTable)
    .where(and(eq(interestsTable.fromUser, userId), eq(interestsTable.toUser, toUserId)))
    .limit(1);

  if (existing.length > 0) {
    // A member can remain visible in Discover after liking or matching.
    // Repeated swipes must not create another interest or duplicate match.
    const existingMatch = await db
      .select({ id: matchesTable.id })
      .from(matchesTable)
      .where(or(
        and(eq(matchesTable.userA, userId), eq(matchesTable.userB, toUserId)),
        and(eq(matchesTable.userA, toUserId), eq(matchesTable.userB, userId)),
      ))
      .limit(1);
    res.json({
      recorded: true,
      alreadyRecorded: true,
      matchCreated: false,
      matchId: existingMatch[0]?.id ?? null,
      reactionType: existing[0]?.reactionType ?? selectedReaction,
      isGoldenBid: existing[0]?.isGoldenBid ?? false,
    });
    return;
  }

  const requestedGoldenBid = isGoldenBid === true;
  // Persist the interest before checking for a mutual match. Golden Bids must
  // atomically consume one available bid and create the interest record.
  if (requestedGoldenBid) {
    const bidRecorded = await db.transaction(async (tx) => {
      const [updatedProfile] = await tx
        .update(profilesTable)
        .set({
          goldenBidsRemaining: sql`COALESCE(${profilesTable.goldenBidsRemaining}, 0) - 1`,
        })
        .where(and(eq(profilesTable.id, userId), gt(profilesTable.goldenBidsRemaining, 0)))
        .returning({ id: profilesTable.id });
      if (!updatedProfile) return false;

      await tx.insert(interestsTable).values({
        fromUser: userId,
        toUser: toUserId,
        reactionType: selectedReaction,
        isGoldenBid: true,
        introduction: cleanIntroduction || null,
      });
      return true;
    });
    if (!bidRecorded) {
      res.status(409).json({ error: "golden_bid_unavailable", code: "NO_GOLDEN_BIDS" });
      return;
    }
  } else {
    await db.insert(interestsTable).values({
      fromUser: userId,
      toUser: toUserId,
      reactionType: selectedReaction,
      isGoldenBid: false,
      introduction: cleanIntroduction || null,
    });
  }

  // Check for mutual interest only after the new interest is safely recorded.
  const mutual = await db
    .select()
    .from(interestsTable)
    .where(and(eq(interestsTable.fromUser, toUserId), eq(interestsTable.toUser, userId)))
    .limit(1);

  if (mutual.length === 0) {
    void notifyInterestUser(toUserId, userId, requestedGoldenBid ? "golden_bid" : "interest");
    res.json({
      recorded: true,
      matchCreated: false,
      matchId: null,
      reactionType: selectedReaction,
      isGoldenBid: requestedGoldenBid,
    });
    return;
  }

  // Mutual match exists: check if match row already exists
  const existingMatch = await db
    .select()
    .from(matchesTable)
    .where(
      or(
        and(eq(matchesTable.userA, userId), eq(matchesTable.userB, toUserId)),
        and(eq(matchesTable.userA, toUserId), eq(matchesTable.userB, userId)),
      )
    )
    .limit(1);

  if (existingMatch.length > 0) {
    res.json({
      recorded: true,
      matchCreated: false,
      matchId: existingMatch[0]!.id,
      reactionType: selectedReaction,
      isGoldenBid: requestedGoldenBid,
    });
    return;
  }

  const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
  const assignedFirstUser = Math.random() > 0.5 ? userId : toUserId;

  const [match] = await db
    .insert(matchesTable)
    .values({
      userA: userId,
      userB: toUserId,
      assignedFirstUser,
      expiresAt,
    })
    .returning();

  void notifyInterestUser(userId, toUserId, "match");
  void notifyInterestUser(toUserId, userId, "match");

  res.json({
    recorded: true,
    matchCreated: true,
    matchId: match!.id,
    reactionType: selectedReaction,
    isGoldenBid: requestedGoldenBid,
  });
});

export default router;
