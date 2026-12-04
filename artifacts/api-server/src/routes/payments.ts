import { Router, type Request, type Response } from "express";
import { and, eq, or, sql } from "drizzle-orm";
import {
  db,
  paymentsTable,
  profilesTable,
  matchesTable,
  callEntitlementsTable,
} from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { createMoMoPaymentRequest, getMoMoPaymentStatus } from "../lib/momoPayments.js";

const router = Router();

const PRODUCT_PRICES: Record<string, number> = {
  marriage_room_access: 4000,
};

function callExtensionPrice(): number {
  const value = Number(process.env.CALL_EXTENSION_PRICE_RWF);
  return Number.isInteger(value) && value > 0 ? value : 0;
}

function callExtensionSeconds(): number {
  const value = Number(process.env.CALL_EXTENSION_SECONDS ?? 300);
  return Number.isInteger(value) && value >= 60 && value <= 3600 ? value : 300;
}

const adminIds = new Set(
  (process.env.ADMIN_USER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean),
);

// GET /payments
router.get("/payments", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const payments = await db
    .select()
    .from(paymentsTable)
    .where(eq(paymentsTable.userId, userId));

  res.json(payments.map((p) => ({
    id: p.id,
    productType: p.productType,
    amountRwf: p.amountRwf,
    status: p.status,
    fulfilled: p.fulfilled ?? false,
    metadata: p.metadata ?? {},
    createdAt: p.createdAt?.toISOString() ?? new Date().toISOString(),
    completedAt: p.completedAt?.toISOString() ?? null,
  })));
});

// POST /payments/initiate — Create a pending MTN MoMo USSD payment.
router.post("/payments/initiate", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { productType } = req.body as {
    productType?: string;
  };

  if (!productType) {
    res.status(400).json({ error: "bad_request", message: "Invalid productType" });
    return;
  }

  if (productType !== "marriage_room_access" && productType !== "call_extension") {
    res.status(410).json({ error: "payment_disabled", code: "PRODUCT_PAYMENT_DISABLED" });
    return;
  }

  const amountRwf = productType === "call_extension" ? callExtensionPrice() : PRODUCT_PRICES[productType] ?? 0;
  if (productType === "call_extension") {
    const matchId = typeof req.body?.matchId === "string" ? req.body.matchId : "";
    if (!matchId) {
      res.status(400).json({ error: "bad_request", message: "matchId is required" });
      return;
    }
    const [match] = await db.select().from(matchesTable).where(and(
      eq(matchesTable.id, matchId),
      or(eq(matchesTable.userA, userId), eq(matchesTable.userB, userId)),
    )).limit(1);
    if (!match || match.status !== "active") {
      res.status(404).json({ error: "match_unavailable" });
      return;
    }
    if (!amountRwf) {
      res.status(503).json({ error: "payment_not_configured", code: "CALL_EXTENSION_PRICE_REQUIRED" });
      return;
    }
  }

  if (!amountRwf) {
    res.status(400).json({ error: "bad_request", message: "Invalid productType" });
    return;
  }

  const [pendingPayment] = await db
    .select({ id: paymentsTable.id })
    .from(paymentsTable)
    .where(and(
      eq(paymentsTable.userId, userId),
      eq(paymentsTable.productType, productType),
      eq(paymentsTable.status, "pending"),
    ))
    .limit(1);
  if (pendingPayment) {
    res.status(409).json({ error: "payment_pending", code: "MARRIAGE_PAYMENT_PENDING" });
    return;
  }

  const metadata = productType === "call_extension" ? { matchId: String(req.body.matchId), seconds: callExtensionSeconds() } : {};
  try {
    const request = await createMoMoPaymentRequest(userId, productType, amountRwf, metadata);
    res.status(202).json(request);
  } catch (error) {
    const message = error instanceof Error ? error.message : "MOMO_REQUEST_FAILED";
    const status = message === "MOMO_CONFIGURATION_REQUIRED" ? 503 : message === "MOMO_PHONE_REQUIRED" ? 400 : 502;
    res.status(status).json({
      error: "payment_request_failed",
      code: message.startsWith("MOMO_") ? message.split("_").slice(0, 3).join("_") : "MOMO_REQUEST_FAILED",
      message: status === 503 ? "MTN MoMo credentials are not configured yet." : status === 400 ? "Add a valid Rwanda MTN MoMo phone number to your profile." : "MTN MoMo could not start the payment. Please try again.",
    });
  }
});

router.get("/admin/payments/pending", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  if (!adminIds.has(userId)) {
    res.status(403).json({ error: "forbidden" });
    return;
  }

  const pending = await db
    .select({
      id: paymentsTable.id,
      userId: paymentsTable.userId,
      fullName: profilesTable.fullName,
      phoneNumber: profilesTable.phoneNumber,
      productType: paymentsTable.productType,
      amountRwf: paymentsTable.amountRwf,
      metadata: paymentsTable.metadata,
      createdAt: paymentsTable.createdAt,
    })
    .from(paymentsTable)
    .innerJoin(profilesTable, eq(paymentsTable.userId, profilesTable.id))
    .where(eq(paymentsTable.status, "pending"))
    .orderBy(paymentsTable.createdAt);

  res.json(pending);
});

async function fulfillPayment(paymentId: string, transactionId: string, reviewerId: string | null) {
  return db.transaction(async (tx) => {
    const [payment] = await tx.update(paymentsTable).set({
      status: "completed",
      fulfilled: true,
      momoTransactionId: transactionId,
      reviewedBy: reviewerId,
      completedAt: new Date(),
    }).where(and(
      eq(paymentsTable.id, paymentId),
      eq(paymentsTable.status, "pending"),
      eq(paymentsTable.fulfilled, false),
    )).returning();

    if (!payment) {
      const [existing] = await tx.select().from(paymentsTable).where(eq(paymentsTable.id, paymentId)).limit(1);
      return existing?.status === "completed" && existing.fulfilled ? existing : null;
    }

    if (payment.productType === "marriage_room_access") {
      if (payment.amountRwf !== PRODUCT_PRICES.marriage_room_access) throw new Error("Invalid marriage room payment");
      const [profile] = await tx.select({ marriageRoomUntil: profilesTable.marriageRoomUntil }).from(profilesTable).where(eq(profilesTable.id, payment.userId)).limit(1);
      if (!profile) throw new Error("Marriage room profile is unavailable");
      const accessStart = Math.max(Date.now(), profile.marriageRoomUntil?.getTime() ?? 0);
      const accessUntil = new Date(accessStart);
      accessUntil.setUTCMonth(accessUntil.getUTCMonth() + 2);
      await tx.update(profilesTable).set({ marriageRoomUntil: accessUntil }).where(eq(profilesTable.id, payment.userId));
    } else if (payment.productType === "call_extension") {
      if (payment.amountRwf !== callExtensionPrice() || !callExtensionPrice()) throw new Error("Invalid call extension payment");
      const matchId = typeof payment.metadata?.matchId === "string" ? payment.metadata.matchId : "";
      const seconds = Number(payment.metadata?.seconds ?? callExtensionSeconds());
      if (!matchId || !Number.isInteger(seconds) || seconds < 60 || seconds > 3600) throw new Error("Invalid call extension metadata");
      const [match] = await tx.select().from(matchesTable).where(and(
        eq(matchesTable.id, matchId),
        or(eq(matchesTable.userA, payment.userId), eq(matchesTable.userB, payment.userId)),
      )).limit(1);
      if (!match || match.status !== "active") throw new Error("Call extension match is unavailable");
      await tx.insert(callEntitlementsTable).values({ matchId, userId: payment.userId, secondsRemaining: seconds, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: [callEntitlementsTable.matchId, callEntitlementsTable.userId],
          set: { secondsRemaining: sql`${callEntitlementsTable.secondsRemaining} + ${seconds}`, updatedAt: new Date() },
        });
    } else {
      throw new Error("Unsupported payment product");
    }
    return payment;
  });
}

// GET /payments/:paymentId/status — Verify a pending transaction against MTN, then fulfill.
router.get("/payments/:paymentId/status", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const paymentId = String(req.params.paymentId);
  const [payment] = await db.select().from(paymentsTable).where(and(
    eq(paymentsTable.id, paymentId),
    eq(paymentsTable.userId, userId),
  )).limit(1);
  if (!payment) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  if (payment.status === "pending" && payment.momoReference) {
    try {
      const status = await getMoMoPaymentStatus(payment.momoReference);
      if (status.externalId !== payment.id || Number(status.amount) !== payment.amountRwf || status.currency !== (process.env.MOMO_CURRENCY ?? "RWF")) {
        res.status(409).json({ error: "payment_details_mismatch" });
        return;
      }
      if (status.status === "SUCCESSFUL") {
        const completed = await fulfillPayment(payment.id, status.financialTransactionId || payment.momoReference, null);
        res.json({ id: completed?.id ?? payment.id, status: completed?.status ?? "pending", fulfilled: completed?.fulfilled ?? false });
        return;
      }
      if (status.status === "FAILED" || status.status === "REJECTED") {
        await db.update(paymentsTable).set({ status: "failed" }).where(and(eq(paymentsTable.id, payment.id), eq(paymentsTable.status, "pending")));
        res.json({ id: payment.id, status: "failed", fulfilled: false });
        return;
      }
    } catch (error) {
      res.status(502).json({ error: "momo_status_unavailable", message: "Could not verify the MoMo payment yet." });
      return;
    }
  }
  const [current] = await db.select().from(paymentsTable).where(eq(paymentsTable.id, payment.id)).limit(1);
  res.json({ id: current?.id ?? payment.id, status: current?.status ?? payment.status, fulfilled: current?.fulfilled ?? false });
});

// POST /payments/momo/callback — callback is not trusted until MTN status is checked server-to-server.
const const handleMoMoCallback = async (req: Request, res: Response) => {
  const referenceId = typeof req.query.referenceId === "string" ? req.query.referenceId :
    typeof req.body?.referenceId === "string" ? req.body.referenceId :
    typeof req.body?.reference_id === "string" ? req.body.reference_id :
    typeof req.headers["x-reference-id"] === "string" ? req.headers["x-reference-id"] : "";
  if (!referenceId) {
    res.status(400).json({ error: "missing_reference" });
    return;
  }
  const [payment] = await db.select().from(paymentsTable).where(eq(paymentsTable.momoReference, referenceId)).limit(1);
  if (!payment) {
    res.status(404).json({ error: "payment_not_found" });
    return;
  }
  try {
    const status = await getMoMoPaymentStatus(referenceId);
    if (status.externalId !== payment.id || Number(status.amount) !== payment.amountRwf || status.currency !== (process.env.MOMO_CURRENCY ?? "RWF")) {
      res.status(409).json({ error: "payment_details_mismatch" });
      return;
    }
    if (status.status === "SUCCESSFUL") {
      await fulfillPayment(payment.id, status.financialTransactionId || referenceId, null);
    } else if (status.status === "FAILED" || status.status === "REJECTED") {
      await db.update(paymentsTable).set({ status: "failed" }).where(and(eq(paymentsTable.id, payment.id), eq(paymentsTable.status, "pending")));
    }
    res.status(200).json({ received: true });
  } catch {
    res.status(502).json({ error: "momo_status_unavailable" });
  }
};

router.post("/payments/momo/callback", handleMoMoCallback);
router.put("/payments/momo/callback", handleMoMoCallback);

router.post("/admin/payments/:paymentId/approve", requireAuth, async (req, res) => {
  const adminUserId = (req as AuthedRequest).userId;
  if (!adminIds.has(adminUserId)) {
    res.status(403).json({ error: "forbidden" });
    return;
  }
  const { momoTransactionId } = req.body as { momoTransactionId?: string };
  if (typeof momoTransactionId !== "string" || !momoTransactionId.trim() || momoTransactionId.length > 100) {
    res.status(400).json({ error: "bad_request", message: "Invalid MoMo transaction ID" });
    return;
  }
  const paymentId = String(req.params.paymentId);
  const [requestedPayment] = await db.select({ productType: paymentsTable.productType }).from(paymentsTable).where(eq(paymentsTable.id, paymentId)).limit(1);
  if (!requestedPayment) {
    res.status(404).json({ error: "not_found", code: "PAYMENT_NOT_FOUND" });
    return;
  }
  if (requestedPayment.productType !== "marriage_room_access" && requestedPayment.productType !== "call_extension") {
    res.status(410).json({ error: "payment_disabled", code: "PRODUCT_PAYMENT_DISABLED" });
    return;
  }
  try {
    const approved = await fulfillPayment(paymentId, momoTransactionId.trim(), adminUserId);
    if (!approved) {
      res.status(409).json({ error: "payment_not_pending" });
      return;
    }
    res.json({ success: true, paymentId: approved.id, status: approved.status, fulfilled: approved.fulfilled });
  } catch (error) {
    res.status(400).json({ error: "payment_fulfillment_failed", message: error instanceof Error ? error.message : "Could not fulfill payment." });
  }
});

router.post("/admin/payments/:paymentId/reject", requireAuth, async (req, res) => {
  const adminUserId = (req as AuthedRequest).userId;
  if (!adminIds.has(adminUserId)) {
    res.status(403).json({ error: "forbidden" });
    return;
  }

  const [payment] = await db
    .update(paymentsTable)
    .set({ status: "failed", reviewedBy: adminUserId })
    .where(
      and(
        eq(paymentsTable.id, String(req.params.paymentId)),
        eq(paymentsTable.status, "pending"),
        eq(paymentsTable.fulfilled, false),
      ),
    )
    .returning({ id: paymentsTable.id, status: paymentsTable.status });

  if (!payment) {
    res.status(409).json({ error: "payment_not_pending" });
    return;
  }

  res.json({ success: true, ...payment });
});

export default router;
