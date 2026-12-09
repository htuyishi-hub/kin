import { Router } from "express";
import { eq, and } from "drizzle-orm";
import { db, profilePhotosTable } from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { getStorageAdmin } from "../lib/storage.js";

const router = Router();

async function mapPhoto(p: typeof profilePhotosTable.$inferSelect) {
  let publicUrl: string | null = null;
  const admin = getStorageAdmin();
  if (admin && p.storagePath) {
    const { data } = await admin.storage.from("profile-photos").createSignedUrl(p.storagePath, 300);
    publicUrl = data?.signedUrl ?? null;
  } else if (!p.storagePath && p.publicUrl) {
    publicUrl = p.publicUrl;
  }
  return {
    id:          p.id,
    storagePath: p.storagePath,
    publicUrl,
    url:          publicUrl,
    isPrimary:   p.isPrimary ?? false,
    isBlurred:   p.isBlurred ?? true,
    sortOrder:   p.sortOrder ?? 0,
    createdAt:   p.createdAt?.toISOString() ?? new Date().toISOString(),
  };
}

// GET /me/photos
router.get("/me/photos", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const photos = await db
    .select()
    .from(profilePhotosTable)
    .where(eq(profilePhotosTable.userId, userId));
  res.json(await Promise.all(photos.map(mapPhoto)));
});

// PATCH /me/photos/reorder — persist the member's chosen photo order
router.patch("/me/photos/reorder", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const photoIds = req.body?.photoIds;

  if (!Array.isArray(photoIds) || photoIds.some((id: unknown) => typeof id !== "string") ||
      new Set(photoIds).size !== photoIds.length) {
    res.status(400).json({ error: "bad_request", code: "INVALID_PHOTO_ORDER" });
    return;
  }

  const updated = await db.transaction(async (tx) => {
    const photos = await tx.select().from(profilePhotosTable)
      .where(eq(profilePhotosTable.userId, userId));
    if (photoIds.length !== photos.length || photoIds.length < 2 || photoIds.length > 6 ||
        photoIds.some((id: string) => !photos.some((photo) => photo.id === id))) {
      return null;
    }

    for (const [index, photoId] of photoIds.entries()) {
      await tx.update(profilePhotosTable)
        .set({ sortOrder: index, isPrimary: index === 0, isBlurred: index !== 0 })
        .where(and(eq(profilePhotosTable.id, photoId), eq(profilePhotosTable.userId, userId)));
    }

    return tx.select().from(profilePhotosTable)
      .where(eq(profilePhotosTable.userId, userId));
  });

  if (!updated) {
    res.status(400).json({ error: "bad_request", code: "INVALID_PHOTO_ORDER" });
    return;
  }
  res.json(await Promise.all(updated
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map(mapPhoto)));

});

// PATCH /me/photos/:photoId/primary — make an owned photo the primary profile photo
router.patch("/me/photos/:photoId/primary", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const photoId = String(req.params.photoId);
  const updated = await db.transaction(async (tx) => {
    const photos = await tx.select().from(profilePhotosTable)
      .where(eq(profilePhotosTable.userId, userId));
    const target = photos.find((photo) => photo.id === photoId);
    if (!target) return null;

    const ordered = [target, ...photos.filter((photo) => photo.id !== target.id)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))];
    for (const [index, photo] of ordered.entries()) {
      await tx.update(profilePhotosTable)
        .set({ isPrimary: index === 0, isBlurred: index !== 0, sortOrder: index })
        .where(and(eq(profilePhotosTable.id, photo.id), eq(profilePhotosTable.userId, userId)));
    }
    const [primary] = await tx.select().from(profilePhotosTable)
      .where(and(eq(profilePhotosTable.id, photoId), eq(profilePhotosTable.userId, userId)))
      .limit(1);
    return primary ?? null;
  });
  if (!updated) {
    res.status(404).json({ error: "not_found", code: "PHOTO_NOT_FOUND" });
    return;
  }
  res.json(await mapPhoto(updated));
});

// POST /me/photos — accepts Supabase Storage URL or legacy base64
router.post("/me/photos", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const {
    publicUrl,
    storagePath: storagePathParam,
    base64Data,
    isPrimary   = false,
    sortOrder: sortOrderParam,
  } = req.body as {
    publicUrl?:   string;
    storagePath?: string;
    base64Data?:  string;
    isPrimary?:   boolean;
    sortOrder?:   number;
  };

  const storagePath = storagePathParam ?? base64Data;
  if (!storagePath && !publicUrl) {
    res.status(400).json({ error: "bad_request", message: "publicUrl or base64Data is required" });
    return;
  }

  if (isPrimary) {
    await db
      .update(profilePhotosTable)
      .set({ isPrimary: false })
      .where(eq(profilePhotosTable.userId, userId));
  }

  const existing = await db
    .select()
    .from(profilePhotosTable)
    .where(eq(profilePhotosTable.userId, userId));

  const shouldBePrimary = isPrimary || existing.length === 0;
  const sortOrder       = sortOrderParam ?? existing.length;

  const [photo] = await db
    .insert(profilePhotosTable)
    .values({
      userId,
      storagePath: storagePath ?? publicUrl ?? "",
      publicUrl:   publicUrl ?? null,
      isPrimary:   shouldBePrimary,
      isBlurred:   !shouldBePrimary,
      sortOrder:   sortOrder as any,
    })
    .returning();

  res.status(201).json(await mapPhoto(photo!));
});

// DELETE /me/photos/:photoId
router.delete("/me/photos/:photoId", requireAuth, async (req, res) => {
  const userId      = (req as AuthedRequest).userId;
  const { photoId } = req.params;

  const outcome = await db.transaction(async (tx) => {
    const currentPhotos = await tx.select()
      .from(profilePhotosTable)
      .where(eq(profilePhotosTable.userId, userId));
    if (currentPhotos.length <= 2) return { kind: "minimum" as const };
    const [deleted] = await tx.delete(profilePhotosTable)
      .where(and(eq(profilePhotosTable.id, String(photoId)), eq(profilePhotosTable.userId, userId)))
      .returning();
    if (!deleted) return { kind: "missing" as const };

    const remainingPhotos = currentPhotos
      .filter((photo) => photo.id !== String(photoId))
      .sort((a, b) => Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    for (const [index, photo] of remainingPhotos.entries()) {
      await tx.update(profilePhotosTable)
        .set({ isPrimary: index === 0, isBlurred: index !== 0, sortOrder: index })
        .where(and(eq(profilePhotosTable.id, photo.id), eq(profilePhotosTable.userId, userId)));
    }
    return { kind: "deleted" as const, photo: deleted };
  });

  if (outcome.kind === "minimum") {
    res.status(400).json({
      error: "minimum_photos_required",
      code: "MINIMUM_PHOTOS_REQUIRED",
      message: "Keep at least two profile photos. Upload a replacement before deleting this one.",
    });
    return;
  }
  if (outcome.kind === "missing") {
    res.status(404).json({ error: "not_found", message: "Photo not found" });
    return;
  }

  if (outcome.photo.storagePath) {
    try {
      const admin = getStorageAdmin();
      if (admin) await admin.storage.from("profile-photos").remove([outcome.photo.storagePath]);
    } catch (err) {
      console.warn("[DELETE /me/photos] storage removal failed:", err);
    }
  }

  res.json({ message: "Photo deleted" });
});

export default router;
