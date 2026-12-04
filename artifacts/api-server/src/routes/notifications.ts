import { Router } from "express";
import { and, count, desc, eq, gt, lt, ne, or, isNull } from "drizzle-orm";
import {
  db,
  interestsTable,
  matchesTable,
  messagesTable,
  nameSearchesTable,
  photoCommentsTable,
  postCommentsTable,
  postLikesTable,
  postsTable,
  profilesTable,
} from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";


const router = Router();

// Unified, authenticated activity history. Message previews are deliberately omitted:
// notification payloads must not expose chat content on a lock screen or shared device.
router.get("/notifications/feed", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const beforeValue = typeof req.query.before === "string" ? req.query.before : undefined;
  const before = beforeValue ? new Date(beforeValue) : undefined;
  if (before && Number.isNaN(before.getTime())) {
    res.status(400).json({ error: "bad_request", message: "Invalid notification cursor" });
    return;
  }
  const rawLimit = Number(req.query.limit ?? 30);
  const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, Math.floor(rawLimit))) : 30;
  const [profile] = await db.select({
    messageNotificationsEnabled: profilesTable.messageNotificationsEnabled,
    activityNotificationsEnabled: profilesTable.activityNotificationsEnabled,
  }).from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);

  const items: Array<{ id: string; type: string; title: string; body: string; createdAt: Date; destination: string; matchId?: string }> = [];

  if (profile?.activityNotificationsEnabled !== false) {
    const [likes, postLikes, postComments, photoComments, searches] = await Promise.all([
      db.select({ id: interestsTable.id, actorId: profilesTable.id, actorName: profilesTable.fullName, createdAt: interestsTable.createdAt, isGoldenBid: interestsTable.isGoldenBid })
        .from(interestsTable).innerJoin(profilesTable, eq(interestsTable.fromUser, profilesTable.id))
        .where(and(eq(interestsTable.toUser, userId), ne(interestsTable.fromUser, userId), before ? lt(interestsTable.createdAt, before) : undefined))
        .orderBy(desc(interestsTable.createdAt)).limit(50),
      db.select({ id: postLikesTable.postId, actorId: postLikesTable.userId, actorName: profilesTable.fullName, createdAt: postLikesTable.createdAt })
        .from(postLikesTable).innerJoin(postsTable, eq(postLikesTable.postId, postsTable.id)).innerJoin(profilesTable, eq(postLikesTable.userId, profilesTable.id))
        .where(and(eq(postsTable.authorId, userId), ne(postLikesTable.userId, userId), before ? lt(postLikesTable.createdAt, before) : undefined)).orderBy(desc(postLikesTable.createdAt)).limit(50),
      db.select({ id: postCommentsTable.id, actorId: postCommentsTable.authorId, actorName: profilesTable.fullName, createdAt: postCommentsTable.createdAt, text: postCommentsTable.text })
        .from(postCommentsTable).innerJoin(postsTable, eq(postCommentsTable.postId, postsTable.id)).innerJoin(profilesTable, eq(postCommentsTable.authorId, profilesTable.id))
        .where(and(eq(postsTable.authorId, userId), ne(postCommentsTable.authorId, userId), before ? lt(postCommentsTable.createdAt, before) : undefined)).orderBy(desc(postCommentsTable.createdAt)).limit(50),
      db.select({ id: photoCommentsTable.id, actorId: photoCommentsTable.senderId, actorName: profilesTable.fullName, createdAt: photoCommentsTable.createdAt, text: photoCommentsTable.commentText })
        .from(photoCommentsTable).innerJoin(profilesTable, eq(photoCommentsTable.senderId, profilesTable.id))
        .where(and(eq(photoCommentsTable.targetProfileId, userId), ne(photoCommentsTable.senderId, userId), before ? lt(photoCommentsTable.createdAt, before) : undefined)).orderBy(desc(photoCommentsTable.createdAt)).limit(50),
      db.select({ id: nameSearchesTable.id, createdAt: nameSearchesTable.createdAt })
        .from(nameSearchesTable).where(and(eq(nameSearchesTable.targetProfileId, userId), eq(nameSearchesTable.isAnonymous, false), before ? lt(nameSearchesTable.createdAt, before) : undefined))
        .orderBy(desc(nameSearchesTable.createdAt)).limit(50),
    ]);
    for (const item of likes) items.push({ id: `like:${item.id}`, type: item.isGoldenBid ? "golden_bid" : "like", title: item.actorName?.trim().split(/\s+/)[0] || "Someone", body: item.isGoldenBid ? "sent you a Golden Bid" : "liked your profile", createdAt: item.createdAt ?? new Date(0), destination: "likes" });
    for (const item of postLikes) items.push({ id: `post-like:${item.id}:${item.actorId}`, type: "post_like", title: item.actorName?.trim().split(/\s+/)[0] || "A KINN member", body: "liked your post", createdAt: item.createdAt ?? new Date(0), destination: "social" });
    for (const item of postComments) items.push({ id: `post-comment:${item.id}`, type: "comment", title: item.actorName?.trim().split(/\s+/)[0] || "A KINN member", body: `commented: ${item.text.slice(0, 100)}`, createdAt: item.createdAt, destination: "social" });
    for (const item of photoComments) items.push({ id: `photo-comment:${item.id}`, type: "compliment", title: item.actorName?.trim().split(/\s+/)[0] || "Someone", body: item.text || "commented on your photo", createdAt: item.createdAt ?? new Date(0), destination: "likes" });
    for (const item of searches) items.push({ id: `profile-search:${item.id}`, type: "profile_search", title: "Someone", body: "searched for your profile", createdAt: item.createdAt ?? new Date(0), destination: "profile" });
  }

  if (profile?.messageNotificationsEnabled !== false) {
    const messageRows = await db.select({
      id: messagesTable.id,
      matchId: messagesTable.matchId,
      senderName: profilesTable.fullName,
      createdAt: messagesTable.createdAt,
    }).from(messagesTable)
      .innerJoin(matchesTable, eq(messagesTable.matchId, matchesTable.id))
      .innerJoin(profilesTable, eq(messagesTable.senderId, profilesTable.id))
      .where(and(
        ne(messagesTable.senderId, userId),
        eq(messagesTable.isSystem, false),
        isNull(messagesTable.deletedAt),
        or(eq(matchesTable.userA, userId), eq(matchesTable.userB, userId)),
        before ? lt(messagesTable.createdAt, before) : undefined,
      ))
      .orderBy(desc(messagesTable.createdAt)).limit(50);
    for (const item of messageRows) items.push({
      id: `message:${item.id}`,
      type: "message",
      title: item.senderName?.trim().split(/\s+/)[0] || "Your match",
      body: "sent you a message",
      createdAt: item.createdAt ?? new Date(0),
      destination: "chat",
      matchId: item.matchId,
    });
  }

  const filtered = items
    
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const page = filtered.slice(0, limit);
  res.json({
    items: page.map((item) => ({ ...item, createdAt: item.createdAt.toISOString() })),
    nextCursor: filtered.length > limit ? page[page.length - 1]?.createdAt.toISOString() ?? null : null,
  });
});

router.get("/notifications/preferences", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const [profile] = await db.select({
    messageNotificationsEnabled: profilesTable.messageNotificationsEnabled,
    activityNotificationsEnabled: profilesTable.activityNotificationsEnabled,
    pushNotificationsEnabled: profilesTable.pushNotificationsEnabled,
  }).from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
  if (!profile) { res.status(404).json({ error: "not_found" }); return; }
  res.json(profile);
});

router.patch("/notifications/preferences", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const body = req.body as Record<string, unknown>;
  const allowed = ["messageNotificationsEnabled", "activityNotificationsEnabled", "pushNotificationsEnabled"] as const;
  const updates: Partial<Record<(typeof allowed)[number], boolean>> = {};
  for (const key of allowed) {
    if (body[key] !== undefined) {
      if (typeof body[key] !== "boolean") { res.status(400).json({ error: "bad_request", message: `${key} must be a boolean` }); return; }
      updates[key] = body[key] as boolean;
    }
  }
  if (!Object.keys(updates).length) { res.status(400).json({ error: "bad_request", message: "No notification preferences supplied" }); return; }
  const [updated] = await db.update(profilesTable).set(updates).where(eq(profilesTable.id, userId)).returning({
    messageNotificationsEnabled: profilesTable.messageNotificationsEnabled,
    activityNotificationsEnabled: profilesTable.activityNotificationsEnabled,
    pushNotificationsEnabled: profilesTable.pushNotificationsEnabled,
  });
  if (!updated) { res.status(404).json({ error: "not_found" }); return; }
  res.json(updated);
});

router.get("/notifications/unread-count", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const [profile] = await db
    .select({
      activityReadAt: profilesTable.activityReadAt,
      messageNotificationsEnabled: profilesTable.messageNotificationsEnabled,
      activityNotificationsEnabled: profilesTable.activityNotificationsEnabled,
    })
    .from(profilesTable)
    .where(eq(profilesTable.id, userId))
    .limit(1);
  const since = profile?.activityReadAt ?? new Date(0);

  const [likes, postLikes, postComments, profileComments, searches, unreadMessages] = await Promise.all([
    db
      .select({ value: count() })
      .from(interestsTable)
      .where(and(eq(interestsTable.toUser, userId), ne(interestsTable.fromUser, userId), gt(interestsTable.createdAt, since))),
    db
      .select({ value: count() })
      .from(postLikesTable)
      .innerJoin(postsTable, eq(postLikesTable.postId, postsTable.id))
      .where(and(eq(postsTable.authorId, userId), ne(postLikesTable.userId, userId), gt(postLikesTable.createdAt, since))),
    db
      .select({ value: count() })
      .from(postCommentsTable)
      .innerJoin(postsTable, eq(postCommentsTable.postId, postsTable.id))
      .where(and(eq(postsTable.authorId, userId), ne(postCommentsTable.authorId, userId), gt(postCommentsTable.createdAt, since))),
    db
      .select({ value: count() })
      .from(photoCommentsTable)
      .where(and(eq(photoCommentsTable.targetProfileId, userId), ne(photoCommentsTable.senderId, userId), gt(photoCommentsTable.createdAt, since))),
    db
      .select({ value: count() })
      .from(nameSearchesTable)
      .where(and(
        eq(nameSearchesTable.targetProfileId, userId),
        eq(nameSearchesTable.isAnonymous, false),
        gt(nameSearchesTable.createdAt, since),
      )),
    profile?.messageNotificationsEnabled !== false
      ? db.select({ value: count() }).from(messagesTable)
          .innerJoin(matchesTable, eq(messagesTable.matchId, matchesTable.id))
          .where(and(
            ne(messagesTable.senderId, userId),
            eq(messagesTable.isSystem, false),
            isNull(messagesTable.readAt),
            isNull(messagesTable.deletedAt),
            or(eq(matchesTable.userA, userId), eq(matchesTable.userB, userId)),
          ))
      : Promise.resolve([{ value: 0 }]),
  ]);

  const activityUnread = profile?.activityNotificationsEnabled === false
    ? 0
    : [likes, postLikes, postComments, profileComments, searches].reduce((sum, rows) => sum + Number(rows[0]?.value ?? 0), 0);
  const unreadCount = activityUnread + Number(unreadMessages[0]?.value ?? 0);
  res.json({ unreadCount });
});

router.post("/notifications/read", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const readAt = new Date();
  await db
    .update(profilesTable)
    .set({ activityReadAt: readAt })
    .where(eq(profilesTable.id, userId));
  res.json({ success: true, readAt: readAt.toISOString() });
});

export default router;
