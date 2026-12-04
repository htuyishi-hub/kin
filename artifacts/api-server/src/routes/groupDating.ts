import { Router } from "express";
import { and, eq, gt, inArray, desc, sql } from "drizzle-orm";
import {
  db,
  profilesTable,
  datingGroupsTable,
  datingGroupMembersTable,
  datingGroupInvitesTable,
} from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";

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

export default router;
