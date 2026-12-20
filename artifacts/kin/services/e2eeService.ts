/**
 * Android-compatible legacy KINN E2EE v1 service.
 *
 * IMPORTANT: Keep the v1 derivation and wire format byte-for-byte compatible
 * with the existing web implementation. This replaces only the Android
 * WebCrypto dependency with portable audited primitives.
 */
import { gcm } from "@noble/ciphers/aes.js";
import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { getRandomBytesAsync } from "expo-crypto";

const keyCache = new Map<string, Promise<Uint8Array>>();
const SALT = utf8Encode("kinn-e2ee-shared-salt-v1");
const PREFIX = "e2ee:v1:";
const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";

// UTF-8 helpers avoid relying on browser TextEncoder/TextDecoder globals in Hermes.
function utf8Encode(value: string): Uint8Array {
  const encoded = encodeURIComponent(value);
  const bytes: number[] = [];
  for (let i = 0; i < encoded.length; i++) {
    if (encoded[i] === "%") {
      bytes.push(parseInt(encoded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(encoded.charCodeAt(i));
    }
  }
  return Uint8Array.from(bytes);
}

function utf8Decode(bytes: Uint8Array): string {
  let encoded = "";
  for (const byte of bytes) encoded += `%${byte.toString(16).padStart(2, "0")}`;
  return decodeURIComponent(encoded);
}

function bytesToBase64(bytes: Uint8Array): string {
  let output = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;
    output += B64_CHARS[b0 >> 2];
    output += B64_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
    output += hasB1 ? B64_CHARS[((b1 & 15) << 2) | (b2 >> 6)] : "=";
    output += hasB2 ? B64_CHARS[b2 & 63] : "=";
  }
  return output;
}

function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/\s/g, "");
  if (!clean || clean.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) {
    throw new Error("Invalid base64 message data.");
  }
  const output: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_CHARS.indexOf(clean[i]);
    const c1 = B64_CHARS.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === "=" ? 0 : B64_CHARS.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === "=" ? 0 : B64_CHARS.indexOf(clean[i + 3]);
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) throw new Error("Invalid base64 message data.");
    output.push((c0 << 2) | (c1 >> 4));
    if (clean[i + 2] !== "=") output.push(((c1 & 15) << 4) | (c2 >> 2));
    if (clean[i + 3] !== "=") output.push(((c2 & 3) << 6) | c3);
  }
  return Uint8Array.from(output);
}

/** Same PBKDF2-SHA-256 derivation as the existing v1 web implementation. */
async function getMatchKey(matchId: string): Promise<Uint8Array> {
  let pending = keyCache.get(matchId);
  if (!pending) {
    pending = pbkdf2Async(
      sha256,
      utf8Encode(`kinn-match-secret:${matchId}`),
      SALT,
      { c: 100000, dkLen: 32 }
    );
    keyCache.set(matchId, pending);
    pending.catch(() => keyCache.delete(matchId));
  }
  return pending;
}

/**
 * Output remains exactly e2ee:v1:<12-byte-IV-base64>:<AES-GCM ciphertext+tag-base64>.
 * AES-GCM appends the same 128-bit authentication tag used by WebCrypto.
 */
export async function encryptMessage(plaintext: string, matchId: string): Promise<string> {
  if (!plaintext) return plaintext;
  if (!matchId) throw new Error("Cannot encrypt a message without its conversation context.");

  try {
    const [key, iv] = await Promise.all([getMatchKey(matchId), getRandomBytesAsync(12)]);
    const ciphertext = gcm(key, iv).encrypt(utf8Encode(plaintext));
    return `${PREFIX}${bytesToBase64(iv)}:${bytesToBase64(ciphertext)}`;
  } catch (error) {
    console.error("[E2EE] Android encryption failed; refusing plaintext fallback.", error);
    throw new Error("Message encryption failed. Please retry; the message was not sent.");
  }
}

/** Decrypts existing v1 messages without changing their stored representation. */
export async function decryptMessage(content: string, matchId: string): Promise<string> {
  if (!content) return content;
  if (!content.startsWith(PREFIX)) return content;
  if (!matchId) throw new Error("Cannot decrypt this encrypted message without its conversation context.");

  try {
    const parts = content.slice(PREFIX.length).split(":");
    if (parts.length !== 2) throw new Error("Malformed encrypted message.");
    const iv = base64ToBytes(parts[0]);
    const ciphertext = base64ToBytes(parts[1]);
    if (iv.length !== 12 || ciphertext.length < 16) throw new Error("Malformed encrypted message.");
    const key = await getMatchKey(matchId);
    const plaintext = gcm(key, iv).decrypt(ciphertext);
    return utf8Decode(plaintext);
  } catch (error) {
    console.error("[E2EE] Android message decryption failed.", error);
    throw new Error("This encrypted message could not be decrypted on this device.");
  }
}

export function isEncryptedMessage(content: string): boolean {
  return typeof content === "string" && content.startsWith(PREFIX);
}
