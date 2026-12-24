/**
 * KINN Help cryptography.
 *
 * Uses a per-device X25519 identity key, ephemeral X25519 key agreement for
 * key envelopes, HKDF-SHA256, and AES-256-GCM. Private identity keys and
 * conversation keys are stored in Android SecureStore, never sent to the API.
 */
import { x25519 } from "@noble/curves/ed25519.js";
import { gcm } from "@noble/ciphers/aes.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import * as SecureStore from "expo-secure-store";
import { getRandomBytes } from "expo-crypto";

const DEVICE_ID_KEY = "kinn.support.device-id.v1";
const DEVICE_SECRET_KEY = "kinn.support.device-secret.v1";
const CONVERSATION_KEY_PREFIX = "kinn.support.conversation-key.v1.";
const ENVELOPE_ALGORITHM = "X25519-HKDF-SHA256-A256GCM";
const MESSAGE_ALGORITHM = "A256GCM-HKDF-SHA256-v1";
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
  const value = input.replace(/\\s/g, "");
  if (!value || value.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) throw new Error("Invalid support encryption data.");
  const out: number[] = [];
  for (let i = 0; i < value.length; i += 4) {
    const a = B64.indexOf(value[i]), b = B64.indexOf(value[i + 1]);
    const c = value[i + 2] === "=" ? 0 : B64.indexOf(value[i + 2]);
    const d = value[i + 3] === "=" ? 0 : B64.indexOf(value[i + 3]);
    if (a < 0 || b < 0 || c < 0 || d < 0) throw new Error("Invalid support encryption data.");
    out.push((a << 2) | (b >> 4));
    if (value[i + 2] !== "=") out.push(((b & 15) << 4) | (c >> 2));
    if (value[i + 3] !== "=") out.push(((c & 3) << 6) | d);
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
function fromUtf8(value: Uint8Array): string {
  let encoded = "";
  for (const byte of value) encoded += "%" + byte.toString(16).padStart(2, "0");
  return decodeURIComponent(encoded);
}
function random32(): Uint8Array { return getRandomBytes(32); }
function random12(): Uint8Array { return getRandomBytes(12); }

export async function getSupportDeviceIdentity() {
  let deviceId = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  let secret = await SecureStore.getItemAsync(DEVICE_SECRET_KEY);
  if (!deviceId || !secret) {
    const pair = x25519.keygen(random32());
    deviceId = encode64(random32()).replace(/=/g, "");
    secret = encode64(pair.secretKey);
    await SecureStore.setItemAsync(DEVICE_ID_KEY, deviceId);
    await SecureStore.setItemAsync(DEVICE_SECRET_KEY, secret);
  }
  const secretKey = decode64(secret);
  const publicKey = x25519.getPublicKey(secretKey);
  return { deviceId, publicKey: encode64(publicKey), keyAlgorithm: "X25519" as const };
}

export async function wrapSupportConversationKey(
  conversationKey: Uint8Array,
  recipientPublicKey: string,
  conversationId: string,
  recipientDeviceId: string,
) {
  const ephemeral = x25519.keygen(random32());
  const shared = x25519.getSharedSecret(ephemeral.secretKey, decode64(recipientPublicKey));
  const salt = sha256(utf8("kinn-support-envelope:" + conversationId + ":" + recipientDeviceId));
  const wrappingKey = hkdf(sha256, shared, salt, utf8("KINN Help key envelope v1"), 32);
  const nonce = random12();
  const ciphertext = gcm(wrappingKey, nonce).encrypt(conversationKey);
  return JSON.stringify({
    v: 1, ephemeralPublicKey: encode64(ephemeral.publicKey),
    nonce: encode64(nonce), ciphertext: encode64(ciphertext),
  });
}

export async function unwrapSupportConversationKey(
  wrappedKey: string, conversationId: string, recipientDeviceId: string,
): Promise<Uint8Array> {
  const identity = await getSupportDeviceIdentity();
  const secret = decode64((await SecureStore.getItemAsync(DEVICE_SECRET_KEY)) || "");
  const envelope = JSON.parse(wrappedKey) as { v: number; ephemeralPublicKey: string; nonce: string; ciphertext: string };
  if (envelope.v !== 1) throw new Error("Unsupported KINN Help key version.");
  const shared = x25519.getSharedSecret(secret, decode64(envelope.ephemeralPublicKey));
  const salt = sha256(utf8("kinn-support-envelope:" + conversationId + ":" + recipientDeviceId));
  const wrappingKey = hkdf(sha256, shared, salt, utf8("KINN Help key envelope v1"), 32);
  void identity;
  return gcm(wrappingKey, decode64(envelope.nonce)).decrypt(decode64(envelope.ciphertext));
}

export async function getOrCreateSupportConversationKey(conversationId: string): Promise<Uint8Array> {
  const storageKey = CONVERSATION_KEY_PREFIX + conversationId;
  const saved = await SecureStore.getItemAsync(storageKey);
  if (saved) return decode64(saved);
  const key = random32();
  await SecureStore.setItemAsync(storageKey, encode64(key));
  return key;
}

export async function encryptSupportMessage(plaintext: string, conversationKey: Uint8Array): Promise<string> {
  if (!plaintext.trim()) throw new Error("Message cannot be empty.");
  const nonce = random12();
  const ciphertext = gcm(conversationKey, nonce).encrypt(utf8(plaintext));
  return "kinn-support:v1:" + encode64(nonce) + ":" + encode64(ciphertext);
}

export async function decryptSupportMessage(payload: string, conversationKey: Uint8Array): Promise<string> {
  const prefix = "kinn-support:v1:";
  if (!payload.startsWith(prefix)) throw new Error("Unsupported KINN Help message format.");
  const parts = payload.slice(prefix.length).split(":");
  if (parts.length !== 2) throw new Error("Malformed KINN Help message.");
  const plaintext = gcm(conversationKey, decode64(parts[0])).decrypt(decode64(parts[1]));
  return fromUtf8(plaintext);
}

const SUPPORT_ATTACHMENT_ALGORITHM = "A256GCM-HKDF-SHA256-v1";

export async function encryptSupportAttachment(fileBytes: Uint8Array, conversationKey: Uint8Array) {
  if (!fileBytes.length || conversationKey.length !== 32) throw new Error("Invalid support attachment.");
  const fileKey = random32();
  const fileNonce = random12();
  const ciphertext = gcm(fileKey, fileNonce).encrypt(fileBytes);
  const keyNonce = random12();
  const wrappedFileKey = gcm(conversationKey, keyNonce).encrypt(fileKey);
  return {
    ciphertext,
    keyEnvelope: JSON.stringify({
      v: 1, algorithm: SUPPORT_ATTACHMENT_ALGORITHM,
      fileNonce: encode64(fileNonce), keyNonce: encode64(keyNonce),
      wrappedFileKey: encode64(wrappedFileKey),
    }),
  };
}

export async function decryptSupportAttachment(ciphertext: Uint8Array, keyEnvelope: string, conversationKey: Uint8Array) {
  const envelope = JSON.parse(keyEnvelope) as { v: number; algorithm: string; fileNonce: string; keyNonce: string; wrappedFileKey: string };
  if (envelope.v !== 1 || envelope.algorithm !== SUPPORT_ATTACHMENT_ALGORITHM || conversationKey.length !== 32) {
    throw new Error("Unsupported or invalid KINN Help attachment.");
  }
  const fileKey = gcm(conversationKey, decode64(envelope.keyNonce)).decrypt(decode64(envelope.wrappedFileKey));
  return gcm(fileKey, decode64(envelope.fileNonce)).decrypt(ciphertext);
}

export function encodeSupportBase64(bytes: Uint8Array): string { return encode64(bytes); }
export function decodeSupportBase64(value: string): Uint8Array { return decode64(value); }

export const SUPPORT_ENVELOPE_ALGORITHM = ENVELOPE_ALGORITHM;
export const SUPPORT_MESSAGE_ALGORITHM = MESSAGE_ALGORITHM;
