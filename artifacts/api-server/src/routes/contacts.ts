import { Router } from "express";
import { and, desc, eq } from "drizzle-orm";
import { db, blockedContactsTable } from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";

const router = Router();

export function normalizePhoneNumber(raw: string): string {
  const cleaned = raw.trim().replace(/[\\s\\-().]/g, "");
  if (!cleaned) return "";
  // Preserve historic Rwanda local form so existing block-list entries keep matching.
  if (cleaned.startsWith("+250") && cleaned.length >= 12) return "0" + cleaned.slice(4);
  if (cleaned.startsWith("250") && cleaned.length >= 12) return "0" + cleaned.slice(3);
  const international = cleaned.startsWith("+") ? cleaned : cleaned.startsWith("00") ? "+" + cleaned.slice(2) : "";
  if (international) {
    const digits = international.slice(1).replace(/\\D/g, "");
    return digits.length >= 8 && digits.length <= 15 && !digits.startsWith("0") ? "+" + digits : "";
  }
  const digits = cleaned.replace(/\\D/g, "");
  return digits.length >= 6 && digits.length <= 15 ? digits : "";
}

// GET /contacts/blocked — List blocked phone numbers for current user
router.get("/contacts/blocked", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const rows = await db
    .select({
      id: blockedContactsTable.id,
      blockedPhone: blockedContactsTable.blockedPhone,
      createdAt: blockedContactsTable.createdAt,
    })
    .from(blockedContactsTable)
    .where(eq(blockedContactsTable.userId, userId))
    .orderBy(desc(blockedContactsTable.createdAt));

  res.json({ contacts: rows });
});

// POST /contacts/block — Block one or more phone numbers
router.post("/contacts/block", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { phoneNumber, phoneNumbers } = req.body as {
    phoneNumber?: string;
    phoneNumbers?: string[];
  };

  const rawList: string[] = [];
  if (typeof phoneNumber === "string") rawList.push(phoneNumber);
  if (Array.isArray(phoneNumbers)) {
    for (const p of phoneNumbers) {
      if (typeof p === "string") rawList.push(p);
    }
  }

  const normalized = Array.from(
    new Set(rawList.map(normalizePhoneNumber).filter((p) => p.length >= 6))
  );

  if (normalized.length === 0) {
    res.status(400).json({ error: "invalid_phone", message: "Valid phone number required" });
    return;
  }

  const existing = await db
    .select({ blockedPhone: blockedContactsTable.blockedPhone })
    .from(blockedContactsTable)
    .where(eq(blockedContactsTable.userId, userId));

  const existingSet = new Set(existing.map((e) => e.blockedPhone));
  const toInsert = normalized.filter((p) => !existingSet.has(p));

  if (toInsert.length > 0) {
    await db.insert(blockedContactsTable).values(
      toInsert.map((blockedPhone) => ({
        userId,
        blockedPhone,
      }))
    );
  }

  const updated = await db
    .select({
      id: blockedContactsTable.id,
      blockedPhone: blockedContactsTable.blockedPhone,
      createdAt: blockedContactsTable.createdAt,
    })
    .from(blockedContactsTable)
    .where(eq(blockedContactsTable.userId, userId))
    .orderBy(desc(blockedContactsTable.createdAt));

  res.json({ contacts: updated });
});

// DELETE /contacts/block/:id — Unblock a phone number
router.delete("/contacts/block/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const id = String(req.params["id"] ?? "");

  await db
    .delete(blockedContactsTable)
    .where(and(eq(blockedContactsTable.id, id), eq(blockedContactsTable.userId, userId)));

  res.json({ ok: true });
});

// POST /contacts/block-bulk — Batch block contacts from phone book or bulk paste
router.post("/contacts/block-bulk", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { phoneNumbers } = req.body as { phoneNumbers?: string[] };

  if (!Array.isArray(phoneNumbers)) {
    res.status(400).json({ error: "invalid_payload", message: "phoneNumbers array required" });
    return;
  }

  const normalized = Array.from(
    new Set(phoneNumbers.map((p) => normalizePhoneNumber(String(p || ""))).filter((p) => p.length >= 6))
  );

  if (normalized.length === 0) {
    res.json({ success: true, count: 0 });
    return;
  }

  const existing = await db
    .select({ blockedPhone: blockedContactsTable.blockedPhone })
    .from(blockedContactsTable)
    .where(eq(blockedContactsTable.userId, userId));

  const existingSet = new Set(existing.map((e) => e.blockedPhone));
  const toInsert = normalized.filter((p) => !existingSet.has(p));

  if (toInsert.length > 0) {
    await db.insert(blockedContactsTable).values(
      toInsert.map((blockedPhone) => ({
        userId,
        blockedPhone,
      }))
    );
  }

  res.json({ success: true, count: toInsert.length });
});

export default router;
