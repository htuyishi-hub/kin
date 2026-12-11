import { Router } from "express";
import { and, count, desc, eq, gt, lt, ne, or, isNull, sql } from "drizzle-orm";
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
  datingGroupMessagesTable,
  datingGroupMatchesTable,
  datingGroupMembersTable,
  groupDirectChatRequestsTable,
  pushSubscriptionsTable,
} from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";


const router = Router();

// Unified, authenticated activity history. Message previews are deliberately omitted:
// notification payloads must not expose chat content on a lock screen or shared device.
router.get("/notifications/feed", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const beforeValue = typeof req.query.before === "string" ? req.query.before : undefined;
  let cursor: { createdAt: Date; id: string } | undefined;
  if (beforeValue) {
    try {
      const decoded = decodeURIComponent(beforeValue);
      const separator = decoded.indexOf("|");
      const createdAt = new Date(decoded.slice(0, separator));
      const id = decoded.slice(separator + 1);
      if (separator < 1 || Number.isNaN(createdAt.getTime()) || !id || id.length > 200) throw new Error("invalid");
      cursor = { createdAt, id };
    } catch {
      res.status(400).json({ error: "bad_request", message: "Invalid notification cursor" });
      return;
    }
  }
  const afterCursor = (createdAt: any, eventKey: any) => cursor
    ? or(lt(createdAt, cursor.createdAt), and(eq(createdAt, cursor.createdAt), sql`${eventKey} < ${cursor.id}`))
    : undefined;
  const rawLimit = Number(req.query.limit ?? 30);
  const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, Math.floor(rawLimit))) : 30;
  const [profile] = await db.select({
    messageNotificationsEnabled: profilesTable.messageNotificationsEnabled,
    activityNotificationsEnabled: profilesTable.activityNotificationsEnabled,
  }).from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);

  const items: Array<{ id: string; type: string; title: string; body: string; createdAt: Date; destination: string; matchId?: string; groupMatchId?: string }> = [];

  if (profile?.activityNotificationsEnabled !== false) {
    const [likes, postLikes, postComments, photoComments, searches] = await Promise.all([
      db.select({ id: interestsTable.id, actorId: profilesTable.id, actorName: profilesTable.fullName, createdAt: interestsTable.createdAt, isGoldenBid: interestsTable.isGoldenBid })
        .from(interestsTable).innerJoin(profilesTable, eq(interestsTable.fromUser, profilesTable.id))
        .where(and(eq(interestsTable.toUser, userId), ne(interestsTable.fromUser, userId), afterCursor(interestsTable.createdAt, sql`'like:' || ${interestsTable.id}`)))
        .orderBy(desc(interestsTable.createdAt)).limit(50),
      db.select({ id: postLikesTable.postId, actorId: postLikesTable.userId, actorName: profilesTable.fullName, createdAt: postLikesTable.createdAt })
        .from(postLikesTable).innerJoin(postsTable, eq(postLikesTable.postId, postsTable.id)).innerJoin(profilesTable, eq(postLikesTable.userId, profilesTable.id))
        .where(and(eq(postsTable.authorId, userId), ne(postLikesTable.userId, userId), afterCursor(postLikesTable.createdAt, sql`'post-like:' || ${postsTable.id} || ':' || ${postLikesTable.userId}`))).orderBy(desc(postLikesTable.createdAt)).limit(50),
      db.select({ id: postCommentsTable.id, actorId: postCommentsTable.authorId, actorName: profilesTable.fullName, createdAt: postCommentsTable.createdAt, text: postCommentsTable.text })
        .from(postCommentsTable).innerJoin(postsTable, eq(postCommentsTable.postId, postsTable.id)).innerJoin(profilesTable, eq(postCommentsTable.authorId, profilesTable.id))
        .where(and(eq(postsTable.authorId, userId), ne(postCommentsTable.authorId, userId), afterCursor(postCommentsTable.createdAt, sql`'post-comment:' || ${postCommentsTable.id}`))).orderBy(desc(postCommentsTable.createdAt)).limit(50),
      db.select({ id: photoCommentsTable.id, actorId: photoCommentsTable.senderId, actorName: profilesTable.fullName, createdAt: photoCommentsTable.createdAt, text: photoCommentsTable.commentText })
        .from(photoCommentsTable).innerJoin(profilesTable, eq(photoCommentsTable.senderId, profilesTable.id))
        .where(and(eq(photoCommentsTable.targetProfileId, userId), ne(photoCommentsTable.senderId, userId), afterCursor(photoCommentsTable.createdAt, sql`'compliment:' || ${photoCommentsTable.id}`))).orderBy(desc(photoCommentsTable.createdAt)).limit(50),
      db.select({ id: nameSearchesTable.id, createdAt: nameSearchesTable.createdAt })
        .from(nameSearchesTable).where(and(eq(nameSearchesTable.targetProfileId, userId), eq(nameSearchesTable.isAnonymous, false), afterCursor(nameSearchesTable.createdAt, sql`'profile-search:' || ${nameSearchesTable.id}`)))
        .orderBy(desc(nameSearchesTable.createdAt)).limit(50),
    ]);
    for (const item of likes) items.push({ id: `like:${item.id}`, type: item.isGoldenBid ? "golden_bid" : "like", title: item.actorName?.trim().split(/\s+/)[0] || "Someone", body: item.isGoldenBid ? "sent you a Golden Bid" : "liked your profile", createdAt: item.createdAt ?? new Date(0), destination: "likes" });
    for (const item of postLikes) items.push({ id: `post-like:${item.id}:${item.actorId}`, type: "post_like", title: item.actorName?.trim().split(/\s+/)[0] || "A KINN member", body: "liked your post", createdAt: item.createdAt ?? new Date(0), destination: "social" });
    for (const item of postComments) items.push({ id: `post-comment:${item.id}`, type: "comment", title: item.actorName?.trim().split(/\s+/)[0] || "A KINN member", body: `commented: ${item.text.slice(0, 100)}`, createdAt: item.createdAt, destination: "social" });
    for (const item of photoComments) items.push({ id: `photo-comment:${item.id}`, type: "compliment", title: item.actorName?.trim().split(/\s+/)[0] || "Someone", body: item.text || "commented on your photo", createdAt: item.createdAt ?? new Date(0), destination: "likes" });
    for (const item of searches) items.push({ id: `profile-search:${item.id}`, type: "profile_search", title: "Someone", body: "searched for your profile", createdAt: item.createdAt ?? new Date(0), destination: "profile" });
    const groupMatchRows = await db.select({
      id: datingGroupMatchesTable.id,
      createdAt: datingGroupMatchesTable.createdAt,
    }).from(datingGroupMatchesTable)
      .innerJoin(datingGroupMembersTable, and(
        or(eq(datingGroupMembersTable.groupId, datingGroupMatchesTable.groupA), eq(datingGroupMembersTable.groupId, datingGroupMatchesTable.groupB)),
        eq(datingGroupMembersTable.userId, userId),
        eq(datingGroupMembersTable.status, "active"),
      ))
      .where(and(
        eq(datingGroupMatchesTable.status, "active"),
        afterCursor(datingGroupMatchesTable.createdAt, sql`'group-match:' || ${datingGroupMatchesTable.id}`),
      ))
      .orderBy(desc(datingGroupMatchesTable.createdAt)).limit(50);
    for (const item of groupMatchRows) items.push({
      id: `group-match:${item.id}`,
      type: "group_match",
      title: "Your group matched!",
      body: "Your group has a new shared conversation.",
      createdAt: item.createdAt ?? new Date(0),
      destination: "group_chat",
      groupMatchId: item.id,
    });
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
        afterCursor(messagesTable.createdAt, sql`'message:' || ${messagesTable.id}`),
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

  if (profile?.messageNotificationsEnabled !== false) {
    const groupMessageRows = await db.select({
      id: datingGroupMessagesTable.id,
      groupMatchId: datingGroupMessagesTable.groupMatchId,
      senderId: datingGroupMessagesTable.senderId,
      senderName: profilesTable.fullName,
      createdAt: datingGroupMessagesTable.createdAt,
    }).from(datingGroupMessagesTable)
      .innerJoin(datingGroupMatchesTable, eq(datingGroupMessagesTable.groupMatchId, datingGroupMatchesTable.id))
      .innerJoin(datingGroupMembersTable, and(
        or(eq(datingGroupMembersTable.groupId, datingGroupMatchesTable.groupA), eq(datingGroupMembersTable.groupId, datingGroupMatchesTable.groupB)),
        eq(datingGroupMembersTable.userId, userId),
        eq(datingGroupMembersTable.status, "active"),
      ))
      .innerJoin(profilesTable, eq(datingGroupMessagesTable.senderId, profilesTable.id))
      .where(and(
        ne(datingGroupMessagesTable.senderId, userId),
        eq(datingGroupMatchesTable.status, "active"),
        afterCursor(datingGroupMessagesTable.createdAt, sql.raw("'group-chat:' || \"dating_group_messages\".\"id\"")),
      ))
      .orderBy(desc(datingGroupMessagesTable.createdAt)).limit(50);
    for (const item of groupMessageRows) items.push({
      id: "group-chat:" + item.id,
      type: "group_message",
      title: item.senderName?.trim().split(/\s+/)[0] || "Group member",
      body: "sent a message in your group chat",
      createdAt: item.createdAt ?? new Date(0),
      destination: "group_chat",
      groupMatchId: item.groupMatchId,
    });
    const directRequestRows = await db.select({
      id: groupDirectChatRequestsTable.id,
      groupMatchId: groupDirectChatRequestsTable.groupMatchId,
      senderName: profilesTable.fullName,
      createdAt: groupDirectChatRequestsTable.createdAt,
    }).from(groupDirectChatRequestsTable)
      .innerJoin(profilesTable, eq(groupDirectChatRequestsTable.requesterId, profilesTable.id))
      .where(and(
        eq(groupDirectChatRequestsTable.recipientId, userId),
        eq(groupDirectChatRequestsTable.status, "pending"),
        afterCursor(groupDirectChatRequestsTable.createdAt, sql`'group-direct-request:' || ${groupDirectChatRequestsTable.id}`),
      ))
      .orderBy(desc(groupDirectChatRequestsTable.createdAt)).limit(50);
    for (const item of directRequestRows) items.push({
      id: "group-direct-request:" + item.id,
      type: "group_direct_chat_request",
      title: item.senderName?.trim().split(/\s+/)[0] || "Group member",
      body: "invited you to chat privately",
      createdAt: item.createdAt ?? new Date(0),
      destination: "group_chat",
      groupMatchId: item.groupMatchId,
    });
  }
  const uniqueItems = Array.from(new Map(items.map((item) => [item.id, item])).values());
  const filtered = uniqueItems.sort((a, b) =>
    b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id)
  );
  const page = filtered.slice(0, limit);
  const last = page[page.length - 1];
  res.json({
    items: page.map((item) => ({ ...item, createdAt: item.createdAt.toISOString() })),
    nextCursor: filtered.length > limit && last
      ? encodeURIComponent(`${last.createdAt.toISOString()}|${last.id}`)
      : null,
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

  const [likes, postLikes, postComments, profileComments, searches, unreadMessages, unreadGroupMessages, unreadDirectChatRequests, unreadGroupMatches] = await Promise.all([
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
    profile?.messageNotificationsEnabled !== false
      ? db.select({ value: count() }).from(datingGroupMessagesTable)
          .innerJoin(datingGroupMatchesTable, eq(datingGroupMessagesTable.groupMatchId, datingGroupMatchesTable.id))
          .innerJoin(datingGroupMembersTable, and(
            or(eq(datingGroupMembersTable.groupId, datingGroupMatchesTable.groupA), eq(datingGroupMembersTable.groupId, datingGroupMatchesTable.groupB)),
            eq(datingGroupMembersTable.userId, userId),
            eq(datingGroupMembersTable.status, "active"),
          ))
          .where(and(
            ne(datingGroupMessagesTable.senderId, userId),
            eq(datingGroupMatchesTable.status, "active"),
            gt(datingGroupMessagesTable.createdAt, since),
          ))
      : Promise.resolve([{ value: 0 }]),
    profile?.messageNotificationsEnabled !== false
      ? db.select({ value: count() }).from(groupDirectChatRequestsTable)
          .where(and(
            eq(groupDirectChatRequestsTable.recipientId, userId),
            eq(groupDirectChatRequestsTable.status, "pending"),
            gt(groupDirectChatRequestsTable.createdAt, since),
          ))
      : Promise.resolve([{ value: 0 }]),
    profile?.activityNotificationsEnabled !== false
      ? db.select({ value: sql<number>`count(DISTINCT ${datingGroupMatchesTable.id})` }).from(datingGroupMatchesTable)
          .innerJoin(datingGroupMembersTable, and(
            or(eq(datingGroupMembersTable.groupId, datingGroupMatchesTable.groupA), eq(datingGroupMembersTable.groupId, datingGroupMatchesTable.groupB)),
            eq(datingGroupMembersTable.userId, userId),
            eq(datingGroupMembersTable.status, "active"),
          ))
          .where(and(eq(datingGroupMatchesTable.status, "active"), gt(datingGroupMatchesTable.createdAt, since)))
      : Promise.resolve([{ value: 0 }]),
  ]);

  const activityUnread = profile?.activityNotificationsEnabled === false
    ? 0
    : [likes, postLikes, postComments, profileComments, searches, unreadGroupMatches].reduce((sum, rows) => sum + Number(rows[0]?.value ?? 0), 0);
  const unreadCount = activityUnread + Number(unreadMessages[0]?.value ?? 0) + Number(unreadGroupMessages[0]?.value ?? 0) + Number(unreadDirectChatRequests[0]?.value ?? 0);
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


// Browser Web Push setup. Only known push-service origins are accepted so
// authenticated users cannot turn this endpoint into a server-side request proxy.
const ALLOWED_PUSH_HOSTS = [
  "fcm.googleapis.com",
  "fcm-xmpp.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com",
  "wns.windows.com",
];

function isValidPushEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      (ALLOWED_PUSH_HOSTS.includes(url.hostname) || ALLOWED_PUSH_HOSTS.some((host) => url.hostname.endsWith("." + host)));
  } catch {
    return false;
  }
}

function isValidPushKey(value: unknown, minLength: number, maxLength: number): value is string {
  return typeof value === "string" && value.length >= minLength && value.length <= maxLength &&
    /^[A-Za-z0-9_-]+$/.test(value);
}

// Public VAPID key is not a secret, but returning it through an authenticated
// route keeps the browser setup tied to an active KINN account.
router.get("/notifications/web-push/public-key", requireAuth, (_req, res) => {
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY;
  if (!publicKey) {
    res.status(503).json({ error: "push_not_configured", message: "Browser notifications are not configured yet." });
    return;
  }
  res.json({ publicKey });
});

router.put("/notifications/web-push/subscription", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { endpoint, keys } = req.body ?? {};
  if (!isValidPushEndpoint(endpoint) ||
      !keys || !isValidPushKey(keys.p256dh, 80, 120) ||
      !isValidPushKey(keys.auth, 16, 64)) {
    res.status(400).json({ error: "bad_request", message: "Invalid browser push subscription." });
    return;
  }

  const [profile] = await db.select({ enabled: profilesTable.pushNotificationsEnabled })
    .from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
  if (!profile || !profile.enabled) {
    res.status(403).json({ error: "push_disabled", message: "Push notifications are disabled for this account." });
    return;
  }

  const [existing] = await db.select({ id: pushSubscriptionsTable.id, userId: pushSubscriptionsTable.userId })
    .from(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.endpoint, endpoint)).limit(1);
  if (existing && existing.userId !== userId) {
    res.status(409).json({ error: "subscription_in_use", message: "This browser subscription is linked to another account. Sign out there first." });
    return;
  }

  const now = new Date();
  if (existing) {
    await db.update(pushSubscriptionsTable)
      .set({ p256dh: keys.p256dh, auth: keys.auth, updatedAt: now })
      .where(and(eq(pushSubscriptionsTable.id, existing.id), eq(pushSubscriptionsTable.userId, userId)));
  } else {
    await db.insert(pushSubscriptionsTable).values({
      userId, endpoint, p256dh: keys.p256dh, auth: keys.auth, updatedAt: now,
    });
  }
  res.json({ success: true });
});

router.delete("/notifications/web-push/subscription", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const endpoint = req.body?.endpoint;
  if (!isValidPushEndpoint(endpoint)) {
    res.status(400).json({ error: "bad_request", message: "A valid browser push endpoint is required." });
    return;
  }
  await db.delete(pushSubscriptionsTable).where(and(
    eq(pushSubscriptionsTable.userId, userId),
    eq(pushSubscriptionsTable.endpoint, endpoint),
  ));
  res.json({ success: true });
});

export default router;
