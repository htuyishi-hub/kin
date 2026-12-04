import { Router } from "express";
import { eq, and, or, inArray, asc, desc, ne, isNull, count } from "drizzle-orm";
import { db, matchesTable, profilesTable, messagesTable, profilePhotosTable, exitSurveysTable } from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { getStorageAdmin } from "../lib/storage.js";

const router = Router();

async function resolveMatchPhotos(userIds: string[]): Promise<Map<string, string>> {
  const photoMap = new Map<string, string>();
  if (userIds.length === 0) return photoMap;

  const rows = await db
    .select()
    .from(profilePhotosTable)
    .where(inArray(profilePhotosTable.userId, userIds))
    .orderBy(desc(profilePhotosTable.isPrimary), asc(profilePhotosTable.sortOrder));

  const admin = getStorageAdmin();
  for (const p of rows) {
    if (photoMap.has(p.userId)) continue;
    if (admin && p.storagePath) {
      try {
        const { data } = await admin.storage.from("profile-photos").createSignedUrl(p.storagePath, 300);
        if (data?.signedUrl) {
          photoMap.set(p.userId, data.signedUrl);
          continue;
        }
      } catch {}
    }
    if (p.publicUrl) {
      photoMap.set(p.userId, p.publicUrl);
    }
  }
  return photoMap;
}

function calculateAge(dateOfBirth: string): number {
  const dob = new Date(dateOfBirth);
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
  return age;
}

function buildMilieuCards(me: typeof profilesTable.$inferSelect, other: typeof profilesTable.$inferSelect): string[] {
  const cards: string[] = [];
  if (me.campusName && me.campusName === other.campusName) {
    cards.push(`You both study at ${me.campusName}.`);
  }
  if (me.faculty && me.faculty === other.faculty) {
    cards.push(`You are both in the Faculty of ${me.faculty}.`);
  }
  if (me.hostelName && me.hostelName === other.hostelName) {
    cards.push(`You both live in ${me.hostelName}.`);
  }
  if (me.yearOfStudy && me.yearOfStudy === other.yearOfStudy) {
    cards.push(`You are both in Year ${me.yearOfStudy}.`);
  }
  return cards;
}

function mapMatch(
  match: typeof matchesTable.$inferSelect,
  userId: string,
  otherUser: typeof profilesTable.$inferSelect,
  primaryPhotoPath: string | null,
  unreadCount: number,
) {
  const isA = match.userA === userId;
  const myPhaseComplete = match.conversationPhase === 1
    ? (isA ? match.phase1CompleteA : match.phase1CompleteB)
    : match.conversationPhase === 2
    ? (isA ? match.phase2CompleteA : match.phase2CompleteB)
    : true;

  return {
    id: match.id,
    otherUserId: otherUser.id,
    otherUserName: otherUser.fullName ?? "Unknown",
    otherUserAge: otherUser.dateOfBirth ? calculateAge(otherUser.dateOfBirth) : null,
    otherUserPrimaryPhoto: primaryPhotoPath,
    otherUserLastActive: otherUser.lastActive?.toISOString() ?? null,
    status: match.status,
    conversationPhase: match.conversationPhase ?? 1,
    assignedFirstUserId: match.assignedFirstUser ?? null,
    firstMessageSent: match.firstMessageSent ?? false,
    expiresAt: match.expiresAt?.toISOString() ?? null,
    lastMessageAt: match.lastMessageAt?.toISOString() ?? null,
    createdAt: match.createdAt?.toISOString() ?? new Date().toISOString(),
    streakCount: match.streakCount ?? 0,
    lastStreakDate: match.lastStreakDate ?? null,
    isRevived: match.isRevived ?? false,
    isExtended: match.isExtended ?? false,
    myPhaseComplete: myPhaseComplete ?? false,
    unreadCount,
  };
}

// GET /matches
router.get("/matches", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;

  const matches = await db
    .select()
    .from(matchesTable)
    .where(
      and(
        or(eq(matchesTable.userA, userId), eq(matchesTable.userB, userId)),
        inArray(matchesTable.status, ["active", "expired"]),
      )
    );

  if (matches.length === 0) {
    res.json([]);
    return;
  }

  const otherIds = matches.map((m) => (m.userA === userId ? m.userB : m.userA));
  const others = await db
    .select()
    .from(profilesTable)
    .where(inArray(profilesTable.id, otherIds));

  const otherMap = new Map(others.map((o) => [o.id, o]));
  const photoMap = await resolveMatchPhotos(otherIds);

  const matchIds = matches.map((m) => m.id);
  const unreadRows = await db
    .select({
      matchId: messagesTable.matchId,
      cnt: count(),
    })
    .from(messagesTable)
    .where(
      and(
        inArray(messagesTable.matchId, matchIds),
        ne(messagesTable.senderId, userId),
        isNull(messagesTable.readAt),
      ),
    )
    .groupBy(messagesTable.matchId);
  const unreadMap = new Map(unreadRows.map((r) => [r.matchId, Number(r.cnt)]));

  const result = matches.map((m) => {
    const otherId = m.userA === userId ? m.userB : m.userA;
    const other = otherMap.get(otherId);
    if (!other) return null;
    return mapMatch(m, userId, other, photoMap.get(otherId) ?? null, unreadMap.get(m.id) ?? 0);
  }).filter(Boolean);

  res.json(result);
});

// GET /matches/:matchId
router.get("/matches/:matchId", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { matchId } = req.params;

  const [match] = await db
    .select()
    .from(matchesTable)
    .where(
      and(
        eq(matchesTable.id, String(matchId)),
        or(eq(matchesTable.userA, userId), eq(matchesTable.userB, userId)),
      )
    )
    .limit(1);

  if (!match) {
    res.status(404).json({ error: "not_found", message: "Match not found" });
    return;
  }

  const otherId = match.userA === userId ? match.userB : match.userA;
  const me = await db.select().from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
  const other = await db.select().from(profilesTable).where(eq(profilesTable.id, otherId)).limit(1);

  if (!other[0] || !me[0]) {
    res.status(404).json({ error: "not_found", message: "User not found" });
    return;
  }

  const photoMap = await resolveMatchPhotos([otherId]);
  const primaryPhotoUrl = photoMap.get(otherId) ?? null;

  const milieuCards = buildMilieuCards(me[0], other[0]);

  const introductionCard = `${other[0].fullName}, meet someone who shares your values.\nLike you, ${other[0].fullName?.split(" ")[0]} has been vouched for by people in their community and is looking for ${match.conversationPhase === 1 ? "a meaningful connection" : "the same things you are"}. ${milieuCards.length > 0 ? milieuCards[0] : "You both value honesty and community trust."}\n\nWe think you two should talk.`;

  const baseMatch = mapMatch(match, userId, other[0], primaryPhotoUrl, 0);

  res.json({
    ...baseMatch,
    otherUser: {
      id: other[0].id,
      fullName: other[0].fullName ?? "Unknown",
      gender: other[0].gender ?? null,
      age: other[0].dateOfBirth ? calculateAge(other[0].dateOfBirth) : null,
      campusName: other[0].campusName ?? null,
      faculty: other[0].faculty ?? null,
      yearOfStudy: other[0].yearOfStudy ?? null,
      hostelName: other[0].hostelName ?? null,
      city: other[0].city ?? null,
      primaryIntent: other[0].primaryIntent ?? null,
      vouchCount: other[0].vouchCount ?? 0,
      primaryPhotoPath: primaryPhotoUrl,
      bio: other[0].bio ?? null,
      tags: (other[0].tags as string[]) ?? [],
      voiceIntroPath: other[0].voiceIntroPath ?? null,
      voiceIntroDurationMs: other[0].voiceIntroDurationMs ?? null,
      milieuScore: 0,
      vouchOverlap: 0,
      milieuCards,
    },
    introductionCard,
    milieuCards,
  });
});

// POST /matches/:matchId/exit
router.post("/matches/:matchId/exit", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { matchId } = req.params;

  await db
    .update(matchesTable)
    .set({ status: "exited", exitedAt: new Date() })
    .where(
      and(
        eq(matchesTable.id, String(matchId)),
        or(eq(matchesTable.userA, userId), eq(matchesTable.userB, userId)),
      )
    );

  res.json({ message: "Match exited. Go build something beautiful together." });
});

// POST /matches/:matchId/survey
router.post("/matches/:matchId/survey", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { matchId } = req.params;
  const { metInPerson, wasRespectful } = req.body as {
    metInPerson?: boolean;
    wasRespectful?: boolean;
  };

  await db
    .insert(exitSurveysTable)
    .values({
      matchId: String(matchId),
      respondentId: userId,
      metInPerson: metInPerson ?? null,
      wasRespectful: wasRespectful ?? null,
    })
    .onConflictDoNothing();

  res.json({ message: "Survey submitted. Thank you." });
});

// POST /matches/:matchId/revive — Revive a match for free
router.post("/matches/:matchId/revive", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { matchId } = req.params;

  const [match] = await db
    .select()
    .from(matchesTable)
    .where(
      and(
        eq(matchesTable.id, String(matchId)),
        or(eq(matchesTable.userA, userId), eq(matchesTable.userB, userId))
      )
    )
    .limit(1);

  if (!match) {
    res.status(404).json({ error: "not_found", message: "Match not found" });
    return;
  }

  if (match.isRevived) {
    res.json({
      revived: true,
      matchId: match.id,
      expiresAt: match.expiresAt?.toISOString() ?? null,
      isRevived: true,
    });
    return;
  }

  const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
  await db
    .update(matchesTable)
    .set({ expiresAt, isRevived: true, status: "active" })
    .where(eq(matchesTable.id, String(matchId)));
  res.json({ revived: true, matchId: match.id, expiresAt: expiresAt.toISOString(), isRevived: true });
});

// POST /matches/:matchId/extend — One-time 24-hour extension before expiry.
router.post("/matches/:matchId/extend", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const matchId = String(req.params.matchId);
  const [match] = await db.select().from(matchesTable).where(and(
    eq(matchesTable.id, matchId),
    or(eq(matchesTable.userA, userId), eq(matchesTable.userB, userId)),
  )).limit(1);
  if (!match) {
    res.status(404).json({ error: "not_found", message: "Match not found" });
    return;
  }
  if (match.status !== "active" || !match.expiresAt || match.expiresAt.getTime() <= Date.now()) {
    res.status(409).json({ error: "extension_unavailable", code: "MATCH_NOT_EXTENDABLE" });
    return;
  }
  if (match.isExtended) {
    res.status(409).json({ error: "already_extended", code: "MATCH_ALREADY_EXTENDED" });
    return;
  }
  const expiresAt = new Date(match.expiresAt.getTime() + 24 * 60 * 60 * 1000);
  const [updated] = await db.update(matchesTable).set({ expiresAt, isExtended: true })
    .where(and(eq(matchesTable.id, matchId), eq(matchesTable.isExtended, false), eq(matchesTable.status, "active")))
    .returning({ id: matchesTable.id });
  if (!updated) {
    res.status(409).json({ error: "already_extended", code: "MATCH_ALREADY_EXTENDED" });
    return;
  }
  res.json({ extended: true, matchId, expiresAt: expiresAt.toISOString(), isExtended: true });
});

// POST /matches/:matchId/nudge — Send gentle nudge for dormant match
router.post("/matches/:matchId/nudge", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const matchId = String(req.params["matchId"] ?? "");

  const [match] = await db
    .select()
    .from(matchesTable)
    .where(eq(matchesTable.id, matchId))
    .limit(1);

  if (!match || (match.userA !== userId && match.userB !== userId)) {
    res.status(404).json({ error: "not_found" });
    return;
  }

  res.json({ nudged: true, matchId });
});

export default router;
