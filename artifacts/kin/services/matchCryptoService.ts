/**
 * Member-to-member chat cryptography.
 *
 * Device identity private keys and match conversation keys remain on-device.
 * The API stores only X25519 public keys, wrapped conversation-key envelopes,
 * and encrypted attachment bytes. This module does not perform key exchange
 * automatically; callers must register devices and persist envelopes first.
 */
import { x25519 } from "@noble/curves/ed25519.js";
import { gcm } from "@noble/ciphers/aes.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import * as SecureStore from "expo-secure-store";
import { getRandomBytes } from "expo-crypto";

const DEVICE_ID_KEY = "kinn.chat.device-id.v1";
const DEVICE_SECRET_KEY = "kinn.chat.device-secret.v1";
const MATCH_KEY_PREFIX = "kinn.chat.match-key.v1.";
const ENVELOPE_ALGORITHM = "X25519-HKDF-SHA256-A256GCM";
const ATTACHMENT_ALGORITHM = "A256GCM-HKDF-SHA256-v1";
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function encode64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], hasB = i + 1 < bytes.length, hasC = i + 2 < bytes.length;
    const b = hasB ? bytes[i + 1] : 0, c = hasC ? bytes[i + 2] : 0;
    out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)];
    out += hasB ? B64[((b & 15) << 2) | (c >> 6)] : "=";
    out += hasC ? B64[c & 63] : "=";
  }
  return out;
}

function decode64(input: string): Uint8Array {
  if (typeof input !== "string" || !input || input.length % 4 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(input)) {
    throw new Error("Invalid chat encryption data.");
  }
  const out: number[] = [];
  for (let i = 0; i < input.length; i += 4) {
    const a = B64.indexOf(input[i]), b = B64.indexOf(input[i + 1]);
    const c = input[i + 2] === "=" ? 0 : B64.indexOf(input[i + 2]);
    const d = input[i + 3] === "=" ? 0 : B64.indexOf(input[i + 3]);
    if (a < 0 || b < 0 || c < 0 || d < 0) throw new Error("Invalid chat encryption data.");
    out.push((a << 2) | (b >> 4));
    if (input[i + 2] !== "=") out.push(((b & 15) << 4) | (c >> 2));
    if (input[i + 3] !== "=") out.push(((c & 3) << 6) | d);
  }
  return Uint8Array.from(out);
}

function utf8(value: string): Uint8Array {
  const encoded = encodeURIComponent(value), out: number[] = [];
  for (let i = 0; i < encoded.length; i++) {
    if (encoded[i] === "%") { out.push(parseInt(encoded.slice(i + 1, i + 3), 16)); i += 2; }
    else out.push(encoded.charCodeAt(i));
  }
  return Uint8Array.from(out);
}

function random32(): Uint8Array { return getRandomBytes(32); }
function random12(): Uint8Array { return getRandomBytes(12); }

export async function getMatchDeviceIdentity() {
  let deviceId = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  let secret = await SecureStore.getItemAsync(DEVICE_SECRET_KEY);
  if (!deviceId || !secret) {
    const pair = x25519.keygen(random32());
    deviceId = encode64(random32()).replace(/=/g, "");
    secret = encode64(pair.secretKey);
    await SecureStore.setItemAsync(DEVICE_ID_KEY, deviceId);
    await SecureStore.setItemAsync(DEVICE_SECRET_KEY, secret);
  }
  const publicKey = x25519.getPublicKey(decode64(secret));
  return { deviceId, publicKey: encode64(publicKey), keyAlgorithm: "X25519" as const };
}

export async function wrapMatchConversationKey(
  conversationKey: Uint8Array,
  recipientPublicKey: string,
  matchId: string,
  recipientDeviceId: string,
): Promise<string> {
  const ephemeral = x25519.keygen(random32());
  const shared = x25519.getSharedSecret(ephemeral.secretKey, decode64(recipientPublicKey));
  const salt = sha256(utf8("kinn-match-envelope:" + matchId + ":" + recipientDeviceId));
  const wrappingKey = hkdf(sha256, shared, salt, utf8("KINN member chat key envelope v1"), 32);
  const nonce = random12();
  const ciphertext = gcm(wrappingKey, nonce).encrypt(conversationKey);
  return JSON.stringify({
    v: 1, ephemeralPublicKey: encode64(ephemeral.publicKey),
    nonce: encode64(nonce), ciphertext: encode64(ciphertext),
  });
}

export async function unwrapMatchConversationKey(
  wrappedKey: string, matchId: string, recipientDeviceId: string,
): Promise<Uint8Array> {
  const secretText = await SecureStore.getItemAsync(DEVICE_SECRET_KEY);
  if (!secretText) throw new Error("This device has no chat encryption identity.");
  const envelope = JSON.parse(wrappedKey) as {
    v: number; ephemeralPublicKey: string; nonce: string; ciphertext: string;
  };
  if (envelope.v !== 1) throw new Error("Unsupported member chat key version.");
  const shared = x25519.getSharedSecret(decode64(secretText), decode64(envelope.ephemeralPublicKey));
  const salt = sha256(utf8("kinn-match-envelope:" + matchId + ":" + recipientDeviceId));
  const wrappingKey = hkdf(sha256, shared, salt, utf8("KINN member chat key envelope v1"), 32);
  return gcm(wrappingKey, decode64(envelope.nonce)).decrypt(decode64(envelope.ciphertext));
}

export async function getStoredMatchConversationKey(matchId: string): Promise<Uint8Array | null> {
  const saved = await SecureStore.getItemAsync(MATCH_KEY_PREFIX + matchId);
  return saved ? decode64(saved) : null;
}

export async function storeMatchConversationKey(matchId: string, key: Uint8Array): Promise<void> {
  if (!matchId || key.length !== 32) throw new Error("Invalid member chat conversation key.");
  await SecureStore.setItemAsync(MATCH_KEY_PREFIX + matchId, encode64(key));
}

export async function initializeMatchConversationCrypto(
  matchId: string,
  currentUserId: string,
  accessToken: string,
  apiBaseUrl: string,
): Promise<Uint8Array> {
  const base = apiBaseUrl.replace(/\/+$/, "");
  const endpoint = `${base}/api/matches/${encodeURIComponent(matchId)}/crypto`;
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` };

  const identity = await getMatchDeviceIdentity();
  const register = await fetch(`${endpoint}/devices`, {
    method: "POST", headers, body: JSON.stringify(identity),
  });
  if (!register.ok) throw new Error("CHAT_DEVICE_REGISTRATION_FAILED");

  const devicesResponse = await fetch(`${endpoint}/devices`, { headers: { Authorization: headers.Authorization } });
  if (!devicesResponse.ok) throw new Error("CHAT_DEVICE_LOOKUP_FAILED");
  const deviceData = await devicesResponse.json() as {
    keyOwnerUserId: string;
    devices: Array<{ userId: string; deviceId: string; publicKey: string; keyAlgorithm: string }>;
  };
  if (!Array.isArray(deviceData.devices) || !deviceData.keyOwnerUserId) {
    throw new Error("CHAT_DEVICE_LIST_INVALID");
  }

  if (currentUserId === deviceData.keyOwnerUserId) {
    const peerUserId = deviceData.devices.find((device) => device.userId !== currentUserId)?.userId;
    if (!peerUserId || !deviceData.devices.some((device) => device.userId === peerUserId && device.keyAlgorithm === "X25519")) {
      throw new Error("CHAT_PEER_DEVICE_NOT_REGISTERED");
    }
    let conversationKey = await getStoredMatchConversationKey(matchId);
    if (!conversationKey) {
      conversationKey = random32();
      await storeMatchConversationKey(matchId, conversationKey);
    }
    for (const device of deviceData.devices) {
      if (device.keyAlgorithm !== "X25519") continue;
      const wrappedKey = await wrapMatchConversationKey(
        conversationKey, device.publicKey, matchId, device.deviceId,
      );
      const saved = await fetch(`${endpoint}/key-envelopes`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          recipientUserId: device.userId,
          recipientDeviceId: device.deviceId,
          wrappedKey,
          wrappingAlgorithm: ENVELOPE_ALGORITHM,
          keyVersion: 1,
        }),
      });
      if (!saved.ok) throw new Error("CHAT_KEY_ENVELOPE_SAVE_FAILED");
    }
    return conversationKey;
  }

  const stored = await getStoredMatchConversationKey(matchId);
  if (stored) return stored;

  const envelopeResponse = await fetch(`${endpoint}/key-envelopes`, {
    headers: { Authorization: headers.Authorization },
  });
  if (!envelopeResponse.ok) throw new Error("CHAT_KEY_ENVELOPE_LOOKUP_FAILED");
  const envelopeData = await envelopeResponse.json() as {
    envelopes: Array<{ deviceId: string; keyVersion: number; wrappedKey: string }>;
  };
  const envelope = envelopeData.envelopes?.find((item) => item.deviceId === identity.deviceId);
  if (!envelope) throw new Error("CHAT_KEY_PENDING_OWNER_DEVICE");
  const conversationKey = await unwrapMatchConversationKey(
    envelope.wrappedKey, matchId, identity.deviceId,
  );
  await storeMatchConversationKey(matchId, conversationKey);
  return conversationKey;
}

export async function encryptMatchAttachment(
  fileBytes: Uint8Array, conversationKey: Uint8Array,
): Promise<{ ciphertext: Uint8Array; keyEnvelope: string }> {
  if (conversationKey.length !== 32 || fileBytes.length === 0) {
    throw new Error("Invalid attachment or conversation key.");
  }
  const fileKey = random32();
  const fileNonce = random12();
  const ciphertext = gcm(fileKey, fileNonce).encrypt(fileBytes);
  const envelopeNonce = random12();
  const wrappedFileKey = gcm(conversationKey, envelopeNonce).encrypt(fileKey);
  return {
    ciphertext,
    keyEnvelope: JSON.stringify({
      v: 1, algorithm: ATTACHMENT_ALGORITHM,
      fileNonce: encode64(fileNonce), keyNonce: encode64(envelopeNonce),
      wrappedFileKey: encode64(wrappedFileKey),
    }),
  };
}

export async function decryptMatchAttachment(
  ciphertext: Uint8Array, keyEnvelope: string, conversationKey: Uint8Array,
): Promise<Uint8Array> {
  const envelope = JSON.parse(keyEnvelope) as {
    v: number; algorithm: string; fileNonce: string; keyNonce: string; wrappedFileKey: string;
  };
  if (envelope.v !== 1 || envelope.algorithm !== ATTACHMENT_ALGORITHM || conversationKey.length !== 32) {
    throw new Error("Unsupported or invalid chat attachment.");
  }
  const fileKey = gcm(conversationKey, decode64(envelope.keyNonce)).decrypt(decode64(envelope.wrappedFileKey));
  return gcm(fileKey, decode64(envelope.fileNonce)).decrypt(ciphertext);
}

export function encodeMatchBase64(bytes: Uint8Array): string {
  return encode64(bytes);
}

export function decodeMatchBase64(value: string): Uint8Array {
  return decode64(value);
}

export const MATCH_ENVELOPE_ALGORITHM = ENVELOPE_ALGORITHM;
export const MATCH_ATTACHMENT_ALGORITHM = ATTACHMENT_ALGORITHM;
