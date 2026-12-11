import { Router } from "express";
import { eq, and, or, ne, sql, notExists, count, inArray, asc } from "drizzle-orm";
import {
  db,
  profilesTable,
  reportsTable,
  matchesTable,
  profilePhotosTable,
  talkRequestsTable,
  hiddenProfilesTable,
  interestsTable,
} from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { getStorageAdmin } from "../lib/storage.js";
import { logger } from "../lib/logger.js";
import { containsExternalLink } from "../lib/contentPolicy.js";

const router = Router();

function isRequestsEnabled(): boolean {
  return process.env.REQUESTS_ENABLED !== "false" && process.env.REQUESTS_ENABLED !== "0";
}

function isActiveMember(profile: {
  accountStatus?: string | null;
  profileActive?: boolean | null;
  profilePaused?: boolean | null;
}): boolean {
  return profile.accountStatus !== "banned" && profile.accountStatus !== "suspended" &&
    profile.profileActive !== false && profile.profilePaused !== true;
}

function calculateAge(dateOfBirth: string | Date): number {
  const dob = new Date(dateOfBirth);
  if (isNaN(dob.getTime())) return 18;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
  return isNaN(age) ? 18 : age;
}

// GET /requests/pending — Pending "wants to talk" requests for current member
router.get("/requests/pending", requireAuth, async (req, res) => {
  if (!isRequestsEnabled()) {
    res.status(404).json({
      code: "FEATURE_DISABLED",
      error: "feature_disabled",
      message: "Requests feature is disabled",
    });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const [viewer] = await db.select().from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);

  if (!viewer || !isActiveMember(viewer)) {
    res.status(403).json({
      error: "forbidden",
      code: "VIEWER_NOT_ELIGIBLE",
      message: "An active account is required",
    });
    return;
  }

  // Visibility conditions for senders of pending requests:
  // - Request is pending and unexpired
  // - Sender is active
  // - Intent is informational and does not restrict requests
  // - Matchable under hidden tier & crossing rules
  // - Neither has reported or blocked the other
  // - Not already matched
  const conditions = [
    eq(talkRequestsTable.receiverId, userId),
    // Respect one-way hidden-person choices from either side.
    notExists(db.select().from(hiddenProfilesTable).where(and(
      eq(hiddenProfilesTable.userId, userId),
      eq(hiddenProfilesTable.hiddenUserId, profilesTable.id)
    ))),
    notExists(db.select().from(hiddenProfilesTable).where(and(
      eq(hiddenProfilesTable.userId, profilesTable.id),
      eq(hiddenProfilesTable.hiddenUserId, userId)
    ))),
    eq(talkRequestsTable.status, "pending"),
    sql`${talkRequestsTable.expiresAt} > now()`,

    // Sender active
    eq(profilesTable.accountStatus, "active"),
    eq(profilesTable.profileActive, true),
    sql`(${profilesTable.profilePaused} IS FALSE OR ${profilesTable.profilePaused} IS NULL)`,

    // Neither has reported or blocked the other
    notExists(
      db
        .select()
        .from(reportsTable)
        .where(
          or(
            and(eq(reportsTable.reporterId, userId), eq(reportsTable.reportedId, profilesTable.id)),
            and(eq(reportsTable.reporterId, profilesTable.id), eq(reportsTable.reportedId, userId))
          )
        )
    ),

    // No existing active match
    notExists(
      db
        .select()
        .from(matchesTable)
        .where(
          or(
            and(eq(matchesTable.userA, userId), eq(matchesTable.userB, profilesTable.id)),
            and(eq(matchesTable.userA, profilesTable.id), eq(matchesTable.userB, userId))
          )
        )
    ),
  ];

  const pendingRows = await db
    .select({
      id: talkRequestsTable.id,
      message: talkRequestsTable.message,
      senderId: talkRequestsTable.senderId,
      createdAt: talkRequestsTable.createdAt,
      senderFullName: profilesTable.fullName,
      senderDateOfBirth: profilesTable.dateOfBirth,
      senderCampusName: profilesTable.campusName,
      senderFaculty: profilesTable.faculty,
      senderCity: profilesTable.city,
      senderDistrict: profilesTable.district,
      senderBio: profilesTable.bio,
      senderTags: profilesTable.tags,
      senderSelfieStatus: profilesTable.selfieStatus,
    })
    .from(talkRequestsTable)
    .innerJoin(profilesTable, eq(talkRequestsTable.senderId, profilesTable.id))
    .where(and(...conditions))
    .orderBy(asc(talkRequestsTable.createdAt))
    .limit(10);

  const senderIds = pendingRows.map((r) => r.senderId);

  // Batch query photos
  const photoRows =
    senderIds.length > 0
      ? await db
          .select({
            userId: profilePhotosTable.userId,
            storagePath: profilePhotosTable.storagePath,
            publicUrl: profilePhotosTable.publicUrl,
          })
          .from(profilePhotosTable)
          .where(inArray(profilePhotosTable.userId, senderIds))
          .orderBy(asc(profilePhotosTable.sortOrder))
      : [];

  const admin = getStorageAdmin();
  const photoMap = new Map<string, string>();
  for (const p of photoRows) {
    if (!photoMap.has(p.userId)) {
      if (admin && p.storagePath) {
        try {
          const { data } = await admin.storage.from("profile-photos").createSignedUrl(p.storagePath, 300);
          if (data?.signedUrl) {
            photoMap.set(p.userId, data.signedUrl);
            continue;
          }
        } catch {
          // fallback
        }
      }
      if (!p.storagePath && p.publicUrl) {
        photoMap.set(p.userId, p.publicUrl);
      }
    }
  }

  // Strip private data: only first name, age, campus, faculty, city, bio, tags.
  // NEVER return hidden_tier, scores, full name, phone, email, or date of birth.
  const requests = pendingRows.map((r) => {
    const rawName = r.senderFullName?.trim() ?? "kinn Member";
    const firstName = rawName.split(" ")[0] ?? "Member";
    const age = r.senderDateOfBirth ? calculateAge(r.senderDateOfBirth) : null;

    return {
      id: r.id,
      message: r.message ?? null,
      senderId: r.senderId,
      firstName,
      age,
      campusName: r.senderCampusName ?? null,
      faculty: r.senderFaculty ?? null,
      city: r.senderCity ?? null,
      district: r.senderDistrict ?? null,
      bio: r.senderBio ?? null,
      tags: (r.senderTags as string[]) ?? [],
      photoUrl: photoMap.get(r.senderId) ?? null,
      isVerified: r.senderSelfieStatus === "verified",
      createdAt: r.createdAt.toISOString(),
    };
  });

  res.json(requests);
});

// POST /requests — Send a "wants to talk" request
router.post("/requests", requireAuth, async (req, res) => {
  if (!isRequestsEnabled()) {
    res.status(404).json({
      code: "FEATURE_DISABLED",
      error: "feature_disabled",
      message: "Requests feature is disabled",
    });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const { toUserId } = req.body as { toUserId?: string };

  if (!toUserId || toUserId === userId) {
    res.status(400).json({ error: "bad_request", message: "Valid toUserId is required" });
    return;
  }

  const [viewer] = await db.select().from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
  if (!viewer || !isActiveMember(viewer)) {
    res.status(403).json({
      error: "forbidden",
      code: "VIEWER_NOT_ELIGIBLE",
      message: "An active account is required",
    });
    return;
  }

  // Check rate limit: REQUEST_DAILY_LIMIT (default 5)
  const REQUEST_DAILY_LIMIT = Number(process.env.REQUEST_DAILY_LIMIT ?? 5);
  const [dailyCount] = await db
    .select({ count: count() })
    .from(talkRequestsTable)
    .where(
      and(
        eq(talkRequestsTable.senderId, userId),
        sql`${talkRequestsTable.createdAt} >= CURRENT_DATE`
      )
    );

  if ((dailyCount?.count ?? 0) >= REQUEST_DAILY_LIMIT) {
    res.status(429).json({
      code: "REQUEST_DAILY_LIMIT",
      error: "rate_limited",
      message: "Daily request limit reached.",
    });
    return;
  }

  // Check duplicate pending request
  const existingPending = await db
    .select()
    .from(talkRequestsTable)
    .where(
      and(
        eq(talkRequestsTable.senderId, userId),
        eq(talkRequestsTable.receiverId, toUserId),
        eq(talkRequestsTable.status, "pending")
      )
    )
    .limit(1);

  if (existingPending.length > 0) {
    res.status(400).json({
      code: "DUPLICATE_REQUEST",
      error: "bad_request",
      message: "A request is already pending.",
    });
    return;
  }

  // Check already matched
  const existingMatch = await db
    .select()
    .from(matchesTable)
    .where(
      or(
        and(eq(matchesTable.userA, userId), eq(matchesTable.userB, toUserId)),
        and(eq(matchesTable.userA, toUserId), eq(matchesTable.userB, userId))
      )
    )
    .limit(1);

  if (existingMatch.length > 0) {
    res.status(400).json({
      code: "ALREADY_MATCHED",
      error: "bad_request",
      message: "Already matched with this member.",
    });
    return;
  }

  // Verify active-account eligibility only; intent never blocks a request.
  const [recipient] = await db.select().from(profilesTable).where(eq(profilesTable.id, toUserId)).limit(1);
  if (!recipient || !isActiveMember(recipient)) {
    res.status(400).json({ error: "bad_request", message: "Recipient is not eligible" });
    return;
  }

  // Insert request
  const [inserted] = await db
    .insert(talkRequestsTable)
    .values({
      senderId: userId,
      receiverId: toUserId,
      status: "pending",
    })
    .returning({ id: talkRequestsTable.id });

  res.status(201).json({
    success: true,
    requestId: inserted.id,
  });
});

// POST /requests/follow-up — Send a personal text with a renewed request to someone already liked.
router.post("/requests/follow-up", requireAuth, async (req, res) => {
  if (!isRequestsEnabled()) {
    res.status(404).json({ code: "FEATURE_DISABLED", error: "feature_disabled", message: "Requests feature is disabled" });
    return;
  }
  const userId = (req as AuthedRequest).userId;
  const { toUserId, message } = req.body as { toUserId?: string; message?: string };
  const cleanMessage = typeof message === "string" ? message.trim() : "";
  if (!toUserId || toUserId === userId || cleanMessage.length < 2 || cleanMessage.length > 500 || containsExternalLink(cleanMessage)) {
    res.status(400).json({ error: "bad_request", code: "INVALID_FOLLOW_UP", message: "Write a message between 2 and 500 characters. Links are not allowed." });
    return;
  }

  const [viewer, recipient, existingLike, existingMatch, pending, hiddenChoice, report] = await Promise.all([
    db.select().from(profilesTable).where(eq(profilesTable.id, userId)).limit(1),
    db.select().from(profilesTable).where(eq(profilesTable.id, toUserId)).limit(1),
    db.select({ id: interestsTable.id }).from(interestsTable)
      .where(and(eq(interestsTable.fromUser, userId), eq(interestsTable.toUser, toUserId))).limit(1),
    db.select({ id: matchesTable.id }).from(matchesTable).where(or(
      and(eq(matchesTable.userA, userId), eq(matchesTable.userB, toUserId)),
      and(eq(matchesTable.userA, toUserId), eq(matchesTable.userB, userId))
    )).limit(1),
    db.select({ id: talkRequestsTable.id }).from(talkRequestsTable).where(and(
      eq(talkRequestsTable.senderId, userId),
      eq(talkRequestsTable.receiverId, toUserId),
      eq(talkRequestsTable.status, "pending"),
      sql`${talkRequestsTable.expiresAt} > now()`
    )).limit(1),
    db.select({ id: hiddenProfilesTable.id }).from(hiddenProfilesTable).where(or(
      and(eq(hiddenProfilesTable.userId, userId), eq(hiddenProfilesTable.hiddenUserId, toUserId)),
      and(eq(hiddenProfilesTable.userId, toUserId), eq(hiddenProfilesTable.hiddenUserId, userId))
    )).limit(1),
    db.select({ id: reportsTable.id }).from(reportsTable).where(or(
      and(eq(reportsTable.reporterId, userId), eq(reportsTable.reportedId, toUserId)),
      and(eq(reportsTable.reporterId, toUserId), eq(reportsTable.reportedId, userId))
    )).limit(1),
  ]);

  if (!viewer[0] || !isActiveMember(viewer[0]) || !recipient[0] || !isActiveMember(recipient[0])) {
    res.status(403).json({ error: "forbidden", code: "MEMBER_NOT_ELIGIBLE", message: "Both accounts must be active." });
    return;
  }
  if (!existingLike[0]) {
    res.status(403).json({ error: "forbidden", code: "LIKE_REQUIRED", message: "You can only send a follow-up to someone you have liked." });
    return;
  }
  if (existingMatch[0]) {
    res.status(409).json({ error: "conflict", code: "ALREADY_MATCHED", message: "You are already matched." });
    return;
  }
  if (hiddenChoice[0] || report[0]) {
    res.status(403).json({ error: "forbidden", code: "CONNECTION_UNAVAILABLE", message: "This connection is no longer available." });
    return;
  }
  // If the original request is still pending, attach this renewed message to it.
  // This lets the sender follow up without creating duplicate pending cards.
  if (pending[0]) {
    await db.update(talkRequestsTable).set({
      message: cleanMessage,
      updatedAt: new Date(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    }).where(eq(talkRequestsTable.id, pending[0].id));
    res.json({ success: true, requestId: pending[0].id, updated: true });
    return;
  }

  const REQUEST_DAILY_LIMIT = Number(process.env.REQUEST_DAILY_LIMIT ?? 5);
  const [dailyCount] = await db.select({ count: count() }).from(talkRequestsTable).where(and(
    eq(talkRequestsTable.senderId, userId),
    sql`${talkRequestsTable.createdAt} >= CURRENT_DATE`
  ));
  if ((dailyCount?.count ?? 0) >= REQUEST_DAILY_LIMIT) {
    res.status(429).json({ code: "REQUEST_DAILY_LIMIT", error: "rate_limited", message: "Daily request limit reached." });
    return;
  }

  const [inserted] = await db.insert(talkRequestsTable).values({
    senderId: userId,
    receiverId: toUserId,
    status: "pending",
    message: cleanMessage,
  }).returning({ id: talkRequestsTable.id });

  res.status(201).json({ success: true, requestId: inserted.id });
});

// POST /requests/:requestId/accept — Accept "wants to talk" request and create match
router.post("/requests/:requestId/accept", requireAuth, async (req, res) => {
  if (!isRequestsEnabled()) {
    res.status(404).json({
      code: "FEATURE_DISABLED",
      error: "feature_disabled",
      message: "Requests feature is disabled",
    });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const requestId = req.params["requestId"] as string;

  const [requestRow] = await db
    .select()
    .from(talkRequestsTable)
    .where(
      and(
        eq(talkRequestsTable.id, requestId),
        eq(talkRequestsTable.receiverId, userId),
        eq(talkRequestsTable.status, "pending")
      )
    )
    .limit(1);

  if (!requestRow) {
    res.status(404).json({ error: "not_found", message: "Request not found or not pending" });
    return;
  }

  // Update status to accepted
  await db
    .update(talkRequestsTable)
    .set({
      status: "accepted",
      updatedAt: new Date(),
    })
    .where(eq(talkRequestsTable.id, requestId));

  // Check if match already exists
  const existingMatch = await db
    .select()
    .from(matchesTable)
    .where(
      or(
        and(eq(matchesTable.userA, requestRow.senderId), eq(matchesTable.userB, userId)),
        and(eq(matchesTable.userA, userId), eq(matchesTable.userB, requestRow.senderId))
      )
    )
    .limit(1);

  let matchId = existingMatch[0]?.id;

  if (!matchId) {
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
    const assignedFirstUser = Math.random() > 0.5 ? userId : requestRow.senderId;

    const [newMatch] = await db
      .insert(matchesTable)
      .values({
        userA: requestRow.senderId,
        userB: userId,
        assignedFirstUser,
        expiresAt,
      })
      .returning({ id: matchesTable.id });

    matchId = newMatch.id;
  }

  res.json({
    success: true,
    matchId,
  });
});

// POST /requests/:requestId/decline — Decline "wants to talk" request
router.post("/requests/:requestId/decline", requireAuth, async (req, res) => {
  if (!isRequestsEnabled()) {
    res.status(404).json({
      code: "FEATURE_DISABLED",
      error: "feature_disabled",
      message: "Requests feature is disabled",
    });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const requestId = req.params["requestId"] as string;

  const [requestRow] = await db
    .select()
    .from(talkRequestsTable)
    .where(
      and(
        eq(talkRequestsTable.id, requestId),
        eq(talkRequestsTable.receiverId, userId),
        eq(talkRequestsTable.status, "pending")
      )
    )
    .limit(1);

  if (!requestRow) {
    res.status(404).json({ error: "not_found", message: "Request not found or not pending" });
    return;
  }

  // Update status to declined (double-blind, no notification to sender)
  await db
    .update(talkRequestsTable)
    .set({
      status: "declined",
      updatedAt: new Date(),
    })
    .where(eq(talkRequestsTable.id, requestId));

  res.json({
    success: true,
  });
});

export default router;
