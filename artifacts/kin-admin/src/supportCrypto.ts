const DEVICE_ID = "kinn.support.admin.device.v1";
const PUBLIC_KEY = "kinn.support.admin.public.v1";
const DB_NAME = "kinn-support-crypto-v1";
const STORE_NAME = "device-keys";
const PRIVATE_KEY_ID = "admin-x25519-private-v1";
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const b64 = (bytes: Uint8Array) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};
const unb64 = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));
function asBuffer(bytes: Uint8Array): ArrayBuffer { const copy = new Uint8Array(bytes.byteLength); copy.set(bytes); return copy.buffer; }
function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Secure key storage is unavailable."));
  });
}
async function loadPrivateKey(): Promise<CryptoKey | null> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(PRIVATE_KEY_ID);
    request.onsuccess = () => { db.close(); resolve((request.result as CryptoKey | undefined) || null); };
    request.onerror = () => { db.close(); reject(request.error || new Error("Could not read the support device key.")); };
  });
}
async function savePrivateKey(key: CryptoKey): Promise<void> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(key, PRIVATE_KEY_ID);
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(transaction.error || new Error("Could not save the support device key.")); };
  });
}
async function deriveAesKey(shared: Uint8Array, salt: Uint8Array, info: string) {
  const material = await crypto.subtle.importKey("raw", asBuffer(shared), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: asBuffer(salt), info: asBuffer(encoder.encode(info)) },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
  );
}
export async function registerAdminSupportDevice(apiBase: string, token: string) {
  if (!crypto?.subtle || !globalThis.indexedDB) throw new Error("This browser does not support secure KINN Help key storage.");
  let deviceId = localStorage.getItem(DEVICE_ID);
  let publicKey = localStorage.getItem(PUBLIC_KEY);
  let privateKey = await loadPrivateKey();
  if (!deviceId || !publicKey || !privateKey) {
    const pair = await crypto.subtle.generateKey({ name: "X25519" } as Algorithm, true, ["deriveBits"]) as CryptoKeyPair;
    publicKey = b64(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
    const privateDer = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
    privateKey = await crypto.subtle.importKey("pkcs8", asBuffer(privateDer), { name: "X25519" } as Algorithm, false, ["deriveBits"]);
    deviceId = b64(random(24)).replace(/=/g, "");
    await savePrivateKey(privateKey);
    localStorage.setItem(DEVICE_ID, deviceId);
    localStorage.setItem(PUBLIC_KEY, publicKey);
  }
  const response = await fetch(`${apiBase}/api/support/devices`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ deviceId, publicKey, keyAlgorithm: "X25519", deviceLabel: "KINN Admin browser" }),
  });
  if (!response.ok) throw new Error("Could not register this KINN support device.");
  return { deviceId: deviceId!, privateKey };
}
export async function decryptAdminEnvelope(wrappedKey: string, conversationId: string, deviceId: string, privateKey: CryptoKey) {
  const envelope = JSON.parse(wrappedKey) as { v: number; ephemeralPublicKey: string; nonce: string; ciphertext: string };
  if (envelope.v !== 1) throw new Error("Unsupported support key version.");
  const ephemeral = await crypto.subtle.importKey("raw", asBuffer(unb64(envelope.ephemeralPublicKey)), { name: "X25519" } as Algorithm, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "X25519", public: ephemeral } as Algorithm, privateKey, 256));
  const salt = new Uint8Array(await crypto.subtle.digest("SHA-256", asBuffer(encoder.encode(`kinn-support-envelope:${conversationId}:${deviceId}`))));
  const key = await deriveAesKey(shared, salt, "KINN Help key envelope v1");
  const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: asBuffer(unb64(envelope.nonce)), tagLength: 128 }, key, asBuffer(unb64(envelope.ciphertext)));
  return new Uint8Array(raw);
}
export async function decryptAdminMessage(ciphertext: string, keyBytes: Uint8Array) {
  const prefix = "kinn-support:v1:";
  if (!ciphertext.startsWith(prefix)) throw new Error("Unsupported message format.");
  const [nonce, body, extra] = ciphertext.slice(prefix.length).split(":");
  if (!nonce || !body || extra) throw new Error("Malformed encrypted message.");
  const key = await crypto.subtle.importKey("raw", asBuffer(keyBytes), "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: asBuffer(unb64(nonce)), tagLength: 128 }, key, asBuffer(unb64(body)));
  return decoder.decode(plain);
}

export async function encryptAdminAttachment(fileBytes: Uint8Array, conversationKey: Uint8Array) {
  if (!fileBytes.length || conversationKey.length !== 32) throw new Error("Invalid support attachment.");
  const fileKeyBytes = random(32), fileNonce = random(12), keyNonce = random(12);
  const fileKey = await crypto.subtle.importKey("raw", asBuffer(fileKeyBytes), "AES-GCM", false, ["encrypt"]);
  const conversationAesKey = await crypto.subtle.importKey("raw", asBuffer(conversationKey), "AES-GCM", false, ["encrypt"]);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: asBuffer(fileNonce), tagLength: 128 }, fileKey, asBuffer(fileBytes)));
  const wrappedFileKey = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: asBuffer(keyNonce), tagLength: 128 }, conversationAesKey, asBuffer(fileKeyBytes)));
  return { ciphertext, keyEnvelope: JSON.stringify({ v: 1, algorithm: "A256GCM-HKDF-SHA256-v1", fileNonce: b64(fileNonce), keyNonce: b64(keyNonce), wrappedFileKey: b64(wrappedFileKey) }) };
}
export async function decryptAdminAttachment(ciphertext: Uint8Array, keyEnvelope: string, conversationKey: Uint8Array) {
  const envelope = JSON.parse(keyEnvelope) as { v: number; algorithm: string; fileNonce: string; keyNonce: string; wrappedFileKey: string };
  if (envelope.v !== 1 || envelope.algorithm !== "A256GCM-HKDF-SHA256-v1" || conversationKey.length !== 32) throw new Error("Unsupported support attachment.");
  const conversationAesKey = await crypto.subtle.importKey("raw", asBuffer(conversationKey), "AES-GCM", false, ["decrypt"]);
  const fileKeyBytes = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: asBuffer(unb64(envelope.keyNonce)), tagLength: 128 }, conversationAesKey, asBuffer(unb64(envelope.wrappedFileKey))));
  const fileKey = await crypto.subtle.importKey("raw", asBuffer(fileKeyBytes), "AES-GCM", false, ["decrypt"]);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: asBuffer(unb64(envelope.fileNonce)), tagLength: 128 }, fileKey, asBuffer(ciphertext)));
}

export async function encryptAdminMessage(plaintext: string, keyBytes: Uint8Array) {
  const nonce = random(12);
  const key = await crypto.subtle.importKey("raw", asBuffer(keyBytes), "AES-GCM", false, ["encrypt"]);
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv: asBuffer(nonce), tagLength: 128 }, key, asBuffer(encoder.encode(plaintext)));
  return "kinn-support:v1:" + b64(nonce) + ":" + b64(new Uint8Array(encrypted));
}
