/**
 * End-to-End Encryption (E2EE) Service for KINN Mobile Matches.
 * Keeps the existing AES-256-GCM wire format compatible with the web client.
 * React Native uses the audited Noble implementation when WebCrypto subtle is
 * unavailable; browsers continue using native WebCrypto.
 */
import { gcm } from "@noble/ciphers/aes.js";
import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";

type MatchKey = CryptoKey | Uint8Array;
const keyCache = new Map<string, MatchKey>();
const SALT = new TextEncoder().encode("kinn-e2ee-shared-salt-v1");
const PREFIX = "e2ee:v1:";
const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";

function getWebCrypto(): Crypto | null {
  const cryptoApi = globalThis.crypto;
  return cryptoApi?.subtle ? cryptoApi : null;
}

function getRandomBytes(length: number): Uint8Array {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) {
    throw new Error("Secure random number generation is unavailable.");
  }
  return cryptoApi.getRandomValues(new Uint8Array(length));
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa !== "undefined") {
    let binary = "";
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }
  let output = "";
  for (let i = 0; i < bytes.length;) {
    const b0 = bytes[i++];
    const b1 = i < bytes.length ? bytes[i++] : NaN;
    const b2 = i < bytes.length ? bytes[i++] : NaN;
    output += B64_CHARS.charAt(b0 >> 2);
    output += B64_CHARS.charAt(((b0 & 3) << 4) | (Number.isNaN(b1) ? 0 : b1 >> 4));
    output += Number.isNaN(b1) ? "=" : B64_CHARS.charAt(((b1 & 15) << 2) | (Number.isNaN(b2) ? 0 : b2 >> 6));
    output += Number.isNaN(b2) ? "=" : B64_CHARS.charAt(b2 & 63);
  }
  return output;
}

function base64ToBytes(base64: string): Uint8Array {
  if (typeof atob !== "undefined") {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  const clean = base64.replace(/[^A-Za-z0-9+/]/g, "");
  const bytes = new Uint8Array((clean.length * 3) >> 2);
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_CHARS.indexOf(clean.charAt(i));
    const c1 = B64_CHARS.indexOf(clean.charAt(i + 1));
    const c2 = B64_CHARS.indexOf(clean.charAt(i + 2));
    const c3 = B64_CHARS.indexOf(clean.charAt(i + 3));
    bytes[p++] = (c0 << 2) | (c1 >> 4);
    if (c2 !== -1 && clean.charAt(i + 2) !== "=") bytes[p++] = ((c1 & 15) << 4) | (c2 >> 2);
    if (c3 !== -1 && clean.charAt(i + 3) !== "=") bytes[p++] = ((c2 & 3) << 6) | c3;
  }
  return bytes.subarray(0, p);
}

/**
 * Derive exactly the same PBKDF2-SHA256 key as WebCrypto. This preserves
 * compatibility with messages already encrypted by KINN Web.
 */
async function getMatchKey(matchId: string): Promise<MatchKey> {
  const cached = keyCache.get(matchId);
  if (cached) return cached;

  const cryptoApi = getWebCrypto();
  let key: MatchKey;
  if (cryptoApi) {
    const keyMaterial = await cryptoApi.subtle.importKey(
      "raw",
      new TextEncoder().encode(`kinn-match-secret:${matchId}`),
      { name: "PBKDF2" },
      false,
      ["deriveKey"],
    );
    key = await cryptoApi.subtle.deriveKey(
      { name: "PBKDF2", salt: SALT, iterations: 100000, hash: "SHA-256" },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  } else {
    key = await pbkdf2Async(
      sha256,
      new TextEncoder().encode(`kinn-match-secret:${matchId}`),
      SALT,
      { c: 100000, dkLen: 32 },
    );
  }

  keyCache.set(matchId, key);
  return key;
}

/** Output remains e2ee:v1:<iv_base64>:<ciphertext_base64>. */
export async function encryptMessage(plaintext: string, matchId: string): Promise<string> {
  if (!plaintext || !matchId) return plaintext;
  try {
    const iv = getRandomBytes(12);
    const key = await getMatchKey(matchId);
    const plainBytes = new TextEncoder().encode(plaintext);
    let encrypted: Uint8Array;
    if (key instanceof Uint8Array) {
      encrypted = gcm(key, iv).encrypt(plainBytes);
    } else {
      const cryptoApi = getWebCrypto();
      if (!cryptoApi) throw new Error("WebCrypto became unavailable.");
      const cryptoKey = key as CryptoKey;
      const result = await cryptoApi.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, plainBytes);
      encrypted = new Uint8Array(result);
    }
    return `${PREFIX}${bytesToBase64(iv)}:${bytesToBase64(encrypted)}`;
  } catch (error) {
    console.warn("[E2EE] Encryption failed; sending this message without E2EE:", error);
    return plaintext;
  }
}

/** Decrypts current AES-GCM messages and leaves legacy plaintext untouched. */
export async function decryptMessage(content: string, matchId: string): Promise<string> {
  if (!content || !matchId || !content.startsWith(PREFIX)) return content;
  try {
    const parts = content.slice(PREFIX.length).split(":");
    if (parts.length !== 2) return content;
    const [ivB64, cipherB64] = parts;
    const iv = base64ToBytes(ivB64);
    const ciphertext = base64ToBytes(cipherB64);
    const key = await getMatchKey(matchId);
    let decrypted: Uint8Array;
    if (key instanceof Uint8Array) {
      decrypted = gcm(key, iv).decrypt(ciphertext);
    } else {
      const cryptoApi = getWebCrypto();
      if (!cryptoApi) throw new Error("WebCrypto became unavailable.");
      const result = await cryptoApi.subtle.decrypt(
        { name: "AES-GCM", iv },
        key as CryptoKey,
        ciphertext,
      );
      decrypted = new Uint8Array(result);
    }
    return new TextDecoder().decode(decrypted);
  } catch (error) {
    console.warn("[E2EE] Decryption failed for a KINN message:", error);
    return content;
  }
}

export function isEncryptedMessage(content: string): boolean {
  return typeof content === "string" && content.startsWith(PREFIX);
}
