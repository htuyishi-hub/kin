import { Router } from "express";
import { eq, and, or, notExists, inArray, asc, desc, isNull } from "drizzle-orm";
import {
  db,
  profilesTable,
  profilePhotosTable,
  interestsTable,
  passesTable,
  matchesTable,
  hiddenProfilesTable,
  reportsTable,
  blockedContactsTable,
} from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { getStorageAdmin } from "../lib/storage.js";
import { normalizePhoneNumber } from "./contacts.js";

const router = Router();

function calculateAge(dateOfBirth: string | Date): number {
  const dob = new Date(dateOfBirth);
  if (isNaN(dob.getTime())) return 18;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
  return isNaN(age) ? 18 : age;
}

// GET /likes/received — Admirers who swiped right on the current user
router.get("/likes/received", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;

  const isUnblurred = true;

  // Incoming interests where current user hasn't liked, passed, or matched yet
  const incoming = await db
    .select({
      fromUser: interestsTable.fromUser,
      reactionType: interestsTable.reactionType,
      isGoldenBid: interestsTable.isGoldenBid,
      createdAt: interestsTable.createdAt,
      introduction: interestsTable.introduction,
    })
    .from(interestsTable)
    .where(
      and(
        eq(interestsTable.toUser, userId),
        notExists(
          db
            .select()
            .from(interestsTable)
            .where(
              and(
                eq(interestsTable.fromUser, userId),
                eq(interestsTable.toUser, interestsTable.fromUser)
              )
            )
        ),
        notExists(
          db
            .select()
            .from(passesTable)
            .where(
              and(
                eq(passesTable.userId, userId),
                eq(passesTable.targetUserId, interestsTable.fromUser)
              )
            )
        ),
        notExists(
          db
            .select()
            .from(matchesTable)
            .where(
              or(
                and(eq(matchesTable.userA, userId), eq(matchesTable.userB, interestsTable.fromUser)),
                and(eq(matchesTable.userA, interestsTable.fromUser), eq(matchesTable.userB, userId))
              )
            )
        )
      )
    )
    .orderBy(desc(interestsTable.isGoldenBid), desc(interestsTable.createdAt));

  // Note: drizzle self-alias in notExists above needs explicit check if same table
  const [myInterests, myPasses, myMatches] = await Promise.all([
    db.select({ toUser: interestsTable.toUser }).from(interestsTable).where(eq(interestsTable.fromUser, userId)),
    db.select({ targetUserId: passesTable.targetUserId }).from(passesTable).where(eq(passesTable.userId, userId)),
    db.select({ userA: matchesTable.userA, userB: matchesTable.userB }).from(matchesTable).where(or(eq(matchesTable.userA, userId), eq(matchesTable.userB, userId))),
  ]);

  const excludedIds = new Set<string>([
    ...myInterests.map((i) => i.toUser),
    ...myPasses.map((p) => p.targetUserId),
    ...myMatches.map((m) => (m.userA === userId ? m.userB : m.userA)),
  ]);

  const filteredIncoming = incoming.filter((i) => !excludedIds.has(i.fromUser));

  if (filteredIncoming.length > 0) {
    await db
      .update(interestsTable)
      .set({ seenAt: new Date() })
      .where(and(
        eq(interestsTable.toUser, userId),
        inArray(interestsTable.fromUser, filteredIncoming.map((item) => item.fromUser)),
        isNull(interestsTable.seenAt),
      ));
  }

  if (filteredIncoming.length === 0) {
    res.json({
      isUnblurred,
      unblurredUntil: null,
      count: 0,
      admirers: [],
    });
    return;
  }

  const admirerIds = filteredIncoming.map((i) => i.fromUser);
  const [admirerProfiles, photos] = await Promise.all([
    db.select().from(profilesTable).where(inArray(profilesTable.id, admirerIds)),
    db
      .select({
        userId: profilePhotosTable.userId,
        publicUrl: profilePhotosTable.publicUrl,
        storagePath: profilePhotosTable.storagePath,
        sortOrder: profilePhotosTable.sortOrder,
      })
      .from(profilePhotosTable)
      .where(inArray(profilePhotosTable.userId, admirerIds))
      .orderBy(asc(profilePhotosTable.sortOrder)),
  ]);

  const photoMap = new Map<string, string>();
  const storageAdmin = getStorageAdmin();
  for (const p of photos) {
    if (!photoMap.has(p.userId)) {
      let url: string | null = null;
      if (storageAdmin && p.storagePath) {
        const { data } = await storageAdmin.storage.from("profile-photos").createSignedUrl(p.storagePath, 300);
        if (data?.signedUrl) url = data.signedUrl;
      } else if (!p.storagePath && p.publicUrl) {
        url = p.publicUrl;
      }
      if (url) photoMap.set(p.userId, url);
    }
  }

  const profileMap = new Map(admirerProfiles.map((p) => [p.id, p]));

  const admirers = filteredIncoming
    .map((inc) => {
      const p = profileMap.get(inc.fromUser);
      if (!p) return null;
      const firstName = p.fullName?.trim().split(" ")[0] ?? null;
      return {
        id: p.id,
        displayName: firstName,
        age: p.dateOfBirth ? calculateAge(p.dateOfBirth) : null,
        photoUrl: photoMap.get(p.id) ?? null,
        primaryIntent: p.intentClass ?? p.primaryIntent ?? "Still figuring it out",
        occupation: p.faculty ?? null,
        campus: p.campusName ?? p.campus ?? p.city ?? "Your area",
        isVerified: p.selfieStatus === "verified",
        isGoldenBid: Boolean(inc.isGoldenBid),
        introduction: inc.introduction ?? null,
      };
    })
    .filter(Boolean);

  res.json({
    isUnblurred,
    unblurredUntil: null,
    count: admirers.length,
    admirers,
  });
});

// Admirers are available without payment.
router.post("/likes/unblur", requireAuth, async (req, res) => {
  res.json({ success: true, isUnblurred: true });
});

// POST /likes/instant-match — Match immediately with an admirer
router.post("/likes/instant-match", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { admirerId } = req.body as { admirerId?: string };

  if (!admirerId || admirerId === userId) {
    res.status(400).json({ error: "bad_request", message: "Valid admirerId is required" });
    return;
  }

  await db
    .insert(interestsTable)
    .values({
      fromUser: userId,
      toUser: admirerId,
      reactionType: "serious",
      isGoldenBid: false,
    })
    .onConflictDoNothing();

  const existingMatch = await db
    .select({ id: matchesTable.id })
    .from(matchesTable)
    .where(
      or(
        and(eq(matchesTable.userA, userId), eq(matchesTable.userB, admirerId)),
        and(eq(matchesTable.userA, admirerId), eq(matchesTable.userB, userId))
      )
    )
    .limit(1);

  if (existingMatch[0]) {
    res.json({ success: true, matchId: existingMatch[0].id });
    return;
  }

  const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
  const [created] = await db
    .insert(matchesTable)
    .values({
      userA: userId,
      userB: admirerId,
      assignedFirstUser: userId,
      expiresAt,
      status: "active",
    })
    .returning();

  res.json({ success: true, matchId: created!.id });
});

// GET /likes/discover-previews — non-actionable cards for existing relationships.
router.get("/likes/discover-previews", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;

  const [sentLikes, myMatches, hiddenByMe, hiddenMe, reported, myProfile, blockedRows] = await Promise.all([
    db.select({ id: interestsTable.toUser }).from(interestsTable).where(eq(interestsTable.fromUser, userId)),
    db.select({ userA: matchesTable.userA, userB: matchesTable.userB }).from(matchesTable)
      .where(and(or(eq(matchesTable.userA, userId), eq(matchesTable.userB, userId)), inArray(matchesTable.status, ["active", "expired"]))),
    db.select({ id: hiddenProfilesTable.hiddenUserId }).from(hiddenProfilesTable).where(eq(hiddenProfilesTable.userId, userId)),
    db.select({ id: hiddenProfilesTable.userId }).from(hiddenProfilesTable).where(eq(hiddenProfilesTable.hiddenUserId, userId)),
    db.select({ id: reportsTable.reportedId }).from(reportsTable)
      .where(eq(reportsTable.status, "confirmed")),
    db.select().from(profilesTable).where(eq(profilesTable.id, userId)).limit(1),
    db.select({ blockedPhone: blockedContactsTable.blockedPhone }).from(blockedContactsTable).where(eq(blockedContactsTable.userId, userId)),
  ]);

  const likedIds = new Set(sentLikes.map((x) => x.id));
  const matchIds = new Set(myMatches.map((m) => m.userA === userId ? m.userB : m.userA));
  const hiddenIds = new Set([...hiddenByMe.map((x) => x.id), ...hiddenMe.map((x) => x.id), ...reported.map((x) => x.id)]);
  const allIds = [...new Set([...likedIds, ...matchIds])].filter((id) => !hiddenIds.has(id) && id !== userId);

  if (allIds.length === 0) {
    res.json({ previews: [] });
    return;
  }

  const blockedPhones = new Set(blockedRows.map((row) => normalizePhoneNumber(row.blockedPhone)));
  const viewerPhone = myProfile[0]?.phoneNumber ? normalizePhoneNumber(myProfile[0].phoneNumber) : "";
  const blockedMeRows = viewerPhone
    ? await db.select({ userId: blockedContactsTable.userId }).from(blockedContactsTable).where(eq(blockedContactsTable.blockedPhone, viewerPhone))
    : [];
  const blockedMeIds = new Set(blockedMeRows.map((row) => row.userId));

  const people = await db.select().from(profilesTable).where(and(
    inArray(profilesTable.id, allIds),
    eq(profilesTable.onboardingComplete, true),
    or(eq(profilesTable.profileActive, true), isNull(profilesTable.profileActive)),
    or(eq(profilesTable.hideFromPeople, false), isNull(profilesTable.hideFromPeople)),
  ));
  if (people.length === 0) {
    res.json({ previews: [] });
    return;
  }

  const safePeople = people.filter((p) => !blockedMeIds.has(p.id) && !(p.phoneNumber && blockedPhones.has(normalizePhoneNumber(p.phoneNumber))));
  if (safePeople.length === 0) { res.json({ previews: [] }); return; }
  const ids = safePeople.map((p) => p.id);
  const photoRows = await db.select({
    userId: profilePhotosTable.userId,
    publicUrl: profilePhotosTable.publicUrl,
    storagePath: profilePhotosTable.storagePath,
  }).from(profilePhotosTable).where(inArray(profilePhotosTable.userId, ids))
    .orderBy(desc(profilePhotosTable.isPrimary), asc(profilePhotosTable.sortOrder));

  const photoMap = new Map<string, string[]>();
  const storage = getStorageAdmin();
  for (const photo of photoRows) {
    if (photoMap.has(photo.userId)) continue;
    let url: string | null = null;
    if (storage && photo.storagePath) {
      const { data } = await storage.storage.from("profile-photos").createSignedUrl(photo.storagePath, 3600);
      url = data?.signedUrl ?? null;
    } else if (!photo.storagePath && photo.publicUrl) {
      url = photo.publicUrl;
    }
    if (url) photoMap.set(photo.userId, [...(photoMap.get(photo.userId) ?? []), url]);
  }

  const previews = safePeople.filter((p) => photoMap.has(p.id)).map((p) => ({
    id: p.id,
    displayName: p.fullName?.trim().split(" ")[0] ?? "Member",
    age: p.dateOfBirth ? calculateAge(p.dateOfBirth) : null,
    photoUrl: photoMap.get(p.id)?.[0] ?? null,
    photos: photoMap.get(p.id) ?? [],
    relationship: matchIds.has(p.id) ? "connected" : "liked",
    // These are informational previews only: no swipe/request actions are offered.
    canSwipe: false,
    canSendRequest: false,
  }));
  res.json({ previews });
});

export default router;
