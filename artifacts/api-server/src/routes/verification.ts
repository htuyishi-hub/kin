import { randomUUID } from "crypto";
import { Router } from "express";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db, profilePhotosTable, profilesTable, adminAuditTable } from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { getStorageAdmin } from "../lib/storage.js";

const router = Router();

router.post("/me/verify-selfie/upload-url", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured" });
    return;
  }

  const [profile] = await db
    .select({
      selfieStatus: profilesTable.selfieStatus,
      fullName: profilesTable.fullName,
      dateOfBirth: profilesTable.dateOfBirth,
      gender: profilesTable.gender,
    })
    .from(profilesTable)
    .where(eq(profilesTable.id, userId))
    .limit(1);

  if (!profile) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  if (profile.selfieStatus === "pending" || profile.selfieStatus === "verified") {
    res.status(409).json({ error: "verification_unavailable", status: profile.selfieStatus });
    return;
  }
  const [photo] = await db
    .select({ id: profilePhotosTable.id })
    .from(profilePhotosTable)
    .where(eq(profilePhotosTable.userId, userId));
  if (!profile.fullName?.trim() || !profile.dateOfBirth || !profile.gender?.trim() || !photo) {
    res.status(400).json({ error: "profile_setup_required" });
    return;
  }

  const path = `${userId}/${randomUUID()}.jpg`;
  const { data, error } = await admin.storage
    .from("selfie-verifications")
    .createSignedUploadUrl(path);

  if (error || !data) {
    res.status(500).json({ error: "storage_error" });
    return;
  }

  res.json({ uploadUrl: data.signedUrl, path, expiresIn: 120 });
});

router.post("/me/verify-selfie", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { path } = req.body as { path?: string };
  if (typeof path !== "string" || !path.startsWith(`${userId}/`) || !path.endsWith(".jpg")) {
    res.status(400).json({ error: "invalid_path" });
    return;
  }

  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured" });
    return;
  }

  const { data: image, error } = await admin.storage.from("selfie-verifications").download(path);
  if (error || !image) {
    res.status(400).json({ error: "file_not_found" });
    return;
  }

  const bytes = Buffer.from(await image.arrayBuffer());
  if (bytes.length > 500 * 1024) {
    await admin.storage.from("selfie-verifications").remove([path]);
    res.status(400).json({ error: "file_too_large" });
    return;
  }
  if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    await admin.storage.from("selfie-verifications").remove([path]);
    res.status(400).json({ error: "invalid_format" });
    return;
  }

  const [profile] = await db
    .select({
      selfieStatus: profilesTable.selfieStatus,
      fullName: profilesTable.fullName,
      dateOfBirth: profilesTable.dateOfBirth,
      gender: profilesTable.gender,
    })
    .from(profilesTable)
    .where(eq(profilesTable.id, userId))
    .limit(1);
  if (!profile) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  if (profile.selfieStatus === "pending" || profile.selfieStatus === "verified") {
    await admin.storage.from("selfie-verifications").remove([path]);
    res.status(409).json({ error: "verification_unavailable", status: profile.selfieStatus });
    return;
  }
  const [photo] = await db
    .select({ id: profilePhotosTable.id })
    .from(profilePhotosTable)
    .where(eq(profilePhotosTable.userId, userId))
    .limit(1);
  if (!profile.fullName?.trim() || !profile.dateOfBirth || !profile.gender?.trim() || !photo) {
    await admin.storage.from("selfie-verifications").remove([path]);
    res.status(400).json({ error: "profile_setup_required" });
    return;
  }

  const [updated] = await db
    .update(profilesTable)
    .set({ selfiePath: path, selfieStatus: "pending" })
    .where(eq(profilesTable.id, userId))
    .returning({ id: profilesTable.id });

  if (!updated) {
    res.status(404).json({ error: "not_found" });
    return;
  }

  res.status(202).json({ success: true, selfieStatus: "pending" });
});

const adminIds = new Set(
  (process.env.ADMIN_USER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean),
);

router.get("/admin/selfie-verifications", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  if (!adminIds.has(userId)) {
    res.status(403).json({ error: "forbidden" });
    return;
  }

  const storage = getStorageAdmin();
  if (!storage) {
    res.status(503).json({ error: "storage_not_configured" });
    return;
  }

  const pending = await db
    .select({
      userId: profilesTable.id,
      fullName: profilesTable.fullName,
      selfiePath: profilesTable.selfiePath,
    })
    .from(profilesTable)
    .where(eq(profilesTable.selfieStatus, "pending"))
    .limit(100);

  const pendingIds = pending.map((item) => item.userId);
  const profilePhotos = pendingIds.length
    ? await db
        .select({
          userId: profilePhotosTable.userId,
          storagePath: profilePhotosTable.storagePath,
          publicUrl: profilePhotosTable.publicUrl,
        })
        .from(profilePhotosTable)
        .where(inArray(profilePhotosTable.userId, pendingIds))
        .orderBy(asc(profilePhotosTable.sortOrder))
    : [];
  const photosByUser = new Map<string, string[]>();
  for (const photo of profilePhotos) {
    let url = photo.publicUrl;
    if (!url) {
      const { data, error } = await storage.storage
        .from("profile-photos")
        .createSignedUrl(photo.storagePath, 300);
      if (error || !data) {
        res.status(503).json({ error: "verification_profile_media_unavailable" });
        return;
      }
      url = data.signedUrl;
    }
    const photos = photosByUser.get(photo.userId) ?? [];
    if (photos.length < 6) photos.push(url);
    photosByUser.set(photo.userId, photos);
  }

  const signedUrls = await Promise.all(
    pending.map(async ({ selfiePath, ...item }) => {
      if (!selfiePath) return { error: true as const };
      const { data, error } = await storage.storage
        .from("selfie-verifications")
        .createSignedUrl(selfiePath, 300);
      if (error || !data) return { error: true as const };
      return {
        item: {
          ...item,
          selfieUrl: data.signedUrl,
          profilePhotoUrls: photosByUser.get(item.userId) ?? [],
        },
      };
    }),
  );

  if (signedUrls.some((result) => "error" in result)) {
    res.status(503).json({ error: "verification_storage_unavailable" });
    return;
  }

  res.json(signedUrls.map((result) => ("item" in result ? result.item : null)).filter(Boolean));
});

router.get("/admin/audit/:userId", requireAuth, async (req, res) => {
  const adminId = (req as AuthedRequest).userId;
  const adminIds = new Set((process.env.ADMIN_USER_IDS ?? "").split(",").map((id) => id.trim()).filter(Boolean));
  if (!adminIds.has(adminId)) {
    res.status(403).json({ error: "forbidden" });
    return;
  }

  const subjectUserId = String(req.params.userId);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(subjectUserId)) {
    res.status(400).json({ error: "invalid_user_id" });
    return;
  }
  const entries = await db
    .select({
      id: adminAuditTable.id,
      actorId: adminAuditTable.actorId,
      action: adminAuditTable.action,
      reason: adminAuditTable.reason,
      details: adminAuditTable.details,
      createdAt: adminAuditTable.createdAt,
    })
    .from(adminAuditTable)
    .where(eq(adminAuditTable.subjectUserId, subjectUserId))
    .orderBy(desc(adminAuditTable.createdAt))
    .limit(50);

  res.json(entries);
});

router.post("/admin/selfie-verifications/:userId/review", requireAuth, async (req, res) => {
  const reviewerId = (req as AuthedRequest).userId;
  if (!adminIds.has(reviewerId)) {
    res.status(403).json({ error: "forbidden" });
    return;
  }

  const { decision, reviewNote } = req.body as { decision?: string; reviewNote?: string };
  if (
    (decision !== "approve" && decision !== "reject") ||
    typeof reviewNote !== "string" ||
    reviewNote.trim().length < 3 ||
    reviewNote.trim().length > 1000
  ) {
    res.status(400).json({ error: "invalid_review", message: "A review reason between 3 and 1000 characters is required." });
    return;
  }

  const [profile] = await db
    .select({
      id: profilesTable.id,
      selfiePath: profilesTable.selfiePath,
      selfieStatus: profilesTable.selfieStatus,
    })
    .from(profilesTable)
    .where(eq(profilesTable.id, String(req.params.userId)))
    .limit(1);

  if (!profile || profile.selfieStatus !== "pending" || !profile.selfiePath) {
    res.status(409).json({ error: "verification_not_pending" });
    return;
  }

  const verified = decision === "approve";
  // Keep the member status change and its audit record atomic.
  const committed = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(profilesTable)
      .set(
        verified
          ? {
              selfieStatus: "verified",
              selfieReviewBy: reviewerId,
              selfieReviewedAt: new Date(),
            }
          : {
              selfieStatus: "rejected",
              selfiePath: null,
              selfieReviewBy: reviewerId,
              selfieReviewedAt: new Date(),
            },
      )
      .where(and(eq(profilesTable.id, profile.id), eq(profilesTable.selfieStatus, "pending")))
      .returning({ id: profilesTable.id });

    if (!updated) return false;

    await tx.insert(adminAuditTable).values({
      actorId: reviewerId,
      subjectUserId: profile.id,
      action: verified ? "selfie_verification_approved" : "selfie_verification_rejected",
      reason: reviewNote.trim(),
      details: { previousStatus: profile.selfieStatus, resultingStatus: verified ? "verified" : "rejected" },
    });
    return true;
  });

  if (!committed) {
    res.status(409).json({ error: "verification_not_pending" });
    return;
  }

  if (!verified) {
    const storage = getStorageAdmin();
    if (storage) {
      try {
        await storage.storage.from("selfie-verifications").remove([profile.selfiePath]);
      } catch {
        // The decision and audit record are already committed; cleanup can be retried separately.
      }
    }
  }

  res.json({ success: true, selfieStatus: verified ? "verified" : "rejected", reviewedBy: reviewerId });
});

export default router;
