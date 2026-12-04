import { Router } from "express";
import { and, eq, or, sql } from "drizzle-orm";
import {
  db,
  paymentsTable,
  profilesTable,
  matchesTable,
  callEntitlementsTable,
} from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { createMoMoPaymentRequest } from "../lib/momoPayments.js";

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
  const request = await createMoMoPaymentRequest(userId, productType, amountRwf, metadata);
  res.status(202).json(request);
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
  const [requestedPayment] = await db
    .select({ productType: paymentsTable.productType })
    .from(paymentsTable)
    .where(eq(paymentsTable.id, paymentId))
    .limit(1);
  if (!requestedPayment) {
    res.status(404).json({ error: "not_found", code: "PAYMENT_NOT_FOUND" });
    return;
  }
  if (requestedPayment.productType !== "marriage_room_access" && requestedPayment.productType !== "call_extension") {
    res.status(410).json({ error: "payment_disabled", code: "PRODUCT_PAYMENT_DISABLED" });
    return;
  }

  const approved = await db.transaction(async (tx) => {
    const [payment] = await tx
      .update(paymentsTable)
      .set({
        status: "completed",
        fulfilled: true,
        momoTransactionId: momoTransactionId.trim(),
        reviewedBy: adminUserId,
        completedAt: new Date(),
      })
      .where(
        and(
          eq(paymentsTable.id, paymentId),
          eq(paymentsTable.productType, requestedPayment.productType),
          eq(paymentsTable.status, "pending"),
          eq(paymentsTable.fulfilled, false),
        ),
      )
      .returning();

    if (!payment) return null;
    if (payment.productType === "marriage_room_access") {
      if (payment.amountRwf !== PRODUCT_PRICES.marriage_room_access) throw new Error("Invalid marriage room payment");
      const [profile] = await tx.select({ marriageRoomUntil: profilesTable.marriageRoomUntil }).from(profilesTable).where(eq(profilesTable.id, payment.userId)).limit(1);
      if (!profile) throw new Error("Marriage room profile is unavailable");
      const accessStart = Math.max(Date.now(), profile.marriageRoomUntil?.getTime() ?? 0);
      const accessUntil = new Date(accessStart);
      accessUntil.setUTCMonth(accessUntil.getUTCMonth() + 2);
      await tx.update(profilesTable).set({ marriageRoomUntil: accessUntil }).where(eq(profilesTable.id, payment.userId));
    } else if (payment.productType === "call_extension") {
      if (payment.amountRwf !== callExtensionPrice()) throw new Error("Invalid call extension payment");
      const matchId = typeof payment.metadata?.matchId === "string" ? payment.metadata.matchId : "";
      const seconds = Number(payment.metadata?.seconds ?? callExtensionSeconds());
      if (!matchId || !Number.isInteger(seconds) || seconds < 60 || seconds > 3600) throw new Error("Invalid call extension metadata");
      const [match] = await tx.select().from(matchesTable).where(and(eq(matchesTable.id, matchId), or(eq(matchesTable.userA, payment.userId), eq(matchesTable.userB, payment.userId)))).limit(1);
      if (!match || match.status !== "active") throw new Error("Call extension match is unavailable");
      await tx.insert(callEntitlementsTable).values({ matchId, userId: payment.userId, secondsRemaining: seconds, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: [callEntitlementsTable.matchId, callEntitlementsTable.userId],
          set: { secondsRemaining: sql`${callEntitlementsTable.secondsRemaining} + ${seconds}`, updatedAt: new Date() },
        });
    }

    return payment;
  });

  if (!approved) {
    res.status(409).json({ error: "payment_not_pending" });
    return;
  }

  res.json({
    success: true,
    paymentId: approved.id,
    status: approved.status,
    fulfilled: approved.fulfilled,
  });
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
