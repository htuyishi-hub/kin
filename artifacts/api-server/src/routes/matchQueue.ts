import { Router } from "express";
import { eq, ne, and, sql, inArray, notExists, exists, or, asc, desc } from "drizzle-orm";
import {
  db,
  profilesTable,
  profilePhotosTable,
  interestsTable,
  matchesTable,
  reportsTable,
  passesTable,
  blockedContactsTable,
  hiddenProfilesTable,
  microPromptsTable,
  promptDefinitionsTable,
} from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { containsExternalLink } from "../lib/contentPolicy.js";
import { normalizePhoneNumber } from "./contacts.js";
import { haversineKm } from "../lib/geo.js";
import { getStorageAdmin } from "../lib/storage.js";

const router = Router();

function calculateAge(dateOfBirth: string): number {
  const dob = new Date(dateOfBirth);
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
  return age;
}

function isMarriageIntent(intent: string | null | undefined): boolean {
  const normalized = (intent ?? "").trim().toLowerCase().replace(/[_-]+/g, " ");
  return normalized.includes("marriage");
}

function normalizeIntent(intent: string | null | undefined): string {
  const normalized = (intent ?? "").trim().toLowerCase().replace(/[,_-]+/g, " ").replace(/\s+/g, " ");
  // Map historical values into the current KINN intent vocabulary.
  if (normalized === "serious" || normalized === "long term relationship") return "long term partner";
  if (normalized === "serious marriage") return "marriage";
  if (normalized === "casual" || normalized === "casual dating") return "short term fun";
  return normalized;
}

function displayIntent(intent: string | null | undefined): string {
  const normalized = normalizeIntent(intent);
  const labels: Record<string, string> = {
    marriage: "Marriage",
    "long term partner": "Long-term partner",
    "long term open to short": "Long-term, open to short",
    "short term open to long": "Short-term, open to long",
    "short term fun": "Short-term fun",
    "new friends": "New friends",
    "still figuring it out": "Still figuring it out",
  };
  return labels[normalized] ?? (intent?.trim() || "Still figuring it out");
}

function intentCompatibilityScore(viewerIntent: string | null | undefined, candidateIntent: string | null | undefined): number {
  const viewer = normalizeIntent(viewerIntent);
  const candidate = normalizeIntent(candidateIntent);
  if (!viewer || !candidate) return 0;
  if (viewer === candidate) return 80;

  // Intent contributes to recommendation order only. It must never remove a
  // candidate from Discover, Likes, matching, or communication eligibility.
  const pair = [viewer, candidate].sort().join("|");
  const compatibility: Record<string, number> = {
    "long term open to short|long term partner": 60,
    "long term partner|marriage": 65,
    "long term partner|short term open to long": 30,
    "long term open to short|marriage": 50,
    "long term open to short|short term fun": 35,
    "long term open to short|short term open to long": 50,
    "marriage|short term open to long": 25,
    "new friends|short term fun": 10,
    "new friends|short term open to long": 10,
    "long term open to short|new friends": 10,
    "long term partner|new friends": 5,
    "marriage|new friends": 0,
    "short term fun|short term open to long": 60,
  };
  if (pair === "new friends|still figuring it out" ||
      pair === "long term partner|still figuring it out" ||
      pair === "long term open to short|still figuring it out" ||
      pair === "marriage|still figuring it out" ||
      pair === "short term fun|still figuring it out" ||
      pair === "short term open to long|still figuring it out") return 15;
  return compatibility[pair] ?? 0;
}

// GET /match-queue — Preference-ranked swipe deck
router.get("/match-queue", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const limit = Math.min(Number(req.query["limit"] ?? 20), 50);
  const languageFilter = typeof req.query["language"] === "string" ? req.query["language"].trim().toLowerCase() : "";
  const interestFilter = typeof req.query["interest"] === "string" ? req.query["interest"].trim().toLowerCase() : "";
  const marriageOnly = req.query["room"] === "marriage";

  const me = await db.select().from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
  if (!me[0]) {
    res.status(404).json({ error: "not_found", message: "Profile not found" });
    return;
  }

  const myProfile = me[0];
  if (
    marriageOnly &&
    (!myProfile.marriageRoomUntil || myProfile.marriageRoomUntil.getTime() <= Date.now())
  ) {
    res.status(402).json({
      error: "payment_required",
      code: "MARRIAGE_ROOM_PAYMENT_REQUIRED",
      amountRwf: 4000,
      durationMonths: 2,
    });
    return;
  }

  // Identity verification is not an access requirement for discovery.

  if (!myProfile.onboardingComplete) {
    res.json({
      status: "onboarding_incomplete",
      matches: [],
    });
    return;
  }

  // Build eligible candidate pool excluding:
  //    - already liked by me
  //    - mutual matches
  //    - soft-passed within 14 days
  //    - hard-rejected
  //    - reported users
  const candidates = await db
    .select()
    .from(profilesTable)
    .where(
      and(
        ne(profilesTable.id, userId),
        or(eq(profilesTable.profileActive, true), sql`${profilesTable.profileActive} IS NULL`),
        or(eq(profilesTable.hideFromPeople, false), sql`${profilesTable.hideFromPeople} IS NULL`),
        eq(profilesTable.onboardingComplete, true),
        // Snoozed or manually paused profiles never enter new discovery.
        or(eq(profilesTable.profilePaused, false), sql`${profilesTable.profilePaused} IS NULL`),
        or(sql`${profilesTable.discoverySnoozedUntil} IS NULL`, sql`${profilesTable.discoverySnoozedUntil} <= now()`),
        // Hide is one-way in settings, but neither side should be surfaced to the other.
        notExists(db.select().from(hiddenProfilesTable).where(and(eq(hiddenProfilesTable.userId, userId), eq(hiddenProfilesTable.hiddenUserId, profilesTable.id)))),
        notExists(db.select().from(hiddenProfilesTable).where(and(eq(hiddenProfilesTable.userId, profilesTable.id), eq(hiddenProfilesTable.hiddenUserId, userId)))),
        or(
          eq(profilesTable.isIncognito, false),
          sql`${profilesTable.isIncognito} IS NULL`,
          exists(
            db
              .select()
              .from(interestsTable)
              .where(and(eq(interestsTable.fromUser, profilesTable.id), eq(interestsTable.toUser, userId)))
          )
        ),
        // Exclude profiles I already liked
        notExists(
          db
            .select()
            .from(interestsTable)
            .where(and(eq(interestsTable.fromUser, userId), eq(interestsTable.toUser, profilesTable.id)))
        ),
        // Exclude active matches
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
        // Exclude soft-passed (within 14 days) or hard-rejected
        notExists(
          db
            .select()
            .from(passesTable)
            .where(
              and(
                eq(passesTable.userId, userId),
                eq(passesTable.targetUserId, profilesTable.id),
                or(
                  eq(passesTable.type, "hard_reject"),
                  and(
                    eq(passesTable.type, "soft_pass"),
                    or(sql`${passesTable.expiresAt} IS NULL`, sql`${passesTable.expiresAt} > now()`)
                  )
                )
              )
            )
        ),
        // Exclude if candidate hard-rejected me
        notExists(
          db
            .select()
            .from(passesTable)
            .where(
              and(
                eq(passesTable.userId, profilesTable.id),
                eq(passesTable.targetUserId, userId),
                eq(passesTable.type, "hard_reject")
              )
            )
        ),
        // Exclude reported users
        notExists(
          db
            .select()
            .from(reportsTable)
            .where(and(eq(reportsTable.reportedId, profilesTable.id), eq(reportsTable.status, "confirmed")))
        )
      )
    )
    .limit(500);

  if (candidates.length === 0) {
    res.json([]);
    return;
  }

  // Filter out Hide Friends / Blocked Contacts (both directions)
  const myBlockedRows = await db
    .select({ blockedPhone: blockedContactsTable.blockedPhone })
    .from(blockedContactsTable)
    .where(eq(blockedContactsTable.userId, userId));
  const myBlockedPhones = new Set(myBlockedRows.map((r) => normalizePhoneNumber(r.blockedPhone)));

  const myNormalizedPhone = myProfile.phoneNumber ? normalizePhoneNumber(myProfile.phoneNumber) : "";
  const blockedMeRows = myNormalizedPhone
    ? await db
        .select({ userId: blockedContactsTable.userId })
        .from(blockedContactsTable)
        .where(eq(blockedContactsTable.blockedPhone, myNormalizedPhone))
    : [];
  const blockedMeIds = new Set(blockedMeRows.map((r) => r.userId));

  const viewerAge = myProfile.dateOfBirth ? calculateAge(String(myProfile.dateOfBirth)) : null;
  const visibleCandidates = candidates.filter((c) => {
    // Intent is profile information; it never excludes a person from discovery.
    if (languageFilter && !(c.languages ?? []).some((language) => language.toLowerCase() === languageFilter)) return false;
    if (interestFilter && !(c.tags ?? []).some((tag) => tag.toLowerCase() === interestFilter)) return false;

    const myPreferredGender = myProfile.preferredGender ?? "any";
    const candidatePreferredGender = c.preferredGender ?? "any";
    if (myPreferredGender !== "any" && myPreferredGender !== c.gender) return false;
    if (candidatePreferredGender !== "any" && candidatePreferredGender !== myProfile.gender) return false;

    const candidateAge = c.dateOfBirth ? calculateAge(String(c.dateOfBirth)) : null;
    if (
      candidateAge !== null &&
      (candidateAge < (myProfile.preferredMinAge ?? 18) || candidateAge > (myProfile.preferredMaxAge ?? 99))
    ) return false;
    if (
      viewerAge !== null &&
      ((c.preferredMinAge ?? 18) > viewerAge || (c.preferredMaxAge ?? 99) < viewerAge)
    ) return false;

    const distanceKm =
      typeof myProfile.latitude === "number" &&
      typeof myProfile.longitude === "number" &&
      typeof c.latitude === "number" &&
      typeof c.longitude === "number"
        ? haversineKm(myProfile.latitude, myProfile.longitude, c.latitude, c.longitude)
        : null;
    if (distanceKm !== null && distanceKm > (myProfile.preferredDistanceKm ?? 100)) return false;
    if (distanceKm !== null && distanceKm > (c.preferredDistanceKm ?? 100)) return false;

    if (blockedMeIds.has(c.id)) return false;
    if (c.phoneNumber && myBlockedPhones.has(normalizePhoneNumber(c.phoneNumber))) return false;
    return true;
  });

  if (visibleCandidates.length === 0) {
    res.json([]);
    return;
  }

  const candidateIds = visibleCandidates.map((c) => c.id);

  const promptRows = await db
    .select({
      userId: microPromptsTable.userId,
      answer: microPromptsTable.answer,
      promptText: promptDefinitionsTable.promptText,
      promptRw: promptDefinitionsTable.promptRw,
      sortOrder: microPromptsTable.sortOrder,
    })
    .from(microPromptsTable)
    .innerJoin(promptDefinitionsTable, eq(microPromptsTable.promptKey, promptDefinitionsTable.key))
    .where(inArray(microPromptsTable.userId, candidateIds))
    .orderBy(asc(microPromptsTable.sortOrder));
  const promptMap = new Map<string, Array<{ promptText: string; promptRw: string; answer: string }>>();
  for (const prompt of promptRows) {
    if (!promptMap.has(prompt.userId)) promptMap.set(prompt.userId, []);
    promptMap.get(prompt.userId)!.push({ promptText: prompt.promptText, promptRw: prompt.promptRw, answer: prompt.answer });
  }

  // 3. Fetch incoming interests from candidates to current user
  const incomingInterests = await db
    .select({
      fromUser: interestsTable.fromUser,
      reactionType: interestsTable.reactionType,
      isGoldenBid: interestsTable.isGoldenBid,
    })
    .from(interestsTable)
    .where(and(eq(interestsTable.toUser, userId), inArray(interestsTable.fromUser, candidateIds)));

  const incomingMap = new Map(incomingInterests.map((item) => [item.fromUser, item]));

  // 4. Fetch photos (up to 6 photos per user for story-style tapping)
  const photos = await db
    .select({
      id: profilePhotosTable.id,
      userId: profilePhotosTable.userId,
      publicUrl: profilePhotosTable.publicUrl,
      storagePath: profilePhotosTable.storagePath,
      sortOrder: profilePhotosTable.sortOrder,
    })
    .from(profilePhotosTable)
    .where(inArray(profilePhotosTable.userId, candidateIds))
    .orderBy(desc(profilePhotosTable.isPrimary), asc(profilePhotosTable.sortOrder));

  const photoMap = new Map<string, string[]>();
  const photoIdMap = new Map<string, string[]>();
  const storageAdmin = getStorageAdmin();
  for (const p of photos) {
    if (!photoMap.has(p.userId)) photoMap.set(p.userId, []);
    if (!photoIdMap.has(p.userId)) photoIdMap.set(p.userId, []);
    const list = photoMap.get(p.userId)!;
    const photoIds = photoIdMap.get(p.userId)!;
    let url: string | null = null;
    if (storageAdmin && p.storagePath) {
      try {
        const { data, error } = await storageAdmin.storage.from("profile-photos").createSignedUrl(p.storagePath, 300);
        if (!error && data?.signedUrl) url = data.signedUrl;
      } catch {
        // Fall through to the stored public URL when signing is unavailable.
      }
    }
    // Some deployments store a public URL alongside the storage path. Keep
    // that valid URL as a fallback instead of silently hiding the member.
    if (!url && p.publicUrl && /^https?:\\/\\//i.test(p.publicUrl)) {
      url = p.publicUrl;
    }
    if (list.length < 6 && url) {
      list.push(url);
      photoIds.push(p.id);
    }
  }

  // A swipe card must have a renderable primary photo. Profiles with failed
  // signed-URL resolution are skipped rather than shown as blank cards.
  const candidatesWithPhotos = visibleCandidates.filter((candidate) =>
    (photoMap.get(candidate.id)?.length ?? 0) > 0
  );

  // 6. Rank by proximity, shared interests/languages, activity, and explicit boosts.
  const ranked = candidatesWithPhotos
    .map((c) => {
      const incoming = incomingMap.get(c.id);
      const distanceKm =
        typeof myProfile.latitude === "number" &&
        typeof myProfile.longitude === "number" &&
        typeof c.latitude === "number" &&
        typeof c.longitude === "number"
          ? haversineKm(myProfile.latitude, myProfile.longitude, c.latitude, c.longitude)
          : null;
      const sameArea = Boolean(
        (myProfile.neighborhoodName && myProfile.neighborhoodName === c.neighborhoodName) ||
        (myProfile.district && myProfile.district === c.district) ||
        (myProfile.city && myProfile.city === c.city) ||
        (myProfile.campusName && myProfile.campusName === c.campusName)
      );
      const sharedTags = (myProfile.tags ?? []).filter((tag) => (c.tags ?? []).includes(tag)).length;
      const myLanguages = (myProfile.languages ?? []).map((language) => language.trim().toLowerCase());
      const candidateLanguages = (c.languages ?? []).map((language) => language.trim().toLowerCase());
      const sharedLanguages = [...new Set(myLanguages)].filter((language) => candidateLanguages.includes(language)).length;
      const activeRecently = Boolean(c.lastActive && c.lastActive > new Date(Date.now() - 24 * 60 * 60 * 1000));
      const intentScore = intentCompatibilityScore(
        myProfile.intentClass ?? myProfile.primaryIntent,
        c.intentClass ?? c.primaryIntent,
      );
      const rank =
        (incoming?.isGoldenBid ? 1000 : 0) +
        intentScore +
        (distanceKm === null ? (sameArea ? 30 : 0) : Math.max(0, 40 - distanceKm)) +
        sharedTags * 5 +
        sharedLanguages * 8 +
        (activeRecently ? 10 : 0);

      return { c, isGoldenBid: Boolean(incoming?.isGoldenBid), incomingReaction: incoming?.reactionType ?? null, rank, distanceKm, sharedLanguages, intentScore };
    })
    .sort((a, b) => b.rank - a.rank)
    .slice(0, limit);

  // 7. Format Swipe Deck payload with rich profile metadata
  const result = ranked.map(({ c, isGoldenBid, incomingReaction, distanceKm, sharedLanguages, intentScore }) => {
    const rawName = c.fullName?.trim() ?? "kinn Member";
    const firstName = rawName.split(" ")[0] ?? "Member";
    const candidatePhotos = photoMap.get(c.id) ?? [];
    const candidateIntent = displayIntent(c.intentClass ?? c.primaryIntent);
    const isVerified = c.selfieStatus === "verified";
    // Only the front-camera identity review can produce the identity-verified badge.
    const profileBadges = [
      ...(isVerified ? [{ key: "verified", label: "Verified" }] : []),
      ...(isMarriageIntent(candidateIntent) ? [{ key: "marriage", label: "Marriage-minded" }] : []),
      ...(((c.languages as string[] | null)?.length ?? 0) >= 3 ? [{ key: "multilingual", label: "Multilingual" }] : []),
    ];
    const location = (c as any).neighborhoodName || c.campusName || c.campus || c.city || c.district || "Your area";
    const roundedDistanceKm = distanceKm === null ? null : Math.round(distanceKm * 10) / 10;

    return {
      id: c.id,
      firstName,
      age: c.dateOfBirth ? calculateAge(String(c.dateOfBirth)) : null,
      location,
      areaName: (c as any).neighborhoodName ?? c.district ?? c.campusName ?? c.city ?? "Your area",
      distanceKm: roundedDistanceKm,
      campusName: c.campusName ?? c.campus ?? null,
      city: c.city ?? null,
      district: c.district ?? null,
      occupation: c.faculty ?? null,
      isVerified,
      badges: profileBadges,
      photos: candidatePhotos,
      photoIds: photoIdMap.get(c.id) ?? [],
      primaryPhotoPath: candidatePhotos[0] ?? null,
      is_golden_bid: isGoldenBid,
      incoming_reaction: incomingReaction,
      intent_class: candidateIntent,
      primaryIntent: candidateIntent,
      bio: c.bio ?? null,
      tags: (c.tags as string[]) ?? [],
      voiceIntroPath: c.voiceIntroPath ?? null,
      voiceIntroDurationMs: c.voiceIntroDurationMs ?? null,
      voiceBioUrl: (c as any).voiceBioUrl ?? null,
      heightCm: (c as any).heightCm ?? null,
      languages: (c as any).languages ?? ["Kinyarwanda", "English"],
      prompts: promptMap.get(c.id) ?? [],
      sharedLanguages,
      zodiacSign: (c as any).zodiacSign ?? null,
      isFreeTonight: Boolean((c as any).isFreeTonight),
      freeTonightNote: (c as any).freeTonightNote ?? null,
      facultyFlair: (c as any).facultyFlair ?? null,
      isVoiceVerified: Boolean((c as any).isVoiceVerified),
      vibeScore:
        ((myProfile as any).vibeWeekend && (myProfile as any).vibeWeekend === (c as any).vibeWeekend ? 1 : 0) +
        ((myProfile as any).vibeFirstDate && (myProfile as any).vibeFirstDate === (c as any).vibeFirstDate ? 1 : 0) +
        ((myProfile as any).vibeGetaway && (myProfile as any).vibeGetaway === (c as any).vibeGetaway ? 1 : 0),
    };
  });

  const freeTonightOnly = req.query["freeTonight"] === "true";
  res.json(freeTonightOnly ? result.filter((r) => r.isFreeTonight) : result);
});

// GET /deck/top-picks — Daily Curated Top 5 Picks
router.get("/deck/top-picks", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const rows = await db
    .select()
    .from(profilesTable)
    .where(
      and(
        ne(profilesTable.id, userId),
        eq(profilesTable.profileActive, true),
        eq(profilesTable.onboardingComplete, true),
      ),
    )
    .limit(5);

  const ids = rows.map((r) => r.id);
  const photos = ids.length
    ? await db
        .select({ userId: profilePhotosTable.userId, publicUrl: profilePhotosTable.publicUrl, storagePath: profilePhotosTable.storagePath })
        .from(profilePhotosTable)
        .where(inArray(profilePhotosTable.userId, ids))
        .orderBy(asc(profilePhotosTable.sortOrder))
    : [];
  const pMap = new Map<string, string[]>();
  const storageAdmin = getStorageAdmin();
  for (const ph of photos) {
    if (!pMap.has(ph.userId)) pMap.set(ph.userId, []);
    let u: string | null = null;
    if (storageAdmin && ph.storagePath) {
      const { data } = await storageAdmin.storage.from("profile-photos").createSignedUrl(ph.storagePath, 300);
      if (data?.signedUrl) u = data.signedUrl;
    } else if (!ph.storagePath && ph.publicUrl) {
      u = ph.publicUrl;
    }
    if (u) pMap.get(ph.userId)!.push(u);
  }

  res.json(
    rows.map((c) => ({
      id: c.id,
      firstName: c.fullName?.trim().split(" ")[0] ?? "kinn Member",
      age: c.dateOfBirth ? calculateAge(String(c.dateOfBirth)) : null,
      location: c.campusName ?? c.city ?? "Your area",
      primaryIntent: c.primaryIntent ?? "Still figuring it out",
      isVerified: c.selfieStatus === "verified",
      photos: pMap.get(c.id) ?? [],
      isFreeTonight: Boolean((c as any).isFreeTonight),
    }))
  );
});

// GET /deck/second-chance — Last 10 passed profiles
router.get("/deck/second-chance", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const passed = await db
    .select({ targetUserId: passesTable.targetUserId })
    .from(passesTable)
    .where(eq(passesTable.userId, userId))
    .limit(10);

  const ids = passed.map((p) => p.targetUserId);
  if (ids.length === 0) {
    res.json([]);
    return;
  }

  const rows = await db
    .select({ id: profilesTable.id, fullName: profilesTable.fullName, campusName: profilesTable.campusName, city: profilesTable.city })
    .from(profilesTable)
    .where(inArray(profilesTable.id, ids));

  res.json(
    rows.map((r) => ({
      id: r.id,
      firstName: r.fullName?.trim().split(" ")[0] ?? "kinn Member",
      location: r.campusName ?? r.city ?? "Your area",
    }))
  );
});

// POST /deck/second-chance/revive — Reopen a passed profile for free
router.post("/deck/second-chance/revive", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { targetUserId } = req.body as { targetUserId?: string };
  if (!targetUserId) {
    res.status(400).json({ error: "missing_target" });
    return;
  }

  await db
    .delete(passesTable)
    .where(and(eq(passesTable.userId, userId), eq(passesTable.targetUserId, targetUserId)));
  res.json({ success: true, status: "available" });
});

// Paid deck gifts are unavailable while core features remain free.
router.post("/deck/drink", requireAuth, async (req, res) => {
  res.status(410).json({ error: "feature_unavailable", code: "PAID_GIFTS_DISABLED" });
});

export default router;
