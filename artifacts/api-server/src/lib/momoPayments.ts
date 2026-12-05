import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, paymentsTable, profilesTable } from "@workspace/db";

type MoMoConfig = {
  baseUrl: string;
  userId: string;
  credential: string;
  subscriptionKey: string;
  targetEnvironment: string;
  currency: string;
  callbackUrl?: string;
};

let cachedToken: { value: string; expiresAt: number } | null = null;

function getConfig(): MoMoConfig {
  const userId = process.env.MOMO_USER_ID ?? process.env.MOMO_API_USER ?? "";
  const credential = process.env.MOMO_CREDENTIAL_TOKEN ?? process.env.MOMO_API_KEY ?? "";
  const subscriptionKey = process.env.MOMO_COLLECTION_SUBSCRIPTION_KEY ?? process.env.MOMO_COLLECTION_PRIMARY_KEY ?? "";
  const targetEnvironment = process.env.MOMO_TARGET_ENVIRONMENT ?? "";
  const baseUrl = (process.env.MOMO_BASE_URL ?? "").replace(/\/+$/, "");
  if (!userId || !credential || !subscriptionKey || !targetEnvironment || !baseUrl) {
    throw new Error("MOMO_CONFIGURATION_REQUIRED");
  }
  return {
    baseUrl,
    userId,
    credential,
    subscriptionKey,
    targetEnvironment,
    currency: process.env.MOMO_CURRENCY ?? "RWF",
    callbackUrl: process.env.MOMO_CALLBACK_URL || undefined,
  };
}

async function getAccessToken(config: MoMoConfig): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const authorization = Buffer.from(`${config.userId}:${config.credential}`).toString("base64");
  const response = await fetch(`${config.baseUrl}/collection/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${authorization}`,
      "Ocp-Apim-Subscription-Key": config.subscriptionKey,
      "X-Target-Environment": config.targetEnvironment,
      "Content-Type": "application/json",
    },
    body: "{}",
    signal: AbortSignal.timeout(15000),
  });
  const payload: unknown = await response.json().catch(() => null);
  const data: Record<string, unknown> = payload !== null && typeof payload === "object" && !Array.isArray(payload)
    ? payload as Record<string, unknown>
    : {};
  if (!response.ok || typeof data.access_token !== "string") {
    throw new Error(`MOMO_AUTH_FAILED_${response.status}`);
  }
  const expiresIn = Number(data.expires_in ?? 3600);
  cachedToken = { value: data.access_token, expiresAt: Date.now() + Math.max(60, expiresIn) * 1000 };
  return cachedToken.value;
}

function requestHeaders(config: MoMoConfig, accessToken: string, referenceId?: string, includeCallback = false) {
  return {
    Authorization: `Bearer ${accessToken}`,
    "Ocp-Apim-Subscription-Key": config.subscriptionKey,
    "X-Target-Environment": config.targetEnvironment,
    "Content-Type": "application/json",
    ...(referenceId ? { "X-Reference-Id": referenceId } : {}),
    ...(includeCallback && config.callbackUrl ? { "X-Callback-Url": `${config.callbackUrl}${config.callbackUrl.includes("?") ? "&" : "?"}referenceId=${encodeURIComponent(referenceId ?? "")}` } : {}),
  };
}

export async function createMoMoPaymentRequest(
  userId: string,
  productType: string,
  amountRwf: number,
  metadata: Record<string, unknown> = {},
) {
  const config = getConfig();
  const [profile] = await db.select({ phoneNumber: profilesTable.phoneNumber }).from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
  let phone = String(profile?.phoneNumber ?? "").replace(/[\s()-]/g, "");
  if (/^07\d{8}$/.test(phone)) phone = `250${phone.slice(1)}`;
  if (/^2507\d{8}$/.test(phone)) phone = `+${phone}`;
  if (!/^\+2507\d{8}$/.test(phone)) throw new Error("MOMO_PHONE_REQUIRED");

  const [payment] = await db.insert(paymentsTable).values({
    userId,
    productType,
    amountRwf,
    status: "pending",
    fulfilled: false,
    metadata,
  }).returning();
  if (!payment) throw new Error("PAYMENT_CREATE_FAILED");

  const referenceId = randomUUID();
  try {
    const accessToken = await getAccessToken(config);
    const response = await fetch(`${config.baseUrl}/collection/v1_0/requesttopay`, {
      method: "POST",
      headers: requestHeaders(config, accessToken, referenceId, true),
      body: JSON.stringify({
        amount: String(amountRwf),
        currency: config.currency,
        externalId: payment.id,
        payer: { partyIdType: "MSISDN", partyId: phone.replace(/^\+/, "") },
        payerMessage: "KINN call time",
        payeeNote: productType === "call_extension" ? "KINN call time extension" : "KINN membership",
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (response.status !== 202) {
      const errorText = await response.text().catch(() => "");
      throw new Error(`MOMO_REQUEST_FAILED_${response.status}_${errorText.slice(0, 180)}`);
    }
    await db.update(paymentsTable).set({ momoReference: referenceId }).where(eq(paymentsTable.id, payment.id));
    return {
      paymentId: payment.id,
      productType,
      amountRwf,
      status: "pending",
      momoReference: referenceId,
      message: "Approve the payment request on your MTN MoMo phone.",
    };
  } catch (error) {
    await db.update(paymentsTable).set({ status: "failed" }).where(and(eq(paymentsTable.id, payment.id), eq(paymentsTable.status, "pending")));
    throw error;
  }
}

export async function getMoMoPaymentStatus(referenceId: string) {
  const config = getConfig();
  const accessToken = await getAccessToken(config);
  const response = await fetch(`${config.baseUrl}/collection/v1_0/requesttopay/${encodeURIComponent(referenceId)}`, {
    method: "GET",
    headers: requestHeaders(config, accessToken),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`MOMO_STATUS_FAILED_${response.status}`);
  return data as { status?: string; amount?: string; currency?: string; externalId?: string; financialTransactionId?: string };
}
