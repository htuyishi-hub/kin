import { Router } from "express";
import { and, eq, or, sql } from "drizzle-orm";
import { sign } from "jsonwebtoken";
import { db, matchesTable, messagesTable, profilesTable, callSessionsTable, callEntitlementsTable } from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { sendPushNotification } from "../lib/notifications.js";

const router = Router();
const FREE_VIDEO_SECONDS = 120;
// Android call sessions receive a long-lived server grant; web sessions keep existing limits.
const ANDROID_UNLIMITED_SECONDS = 10 * 365 * 24 * 60 * 60;

function liveKitConfig() {
  const url = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!url || !apiKey || !apiSecret) return null;
  return { url: url.replace(/\/$/, ""), apiKey, apiSecret };
}

function createParticipantToken(config: NonNullable<ReturnType<typeof liveKitConfig>>, room: string, userId: string, seconds: number) {
  const now = Math.floor(Date.now() / 1000);
  return sign({
    iss: config.apiKey,
    sub: userId,
    name: userId,
    nbf: now - 5,
    video: { roomJoin: true, room, canPublish: true, canSubscribe: true, canPublishData: true },
  }, config.apiSecret, { algorithm: "HS256", expiresIn: Math.max(30, seconds) });
}

async function removeMatchParticipants(room: string, userA: string, userB: string) {
  const config = liveKitConfig();
  if (!config) return;
  const now = Math.floor(Date.now() / 1000);
  const adminToken = sign({
    iss: config.apiKey,
    sub: "kinn-call-controller",
    nbf: now - 5,
    video: { roomAdmin: true, room },
  }, config.apiSecret, { algorithm: "HS256", expiresIn: 60 });
  for (const identity of [userA, userB]) {
    try {
      await fetch(`${config.url.replace(/^wss:/, "https:").replace(/^ws:/, "http:")}/twirp/livekit.RoomService/RemoveParticipant`, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ room, identity }),
      });
    } catch (error) {
      console.error("[calls] Failed to remove participant", error);
    }
  }
}

async function getRoomParticipantIdentities(room: string): Promise<string[] | null> {
  const config = liveKitConfig();
  if (!config) return null;
  const now = Math.floor(Date.now() / 1000);
  const adminToken = sign({
    iss: config.apiKey,
    sub: "kinn-call-controller",
    nbf: now - 5,
    video: { roomAdmin: true, room },
  }, config.apiSecret, { algorithm: "HS256", expiresIn: 60 });
  try {
    const response = await fetch(`${config.url.replace(/^wss:/, "https:").replace(/^ws:/, "http:")}/twirp/livekit.RoomService/ListParticipants`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ room }),
    });
    if (!response.ok) {
      console.warn(`[calls] ListParticipants returned HTTP ${response.status}`);
      return null;
    }
    const data = await response.json() as { participants?: Array<{ identity?: unknown }> };
    return Array.isArray(data.participants)
      ? data.participants.map((participant) => participant.identity).filter((identity): identity is string => typeof identity === "string")
      : [];
  } catch (error) {
    console.warn("[calls] Could not inspect LiveKit participants", error);
    return null;
  }
}

async function refundCallSeconds(session: typeof callSessionsTable.$inferSelect, seconds: number) {
  if (seconds <= 0) return;
  const ownerId = session.paidSecondsOwnerId ?? session.initiatedBy;
  await db.insert(callEntitlementsTable).values({
    matchId: session.matchId,
    userId: ownerId,
    secondsRemaining: seconds,
    updatedAt: new Date(),
  }).onConflictDoUpdate({
    target: [callEntitlementsTable.matchId, callEntitlementsTable.userId],
    set: {
      secondsRemaining: sql`${callEntitlementsTable.secondsRemaining} + ${seconds}`,
      updatedAt: new Date(),
    },
  });
}

async function refundUnconnectedCall(session: typeof callSessionsTable.$inferSelect) {
  await refundCallSeconds(session, session.paidSecondsGranted);
}

async function getAuthorizedMatch(matchId: string, userId: string) {
  const [match] = await db.select().from(matchesTable).where(and(
    eq(matchesTable.id, matchId),
    or(eq(matchesTable.userA, userId), eq(matchesTable.userB, userId)),
  )).limit(1);
  return match;
}

// POST /calls/start — Create a room token for a match participant.
router.post("/calls/start", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const matchId = typeof req.body?.matchId === "string" ? req.body.matchId : "";
  const callType = req.body?.callType === "audio" ? "audio" : "video";
  const isAndroidClient = req.header("x-kinn-client") === "android";
  if (!matchId) {
    res.status(400).json({ error: "bad_request", message: "matchId is required" });
    return;
  }
  const config = liveKitConfig();
  if (!config) {
    res.status(503).json({ error: "calls_not_configured", code: "LIVEKIT_KEYS_REQUIRED" });
    return;
  }
  const match = await getAuthorizedMatch(matchId, userId);
  if (!match || match.status !== "active") {
    res.status(404).json({ error: "match_unavailable" });
    return;
  }
  const openingRows = await db.select({ senderId: messagesTable.senderId })
    .from(messagesTable)
    .where(and(eq(messagesTable.matchId, matchId), eq(messagesTable.promptKey, "opening_message")));
  const uniqueOpeners = new Set(openingRows.map((row) => row.senderId));
  const isLegacyChat = Boolean(match.firstMessageSent) && openingRows.length === 0;
  if (!isLegacyChat && (!match.firstMessageSent || uniqueOpeners.size < 2)) {
    res.status(409).json({ error: "opening_exchange_required", code: "OPENING_EXCHANGE_REQUIRED" });
    return;
  }
  const [active] = await db.select().from(callSessionsTable).where(and(
    eq(callSessionsTable.matchId, matchId),
    or(eq(callSessionsTable.status, "ringing"), eq(callSessionsTable.status, "active")),
  )).limit(1);
  if (active) {
    const allowed = active.freeSecondsGranted + active.paidSecondsGranted;
    const activeElapsedEnd = active.disconnectedAt?.getTime() ?? Date.now();
    const elapsed = active.connectedAt ? Math.max(0, Math.floor((activeElapsedEnd - active.connectedAt.getTime()) / 1000)) : 0;
    const remaining = active.status === "ringing" ? allowed : Math.max(0, allowed - elapsed);
    if (active.status === "active" && remaining <= 0) {
      await removeMatchParticipants(active.roomName, match.userA, match.userB);
      await db.update(callSessionsTable).set({ status: "ended", endedAt: new Date(), durationSeconds: allowed })
        .where(and(eq(callSessionsTable.id, active.id), eq(callSessionsTable.status, "active")));
      res.status(409).json({ error: "call_time_expired", code: "CALL_TIME_EXPIRED", callId: active.id });
      return;
    }
    res.json({
      callId: active.id,
      roomName: active.roomName,
      serverUrl: config.url,
      token: createParticipantToken(config, active.roomName, userId, remaining),
      callType: active.callType === "audio" ? "audio" : "video",
      freeSecondsGranted: active.freeSecondsGranted,
      paidSecondsGranted: active.paidSecondsGranted,
      durationLimitSeconds: allowed,
      remainingSeconds: remaining,
      status: active.status,
      connectedAt: active.connectedAt,
      joinedExistingCall: true,
    });
    return;
  }

  const [usage] = await db.select({
    seconds: sql<number>`coalesce(sum(least(${callSessionsTable.durationSeconds}, ${callSessionsTable.freeSecondsGranted})), 0)`,
  }).from(callSessionsTable).where(and(
    eq(callSessionsTable.matchId, matchId),
    sql`${callSessionsTable.freeSecondsGranted} <= ${FREE_VIDEO_SECONDS}`,
  ));
  const freeRemaining = Math.max(0, FREE_VIDEO_SECONDS - Number(usage?.seconds ?? 0));
  const [entitlement] = await db.select().from(callEntitlementsTable).where(and(
    eq(callEntitlementsTable.matchId, matchId),
    eq(callEntitlementsTable.userId, userId),
  )).limit(1);
  const paidAvailable = callType === "video" ? Number(entitlement?.secondsRemaining ?? 0) : Number(entitlement?.secondsRemaining ?? 0);
  const freeGrant = isAndroidClient ? ANDROID_UNLIMITED_SECONDS : callType === "video" ? Math.min(freeRemaining, 120) : 0;
  const paidGrant = isAndroidClient ? 0 : freeGrant > 0 ? 0 : paidAvailable;
  const grantSeconds = freeGrant + paidGrant;
  if (grantSeconds <= 0) {
    res.status(402).json({ error: "payment_required", code: "CALL_TIME_REQUIRED", freeSecondsRemaining: freeRemaining, extensionAvailable: Boolean(process.env.CALL_EXTENSION_PRICE_RWF) });
    return;
  }

  const roomName = `kinn-match-${matchId}`;
  let created: typeof callSessionsTable.$inferSelect | null = null;
  try {
    created = await db.transaction(async (tx) => {
    if (paidGrant > 0 && entitlement) {
      const [reserved] = await tx.update(callEntitlementsTable)
        .set({ secondsRemaining: sql`${callEntitlementsTable.secondsRemaining} - ${paidGrant}`, updatedAt: new Date() })
        .where(and(eq(callEntitlementsTable.id, entitlement.id), sql`${callEntitlementsTable.secondsRemaining} >= ${paidGrant}`))
        .returning();
      if (!reserved) return null;
    }
    const [session] = await tx.insert(callSessionsTable).values({
      matchId,
      initiatedBy: userId,
      roomName,
      callType,
      status: "ringing",
      startedAt: new Date(),
      freeSecondsGranted: freeGrant,
      paidSecondsGranted: paidGrant,
      paidSecondsOwnerId: paidGrant > 0 ? userId : null,
    }).returning();
      return session ?? null;
    });
  } catch (error) {
    console.warn("[calls] Active room could not be created", error);
    res.status(409).json({ error: "call_already_active", code: "CALL_ALREADY_ACTIVE" });
    return;
  }
  if (!created) {
    res.status(409).json({ error: "call_credit_changed", code: "CALL_CREDIT_UNAVAILABLE" });
    return;
  }

  const token = createParticipantToken(config, roomName, userId, grantSeconds);
  const recipientId = match.userA === userId ? match.userB : match.userA;
  const [recipient] = await db.select({ pushNotificationToken: profilesTable.pushNotificationToken }).from(profilesTable).where(eq(profilesTable.id, recipientId)).limit(1);
  void sendPushNotification({
    to: recipient?.pushNotificationToken,
    title: callType === "video" ? "Incoming video call" : "Incoming voice call",
    body: "Your KINN match is inviting you to talk.",
    data: { type: "incoming_call", matchId, callType },
  });
  res.status(201).json({
    callId: created.id,
    roomName,
    serverUrl: config.url,
    token,
    callType,
    freeSecondsGranted: freeGrant,
    paidSecondsGranted: paidGrant,
    durationLimitSeconds: grantSeconds,
    remainingSeconds: grantSeconds,
    status: "ringing",
    connectedAt: null,
  });
});

// GET /calls/:callId/status — Polling also enforces the server-side time limit.
router.get("/calls/:callId/status", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const callId = String(req.params.callId);
  const [session] = await db.select().from(callSessionsTable).where(eq(callSessionsTable.id, callId)).limit(1);
  if (!session) {
    res.status(404).json({ error: "call_not_found" });
    return;
  }
  const match = await getAuthorizedMatch(session.matchId, userId);
  if (!match) {
    res.status(403).json({ error: "forbidden" });
    return;
  }
  const allowed = session.freeSecondsGranted + session.paidSecondsGranted;
  let current = session;

  if (current.status === "ringing") {
    const ageSeconds = Math.max(0, Math.floor((Date.now() - current.startedAt.getTime()) / 1000));
    const participantIdentities = await getRoomParticipantIdentities(current.roomName);
    const bothParticipantsConnected = participantIdentities !== null && participantIdentities.includes(match.userA) && participantIdentities.includes(match.userB);
    if (bothParticipantsConnected) {
      const connectedAt = new Date();
      const [connected] = await db.update(callSessionsTable)
        .set({ status: "active", connectedAt })
        .where(and(eq(callSessionsTable.id, callId), eq(callSessionsTable.status, "ringing")))
        .returning();
      if (connected) current = connected;
      else {
        const [latest] = await db.select().from(callSessionsTable).where(eq(callSessionsTable.id, callId)).limit(1);
        if (latest) current = latest;
      }
    } else if (ageSeconds >= 45) {
      const outcome = participantIdentities === null ? "failed" : "missed";
      const [finished] = await db.update(callSessionsTable)
        .set({ status: outcome, endedAt: new Date(), durationSeconds: 0 })
        .where(and(eq(callSessionsTable.id, callId), eq(callSessionsTable.status, "ringing")))
        .returning();
      if (finished) {
        await refundUnconnectedCall(finished);
        await removeMatchParticipants(finished.roomName, match.userA, match.userB);
      }
      res.json({ callId, status: outcome, elapsedSeconds: 0, durationLimitSeconds: allowed, remainingSeconds: allowed });
      return;
    }
  }

  if (current.status === "active") {
    const participantIdentities = await getRoomParticipantIdentities(current.roomName);
    if (participantIdentities !== null) {
      const bothParticipantsConnected = participantIdentities.includes(match.userA) && participantIdentities.includes(match.userB);
      if (bothParticipantsConnected && current.disconnectedAt) {
        const gapMs = Math.max(0, Date.now() - current.disconnectedAt.getTime());
        const priorConnectedAt = current.connectedAt ?? current.startedAt;
        const [reconnected] = await db.update(callSessionsTable)
          .set({ connectedAt: new Date(priorConnectedAt.getTime() + gapMs), disconnectedAt: null })
          .where(and(eq(callSessionsTable.id, callId), eq(callSessionsTable.status, "active")))
          .returning();
        if (reconnected) current = reconnected;
      } else if (!bothParticipantsConnected) {
        if (!current.disconnectedAt) {
          const [disconnected] = await db.update(callSessionsTable)
            .set({ disconnectedAt: new Date() })
            .where(and(eq(callSessionsTable.id, callId), eq(callSessionsTable.status, "active")))
            .returning();
          if (disconnected) current = disconnected;
        } else if (Date.now() - current.disconnectedAt.getTime() >= 12000) {
          const connectedAtForDuration = current.connectedAt ?? current.startedAt;
          const secondsUsed = Math.min(allowed, Math.max(0, Math.floor((current.disconnectedAt!.getTime() - connectedAtForDuration.getTime()) / 1000)));
          const paidUsed = Math.max(0, secondsUsed - current.freeSecondsGranted);
          const refund = Math.max(0, current.paidSecondsGranted - paidUsed);
          const [disconnectedEnd] = await db.update(callSessionsTable)
            .set({ status: "ended", endedAt: new Date(), durationSeconds: secondsUsed })
            .where(and(eq(callSessionsTable.id, callId), eq(callSessionsTable.status, "active")))
            .returning();
          if (disconnectedEnd) {
            await refundCallSeconds(disconnectedEnd, refund);
            await removeMatchParticipants(disconnectedEnd.roomName, match.userA, match.userB);
            current = disconnectedEnd;
          }
        }
      }
    }
  }

  const connectedAt = current.connectedAt ?? (current.status === "active" ? current.startedAt : null);
  const elapsedEnd = current.disconnectedAt ? current.disconnectedAt.getTime() : Date.now();
  const elapsed = connectedAt ? Math.max(0, Math.floor((elapsedEnd - connectedAt.getTime()) / 1000)) : 0;
  if (current.status === "active" && elapsed >= allowed) {
    const [endedSession] = await db.update(callSessionsTable).set({
      status: "ended",
      endedAt: new Date(),
      durationSeconds: allowed,
    }).where(and(eq(callSessionsTable.id, callId), eq(callSessionsTable.status, "active"))).returning();
    await removeMatchParticipants(current.roomName, match.userA, match.userB);
    current = endedSession ?? current;
  }
  const status = current.status === "ended" ? "ended" : current.status;
  const remaining = status === "ringing" ? allowed : Math.max(0, allowed - elapsed);
  res.json({
    callId,
    status,
    elapsedSeconds: status === "ringing" ? 0 : Math.min(elapsed, allowed),
    durationLimitSeconds: allowed,
    remainingSeconds: remaining,
    connectedAt: current.connectedAt,
    ringingSeconds: current.status === "ringing" ? Math.max(0, Math.floor((Date.now() - current.startedAt.getTime()) / 1000)) : undefined,
  });
});

// POST /calls/:callId/extend — Apply newly purchased call seconds to the active room.
router.post("/calls/:callId/extend", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const callId = String(req.params.callId);
  const [session] = await db.select().from(callSessionsTable).where(and(eq(callSessionsTable.id, callId), eq(callSessionsTable.status, "active"))).limit(1);
  if (!session) {
    res.status(404).json({ error: "call_not_active" });
    return;
  }
  const match = await getAuthorizedMatch(session.matchId, userId);
  if (!match) {
    res.status(403).json({ error: "forbidden" });
    return;
  }
  const connectedAt = session.connectedAt ?? (session.status === "active" ? session.startedAt : null);
  const elapsedEnd = session.disconnectedAt?.getTime() ?? Date.now();
  const elapsed = connectedAt ? Math.max(0, Math.floor((elapsedEnd - connectedAt.getTime()) / 1000)) : 0;
  const currentLimit = session.freeSecondsGranted + session.paidSecondsGranted;
  if (elapsed >= currentLimit) {
    await removeMatchParticipants(session.roomName, match.userA, match.userB);
    await db.update(callSessionsTable).set({ status: "ended", endedAt: new Date(), durationSeconds: currentLimit })
      .where(and(eq(callSessionsTable.id, callId), eq(callSessionsTable.status, "active")));
    res.status(409).json({ error: "call_time_expired", code: "CALL_TIME_EXPIRED" });
    return;
  }
  if (session.paidSecondsOwnerId && session.paidSecondsOwnerId !== userId) {
    res.status(409).json({ error: "call_time_owned_by_partner", code: "CALL_TIME_OWNED_BY_PARTNER" });
    return;
  }
  const extended = await db.transaction(async (tx) => {
    const [entitlement] = await tx.select().from(callEntitlementsTable).where(and(
      eq(callEntitlementsTable.matchId, session.matchId),
      eq(callEntitlementsTable.userId, userId),
    )).limit(1);
    const seconds = Number(entitlement?.secondsRemaining ?? 0);
    if (seconds <= 0) return 0;
    const [reserved] = await tx.update(callEntitlementsTable)
      .set({ secondsRemaining: 0, updatedAt: new Date() })
      .where(and(eq(callEntitlementsTable.id, entitlement!.id), sql`${callEntitlementsTable.secondsRemaining} = ${seconds}`))
      .returning();
    if (!reserved) return 0;
    await tx.update(callSessionsTable)
      .set({ paidSecondsGranted: sql`${callSessionsTable.paidSecondsGranted} + ${seconds}`, paidSecondsOwnerId: userId })
      .where(and(eq(callSessionsTable.id, callId), eq(callSessionsTable.status, "active")));
    return seconds;
  });
  if (!extended) {
    res.status(402).json({ error: "payment_required", code: "CALL_TIME_REQUIRED" });
    return;
  }
  res.json({ success: true, addedSeconds: extended, durationLimitSeconds: currentLimit + extended });
});

// POST /calls/:callId/end — Close the room and return any unused purchased seconds.
router.post("/calls/:callId/end", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const callId = String(req.params.callId);
  const [session] = await db.select().from(callSessionsTable).where(eq(callSessionsTable.id, callId)).limit(1);
  if (!session) {
    res.status(404).json({ error: "call_not_found" });
    return;
  }
  const match = await getAuthorizedMatch(session.matchId, userId);
  if (!match) {
    res.status(403).json({ error: "forbidden" });
    return;
  }
  if (session.status === "ended" || session.status === "missed" || session.status === "failed") {
    res.json({ success: true, durationSeconds: session.durationSeconds, alreadyEnded: true });
    return;
  }
  const connectedAt = session.connectedAt ?? (session.status === "active" ? session.startedAt : null);
  const elapsedEnd = session.disconnectedAt?.getTime() ?? Date.now();
  const elapsed = connectedAt ? Math.max(0, Math.floor((elapsedEnd - connectedAt.getTime()) / 1000)) : 0;
  const allowed = session.freeSecondsGranted + session.paidSecondsGranted;
  const used = session.status === "ringing" ? 0 : Math.min(elapsed, allowed);
  const paidUsed = Math.max(0, used - session.freeSecondsGranted);
  const refund = Math.max(0, session.paidSecondsGranted - paidUsed);
  await db.transaction(async (tx) => {
    await tx.update(callSessionsTable).set({ status: "ended", endedAt: new Date(), durationSeconds: used })
      .where(and(eq(callSessionsTable.id, callId), or(eq(callSessionsTable.status, "active"), eq(callSessionsTable.status, "ringing"))));
    if (refund > 0) {
      await tx.insert(callEntitlementsTable).values({ matchId: session.matchId, userId: session.paidSecondsOwnerId ?? session.initiatedBy, secondsRemaining: refund, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: [callEntitlementsTable.matchId, callEntitlementsTable.userId],
          set: { secondsRemaining: sql`${callEntitlementsTable.secondsRemaining} + ${refund}`, updatedAt: new Date() },
        });
    }
  });
  await removeMatchParticipants(session.roomName, match.userA, match.userB);
  res.json({ success: true, durationSeconds: used });
});

export default router;
