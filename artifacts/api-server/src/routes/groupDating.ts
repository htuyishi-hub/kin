import { Router } from "express";
import { and, eq, gt, inArray, desc, sql, or, ne } from "drizzle-orm";
import {
  db,
  profilesTable,
  datingGroupsTable,
  datingGroupMembersTable,
  datingGroupInvitesTable,
  datingGroupLikesTable,
  datingGroupMatchesTable,
  datingGroupMessagesTable,
  groupDirectChatRequestsTable,
  matchesTable,
  reportsTable,
} from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { sendPushNotification } from "../lib/notifications.js";
import { broadcastToGroupMatch } from "../lib/ws-manager.js";
import { containsExternalLink } from "../lib/contentPolicy.js";

const router = Router();
const INVITE_TTL_MS = 48 * 60 * 60 * 1000;
const MAX_HANGOUT_MEMBERS = 8;

function featureEnabled(): boolean {
  return process.env.GROUP_DATING_ENABLED === "true";
}

router.use((_req, res, next) => {
  if (!featureEnabled()) {
    res.status(404).json({
      error: "feature_disabled",
      code: "GROUP_DATING_DISABLED",
      message: "Group dating is not available yet.",
    });
    return;
  }
  next();
});

function calculateAge(dateOfBirth: string | Date | null | undefined): number | null {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  if (now.getMonth() < dob.getMonth() || (now.getMonth() === dob.getMonth() && now.getDate() < dob.getDate())) age--;
  return age;
}

async function getEligibleProfile(userId: string) {
  const [profile] = await db.select().from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
  if (!profile) return { profile: null, error: "PROFILE_NOT_FOUND" as const };
  const verified = profile.accountStatus === "active" &&
    profile.profileActive !== false &&
    profile.profilePaused !== true &&
    (profile.isVerified === true || profile.institutionVerified === true ||
      Boolean(profile.invitedByProfile) || (profile.vouchCount ?? 0) >= 1);
  if (!verified) return { profile: null, error: "ACTIVE_VERIFIED_MEMBER_REQUIRED" as const };
  if (profile.verifiedAdult !== true || (calculateAge(profile.dateOfBirth) ?? 0) < 18) {
    return { profile: null, error: "AGE_VERIFICATION_REQUIRED" as const };
  }
  return { profile, error: null };
}

router.use(requireAuth, async (req, res, next) => {
  const { profile, error } = await getEligibleProfile((req as AuthedRequest).userId);
  if (!profile) {
    res.status(403).json({ error: "forbidden", code: error, message: "An active, verified adult KINN account is required for group dating." });
    return;
  }
  next();
});

async function getActiveMemberCount(groupId: string): Promise<number> {
  const [row] = await db.select({ count: sql<number>`count(*)::int` })
    .from(datingGroupMembersTable)
    .where(and(eq(datingGroupMembersTable.groupId, groupId), eq(datingGroupMembersTable.status, "active")));
  return Number(row?.count ?? 0);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

// GET /group-dating/groups — groups the signed-in member belongs to.
router.get("/group-dating/groups", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const rows = await db.select({
    group: datingGroupsTable,
    membership: datingGroupMembersTable,
  }).from(datingGroupMembersTable)
    .innerJoin(datingGroupsTable, eq(datingGroupsTable.id, datingGroupMembersTable.groupId))
    .where(and(eq(datingGroupMembersTable.userId, userId), eq(datingGroupMembersTable.status, "active")))
    .orderBy(desc(datingGroupsTable.updatedAt));

  const groupIds = rows.map((row) => row.group.id);
  const counts = groupIds.length
    ? await db.select({
        groupId: datingGroupMembersTable.groupId,
        count: sql<number>`count(*)::int`,
      }).from(datingGroupMembersTable)
        .where(and(inArray(datingGroupMembersTable.groupId, groupIds), eq(datingGroupMembersTable.status, "active")))
        .groupBy(datingGroupMembersTable.groupId)
    : [];
  const countMap = new Map(counts.map((row) => [row.groupId, Number(row.count)]));
  res.json(rows.map(({ group, membership }) => ({
    id: group.id,
    name: group.name,
    groupType: group.groupType,
    activity: group.activity,
    activityAt: group.activityAt?.toISOString() ?? null,
    activityLocation: group.activityLocation,
    description: group.description,
    city: group.city,
    vibe: group.vibe,
    status: group.status,
    memberCount: countMap.get(group.id) ?? 0,
    myRole: membership.role,
    createdAt: group.createdAt.toISOString(),
  })));
});

// GET /group-dating/groups/:groupId/people — active members of a group the caller belongs to.
router.get("/group-dating/groups/:groupId/people", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const groupId = String(req.params.groupId);
  if (!isUuid(groupId)) { res.status(400).json({ error: "bad_request", code: "INVALID_GROUP_ID" }); return; }
  const membership = await getMembership(groupId, userId);
  if (!membership) { res.status(403).json({ error: "forbidden", code: "GROUP_MEMBERSHIP_REQUIRED" }); return; }
  const members = await db.select({
    id: profilesTable.id,
    name: profilesTable.fullName,
    role: datingGroupMembersTable.role,
    joinedAt: datingGroupMembersTable.joinedAt,
  }).from(datingGroupMembersTable)
    .innerJoin(profilesTable, eq(datingGroupMembersTable.userId, profilesTable.id))
    .where(and(eq(datingGroupMembersTable.groupId, groupId), eq(datingGroupMembersTable.status, "active")))
    .orderBy(datingGroupMembersTable.joinedAt);
  res.json({ members: members.map((member) => ({
    id: member.id,
    name: member.name?.trim().split(/\s+/)[0] || "KINN member",
    role: member.role,
    joinedAt: member.joinedAt.toISOString(),
  })) });
});

// DELETE /group-dating/groups/:groupId/members/:memberId — owner removes a member.
router.delete("/group-dating/groups/:groupId/members/:memberId", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const groupId = String(req.params.groupId);
  const memberId = String(req.params.memberId);
  if (!isUuid(groupId) || !isUuid(memberId)) {
    res.status(400).json({ error: "bad_request", code: "INVALID_GROUP_MEMBER" });
    return;
  }
  if (memberId === userId) {
    res.status(400).json({ error: "bad_request", code: "USE_LEAVE_GROUP" });
    return;
  }
  const result = await db.transaction(async (tx) => {
    const [group] = await tx.select({ id: datingGroupsTable.id })
      .from(datingGroupsTable)
      .where(and(eq(datingGroupsTable.id, groupId), eq(datingGroupsTable.status, "active")))
      .limit(1)
      .for("update");
    if (!group) return { error: "GROUP_NOT_FOUND" as const };
    const [owner] = await tx.select().from(datingGroupMembersTable)
      .where(and(eq(datingGroupMembersTable.groupId, groupId), eq(datingGroupMembersTable.userId, userId), eq(datingGroupMembersTable.status, "active")))
      .limit(1);
    if (!owner || owner.role !== "owner") return { error: "GROUP_OWNER_REQUIRED" as const };
    const [target] = await tx.select().from(datingGroupMembersTable)
      .where(and(eq(datingGroupMembersTable.groupId, groupId), eq(datingGroupMembersTable.userId, memberId), eq(datingGroupMembersTable.status, "active")))
      .limit(1);
    if (!target) return { error: "MEMBER_NOT_FOUND" as const };
    await tx.update(datingGroupMembersTable).set({ status: "removed" })
      .where(eq(datingGroupMembersTable.id, target.id));
    // Revoke outstanding group-wide invite codes after a membership change.
    await tx.update(datingGroupInvitesTable).set({ expiresAt: new Date() })
      .where(and(eq(datingGroupInvitesTable.groupId, groupId), gt(datingGroupInvitesTable.expiresAt, new Date())));
    await tx.update(datingGroupsTable).set({ updatedAt: new Date() })
      .where(eq(datingGroupsTable.id, groupId));
    return { removed: true as const };
  });
  if ("error" in result) {
    const status = result.error === "GROUP_NOT_FOUND" || result.error === "MEMBER_NOT_FOUND" ? 404 : 403;
    res.status(status).json({ error: "member_not_removed", code: result.error });
    return;
  }
  const [removedMember] = await db.select({
    language: profilesTable.language,
    pushNotificationToken: profilesTable.pushNotificationToken,
    pushNotificationsEnabled: profilesTable.pushNotificationsEnabled,
    activityNotificationsEnabled: profilesTable.activityNotificationsEnabled,
  }).from(profilesTable).where(eq(profilesTable.id, memberId)).limit(1);
  if (removedMember?.pushNotificationToken && removedMember.pushNotificationsEnabled !== false && removedMember.activityNotificationsEnabled !== false) {
    void sendPushNotification({
      to: removedMember.pushNotificationToken,
      title: removedMember.language === "rw" ? "Wakuwe mu itsinda" : "Group membership updated",
      body: removedMember.language === "rw" ? "Ntukiri mu itsinda rya KINN." : "You are no longer a member of this KINN group.",
      data: { screen: "group_dating", groupId },
    }).catch(() => undefined);
  }
  res.json({ removed: true, groupId, memberId });
});

// POST /group-dating/groups — create a Double Date pair or a Group Hangout.
router.post("/group-dating/groups", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { profile, error } = await getEligibleProfile(userId);
  if (!profile) {
    res.status(error === "PROFILE_NOT_FOUND" ? 404 : 403).json({
      error: "forbidden",
      code: error,
      message: error === "AGE_VERIFICATION_REQUIRED"
        ? "Verified adult status is required for group dating."
        : "An active verified KINN account is required.",
    });
    return;
  }

  const body = req.body as {
    groupType?: string;
    name?: string;
    description?: string;
    city?: string;
    vibe?: string;
    activity?: string;
    activityAt?: string;
    activityLocation?: string;
  };
  const groupType = body.groupType ?? "pair";
  if (groupType !== "pair" && groupType !== "hangout") {
    res.status(400).json({ error: "bad_request", code: "INVALID_GROUP_TYPE" });
    return;
  }

  const city = typeof body.city === "string" ? body.city.trim().slice(0, 100) : (profile.city ?? "").trim();
  if (!city) {
    res.status(400).json({ error: "bad_request", code: "CITY_REQUIRED", message: "Add a city to your profile or this group." });
    return;
  }
  const activityAt = body.activityAt ? new Date(body.activityAt) : null;
  if (groupType === "hangout") {
    if (!body.activity?.trim() || !activityAt || Number.isNaN(activityAt.getTime()) || activityAt.getTime() <= Date.now()) {
      res.status(400).json({ error: "bad_request", code: "HANGOUT_DETAILS_REQUIRED", message: "Choose an activity and a future date and time." });
      return;
    }
    if (activityAt.getTime() > Date.now() + 90 * 24 * 60 * 60 * 1000) {
      res.status(400).json({ error: "bad_request", code: "HANGOUT_TOO_FAR_AHEAD", message: "Choose a date within the next 90 days." });
      return;
    }
  }

  const name = (body.name?.trim() || (groupType === "pair" ? "Double Date" : "Group Hangout")).slice(0, 80);
  const { group, invite } = await db.transaction(async (tx) => {
    const [createdGroup] = await tx.insert(datingGroupsTable).values({
      name,
      groupType,
      activity: groupType === "hangout" ? body.activity!.trim().slice(0, 100) : null,
      activityAt: groupType === "hangout" ? activityAt : null,
      activityLocation: body.activityLocation?.trim().slice(0, 120) || null,
      description: body.description?.trim().slice(0, 500) ?? "",
      city,
      vibe: body.vibe?.trim().slice(0, 40) || "friends-first",
      createdBy: userId,
    }).returning();

    await tx.insert(datingGroupMembersTable).values({
      groupId: createdGroup.id,
      userId,
      role: "owner",
      status: "active",
    });

    const [createdInvite] = await tx.insert(datingGroupInvitesTable).values({
      groupId: createdGroup.id,
      invitedBy: userId,
      expiresAt: new Date(Date.now() + INVITE_TTL_MS),
    }).returning();
    return { group: createdGroup, invite: createdInvite };
  });

  res.status(201).json({
    id: group.id,
    name: group.name,
    groupType: group.groupType,
    city: group.city,
    activity: group.activity,
    activityAt: group.activityAt?.toISOString() ?? null,
    inviteCode: invite.inviteCode,
    inviteExpiresAt: invite.expiresAt.toISOString(),
    memberCount: 1,
    capacity: groupType === "pair" ? 2 : MAX_HANGOUT_MEMBERS,
  });
});

// POST /group-dating/groups/:groupId/invites — only current members can invite.
router.post("/group-dating/groups/:groupId/invites", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const groupId = String(req.params.groupId);
  if (!isUuid(groupId)) {
    res.status(400).json({ error: "bad_request", code: "INVALID_GROUP_ID" });
    return;
  }
  const [membership] = await db.select().from(datingGroupMembersTable)
    .where(and(eq(datingGroupMembersTable.groupId, groupId), eq(datingGroupMembersTable.userId, userId), eq(datingGroupMembersTable.status, "active")))
    .limit(1);
  if (!membership) {
    res.status(403).json({ error: "forbidden", code: "GROUP_MEMBERSHIP_REQUIRED" });
    return;
  }
  const [group] = await db.select().from(datingGroupsTable)
    .where(and(eq(datingGroupsTable.id, groupId), eq(datingGroupsTable.status, "active")))
    .limit(1);
  if (!group) {
    res.status(404).json({ error: "not_found", code: "GROUP_NOT_FOUND" });
    return;
  }
  const capacity = group.groupType === "pair" ? 2 : MAX_HANGOUT_MEMBERS;
  if (await getActiveMemberCount(groupId) >= capacity) {
    res.status(409).json({ error: "conflict", code: "GROUP_FULL" });
    return;
  }
  const [invite] = await db.insert(datingGroupInvitesTable).values({
    groupId,
    invitedBy: userId,
    expiresAt: new Date(Date.now() + INVITE_TTL_MS),
  }).returning();
  res.status(201).json({ inviteCode: invite.inviteCode, expiresAt: invite.expiresAt.toISOString() });
});

// POST /group-dating/invites/:inviteCode/accept
router.post("/group-dating/invites/:inviteCode/accept", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { profile, error } = await getEligibleProfile(userId);
  if (!profile) {
    res.status(error === "PROFILE_NOT_FOUND" ? 404 : 403).json({ error: "forbidden", code: error });
    return;
  }
  const inviteCode = String(req.params.inviteCode);
  if (!isUuid(inviteCode)) {
    res.status(400).json({ error: "bad_request", code: "INVALID_INVITE_CODE" });
    return;
  }
  const result = await db.transaction(async (tx) => {
    const [invite] = await tx.select().from(datingGroupInvitesTable)
      .where(and(eq(datingGroupInvitesTable.inviteCode, inviteCode), gt(datingGroupInvitesTable.expiresAt, new Date())))
      .limit(1)
      .for("update");
    if (!invite || invite.acceptedAt) return { error: "INVITE_INVALID" as const };
    if (invite.invitedBy === userId) return { error: "CANNOT_ACCEPT_OWN_INVITE" as const };

    const [group] = await tx.select().from(datingGroupsTable)
      .where(and(eq(datingGroupsTable.id, invite.groupId), eq(datingGroupsTable.status, "active")))
      .limit(1)
      .for("update");
    if (!group) return { error: "GROUP_NOT_FOUND" as const };

    const [existing] = await tx.select().from(datingGroupMembersTable)
      .where(and(eq(datingGroupMembersTable.groupId, group.id), eq(datingGroupMembersTable.userId, userId)))
      .limit(1);
    if (existing?.status === "active") return { error: "ALREADY_MEMBER" as const };

    const count = await tx.select({ count: sql<number>`count(*)::int` })
      .from(datingGroupMembersTable)
      .where(and(eq(datingGroupMembersTable.groupId, group.id), eq(datingGroupMembersTable.status, "active")));
    const capacity = group.groupType === "pair" ? 2 : MAX_HANGOUT_MEMBERS;
    if (Number(count[0]?.count ?? 0) >= capacity) return { error: "GROUP_FULL" as const };

    if (existing) {
      await tx.update(datingGroupMembersTable).set({ status: "active", role: "member", joinedAt: new Date() })
        .where(eq(datingGroupMembersTable.id, existing.id));
    } else {
      await tx.insert(datingGroupMembersTable).values({ groupId: group.id, userId, role: "member", status: "active" });
    }
    await tx.update(datingGroupInvitesTable).set({ acceptedAt: new Date() })
      .where(eq(datingGroupInvitesTable.id, invite.id));
    await tx.update(datingGroupsTable).set({ updatedAt: new Date() })
      .where(eq(datingGroupsTable.id, group.id));
    return { group };
  });

  if ("error" in result) {
    const status = result.error === "GROUP_NOT_FOUND" || result.error === "INVITE_INVALID" ? 404
      : result.error === "GROUP_FULL" || result.error === "ALREADY_MEMBER" ? 409 : 400;
    res.status(status).json({ error: "invite_not_accepted", code: result.error });
    return;
  }
  res.json({ accepted: true, groupId: result.group.id, groupType: result.group.groupType, name: result.group.name });
});


async function getMembership(groupId: string, userId: string) {
  const [membership] = await db.select().from(datingGroupMembersTable)
    .where(and(
      eq(datingGroupMembersTable.groupId, groupId),
      eq(datingGroupMembersTable.userId, userId),
      eq(datingGroupMembersTable.status, "active"),
    )).limit(1);
  return membership ?? null;
}

// GET /group-dating/discover — active groups in the member's city, excluding own groups and prior decisions.
router.get("/group-dating/discover", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { profile, error } = await getEligibleProfile(userId);
  if (!profile) { res.status(403).json({ error: "forbidden", code: error }); return; }
  const city = typeof req.query.city === "string" ? req.query.city.trim().slice(0, 100) : (profile.city ?? "").trim();
  if (!city) { res.status(400).json({ error: "bad_request", code: "CITY_REQUIRED" }); return; }

  const ownMemberships = await db.select({ groupId: datingGroupMembersTable.groupId })
    .from(datingGroupMembersTable)
    .where(and(eq(datingGroupMembersTable.userId, userId), eq(datingGroupMembersTable.status, "active")));
  const ownIds = ownMemberships.map((row) => row.groupId);
  if (!ownIds.length) { res.json({ groups: [] }); return; }

  const priorLikes = await db.select({ toGroupId: datingGroupLikesTable.toGroupId })
    .from(datingGroupLikesTable)
    .where(inArray(datingGroupLikesTable.fromGroupId, ownIds));
  const priorMatches = await db.select({ groupA: datingGroupMatchesTable.groupA, groupB: datingGroupMatchesTable.groupB })
    .from(datingGroupMatchesTable)
    .where(and(eq(datingGroupMatchesTable.status, "active"), or(
      inArray(datingGroupMatchesTable.groupA, ownIds),
      inArray(datingGroupMatchesTable.groupB, ownIds),
    )));
  const excluded = new Set([
    ...ownIds,
    ...priorLikes.map((row) => row.toGroupId),
    ...priorMatches.flatMap((row) => [row.groupA, row.groupB]),
  ]);
  const candidates = await db.select().from(datingGroupsTable)
    .where(and(eq(datingGroupsTable.city, city), eq(datingGroupsTable.status, "active")))
    .orderBy(desc(datingGroupsTable.updatedAt)).limit(100);
  const visible = [];
  for (const group of candidates) {
    if (excluded.has(group.id)) continue;
    const count = await getActiveMemberCount(group.id);
    const minimum = group.groupType === "pair" ? 2 : 3;
    if (count >= minimum) visible.push(group);
  }
  const results = [];
  for (const group of visible) {
    const members = await db.select({
      id: profilesTable.id,
      name: profilesTable.fullName,
      city: profilesTable.city,
    }).from(datingGroupMembersTable)
      .innerJoin(profilesTable, eq(datingGroupMembersTable.userId, profilesTable.id))
      .where(and(eq(datingGroupMembersTable.groupId, group.id), eq(datingGroupMembersTable.status, "active")));
    results.push({
      id: group.id, name: group.name, groupType: group.groupType,
      activity: group.activity, activityAt: group.activityAt?.toISOString() ?? null,
      activityLocation: group.activityLocation, description: group.description,
      city: group.city, vibe: group.vibe, memberCount: members.length,
      members: members.map((member) => ({ id: member.id, name: member.name?.trim().split(/\s+/)[0] || "KINN member" })),
    });
  }
  res.json({ groups: results });
});

// POST /group-dating/groups/:groupId/like — a like is sent on behalf of an active group member.
router.post("/group-dating/groups/:groupId/like", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const fromGroupId = String(req.params.groupId);
  const toGroupId = typeof req.body?.toGroupId === "string" ? req.body.toGroupId : "";
  if (!isUuid(fromGroupId) || !isUuid(toGroupId) || fromGroupId === toGroupId) {
    res.status(400).json({ error: "bad_request", code: "INVALID_GROUP_PAIR" }); return;
  }
  const membership = await getMembership(fromGroupId, userId);
  if (!membership) { res.status(403).json({ error: "forbidden", code: "GROUP_MEMBERSHIP_REQUIRED" }); return; }
  if (await getMembership(toGroupId, userId)) {
    res.status(409).json({ error: "conflict", code: "GROUPS_CANNOT_MATCH_WITH_SELF", message: "Your group cannot match with another group you belong to." });
    return;
  }
  const [fromGroup, toGroup] = await Promise.all([
    db.select().from(datingGroupsTable).where(and(eq(datingGroupsTable.id, fromGroupId), eq(datingGroupsTable.status, "active"))).limit(1),
    db.select().from(datingGroupsTable).where(and(eq(datingGroupsTable.id, toGroupId), eq(datingGroupsTable.status, "active"))).limit(1),
  ]);
  if (!fromGroup[0] || !toGroup[0]) { res.status(404).json({ error: "not_found", code: "GROUP_NOT_FOUND" }); return; }
  const [fromCount, toCount] = await Promise.all([getActiveMemberCount(fromGroupId), getActiveMemberCount(toGroupId)]);
  if (fromCount < (fromGroup[0].groupType === "pair" ? 2 : 3) || toCount < (toGroup[0].groupType === "pair" ? 2 : 3)) {
    res.status(409).json({ error: "conflict", code: "GROUP_NOT_READY", message: "Invite your group members before discovering or liking other groups." }); return;
  }
  if (fromGroup[0].city.toLowerCase() !== toGroup[0].city.toLowerCase()) {
    res.status(400).json({ error: "bad_request", code: "GROUPS_MUST_SHARE_CITY" }); return;
  }

  const result = await db.transaction(async (tx) => {
    // Lock both group rows in a stable order. Reciprocal likes submitted at the
    // same time must serialize so the second transaction sees the first like.
    const lockedGroups = await tx.select({ id: datingGroupsTable.id }).from(datingGroupsTable)
      .where(inArray(datingGroupsTable.id, [fromGroupId, toGroupId]))
      .orderBy(datingGroupsTable.id)
      .for("update");
    if (lockedGroups.length !== 2) return { error: "GROUP_NOT_FOUND" as const };
    await tx.insert(datingGroupLikesTable).values({ fromGroupId, toGroupId, createdBy: userId }).onConflictDoNothing();
    const [reciprocal] = await tx.select().from(datingGroupLikesTable)
      .where(and(eq(datingGroupLikesTable.fromGroupId, toGroupId), eq(datingGroupLikesTable.toGroupId, fromGroupId))).limit(1);
    if (!reciprocal) return { matched: false as const };
    const [groupA, groupB] = [fromGroupId, toGroupId].sort();
    const [createdMatch] = await tx.insert(datingGroupMatchesTable)
      .values({ groupA, groupB, status: "active" })
      .onConflictDoNothing()
      .returning({ id: datingGroupMatchesTable.id });
    const [match] = await tx.select().from(datingGroupMatchesTable)
      .where(and(eq(datingGroupMatchesTable.groupA, groupA), eq(datingGroupMatchesTable.groupB, groupB))).limit(1);
    return { matched: true as const, matchId: match.id, newlyMatched: Boolean(createdMatch) };
  });
  if ("error" in result) {
    res.status(404).json({ error: "not_found", code: result.error });
    return;
  }
  res.status(result.matched ? 200 : 201).json(result);

  if (result.matched && result.newlyMatched) {
    // Notify every active member on both sides so the group match is visible even
    // to members who were not online when the reciprocal like was sent.
    void (async () => {
      try {
        const recipientRows = await db.select({
          id: profilesTable.id,
          language: profilesTable.language,
          pushNotificationToken: profilesTable.pushNotificationToken,
          pushNotificationsEnabled: profilesTable.pushNotificationsEnabled,
          activityNotificationsEnabled: profilesTable.activityNotificationsEnabled,
        }).from(datingGroupMembersTable)
          .innerJoin(profilesTable, eq(datingGroupMembersTable.userId, profilesTable.id))
          .where(and(
            inArray(datingGroupMembersTable.groupId, [fromGroupId, toGroupId]),
            eq(datingGroupMembersTable.status, "active"),
          ));
        const recipients = Array.from(new Map(recipientRows.map((row) => [row.id, row])).values());
        await Promise.all(recipients.filter((row) =>
          row.pushNotificationToken &&
          row.pushNotificationsEnabled !== false &&
          row.activityNotificationsEnabled !== false
        ).map((row) => sendPushNotification({
          to: row.pushNotificationToken!,
          title: row.language === "rw" ? "Amatsinda yanyu yahujwe!" : "Your groups matched!",
          body: row.language === "rw" ? "Mushobora gutangira kuganira hamwe." : "Your shared group conversation is ready.",
          data: { groupMatchId: result.matchId, screen: "group_chat" },
        }).catch(() => undefined)));
      } catch {
        // Match creation must remain successful when push delivery is unavailable.
      }
    })();
  }
});

// GET /group-dating/matches — only matches belonging to one of the member's groups.
router.get("/group-dating/matches", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const memberships = await db.select({ groupId: datingGroupMembersTable.groupId })
    .from(datingGroupMembersTable)
    .where(and(eq(datingGroupMembersTable.userId, userId), eq(datingGroupMembersTable.status, "active")));
  const ids = memberships.map((row) => row.groupId);
  if (!ids.length) { res.json({ matches: [] }); return; }
  const rows = await db.select().from(datingGroupMatchesTable)
    .where(and(eq(datingGroupMatchesTable.status, "active"), or(
      inArray(datingGroupMatchesTable.groupA, ids),
      inArray(datingGroupMatchesTable.groupB, ids),
    ))).orderBy(desc(datingGroupMatchesTable.createdAt));
  res.json({ matches: rows });
});

// GET /group-dating/matches/:matchId/messages
router.get("/group-dating/matches/:matchId/messages", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const matchId = String(req.params.matchId);
  if (!isUuid(matchId)) { res.status(400).json({ error: "bad_request", code: "INVALID_MATCH_ID" }); return; }
  const [match] = await db.select().from(datingGroupMatchesTable)
    .where(and(eq(datingGroupMatchesTable.id, matchId), eq(datingGroupMatchesTable.status, "active"))).limit(1);
  if (!match) { res.status(404).json({ error: "not_found", code: "GROUP_MATCH_NOT_FOUND" }); return; }
  const [memberA, memberB] = await Promise.all([getMembership(match.groupA, userId), getMembership(match.groupB, userId)]);
  if (!memberA && !memberB) { res.status(403).json({ error: "forbidden", code: "GROUP_MATCH_MEMBERSHIP_REQUIRED" }); return; }
  const rawLimit = Number(req.query.limit ?? 50);
  const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.floor(rawLimit))) : 50;
  const rows = await db.select({
    id: datingGroupMessagesTable.id, senderId: datingGroupMessagesTable.senderId,
    text: datingGroupMessagesTable.text, createdAt: datingGroupMessagesTable.createdAt,
  }).from(datingGroupMessagesTable)
    .where(eq(datingGroupMessagesTable.groupMatchId, matchId))
    .orderBy(desc(datingGroupMessagesTable.createdAt)).limit(limit);
  res.json({ messages: rows.reverse().map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })) });
});

// POST /group-dating/matches/:matchId/messages
router.post("/group-dating/matches/:matchId/messages", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const matchId = String(req.params.matchId);
  const message = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!isUuid(matchId) || !message || message.length > 1000) {
    res.status(400).json({ error: "bad_request", code: "INVALID_MESSAGE", message: "Enter a message of 1–1000 characters." }); return;
  }
  if (containsExternalLink(message)) {
    res.status(400).json({ error: "bad_request", code: "LINKS_NOT_ALLOWED", message: "External links cannot be sent in group chat." }); return;
  }
  const [match] = await db.select().from(datingGroupMatchesTable)
    .where(and(eq(datingGroupMatchesTable.id, matchId), eq(datingGroupMatchesTable.status, "active"))).limit(1);
  if (!match) { res.status(404).json({ error: "not_found", code: "GROUP_MATCH_NOT_FOUND" }); return; }
  const [memberA, memberB] = await Promise.all([getMembership(match.groupA, userId), getMembership(match.groupB, userId)]);
  if (!memberA && !memberB) { res.status(403).json({ error: "forbidden", code: "GROUP_MATCH_MEMBERSHIP_REQUIRED" }); return; }
  const [created] = await db.insert(datingGroupMessagesTable).values({
    groupMatchId: matchId, senderId: userId, text: message,
  }).returning();
  const mappedMessage = { ...created, createdAt: created.createdAt.toISOString() };
  res.status(201).json(mappedMessage);
  broadcastToGroupMatch(matchId, { type: "new_group_message", groupMatchId: matchId, message: mappedMessage });

  // Notify every other active member of the matched groups; never include message text in push previews.
  try {
    const recipientRows = await db.select({
      id: profilesTable.id,
      fullName: profilesTable.fullName,
      language: profilesTable.language,
      pushNotificationToken: profilesTable.pushNotificationToken,
      pushNotificationsEnabled: profilesTable.pushNotificationsEnabled,
      messageNotificationsEnabled: profilesTable.messageNotificationsEnabled,
    }).from(datingGroupMembersTable)
      .innerJoin(profilesTable, eq(datingGroupMembersTable.userId, profilesTable.id))
      .where(and(
        inArray(datingGroupMembersTable.groupId, [match.groupA, match.groupB]),
        eq(datingGroupMembersTable.status, "active"),
        ne(datingGroupMembersTable.userId, userId),
      ));
    const uniqueRecipients = Array.from(new Map(recipientRows.map((row) => [row.id, row])).values());
    const sender = await db.select({ fullName: profilesTable.fullName })
      .from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
    const senderName = sender[0]?.fullName?.trim().split(/\s+/)[0] || "A group member";
    await Promise.all(uniqueRecipients.filter((row) =>
      row.pushNotificationToken && row.pushNotificationsEnabled !== false && row.messageNotificationsEnabled !== false
    ).map((row) => sendPushNotification({
      to: row.pushNotificationToken!,
      title: row.language === "rw" ? `Ubutumwa bushya buturutse kuri ${senderName}` : `New message from ${senderName}`,
      body: row.language === "rw" ? "Ubutumwa bushya mu itsinda" : "New message in your group chat",
      data: { groupMatchId: matchId, screen: "group_chat" },
    }).catch(() => undefined)));
  } catch {
    // Push delivery is best-effort; saving the group message must not fail because a push provider is unavailable.
  }
});

// DELETE /group-dating/groups/:groupId/membership — leave a group.
router.delete("/group-dating/groups/:groupId/membership", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const groupId = String(req.params.groupId);
  if (!isUuid(groupId)) { res.status(400).json({ error: "bad_request", code: "INVALID_GROUP_ID" }); return; }
  const [membership] = await db.select().from(datingGroupMembersTable)
    .where(and(eq(datingGroupMembersTable.groupId, groupId), eq(datingGroupMembersTable.userId, userId), eq(datingGroupMembersTable.status, "active"))).limit(1);
  if (!membership) { res.status(404).json({ error: "not_found", code: "MEMBERSHIP_NOT_FOUND" }); return; }
  await db.transaction(async (tx) => {
    await tx.update(datingGroupMembersTable).set({ status: "left" }).where(eq(datingGroupMembersTable.id, membership.id));
    // Membership changes invalidate outstanding group-wide invite codes.
    await tx.update(datingGroupInvitesTable).set({ expiresAt: new Date() })
      .where(and(eq(datingGroupInvitesTable.groupId, groupId), gt(datingGroupInvitesTable.expiresAt, new Date())));
    const remaining = await tx.select({ id: datingGroupMembersTable.id, role: datingGroupMembersTable.role })
      .from(datingGroupMembersTable)
      .where(and(eq(datingGroupMembersTable.groupId, groupId), eq(datingGroupMembersTable.status, "active")))
      .orderBy(datingGroupMembersTable.joinedAt);
    if (!remaining.length) {
      await tx.update(datingGroupsTable).set({ status: "closed", updatedAt: new Date() }).where(eq(datingGroupsTable.id, groupId));
    } else if (membership.role === "owner") {
      await tx.update(datingGroupMembersTable).set({ role: "owner" }).where(eq(datingGroupMembersTable.id, remaining[0].id));
    }
  });
  const remainingCount = await getActiveMemberCount(groupId);
  res.json({ left: true, groupId, groupClosed: remainingCount === 0 });
});



async function getActiveGroupMatch(matchId: string) {
  const [match] = await db.select().from(datingGroupMatchesTable)
    .where(and(eq(datingGroupMatchesTable.id, matchId), eq(datingGroupMatchesTable.status, "active"))).limit(1);
  return match ?? null;
}

// Members of the other group can be invited to start a private conversation.
// A private KINN match is only created after the recipient explicitly accepts.
router.get("/group-dating/matches/:matchId/people", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const matchId = String(req.params.matchId);
  if (!isUuid(matchId)) { res.status(400).json({ error: "bad_request", code: "INVALID_MATCH_ID" }); return; }
  const match = await getActiveGroupMatch(matchId);
  if (!match) { res.status(404).json({ error: "not_found", code: "GROUP_MATCH_NOT_FOUND" }); return; }
  const [memberA, memberB] = await Promise.all([getMembership(match.groupA, userId), getMembership(match.groupB, userId)]);
  if (!memberA && !memberB) { res.status(403).json({ error: "forbidden", code: "GROUP_MATCH_MEMBERSHIP_REQUIRED" }); return; }
  const otherGroupId = memberA ? match.groupB : match.groupA;
  const people = await db.select({
    id: profilesTable.id,
    name: profilesTable.fullName,
  }).from(datingGroupMembersTable)
    .innerJoin(profilesTable, eq(datingGroupMembersTable.userId, profilesTable.id))
    .where(and(eq(datingGroupMembersTable.groupId, otherGroupId), eq(datingGroupMembersTable.status, "active")));
  res.json({ members: people.filter((person) => person.id !== userId).map((person) => ({
    id: person.id,
    name: person.name?.trim().split(/\s+/)[0] || "KINN member",
  })) });
});

router.get("/group-dating/matches/:matchId/direct-chat-requests", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const matchId = String(req.params.matchId);
  if (!isUuid(matchId)) { res.status(400).json({ error: "bad_request", code: "INVALID_MATCH_ID" }); return; }
  const match = await getActiveGroupMatch(matchId);
  if (!match) { res.status(404).json({ error: "not_found", code: "GROUP_MATCH_NOT_FOUND" }); return; }
  const [memberA, memberB] = await Promise.all([getMembership(match.groupA, userId), getMembership(match.groupB, userId)]);
  if (!memberA && !memberB) { res.status(403).json({ error: "forbidden", code: "GROUP_MATCH_MEMBERSHIP_REQUIRED" }); return; }
  const requests = await db.select().from(groupDirectChatRequestsTable)
    .where(and(
      eq(groupDirectChatRequestsTable.groupMatchId, matchId),
      or(eq(groupDirectChatRequestsTable.requesterId, userId), eq(groupDirectChatRequestsTable.recipientId, userId)),
    )).orderBy(desc(groupDirectChatRequestsTable.createdAt));
  const otherIds = Array.from(new Set(requests.map((item) => item.requesterId === userId ? item.recipientId : item.requesterId)));
  const profiles = otherIds.length
    ? await db.select({ id: profilesTable.id, name: profilesTable.fullName }).from(profilesTable).where(inArray(profilesTable.id, otherIds))
    : [];
  const names = new Map(profiles.map((profile) => [profile.id, profile.name?.trim().split(/\s+/)[0] || "KINN member"]));
  res.json({ requests: requests.map((item) => ({
    id: item.id,
    status: item.status,
    direction: item.requesterId === userId ? "outgoing" : "incoming",
    otherUserId: item.requesterId === userId ? item.recipientId : item.requesterId,
    otherUserName: names.get(item.requesterId === userId ? item.recipientId : item.requesterId) || "KINN member",
    matchId: item.matchId,
    createdAt: item.createdAt.toISOString(),
  })) });
});

router.post("/group-dating/matches/:matchId/direct-chat-requests", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const matchId = String(req.params.matchId);
  const recipientId = typeof req.body?.recipientId === "string" ? req.body.recipientId : "";
  if (!isUuid(matchId) || !isUuid(recipientId) || recipientId === userId) {
    res.status(400).json({ error: "bad_request", code: "INVALID_DIRECT_CHAT_RECIPIENT" }); return;
  }
  const match = await getActiveGroupMatch(matchId);
  if (!match) { res.status(404).json({ error: "not_found", code: "GROUP_MATCH_NOT_FOUND" }); return; }
  const [memberA, memberB] = await Promise.all([getMembership(match.groupA, userId), getMembership(match.groupB, userId)]);
  if (!memberA && !memberB) { res.status(403).json({ error: "forbidden", code: "GROUP_MATCH_MEMBERSHIP_REQUIRED" }); return; }
  const otherGroupId = memberA ? match.groupB : match.groupA;
  if (!await getMembership(otherGroupId, recipientId)) {
    res.status(403).json({ error: "forbidden", code: "RECIPIENT_NOT_IN_OTHER_GROUP" }); return;
  }
  const [existingMatch] = await db.select().from(matchesTable).where(or(
    and(eq(matchesTable.userA, userId), eq(matchesTable.userB, recipientId)),
    and(eq(matchesTable.userA, recipientId), eq(matchesTable.userB, userId)),
  )).limit(1);
  if (existingMatch) {
    if (existingMatch.status === "active") { res.json({ alreadyMatched: true, matchId: existingMatch.id }); return; }
    res.status(409).json({ error: "conflict", code: "DIRECT_MATCH_ALREADY_EXISTS" }); return;
  }
  const creation = await db.transaction(async (tx) => {
    // Serialize requests for this match so simultaneous invitations in opposite
    // directions cannot create duplicate pending conversations.
    const [lockedMatch] = await tx.select({ id: datingGroupMatchesTable.id })
      .from(datingGroupMatchesTable)
      .where(and(eq(datingGroupMatchesTable.id, matchId), eq(datingGroupMatchesTable.status, "active")))
      .limit(1)
      .for("update");
    if (!lockedMatch) return { error: "GROUP_MATCH_NOT_FOUND" as const };
    const [senderA, senderB, recipientA, recipientB] = await Promise.all([
      tx.select({ id: datingGroupMembersTable.id }).from(datingGroupMembersTable)
        .where(and(eq(datingGroupMembersTable.groupId, match.groupA), eq(datingGroupMembersTable.userId, userId), eq(datingGroupMembersTable.status, "active"))).limit(1),
      tx.select({ id: datingGroupMembersTable.id }).from(datingGroupMembersTable)
        .where(and(eq(datingGroupMembersTable.groupId, match.groupB), eq(datingGroupMembersTable.userId, userId), eq(datingGroupMembersTable.status, "active"))).limit(1),
      tx.select({ id: datingGroupMembersTable.id }).from(datingGroupMembersTable)
        .where(and(eq(datingGroupMembersTable.groupId, match.groupA), eq(datingGroupMembersTable.userId, recipientId), eq(datingGroupMembersTable.status, "active"))).limit(1),
      tx.select({ id: datingGroupMembersTable.id }).from(datingGroupMembersTable)
        .where(and(eq(datingGroupMembersTable.groupId, match.groupB), eq(datingGroupMembersTable.userId, recipientId), eq(datingGroupMembersTable.status, "active"))).limit(1),
    ]);
    if (!(senderA.length && recipientB.length) && !(senderB.length && recipientA.length)) {
      return { error: "GROUP_MEMBERSHIP_REQUIRED" as const };
    }
    const [existingRequest] = await tx.select().from(groupDirectChatRequestsTable)
      .where(and(
        eq(groupDirectChatRequestsTable.groupMatchId, matchId),
        or(
          and(eq(groupDirectChatRequestsTable.requesterId, userId), eq(groupDirectChatRequestsTable.recipientId, recipientId)),
          and(eq(groupDirectChatRequestsTable.requesterId, recipientId), eq(groupDirectChatRequestsTable.recipientId, userId)),
        ),
      )).limit(1);
    if (existingRequest) {
      return { error: "DIRECT_CHAT_REQUEST_EXISTS" as const, requestId: existingRequest.id, status: existingRequest.status };
    }
    const [created] = await tx.insert(groupDirectChatRequestsTable).values({
      groupMatchId: matchId, requesterId: userId, recipientId,
    }).returning();
    return { created };
  });
  if ("error" in creation) {
    const status = creation.error === "GROUP_MATCH_NOT_FOUND" ? 404 : creation.error === "GROUP_MEMBERSHIP_REQUIRED" ? 403 : 409;
    res.status(status).json({
      error: "conflict",
      code: creation.error,
      ...("requestId" in creation ? { requestId: creation.requestId, status: creation.status } : {}),
    });
    return;
  }
  const created = creation.created;
  const [recipient] = await db.select({
    language: profilesTable.language,
    pushNotificationToken: profilesTable.pushNotificationToken,
    pushNotificationsEnabled: profilesTable.pushNotificationsEnabled,
    messageNotificationsEnabled: profilesTable.messageNotificationsEnabled,
  }).from(profilesTable).where(eq(profilesTable.id, recipientId)).limit(1);
  if (recipient?.pushNotificationToken && recipient.pushNotificationsEnabled !== false && recipient.messageNotificationsEnabled !== false) {
    void sendPushNotification({
      to: recipient.pushNotificationToken,
      title: recipient.language === "rw" ? "Ubutumire bwo kuganira" : "Private chat invitation",
      body: recipient.language === "rw" ? "Umunyamuryango wo mu itsinda arashaka kuganira nawe." : "A member of your matched group would like to chat privately.",
      data: { groupMatchId: matchId, screen: "group_chat" },
    }).catch(() => undefined);
  }
  res.status(201).json({ requestId: created.id, status: created.status });
});

router.post("/group-dating/matches/:matchId/direct-chat-requests/:requestId/respond", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const matchId = String(req.params.matchId);
  const requestId = String(req.params.requestId);
  const accept = req.body?.accept === true;
  if (!isUuid(matchId) || !isUuid(requestId) || typeof req.body?.accept !== "boolean") {
    res.status(400).json({ error: "bad_request", code: "INVALID_DIRECT_CHAT_RESPONSE" }); return;
  }
  const result = await db.transaction(async (tx) => {
    const [request] = await tx.select().from(groupDirectChatRequestsTable)
      .where(and(eq(groupDirectChatRequestsTable.id, requestId), eq(groupDirectChatRequestsTable.groupMatchId, matchId)))
      .limit(1).for("update");
    if (!request) return { error: "REQUEST_NOT_FOUND" as const };
    if (request.recipientId !== userId) return { error: "RECIPIENT_ONLY" as const };
    if (request.status !== "pending") return { error: "REQUEST_ALREADY_HANDLED" as const };
    const [groupMatch] = await tx.select().from(datingGroupMatchesTable)
      .where(and(eq(datingGroupMatchesTable.id, matchId), eq(datingGroupMatchesTable.status, "active"))).limit(1);
    if (!groupMatch) return { error: "GROUP_MATCH_NOT_FOUND" as const };
    const [requesterInA, requesterInB, recipientInA, recipientInB] = await Promise.all([
      tx.select({ id: datingGroupMembersTable.id }).from(datingGroupMembersTable)
        .where(and(eq(datingGroupMembersTable.groupId, groupMatch.groupA), eq(datingGroupMembersTable.userId, request.requesterId), eq(datingGroupMembersTable.status, "active"))).limit(1),
      tx.select({ id: datingGroupMembersTable.id }).from(datingGroupMembersTable)
        .where(and(eq(datingGroupMembersTable.groupId, groupMatch.groupB), eq(datingGroupMembersTable.userId, request.requesterId), eq(datingGroupMembersTable.status, "active"))).limit(1),
      tx.select({ id: datingGroupMembersTable.id }).from(datingGroupMembersTable)
        .where(and(eq(datingGroupMembersTable.groupId, groupMatch.groupA), eq(datingGroupMembersTable.userId, userId), eq(datingGroupMembersTable.status, "active"))).limit(1),
      tx.select({ id: datingGroupMembersTable.id }).from(datingGroupMembersTable)
        .where(and(eq(datingGroupMembersTable.groupId, groupMatch.groupB), eq(datingGroupMembersTable.userId, userId), eq(datingGroupMembersTable.status, "active"))).limit(1),
    ]);
    const requesterOnA = requesterInA.length > 0;
    const requesterOnB = requesterInB.length > 0;
    const recipientOnA = recipientInA.length > 0;
    const recipientOnB = recipientInB.length > 0;
    if (!(requesterOnA && recipientOnB) && !(requesterOnB && recipientOnA)) {
      return { error: "GROUP_MEMBERSHIP_REQUIRED" as const };
    }
    if (!accept) {
      await tx.update(groupDirectChatRequestsTable).set({ status: "declined", respondedAt: new Date() })
        .where(eq(groupDirectChatRequestsTable.id, requestId));
      return { accepted: false as const };
    }
    const [existingMatch] = await tx.select().from(matchesTable).where(or(
      and(eq(matchesTable.userA, request.requesterId), eq(matchesTable.userB, userId)),
      and(eq(matchesTable.userA, userId), eq(matchesTable.userB, request.requesterId)),
    )).limit(1);
    if (existingMatch && existingMatch.status !== "active") return { error: "DIRECT_MATCH_ALREADY_EXISTS" as const };
    let directMatchId = existingMatch?.id;
    if (!directMatchId) {
      const [userA, userB] = [request.requesterId, userId].sort();
      const [createdMatch] = await tx.insert(matchesTable).values({
        userA, userB, assignedFirstUser: request.requesterId,
        expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000), status: "active",
      }).onConflictDoNothing().returning({ id: matchesTable.id });
      directMatchId = createdMatch?.id;
      if (!directMatchId) {
        const [concurrentMatch] = await tx.select({ id: matchesTable.id, status: matchesTable.status })
          .from(matchesTable).where(or(
            and(eq(matchesTable.userA, request.requesterId), eq(matchesTable.userB, userId)),
            and(eq(matchesTable.userA, userId), eq(matchesTable.userB, request.requesterId)),
          )).limit(1);
        if (!concurrentMatch || concurrentMatch.status !== "active") return { error: "DIRECT_MATCH_ALREADY_EXISTS" as const };
        directMatchId = concurrentMatch.id;
      }
    }
    await tx.update(groupDirectChatRequestsTable).set({
      status: "accepted", matchId: directMatchId, respondedAt: new Date(),
    }).where(eq(groupDirectChatRequestsTable.id, requestId));
    return { accepted: true as const, matchId: directMatchId };
  });
  if ("error" in result) {
    const status = result.error === "REQUEST_NOT_FOUND" || result.error === "GROUP_MATCH_NOT_FOUND" ? 404
      : result.error === "RECIPIENT_ONLY" ? 403 : 409;
    res.status(status).json({ error: "direct_chat_not_created", code: result.error }); return;
  }
  if (result.accepted && result.matchId) {
    const [requestRow] = await db.select({ requesterId: groupDirectChatRequestsTable.requesterId })
      .from(groupDirectChatRequestsTable).where(eq(groupDirectChatRequestsTable.id, requestId)).limit(1);
    if (requestRow) {
      const [requester] = await db.select({
        language: profilesTable.language,
        pushNotificationToken: profilesTable.pushNotificationToken,
        pushNotificationsEnabled: profilesTable.pushNotificationsEnabled,
        messageNotificationsEnabled: profilesTable.messageNotificationsEnabled,
      }).from(profilesTable).where(eq(profilesTable.id, requestRow.requesterId)).limit(1);
      if (requester?.pushNotificationToken && requester.pushNotificationsEnabled !== false && requester.messageNotificationsEnabled !== false) {
        void sendPushNotification({
          to: requester.pushNotificationToken,
          title: requester.language === "rw" ? "Ubutumire bwawe bwemewe" : "Private chat accepted",
          body: requester.language === "rw" ? "Mushobora gutangira kuganira." : "Your private chat invitation was accepted.",
          data: { matchId: result.matchId, screen: "chat" },
        }).catch(() => undefined);
      }
    }
  }
  res.json(result);
});

router.post("/group-dating/matches/:matchId/report", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const matchId = String(req.params.matchId);
  const reportedId = typeof req.body?.reportedId === "string" ? req.body.reportedId : "";
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 80) : "";
  const details = typeof req.body?.details === "string" ? req.body.details.trim().slice(0, 1000) : "";
  if (!isUuid(matchId) || !isUuid(reportedId) || !reason) {
    res.status(400).json({ error: "bad_request", code: "REPORT_DETAILS_REQUIRED" }); return;
  }
  const [match] = await db.select().from(datingGroupMatchesTable)
    .where(and(eq(datingGroupMatchesTable.id, matchId), eq(datingGroupMatchesTable.status, "active"))).limit(1);
  if (!match) { res.status(404).json({ error: "not_found", code: "GROUP_MATCH_NOT_FOUND" }); return; }
  const [memberA, memberB] = await Promise.all([getMembership(match.groupA, userId), getMembership(match.groupB, userId)]);
  if (!memberA && !memberB) { res.status(403).json({ error: "forbidden", code: "GROUP_MATCH_MEMBERSHIP_REQUIRED" }); return; }
  if (reportedId === userId) { res.status(400).json({ error: "bad_request", code: "CANNOT_REPORT_SELF" }); return; }
  const [targetInA, targetInB] = await Promise.all([
    getMembership(match.groupA, reportedId),
    getMembership(match.groupB, reportedId),
  ]);
  if (!targetInA && !targetInB) {
    res.status(400).json({ error: "bad_request", code: "REPORT_TARGET_NOT_IN_MATCH" });
    return;
  }
  await db.insert(reportsTable).values({ reporterId: userId, reportedId, reason, details: details || null });
  res.status(201).json({ submitted: true });
});

export default router;
