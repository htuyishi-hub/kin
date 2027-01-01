import { createCipheriv, createECDH, createHmac, createPrivateKey, randomBytes, sign } from "node:crypto";
import { Expo, type ExpoPushMessage } from "expo-server-sdk";
import { and, eq } from "drizzle-orm";
import { db, pushSubscriptionsTable } from "@workspace/db";

const expo = new Expo();

export async function sendPushNotification({
  to,
  title,
  body,
  data,
}: {
  to: string | null | undefined;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}) {
  if (!to || !Expo.isExpoPushToken(to)) return;

  const message: ExpoPushMessage = {
    to,
    title,
    body,
    data,
    sound: "default",
    priority: "high",
    channelId: "kinn-alerts-v2",
  };

  try {
    const chunks = expo.chunkPushNotifications([message]);
    for (const chunk of chunks) {
      const tickets = await expo.sendPushNotificationsAsync(chunk);
      for (const ticket of tickets) {
        if (ticket.status === "error") {
          console.warn("[expo-push] Provider rejected notification.", {
            message: ticket.message,
            details: ticket.details,
          });
        }
      }
    }
  } catch (error) {
    // Push delivery must never break the action that triggered the notification.
    console.error("[expo-push] Delivery request failed.", error instanceof Error ? error.message : "Unknown error");
  }
}

function base64UrlEncode(value: Buffer): string {
  return value.toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function base64UrlDecode(value: string): Buffer {
  return Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

function hmac(key: Buffer, value: Buffer): Buffer {
  return createHmac("sha256", key).update(value).digest();
}

function hkdfExpand(prk: Buffer, info: Buffer, length: number): Buffer {
  const blocks: Buffer<ArrayBufferLike>[] = [];
  let previous: Buffer<ArrayBufferLike> = Buffer.alloc(0);
  for (let counter = 1; Buffer.concat(blocks).length < length; counter += 1) {
    previous = hmac(prk, Buffer.concat([previous, info, Buffer.from([counter])]));
    blocks.push(previous);
  }
  return Buffer.concat(blocks).subarray(0, length);
}

function vapidAuthorization(endpoint: string): { authorization: string; publicKey: string } {
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY;
  const privateKey = process.env.WEB_PUSH_VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) throw new Error("Web Push VAPID keys are not configured.");

  const rawPrivateKey = base64UrlDecode(privateKey);
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(rawPrivateKey);
  const publicBytes = ecdh.getPublicKey(undefined, "uncompressed");
  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: base64UrlEncode(publicBytes.subarray(1, 33)),
    y: base64UrlEncode(publicBytes.subarray(33, 65)),
    d: base64UrlEncode(rawPrivateKey),
  } as const;
  const key = createPrivateKey({ key: jwk, format: "jwk" });
  const audience = new URL(endpoint).origin;
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = base64UrlEncode(Buffer.from(JSON.stringify({
    aud: audience,
    exp: now + 12 * 60 * 60,
    sub: process.env.WEB_PUSH_VAPID_SUBJECT || "mailto:support@kinn.ink",
  })));
  const unsigned = header + "." + claims;
  const signature = sign("sha256", Buffer.from(unsigned), { key, dsaEncoding: "ieee-p1363" });
  return { authorization: `vapid t=${unsigned}.${base64UrlEncode(signature)}, k=${publicKey}`, publicKey };
}

function encryptWebPushPayload(subscription: { p256dh: string; auth: string }, payload: Buffer): Buffer {
  const userPublicKey = base64UrlDecode(subscription.p256dh);
  const authSecret = base64UrlDecode(subscription.auth);
  if (userPublicKey.length !== 65 || authSecret.length !== 16) {
    throw new Error("Invalid Web Push subscription key material.");
  }

  const serverKey = createECDH("prime256v1");
  serverKey.generateKeys();
  const serverPublicKey = serverKey.getPublicKey(undefined, "uncompressed");
  const sharedSecret = serverKey.computeSecret(userPublicKey);

  const authPrk = hmac(authSecret, sharedSecret);
  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0", "utf8"),
    userPublicKey,
    serverPublicKey,
  ]);
  const inputKeyMaterial = hkdfExpand(authPrk, keyInfo, 32);

  const salt = randomBytes(16);
  const contentPrk = hmac(salt, inputKeyMaterial);
  const contentKey = hkdfExpand(contentPrk, Buffer.from("Content-Encoding: aes128gcm\0", "utf8"), 16);
  const nonce = hkdfExpand(contentPrk, Buffer.from("Content-Encoding: nonce\0", "utf8"), 12);

  // 0x02 marks the final record in the aes128gcm content encoding.
  const plaintext = Buffer.concat([payload, Buffer.from([0x02])]);
  const cipher = createCipheriv("aes-128-gcm", contentKey, nonce);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);

  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096, 0);
  return Buffer.concat([salt, recordSize, Buffer.from([serverPublicKey.length]), serverPublicKey, encrypted]);
}

async function deliverWebPush(
  subscription: { endpoint: string; p256dh: string; auth: string },
  payload: Buffer,
): Promise<number> {
  const { authorization } = vapidAuthorization(subscription.endpoint);
  const body = encryptWebPushPayload(subscription, payload);
  const response = await fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      Authorization: authorization,
      TTL: "60",
      Urgency: "high",
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
    },
    body,
    signal: AbortSignal.timeout(10000),
  });
  return response.status;
}

export async function sendWebPushNotification({
  userId,
  title,
  body,
  url,
  tag,
}: {
  userId: string;
  title: string;
  body: string;
  url: string;
  tag?: string;
}) {
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY;
  const privateKey = process.env.WEB_PUSH_VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    console.warn("[web-push] Delivery skipped: VAPID keys are not configured.");
    return;
  }

  const subscriptions = await db.select({
    id: pushSubscriptionsTable.id,
    endpoint: pushSubscriptionsTable.endpoint,
    p256dh: pushSubscriptionsTable.p256dh,
    auth: pushSubscriptionsTable.auth,
  }).from(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.userId, userId));

  if (subscriptions.length === 0) {
    console.info("[web-push] No registered browser subscriptions for recipient.");
    return;
  }

  const payload = Buffer.from(JSON.stringify({
    title,
    body,
    url: url.startsWith("/") && !url.startsWith("//") ? url : "/app",
    tag: tag || "kinn-message",
  }));

  const results = await Promise.allSettled(subscriptions.map(async (subscription) => {
    try {
      const status = await deliverWebPush(subscription, payload);
      if (status === 404 || status === 410) {
        await db.delete(pushSubscriptionsTable).where(and(
          eq(pushSubscriptionsTable.id, subscription.id),
          eq(pushSubscriptionsTable.userId, userId),
        ));
        console.info("[web-push] Removed expired browser subscription.");
      } else if (status < 200 || status >= 300) {
        console.warn("[web-push] Push provider rejected delivery.", { status });
      } else {
        console.info("[web-push] Push provider accepted notification.", { status });
      }
      return status;
    } catch (error) {
      // Keep message sending independent from push delivery, but never hide
      // the reason a browser notification failed from server diagnostics.
      console.error("[web-push] Delivery failed.", error instanceof Error ? error.message : "Unknown delivery error");
      throw error;
    }
  }));

  const failed = results.filter((result) => result.status === "rejected").length;
  if (failed > 0) {
    console.warn("[web-push] One or more browser deliveries failed.", {
      attempted: subscriptions.length,
      failed,
    });
  }
}
