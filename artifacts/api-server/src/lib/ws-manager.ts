import type { IncomingMessage, Server } from "http";
import { WebSocket, WebSocketServer } from "ws";
import { verifyTokenAsync } from "./jwt.js";\nimport { touchUserActivity } from "./activity.js";
import { db, messagesTable, profilesTable, matchesTable, datingGroupMatchesTable, datingGroupMembersTable } from "@workspace/db";
import { eq, and, or, ne, isNull } from "drizzle-orm";

const rooms = new Map<string, Set<WebSocket>>();
const groupRooms = new Map<string, Set<WebSocket>>();

interface ExtWebSocket extends WebSocket {
  isAlive?: boolean;
}

export function createWsServer(httpServer: Server) {
  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });

  const interval = setInterval(() => {
    for (const client of wss.clients as Set<ExtWebSocket>) {
      if (client.isAlive === false) {
        client.terminate();
        continue;
      }
      client.isAlive = false;
      client.ping();
    }
  }, 30000);

  wss.on("close", () => {
    clearInterval(interval);
  });

  wss.on("connection", (rawWs: WebSocket, _req: IncomingMessage) => {
    const ws = rawWs as ExtWebSocket;
    ws.isAlive = true;
    ws.on("pong", () => {
      ws.isAlive = true;
    });

    let subscribedMatchId: string | null = null;
    let subscribedGroupMatchId: string | null = null;
    let authedUserId: string | null = null;

    ws.on("message", async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as Record<string, unknown>;

        if (msg["type"] === "auth" && typeof msg["token"] === "string") {
          try {
            const payload = await verifyTokenAsync(msg["token"]);
            authedUserId = payload.userId;
            // A live authenticated app socket is a reliable activity signal.
            // Refresh lastActive on reconnect so background-tab suspensions do
            // not leave an otherwise active member incorrectly marked Away.
            void db.update(profilesTable)
              .set({ lastActive: new Date() })
              .where(eq(profilesTable.id, authedUserId))
              .catch(() => {});
            ws.send(JSON.stringify({ type: "authed", userId: authedUserId }));
          } catch {
            ws.send(JSON.stringify({ type: "error", message: "Invalid token" }));
          }
          return;
        }

        if (msg["type"] === "subscribe" && typeof msg["matchId"] === "string") {
          if (!authedUserId) {
            ws.send(JSON.stringify({ type: "error", message: "Not authenticated" }));
            return;
          }
          const matchId = msg["matchId"];
          const [membership] = await db.select({ id: matchesTable.id })
            .from(matchesTable)
            .where(and(
              eq(matchesTable.id, matchId),
              or(eq(matchesTable.userA, authedUserId), eq(matchesTable.userB, authedUserId))
            )).limit(1);
          if (!membership) {
            ws.send(JSON.stringify({ type: "error", code: "MATCH_MEMBERSHIP_REQUIRED" }));
            return;
          }
          if (subscribedMatchId) {
            rooms.get(subscribedMatchId)?.delete(ws);
            if (rooms.get(subscribedMatchId)?.size === 0) rooms.delete(subscribedMatchId);
          }
          subscribedMatchId = matchId;
          if (!rooms.has(subscribedMatchId)) rooms.set(subscribedMatchId, new Set());
          rooms.get(subscribedMatchId)!.add(ws);
          ws.send(JSON.stringify({ type: "subscribed", matchId: subscribedMatchId }));
          return;
        }


        if (msg["type"] === "subscribe_group" && typeof msg["groupMatchId"] === "string") {
          if (!authedUserId) {
            ws.send(JSON.stringify({ type: "error", message: "Not authenticated" }));
            return;
          }
          const groupMatchId = msg["groupMatchId"];
          const [groupMatch] = await db.select().from(datingGroupMatchesTable)
            .where(and(eq(datingGroupMatchesTable.id, groupMatchId), eq(datingGroupMatchesTable.status, "active")))
            .limit(1);
          if (!groupMatch) {
            ws.send(JSON.stringify({ type: "error", code: "GROUP_MATCH_NOT_FOUND" }));
            return;
          }
          const [memberA, memberB] = await Promise.all([
            db.select({ id: datingGroupMembersTable.id }).from(datingGroupMembersTable)
              .where(and(eq(datingGroupMembersTable.groupId, groupMatch.groupA), eq(datingGroupMembersTable.userId, authedUserId), eq(datingGroupMembersTable.status, "active"))).limit(1),
            db.select({ id: datingGroupMembersTable.id }).from(datingGroupMembersTable)
              .where(and(eq(datingGroupMembersTable.groupId, groupMatch.groupB), eq(datingGroupMembersTable.userId, authedUserId), eq(datingGroupMembersTable.status, "active"))).limit(1),
          ]);
          if (!memberA.length && !memberB.length) {
            ws.send(JSON.stringify({ type: "error", code: "GROUP_MATCH_MEMBERSHIP_REQUIRED" }));
            return;
          }
          if (subscribedGroupMatchId) {
            groupRooms.get(subscribedGroupMatchId)?.delete(ws);
            if (groupRooms.get(subscribedGroupMatchId)?.size === 0) groupRooms.delete(subscribedGroupMatchId);
          }
          subscribedGroupMatchId = groupMatchId;
          if (!groupRooms.has(groupMatchId)) groupRooms.set(groupMatchId, new Set());
          groupRooms.get(groupMatchId)!.add(ws);
          ws.send(JSON.stringify({ type: "subscribed_group", groupMatchId }));
          return;
        }

        if ((msg["type"] === "typing" || msg["type"] === "typing_stop") && typeof msg["matchId"] === "string") {
          if (!authedUserId || subscribedMatchId !== msg["matchId"]) return;
          const [membership] = await db.select({ id: matchesTable.id })
            .from(matchesTable)
            .where(and(
              eq(matchesTable.id, msg["matchId"] as string),
              or(eq(matchesTable.userA, authedUserId), eq(matchesTable.userB, authedUserId))
            )).limit(1);
          if (!membership) return;
          broadcastToMatch(
            msg["matchId"] as string,
            { type: msg["type"], matchId: msg["matchId"], userId: authedUserId },
            ws
          );
          return;
        }

        if (msg["type"] === "delivered" && typeof msg["matchId"] === "string") {
          if (!authedUserId) return;
          const mId = msg["matchId"];
          const now = new Date();
          await db
            .update(messagesTable)
            .set({ deliveredAt: now })
            .where(
              and(
                eq(messagesTable.matchId, mId),
                ne(messagesTable.senderId, authedUserId),
                isNull(messagesTable.deliveredAt)
              )
            );
          broadcastToMatch(mId, {
            type: "messages_delivered",
            matchId: mId,
            deliveredAt: now.toISOString(),
          });
          return;
        }
      } catch {
        // ignore malformed messages
      }
    });

    ws.on("close", () => {
      if (subscribedMatchId) {
        rooms.get(subscribedMatchId)?.delete(ws);
        if (rooms.get(subscribedMatchId)?.size === 0) rooms.delete(subscribedMatchId);
      }
      if (subscribedGroupMatchId) {
        groupRooms.get(subscribedGroupMatchId)?.delete(ws);
        if (groupRooms.get(subscribedGroupMatchId)?.size === 0) groupRooms.delete(subscribedGroupMatchId);
      }
    });

    ws.on("error", () => {
      if (subscribedMatchId) rooms.get(subscribedMatchId)?.delete(ws);
      if (subscribedGroupMatchId) groupRooms.get(subscribedGroupMatchId)?.delete(ws);
    });
  });

  return wss;
}

export function broadcastToMatch(matchId: string, payload: object, excludeWs?: WebSocket) {
  const clients = rooms.get(matchId);
  if (!clients || clients.size === 0) return;
  const data = JSON.stringify(payload);
  for (const ws of clients) {
    if (ws !== excludeWs && ws.readyState === WebSocket.OPEN) {
      ws.send(data);
    }
  }
}

export function broadcastToGroupMatch(groupMatchId: string, payload: object) {
  const clients = groupRooms.get(groupMatchId);
  if (!clients || clients.size === 0) return;
  const data = JSON.stringify(payload);
  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) ws.send(data);
  }
}
