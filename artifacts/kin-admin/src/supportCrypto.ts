const DEVICE_ID = "kinn.support.admin.device.v1";
const PRIVATE_KEY = "kinn.support.admin.private.v1";
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const b64 = (bytes: Uint8Array) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};
const unb64 = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
const concat = (...parts: Uint8Array[]) => {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
};
const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));
async function deriveAesKey(shared: Uint8Array, salt: Uint8Array, info: string) {
  const material = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: encoder.encode(info) },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
  );
}
export async function registerAdminSupportDevice(apiBase: string, token: string) {
  if (!crypto?.subtle) throw new Error("This browser does not support secure KINN Help encryption.");
  let deviceId = localStorage.getItem(DEVICE_ID);
  let privateKey = localStorage.getItem(PRIVATE_KEY);
  let publicRaw: Uint8Array;
  if (!deviceId || !privateKey) {
    const pair = await crypto.subtle.generateKey({ name: "X25519" } as Algorithm, true, ["deriveBits"]) as CryptoKeyPair;
    const publicDer = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    const privateDer = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
    deviceId = b64(random(24)).replace(/=/g, "");
    privateKey = b64(privateDer);
    localStorage.setItem(DEVICE_ID, deviceId);
    localStorage.setItem(PRIVATE_KEY, privateKey);
    publicRaw = publicDer;
  } else {
    const privateDer = unb64(privateKey);
    const privateCryptoKey = await crypto.subtle.importKey("pkcs8", privateDer, { name: "X25519" } as Algorithm, true, ["deriveBits"]);
    const publicDer = new Uint8Array(await crypto.subtle.exportKey("raw", await crypto.subtle.deriveKey
      ? Promise.reject(new Error("unreachable")) : Promise.reject(new Error("unreachable"))));
    void privateCryptoKey; void publicDer;
    throw new Error("KINN Help admin device key needs one-time re-registration. Clear the saved KINN Help admin device and reload.");
  }
  const response = await fetch(`${apiBase}/api/support/devices`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ deviceId, publicKey: b64(publicRaw!), keyAlgorithm: "X25519", deviceLabel: "KINN Admin browser" }),
  });
  if (!response.ok) throw new Error("Could not register this KINN support device.");
  return { deviceId: deviceId!, privateKey: privateKey! };
}
export async function decryptAdminEnvelope(wrappedKey: string, conversationId: string, deviceId: string, privateKeyB64: string) {
  const envelope = JSON.parse(wrappedKey) as { v: number; ephemeralPublicKey: string; nonce: string; ciphertext: string };
  if (envelope.v !== 1) throw new Error("Unsupported support key version.");
  const privateKey = await crypto.subtle.importKey("pkcs8", unb64(privateKeyB64), { name: "X25519" } as Algorithm, false, ["deriveBits"]);
  const ephemeral = await crypto.subtle.importKey("raw", unb64(envelope.ephemeralPublicKey), { name: "X25519" } as Algorithm, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "X25519", public: ephemeral } as Algorithm, privateKey, 256));
  const salt = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(`kinn-support-envelope:${conversationId}:${deviceId}`)));
  const key = await deriveAesKey(shared, salt, "KINN Help key envelope v1");
  const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(envelope.nonce), tagLength: 128 }, key, unb64(envelope.ciphertext));
  return new Uint8Array(raw);
}
export async function decryptAdminMessage(ciphertext: string, keyBytes: Uint8Array) {
  const prefix = "kinn-support:v1:";
  if (!ciphertext.startsWith(prefix)) throw new Error("Unsupported message format.");
  const [nonce, body, extra] = ciphertext.slice(prefix.length).split(":");
  if (!nonce || !body || extra) throw new Error("Malformed encrypted message.");
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(nonce), tagLength: 128 }, key, unb64(body));
  return decoder.decode(plain);
}
export async function encryptAdminMessage(plaintext: string, keyBytes: Uint8Array) {
  const nonce = random(12);
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt"]);
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, key, encoder.encode(plaintext));
  return "kinn-support:v1:" + b64(nonce) + ":" + b64(new Uint8Array(encrypted));
}
