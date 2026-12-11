import { Router } from "express";
import { eq, and, or, ne, sql, notExists, exists, count, inArray, asc, desc } from "drizzle-orm";
import {
  db,
  profilesTable,
  reportsTable,
  matchesTable,
  interestsTable,
  profilePhotosTable,
  peopleImpressionsTable,
  hiddenProfilesTable,
} from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { getStorageAdmin } from "../lib/storage.js";
import { logger } from "../lib/logger.js";

const router = Router();

// Flag check
function isPeopleEnabled(): boolean {
  return process.env.PEOPLE_ENABLED === "true";
}

// Verification and active status helper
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

// GET /people — Members-only discoverable people list
router.get("/people", requireAuth, async (req, res) => {
  if (!isPeopleEnabled()) {
    res.status(404).json({
      code: "FEATURE_DISABLED",
      error: "feature_disabled",
      message: "People feature is disabled",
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

  const PEOPLE_DAILY_LIMIT = Number(process.env.PEOPLE_DAILY_LIMIT ?? 30);
  const FEED_MAX_IMPRESSIONS = Number(process.env.FEED_MAX_IMPRESSIONS ?? 40);
  // 1. Viewer daily impression cap: max 30 distinct profiles per day
  const todayImpressions = await db
    .select({ count: count() })
    .from(peopleImpressionsTable)
    .where(
      and(
        eq(peopleImpressionsTable.viewerId, userId),
        sql`${peopleImpressionsTable.viewDate} = CURRENT_DATE`
      )
    );

  const totalViewedToday = todayImpressions[0]?.count ?? 0;
  if (totalViewedToday >= PEOPLE_DAILY_LIMIT) {
    res.json({
      people: [],
      nextOffset: null,
      hasMore: false,
      dailyLimitReached: true,
      totalViewedToday,
    });
    return;
  }

  const limitParam = Math.min(Math.max(Number(req.query["limit"] ?? 10), 1), 20);
  const remainingAllowance = PEOPLE_DAILY_LIMIT - totalViewedToday;
  const effectiveLimit = Math.min(limitParam, remainingAllowance);
  const offset = Math.max(Number(req.query["offset"] ?? 0), 0);

  // KINN's one-to-one dating discovery is intentionally woman-to-man and man-to-woman.
  // Group dating is a separate flow and is not constrained by this individual feed rule.
  const viewerGender = (viewer.gender ?? "").trim().toLowerCase();
  const targetGender = viewerGender === "male" ? "Female" : viewerGender === "female" ? "Male" : null;

  // Profiles without a selected gender cannot enter one-to-one dating discovery.
  // This avoids silently treating an unset preference as an unrestricted feed.
  if (!targetGender) {
    res.json({
      people: [],
      nextOffset: null,
      hasMore: false,
      dailyLimitReached: false,
      totalViewedToday,
      genderSelectionRequired: true,
    });
    return;
  }

  // 2. Build visibility conditions:
  // - Candidate is not the viewer
  // - Candidate has not hidden themselves from People list
  // - Candidate active
  // - Matchable under hidden tier & crossing rules
  // - Neither has reported or blocked the other
  // - No existing active match
  // - Candidate exposure cap: impressions < FEED_MAX_IMPRESSIONS OR viewer already viewed candidate today
  const conditions = [
    ne(profilesTable.id, userId),
    // Only expose members who have at least one confirmed profile photo.
    exists(db.select({ id: profilePhotosTable.id }).from(profilePhotosTable).where(eq(profilePhotosTable.userId, profilesTable.id))),
    // Strict opposite-gender matching for individual dating discovery.
    eq(profilesTable.gender, targetGender),
    // Respect one-way hidden-person choices from either side.
    notExists(db.select().from(hiddenProfilesTable).where(and(
      eq(hiddenProfilesTable.userId, userId),
      eq(hiddenProfilesTable.hiddenUserId, profilesTable.id)
    ))),
    notExists(db.select().from(hiddenProfilesTable).where(and(
      eq(hiddenProfilesTable.userId, profilesTable.id),
      eq(hiddenProfilesTable.hiddenUserId, userId)
    ))),
    sql`(${profilesTable.hideFromPeople} IS FALSE OR ${profilesTable.hideFromPeople} IS NULL)`,
    // A timed snooze removes the candidate from new discovery until it expires.
    or(sql`${profilesTable.discoverySnoozedUntil} IS NULL`, sql`${profilesTable.discoverySnoozedUntil} <= now()`),
    // Incognito members appear only to people they have already liked.
    or(
      eq(profilesTable.isIncognito, false),
      exists(db.select({ id: interestsTable.id }).from(interestsTable).where(
        and(eq(interestsTable.fromUser, userId), eq(interestsTable.toUser, profilesTable.id))
      ))
    ),

    // Candidate active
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

    // Candidate exposure cap
    sql`(
      (SELECT count(*)::int FROM people_impressions WHERE profile_id = ${profilesTable.id} AND view_date = CURRENT_DATE) < ${FEED_MAX_IMPRESSIONS}
      OR EXISTS (
        SELECT 1 FROM people_impressions
        WHERE profile_id = ${profilesTable.id} AND viewer_id = ${userId} AND view_date = CURRENT_DATE
      )
    )`,
  ];

  // 3. Deterministic daily pseudo-random ordering fixed per viewer per day
  // Completely orthogonal to scores, activity, looks, paid items, or signup date
  const candidateRows = await db
    .select({
      id: profilesTable.id,
      fullName: profilesTable.fullName,
      dateOfBirth: profilesTable.dateOfBirth,
      campusName: profilesTable.campusName,
      faculty: profilesTable.faculty,
      city: profilesTable.city,
      district: profilesTable.district,
      bio: profilesTable.bio,
      tags: profilesTable.tags,
      selfieStatus: profilesTable.selfieStatus,
    })
    .from(profilesTable)
    .where(and(...conditions))
    .orderBy(sql`md5(${profilesTable.id}::text || ${userId}::text || CURRENT_DATE::text)`)
    .limit(effectiveLimit + 1)
    .offset(offset);

  const hasMore = candidateRows.length > effectiveLimit;
  const returnedCandidates = hasMore ? candidateRows.slice(0, effectiveLimit) : candidateRows;
  const candidateIds = returnedCandidates.map((c) => c.id);

  // 4. Batch query interest status (has viewer already approached/interested them)
  const interestedRows =
    candidateIds.length > 0
      ? await db
          .select({ toUser: interestsTable.toUser })
          .from(interestsTable)
          .where(and(eq(interestsTable.fromUser, userId), inArray(interestsTable.toUser, candidateIds)))
      : [];
  const interestedSet = new Set(interestedRows.map((r) => r.toUser));

  // 5. Batch query primary photos and generate secure signed URLs
  const photoRows =
    candidateIds.length > 0
      ? await db
          .select({
            userId: profilePhotosTable.userId,
            storagePath: profilePhotosTable.storagePath,
            publicUrl: profilePhotosTable.publicUrl,
          })
          .from(profilePhotosTable)
          .where(inArray(profilePhotosTable.userId, candidateIds))
          .orderBy(desc(profilePhotosTable.isPrimary), asc(profilePhotosTable.sortOrder))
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
          // ignore error and fallback
        }
      }
      if (!p.storagePath && p.publicUrl) {
        photoMap.set(p.userId, p.publicUrl);
      }
    }
  }

  // Do not consume a discovery impression if a private photo cannot be signed.
  const visibleCandidates = returnedCandidates.filter((candidate) => photoMap.has(candidate.id));

  // 6. Record impressions only for profiles that can actually be displayed.
  if (visibleCandidates.length > 0) {
    const impressionValues = visibleCandidates.map((c) => ({
      profileId: c.id,
      viewerId: userId,
      viewDate: sql`CURRENT_DATE`,
    }));

    try {
      await db
        .insert(peopleImpressionsTable)
        .values(impressionValues as any)
        .onConflictDoNothing();
    } catch (err) {
      logger.error({ err }, "[people] Failed to record people impressions");
    }
  }

  // 7. Strip private data: only first name, age, campus, faculty, city, tags, bio.
  // NEVER return hidden_tier, scores, full name, phone, email, or date of birth.
  const people = visibleCandidates.map((c) => {
    const rawName = c.fullName?.trim() ?? "kinn Member";
    const firstName = rawName.split(" ")[0] ?? "Member";
    const age = c.dateOfBirth ? calculateAge(c.dateOfBirth) : null;

    return {
      id: c.id,
      firstName,
      age,
      campusName: c.campusName ?? null,
      faculty: c.faculty ?? null,
      city: c.city ?? null,
      district: c.district ?? null,
      bio: c.bio ?? null,
      tags: (c.tags as string[]) ?? [],
      photoUrl: photoMap.get(c.id) ?? null,
      isVerified: c.selfieStatus === "verified",
      hasInterested: interestedSet.has(c.id),
    };
  });

  const newTotal = totalViewedToday + people.length;

  res.json({
    people,
    nextOffset: hasMore || visibleCandidates.length < returnedCandidates.length ? offset + returnedCandidates.length : null,
    hasMore: hasMore || visibleCandidates.length < returnedCandidates.length,
    dailyLimitReached: newTotal >= PEOPLE_DAILY_LIMIT,
    totalViewedToday: newTotal,
  });
});

export default router;
