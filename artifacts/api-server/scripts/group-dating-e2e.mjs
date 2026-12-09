#!/usr/bin/env node
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const required = [
  "KINN_E2E_API_URL",
  "KINN_E2E_USER_A1_TOKEN",
  "KINN_E2E_USER_A2_TOKEN",
  "KINN_E2E_USER_B1_TOKEN",
  "KINN_E2E_USER_B2_TOKEN",
];
for (const name of required) {
  if (!process.env[name]) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
}
if (process.env.KINN_E2E_MUTATIONS_CONFIRMED !== "YES") {
  throw new Error("Set KINN_E2E_MUTATIONS_CONFIRMED=YES only after confirming this is an isolated staging database.");
}

const base = new URL(process.env.KINN_E2E_API_URL);
if (base.hostname === "kin-x81d.onrender.com" || /(^|\.)prod(uction)?\./i.test(base.hostname)) {
  throw new Error("Refusing to create test data on a production API. Use an isolated staging environment.");
}
const api = `${base.origin}${base.pathname.replace(/\/$/, "")}/api`;
const tokens = {
  a1: process.env.KINN_E2E_USER_A1_TOKEN,
  a2: process.env.KINN_E2E_USER_A2_TOKEN,
  b1: process.env.KINN_E2E_USER_B1_TOKEN,
  b2: process.env.KINN_E2E_USER_B2_TOKEN,
};
function subjectFromJwt(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    const userId = payload.sub ?? payload.userId;
    if (typeof userId !== "string" || userId.length === 0) throw new Error("JWT user ID is missing");
    return userId;
  } catch {
    throw new Error("Each staging access token must be a valid JWT with a subject claim.");
  }
}
const userIds = { b1: subjectFromJwt(tokens.b1), b2: subjectFromJwt(tokens.b2) };
const runId = randomUUID().slice(0, 8);
const city = process.env.KINN_E2E_CITY?.trim() || "Across KINN";
const results = [];

async function call(token, path, { method = "GET", body } = {}) {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`${method} ${path} failed (${response.status}): ${payload.code ?? payload.message ?? "unknown error"}`);
  }
  return payload;
}

function record(label) {
  results.push(label);
  process.stdout.write(`PASS  ${label}\n`);
}

const groupA = await call(tokens.a1, "/group-dating/groups", {
  method: "POST",
  body: { groupType: "pair", name: `E2E A ${runId}`, city },
});
assert.ok(groupA.id && groupA.inviteCode, "Group A and its initial invite must be created");
await call(tokens.a2, `/group-dating/invites/${groupA.inviteCode}/accept`, { method: "POST", body: {} });
record("Create Group A and accept its second member");

const groupB = await call(tokens.b1, "/group-dating/groups", {
  method: "POST",
  body: { groupType: "pair", name: `E2E B ${runId}`, city },
});
assert.ok(groupB.id && groupB.inviteCode, "Group B and its initial invite must be created");
await call(tokens.b2, `/group-dating/invites/${groupB.inviteCode}/accept`, { method: "POST", body: {} });
record("Create Group B and accept its second member");

const [discoverA, discoverB] = await Promise.all([
  call(tokens.a1, "/group-dating/discover"),
  call(tokens.b1, "/group-dating/discover"),
]);
assert.ok(discoverA.groups?.some((group) => group.id === groupB.id), "Group A must discover Group B");
assert.ok(discoverB.groups?.some((group) => group.id === groupA.id), "Group B must discover Group A");
record("Both complete groups appear in Discover");

const firstLike = await call(tokens.a1, `/group-dating/groups/${groupA.id}/like`, {
  method: "POST",
  body: { toGroupId: groupB.id },
});
assert.equal(firstLike.matched, false, "A one-way like must not create a match");
const reciprocalLike = await call(tokens.b1, `/group-dating/groups/${groupB.id}/like`, {
  method: "POST",
  body: { toGroupId: groupA.id },
});
assert.equal(reciprocalLike.matched, true, "Reciprocal likes must create a group match");
const matchId = reciprocalLike.matchId;
assert.ok(matchId, "A group match ID must be returned");
record("Reciprocal likes create exactly the group match");

const [matchesA, matchesB] = await Promise.all([
  call(tokens.a1, "/group-dating/matches"),
  call(tokens.b1, "/group-dating/matches"),
]);
assert.ok(matchesA.matches?.some((match) => match.id === matchId), "Group A members must see the match");
assert.ok(matchesB.matches?.some((match) => match.id === matchId), "Group B members must see the match");
record("The new match is visible to both groups");

const messageText = `Group dating E2E ${runId}`;
await call(tokens.a1, `/group-dating/matches/${matchId}/messages`, {
  method: "POST",
  body: { text: messageText },
});
const conversation = await call(tokens.b1, `/group-dating/matches/${matchId}/messages`);
assert.ok(conversation.messages?.some((message) => message.text === messageText), "The other group must receive the group message");
const people = await call(tokens.a1, `/group-dating/matches/${matchId}/people`);
assert.ok(people.members?.some((member) => member.id === userIds.b1), "The matched group's people list must be available");
record("Group chat messages and matched-group member list work");

const acceptedRequest = await call(tokens.a1, `/group-dating/matches/${matchId}/direct-chat-requests`, {
  method: "POST",
  body: { recipientId: userIds.b1 },
});
assert.ok(acceptedRequest.requestId, "Private-chat request must be created");
const incomingForB1 = await call(tokens.b1, `/group-dating/matches/${matchId}/direct-chat-requests`);
const requestForB1 = incomingForB1.requests?.find((item) => item.id === acceptedRequest.requestId);
assert.equal(requestForB1?.direction, "incoming", "Only the recipient should see an incoming request");
const accepted = await call(tokens.b1, `/group-dating/matches/${matchId}/direct-chat-requests/${acceptedRequest.requestId}/respond`, {
  method: "POST",
  body: { accept: true },
});
assert.equal(accepted.accepted, true, "Recipient acceptance must create a private match");
assert.ok(accepted.matchId, "Accepted request must return the private match ID");
const acceptedVisibleToRequester = await call(tokens.a1, `/group-dating/matches/${matchId}/direct-chat-requests`);
const acceptedForA1 = acceptedVisibleToRequester.requests?.find((item) => item.id === acceptedRequest.requestId);
assert.equal(acceptedForA1?.status, "accepted");
assert.equal(acceptedForA1?.matchId, accepted.matchId);
record("Private-chat request is delivered, accepted, and linked to the new private match");

const declinedRequest = await call(tokens.a1, `/group-dating/matches/${matchId}/direct-chat-requests`, {
  method: "POST",
  body: { recipientId: userIds.b2 },
});
assert.ok(declinedRequest.requestId, "A second private-chat request must be created");
const incomingForB2 = await call(tokens.b2, `/group-dating/matches/${matchId}/direct-chat-requests`);
assert.ok(incomingForB2.requests?.some((item) => item.id === declinedRequest.requestId && item.direction === "incoming"));
const declined = await call(tokens.b2, `/group-dating/matches/${matchId}/direct-chat-requests/${declinedRequest.requestId}/respond`, {
  method: "POST",
  body: { accept: false },
});
assert.equal(declined.accepted, false, "Recipient decline must not create a private match");
assert.equal(declined.matchId, undefined, "Declined requests must not return a private match ID");
const finalRequests = await call(tokens.a1, `/group-dating/matches/${matchId}/direct-chat-requests`);
assert.equal(finalRequests.requests?.find((item) => item.id === declinedRequest.requestId)?.status, "declined");
record("Private-chat request is declined without creating a private match");

process.stdout.write(`\nAll ${results.length} group-dating E2E checks passed.\n`);
