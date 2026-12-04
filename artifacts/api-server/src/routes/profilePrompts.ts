import { Router } from "express";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, microPromptsTable, promptDefinitionsTable, profilesTable } from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";

const router = Router();
const MAX_PROMPTS = 3;
const MAX_ANSWER_LENGTH = 180;

// GET /profile-prompts?userId=<optional profile id>
router.get("/profile-prompts", requireAuth, async (req, res) => {
  const viewerId = (req as AuthedRequest).userId;
  const requestedId = typeof req.query.userId === "string" ? req.query.userId : viewerId;
  const [target] = await db.select({ id: profilesTable.id }).from(profilesTable).where(eq(profilesTable.id, requestedId)).limit(1);
  if (!target) {
    res.status(404).json({ error: "not_found", message: "Profile not found" });
    return;
  }
  const [definitions, answers] = await Promise.all([
    db.select().from(promptDefinitionsTable).orderBy(asc(promptDefinitionsTable.tier), asc(promptDefinitionsTable.key)),
    db.select({
      id: microPromptsTable.id,
      promptKey: microPromptsTable.promptKey,
      answer: microPromptsTable.answer,
      sortOrder: microPromptsTable.sortOrder,
    }).from(microPromptsTable).where(eq(microPromptsTable.userId, requestedId)).orderBy(asc(microPromptsTable.sortOrder), asc(microPromptsTable.createdAt)),
  ]);
  res.setHeader("Cache-Control", "no-store");
  res.json({ definitions, prompts: answers });
});

// PUT /profile-prompts — replace the member's prompt answers atomically
router.put("/profile-prompts", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const raw = req.body?.prompts;
  if (!Array.isArray(raw) || raw.length > MAX_PROMPTS) {
    res.status(400).json({ error: "invalid_prompts", message: "Choose up to three prompts." });
    return;
  }
  const normalized: Array<{ promptKey: string; answer: string; sortOrder: number }> = [];
  const seen = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const promptKey = typeof item?.promptKey === "string" ? item.promptKey.trim() : "";
    const answer = typeof item?.answer === "string" ? item.answer.trim() : "";
    if (!promptKey || !answer || answer.length > MAX_ANSWER_LENGTH || seen.has(promptKey)) {
      res.status(400).json({ error: "invalid_prompts", message: "Each prompt needs a unique question and an answer of 1–180 characters." });
      return;
    }
    seen.add(promptKey);
    normalized.push({ promptKey, answer, sortOrder: index });
  }
  const definitions = normalized.length
    ? await db.select({ key: promptDefinitionsTable.key }).from(promptDefinitionsTable).where(inArray(promptDefinitionsTable.key, normalized.map((p) => p.promptKey)))
    : [];
  if (definitions.length !== normalized.length) {
    res.status(400).json({ error: "unknown_prompt", message: "One or more selected prompts are unavailable." });
    return;
  }
  await db.transaction(async (tx) => {
    await tx.delete(microPromptsTable).where(eq(microPromptsTable.userId, userId));
    if (normalized.length) {
      await tx.insert(microPromptsTable).values(normalized.map((p) => ({ ...p, userId })));
    }
  });
  const saved = await db.select({
    id: microPromptsTable.id,
    promptKey: microPromptsTable.promptKey,
    answer: microPromptsTable.answer,
    sortOrder: microPromptsTable.sortOrder,
  }).from(microPromptsTable).where(eq(microPromptsTable.userId, userId)).orderBy(asc(microPromptsTable.sortOrder));
  res.json({ success: true, prompts: saved });
});

export default router;
