import { createECDH } from "node:crypto";

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();

const base64url = (value) => value.toString("base64")
  .replace(/=/g, "")
  .replace(/\+/g, "-")
  .replace(/\//g, "_");

console.log("WEB_PUSH_VAPID_PUBLIC_KEY=" + base64url(ecdh.getPublicKey(undefined, "uncompressed")));
console.log("WEB_PUSH_VAPID_PRIVATE_KEY=" + base64url(ecdh.getPrivateKey()));
console.log("WEB_PUSH_VAPID_SUBJECT=mailto:support@kinn.ink");
