import { Router } from "express";
import { randomUUID } from "crypto";
import { parseBuffer } from "music-metadata";
import { eq, and, or, gte, asc, sql } from "drizzle-orm";
import { db, profilesTable, profilePhotosTable, profileVideosTable, matchesTable, interestsTable as profileInterestsTable, reportsTable, hiddenProfilesTable, blockedContactsTable } from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { getStorageAdmin } from "../lib/storage.js";
import { normalizePhoneNumber } from "./contacts.js";

const router = Router();

function isVoiceIntroEnabled(): boolean {
  return process.env.VOICE_INTRO_ENABLED !== "false" && process.env.VOICE_INTRO_ENABLED !== "0";
}


/* =============================================================================
 * PROFILE VIDEO ENDPOINTS
 * Videos are private in Supabase Storage and are served through short-lived
 * signed URLs. Each member can keep up to six videos, maximum 6 MB each.
 * ============================================================================= */

const VIDEO_BUCKET = "profile-videos";
const MAX_PROFILE_VIDEOS = 6;
const MAX_PROFILE_VIDEO_BYTES = 6 * 1024 * 1024;
const VIDEO_MIME_EXTENSIONS: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

function isAdult(dateOfBirth: Date | string | null | undefined): boolean {
  if (!dateOfBirth) return false;
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return false;
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  if (now.getMonth() < dob.getMonth() || (now.getMonth() === dob.getMonth() && now.getDate() < dob.getDate())) age--;
  return age >= 18;
}

// Re-check visibility before issuing private signed media URLs. This mirrors
// Discover's active, hide, snooze, incognito, report and block protections.
async function canViewMemberMedia(viewerId: string, ownerId: string): Promise<boolean> {
  if (viewerId === ownerId) return true;
  const [viewer, owner] = await Promise.all([
    db.select({
      accountStatus: profilesTable.accountStatus,
      profileActive: profilesTable.profileActive,
      profilePaused: profilesTable.profilePaused,
      dateOfBirth: profilesTable.dateOfBirth,
      phoneNumber: profilesTable.phoneNumber,
    }).from(profilesTable).where(eq(profilesTable.id, viewerId)).limit(1),
    db.select({
      id: profilesTable.id,
      accountStatus: profilesTable.accountStatus,
      profileActive: profilesTable.profileActive,
      profilePaused: profilesTable.profilePaused,
      dateOfBirth: profilesTable.dateOfBirth,
      hideFromPeople: profilesTable.hideFromPeople,
      discoverySnoozedUntil: profilesTable.discoverySnoozedUntil,
      isIncognito: profilesTable.isIncognito,
      phoneNumber: profilesTable.phoneNumber,
    }).from(profilesTable).where(eq(profilesTable.id, ownerId)).limit(1),
  ]);
  const v = viewer[0];
  const o = owner[0];
  if (!v || !o || v.accountStatus === "banned" || v.accountStatus === "suspended" ||
      v.profileActive === false || v.profilePaused === true || !isAdult(v.dateOfBirth)) return false;
  if (o.accountStatus !== "active" || o.profileActive === false || o.profilePaused === true ||
      !isAdult(o.dateOfBirth) || o.hideFromPeople === true ||
      (o.discoverySnoozedUntil && o.discoverySnoozedUntil.getTime() > Date.now())) return false;

  if (o.isIncognito) {
    const [priorLike] = await db.select({ id: profileInterestsTable.id }).from(profileInterestsTable)
      .where(and(eq(profileInterestsTable.fromUser, viewerId), eq(profileInterestsTable.toUser, ownerId))).limit(1);
    if (!priorLike) return false;
  }

  const [reported, hidden, viewerBlocks, ownerBlocks] = await Promise.all([
    db.select({ id: reportsTable.id }).from(reportsTable)
      .where(or(
        and(eq(reportsTable.reporterId, viewerId), eq(reportsTable.reportedId, ownerId)),
        and(eq(reportsTable.reporterId, ownerId), eq(reportsTable.reportedId, viewerId)),
      )).limit(1),
    db.select({ id: hiddenProfilesTable.id }).from(hiddenProfilesTable)
      .where(or(
        and(eq(hiddenProfilesTable.userId, viewerId), eq(hiddenProfilesTable.hiddenUserId, ownerId)),
        and(eq(hiddenProfilesTable.userId, ownerId), eq(hiddenProfilesTable.hiddenUserId, viewerId)),
      )).limit(1),
    db.select({ blockedPhone: blockedContactsTable.blockedPhone }).from(blockedContactsTable)
      .where(eq(blockedContactsTable.userId, viewerId)),
    db.select({ blockedPhone: blockedContactsTable.blockedPhone }).from(blockedContactsTable)
      .where(eq(blockedContactsTable.userId, ownerId)),
  ]);
  const viewerBlocksOwner = Boolean(o.phoneNumber) && viewerBlocks.some(
    (row) => normalizePhoneNumber(row.blockedPhone) === normalizePhoneNumber(o.phoneNumber!),
  );
  const ownerBlocksViewer = Boolean(v.phoneNumber) && ownerBlocks.some(
    (row) => normalizePhoneNumber(row.blockedPhone) === normalizePhoneNumber(v.phoneNumber!),
  );
  return reported.length === 0 && hidden.length === 0 && !viewerBlocksOwner && !ownerBlocksViewer;
}

router.get("/media/videos/me", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }
  const videos = await db.select().from(profileVideosTable)
    .where(eq(profileVideosTable.userId, userId))
    .orderBy(asc(profileVideosTable.sortOrder), asc(profileVideosTable.createdAt));
  const results = await Promise.all(videos.map(async (video) => {
    const { data, error } = await admin.storage.from(VIDEO_BUCKET).createSignedUrl(video.storagePath, 300);
    return {
      id: video.id,
      url: error || !data ? null : data.signedUrl,
      caption: video.caption,
      mimeType: video.mimeType,
      fileSizeBytes: video.fileSizeBytes,
      sortOrder: video.sortOrder,
      createdAt: video.createdAt.toISOString(),
    };
  }));
  res.setHeader("Cache-Control", "no-store");
  res.json({ videos: results });
});

router.get("/media/videos/:profileId", requireAuth, async (req, res) => {
  const viewerId = (req as AuthedRequest).userId;
  const profileId = String(req.params.profileId);
  if (!profileId || profileId === viewerId) {
    res.status(400).json({ error: "bad_request", code: "INVALID_PROFILE_ID" });
    return;
  }
  if (!(await canViewMemberMedia(viewerId, profileId))) {
    res.status(404).json({ error: "not_found", code: "PROFILE_NOT_AVAILABLE" });
    return;
  }

  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }
  const videos = await db.select().from(profileVideosTable)
    .where(eq(profileVideosTable.userId, profileId))
    .orderBy(asc(profileVideosTable.sortOrder), asc(profileVideosTable.createdAt));
  const results = await Promise.all(videos.map(async (video) => {
    const { data, error } = await admin.storage.from(VIDEO_BUCKET).createSignedUrl(video.storagePath, 300);
    return {
      id: video.id,
      url: error || !data ? null : data.signedUrl,
      caption: video.caption,
      mimeType: video.mimeType,
      fileSizeBytes: video.fileSizeBytes,
      sortOrder: video.sortOrder,
      createdAt: video.createdAt.toISOString(),
    };
  }));
  res.setHeader("Cache-Control", "no-store");
  res.json({ videos: results });
});

router.post("/media/video/upload-url", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType.toLowerCase() : "";
  const extension = VIDEO_MIME_EXTENSIONS[mimeType];
  if (!extension) {
    res.status(400).json({ error: "invalid_format", code: "UNSUPPORTED_VIDEO_TYPE", message: "Choose an MP4, MOV or WebM video." });
    return;
  }
  const [profile] = await db.select().from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
  if (!profile || profile.accountStatus === "banned" || profile.accountStatus === "suspended" ||
      profile.profileActive === false || profile.profilePaused === true || !isAdult(profile.dateOfBirth)) {
    res.status(403).json({ error: "forbidden", code: "USER_NOT_ACTIVE" });
    return;
  }
  const existing = await db.select({ id: profileVideosTable.id }).from(profileVideosTable)
    .where(eq(profileVideosTable.userId, userId));
  if (existing.length >= MAX_PROFILE_VIDEOS) {
    res.status(400).json({ error: "limit_reached", code: "MAX_PROFILE_VIDEOS", message: "Maximum six profile videos." });
    return;
  }
  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }
  const path = `videos/${userId}/${randomUUID()}.${extension}`;
  const { data, error } = await admin.storage.from(VIDEO_BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    res.status(500).json({ error: "storage_error", message: error?.message });
    return;
  }
  res.json({ uploadUrl: data.signedUrl, token: data.token, path, mimeType, maxBytes: MAX_PROFILE_VIDEO_BYTES, expiresIn: 7200 });
});

router.post("/media/video/confirm", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const path = typeof req.body?.path === "string" ? req.body.path : "";
  const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType.toLowerCase() : "";
  const extension = VIDEO_MIME_EXTENSIONS[mimeType];
  const caption = typeof req.body?.caption === "string" ? req.body.caption.trim().slice(0, 140) : null;
  if (!extension || !path.startsWith(`videos/${userId}/`) || !path.endsWith(`.${extension}`)) {
    res.status(400).json({ error: "invalid_path", code: "INVALID_VIDEO_PATH" });
    return;
  }
  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }
  const [profile] = await db.select().from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
  // Check for a previously completed confirmation before any cleanup so a
  // retry from a now-paused account cannot delete an existing profile video.
  const [alreadyConfirmed] = await db.select().from(profileVideosTable)
    .where(and(eq(profileVideosTable.userId, userId), eq(profileVideosTable.storagePath, path)))
    .limit(1);
  if (!profile || profile.accountStatus === "banned" || profile.accountStatus === "suspended" ||
      profile.profileActive === false || profile.profilePaused === true || !isAdult(profile.dateOfBirth)) {
    if (!alreadyConfirmed) await admin.storage.from(VIDEO_BUCKET).remove([path]);
    res.status(403).json({ error: "forbidden", code: "USER_NOT_ACTIVE" });
    return;
  }

  // Confirmation is safe to retry if the client lost the first response.
  // Never delete an already-registered video during a duplicate confirmation.
  if (alreadyConfirmed) {
    const { data: signed, error: signedError } = await admin.storage.from(VIDEO_BUCKET)
      .createSignedUrl(alreadyConfirmed.storagePath, 300);
    if (signedError || !signed) {
      res.status(502).json({ error: "signed_url_failed", code: "VIDEO_URL_FAILED" });
      return;
    }
    res.status(200).json({
      id: alreadyConfirmed.id,
      url: signed.signedUrl,
      caption: alreadyConfirmed.caption,
      mimeType: alreadyConfirmed.mimeType,
      fileSizeBytes: alreadyConfirmed.fileSizeBytes,
      sortOrder: alreadyConfirmed.sortOrder,
      createdAt: alreadyConfirmed.createdAt.toISOString(),
    });
    return;
  }

  const { data: blob, error } = await admin.storage.from(VIDEO_BUCKET).download(path);
  if (error || !blob) {
    res.status(400).json({ error: "file_not_found", code: "VIDEO_NOT_FOUND" });
    return;
  }
  const buffer = Buffer.from(await blob.arrayBuffer());
  const isMp4Family = buffer.length >= 12 && buffer.toString("ascii", 4, 8) === "ftyp";
  const isWebm = buffer.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
  const validSignature = mimeType === "video/webm" ? isWebm : isMp4Family;
  if (buffer.length === 0 || buffer.length > MAX_PROFILE_VIDEO_BYTES || !validSignature) {
    await admin.storage.from(VIDEO_BUCKET).remove([path]);
    res.status(400).json({
      error: "invalid_video",
      code: buffer.length > MAX_PROFILE_VIDEO_BYTES ? "VIDEO_TOO_LARGE" : "INVALID_VIDEO_FORMAT",
      message: buffer.length > MAX_PROFILE_VIDEO_BYTES ? "Video exceeds 6 MB." : "The uploaded file is not a valid video of the selected type.",
    });
    return;
  }
  const existing = await db.select({ id: profileVideosTable.id }).from(profileVideosTable)
    .where(eq(profileVideosTable.userId, userId));
  if (existing.length >= MAX_PROFILE_VIDEOS) {
    await admin.storage.from(VIDEO_BUCKET).remove([path]);
    res.status(400).json({ error: "limit_reached", code: "MAX_PROFILE_VIDEOS" });
    return;
  }
  try {
    const [video] = await db.insert(profileVideosTable).values({
      userId,
      storagePath: path,
      mimeType,
      fileSizeBytes: buffer.length,
      caption,
      sortOrder: existing.length,
    }).returning();
    const { data: signed } = await admin.storage.from(VIDEO_BUCKET).createSignedUrl(path, 300);
    res.status(201).json({
      id: video!.id,
      url: signed?.signedUrl ?? null,
      caption: video!.caption,
      mimeType: video!.mimeType,
      fileSizeBytes: video!.fileSizeBytes,
      sortOrder: video!.sortOrder,
      createdAt: video!.createdAt.toISOString(),
    });
  } catch (insertError) {
    await admin.storage.from(VIDEO_BUCKET).remove([path]);
    throw insertError;
  }
});

router.get("/media/video/:videoId/url", requireAuth, async (req, res) => {
  const viewerId = (req as AuthedRequest).userId;
  const [video] = await db.select().from(profileVideosTable)
    .where(eq(profileVideosTable.id, String(req.params.videoId)))
    .limit(1);
  if (!video) {
    res.status(404).json({ error: "not_found", code: "VIDEO_NOT_FOUND" });
    return;
  }

  if (video.userId !== viewerId && !(await canViewMemberMedia(viewerId, video.userId))) {
    res.status(404).json({ error: "not_found", code: "PROFILE_NOT_AVAILABLE" });
    return;
  }

  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }
  const { data, error } = await admin.storage.from(VIDEO_BUCKET).createSignedUrl(video.storagePath, 300);
  if (error || !data) {
    res.status(502).json({ error: "signed_url_failed", code: "VIDEO_URL_FAILED" });
    return;
  }
  res.setHeader("Cache-Control", "no-store");
  res.json({ url: data.signedUrl, expiresIn: 300 });
});

router.delete("/media/video/:videoId", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const videoId = String(req.params.videoId);
  const [video] = await db.select().from(profileVideosTable)
    .where(and(eq(profileVideosTable.id, videoId), eq(profileVideosTable.userId, userId)))
    .limit(1);
  if (!video) {
    res.status(404).json({ error: "not_found", code: "VIDEO_NOT_FOUND" });
    return;
  }
  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }
  const { error } = await admin.storage.from(VIDEO_BUCKET).remove([video.storagePath]);
  if (error) {
    res.status(502).json({ error: "storage_error", code: "VIDEO_DELETE_FAILED", message: error.message });
    return;
  }
  await db.delete(profileVideosTable).where(and(eq(profileVideosTable.id, videoId), eq(profileVideosTable.userId, userId)));
  res.json({ success: true });
});

// =============================================================================
// PHOTO ENDPOINTS
// =============================================================================

// GET /media/photo — list the authenticated user's saved profile photos.
router.get("/media/photo", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }

  const photos = await db.select().from(profilePhotosTable)
    .where(eq(profilePhotosTable.userId, userId));
  const ordered = photos.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const results = await Promise.all(ordered.map(async (photo) => {
    const { data, error } = await admin.storage.from("profile-photos")
      .createSignedUrl(photo.storagePath, 300);
    return {
      id: photo.id,
      storagePath: photo.storagePath,
      isPrimary: Boolean(photo.isPrimary),
      sortOrder: photo.sortOrder ?? 0,
      url: error || !data ? null : data.signedUrl,
    };
  }));

  res.setHeader("Cache-Control", "no-store");
  res.json({ photos: results });
});

// PATCH /media/photo/reorder — the first photo becomes the primary photo.
router.patch("/media/photo/reorder", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const photoIds = req.body?.photoIds;
  if (!Array.isArray(photoIds) || photoIds.length < 2 || photoIds.length > 6 ||
      photoIds.some((id: unknown) => typeof id !== "string") ||
      new Set(photoIds).size !== photoIds.length) {
    res.status(400).json({ error: "bad_request", code: "INVALID_PHOTO_ORDER" });
    return;
  }

  const owned = await db.select().from(profilePhotosTable)
    .where(eq(profilePhotosTable.userId, userId));
  if (owned.length !== photoIds.length || photoIds.some((id: string) => !owned.some(photo => photo.id === id))) {
    res.status(400).json({ error: "bad_request", code: "PHOTO_ORDER_MISMATCH" });
    return;
  }

  for (const [index, id] of photoIds.entries()) {
    await db.update(profilePhotosTable)
      .set({ sortOrder: index as any, isPrimary: index === 0, isBlurred: index !== 0 })
      .where(and(eq(profilePhotosTable.id, id), eq(profilePhotosTable.userId, userId)));
  }

  res.json({ success: true, photoIds });
});

// POST /media/photo/upload-url
router.post("/media/photo/upload-url", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;

  const [userProfile] = await db
    .select()
    .from(profilesTable)
    .where(eq(profilesTable.id, userId))
    .limit(1);

  if (
    !userProfile ||
    userProfile.accountStatus === "banned" ||
    userProfile.accountStatus === "suspended" ||
    userProfile.profileActive === false ||
    userProfile.profilePaused === true ||
    !isAdult(userProfile.dateOfBirth)
  ) {
    res.status(403).json({ error: "forbidden", code: "USER_NOT_ACTIVE", message: "Account must be active" });
    return;
  }

  const existingPhotos = await db
    .select()
    .from(profilePhotosTable)
    .where(eq(profilePhotosTable.userId, userId));

  const MAX_PHOTOS = 6;
  const reqSlot = typeof req.body?.slotIndex === "number" ? req.body.slotIndex : undefined;

  if (reqSlot !== undefined && (!Number.isInteger(reqSlot) || reqSlot < 0 || reqSlot >= MAX_PHOTOS)) {
    res.status(400).json({ error: "bad_request", code: "INVALID_PHOTO_SLOT", message: "Photo slot must be between 1 and 6" });
    return;
  }

  const isReplacing = reqSlot !== undefined && existingPhotos.some(p => p.sortOrder === reqSlot);
  if (!isReplacing && existingPhotos.length >= MAX_PHOTOS) {
    res.status(400).json({ error: "limit_reached", code: "MAX_PHOTOS_REACHED", message: "Maximum photos reached" });
    return;
  }

  let slotIndex = reqSlot;
  if (slotIndex === undefined) {
    const usedSlots = new Set(existingPhotos.map(p => p.sortOrder ?? 0));
    for (let i = 0; i < MAX_PHOTOS; i++) {
      if (!usedSlots.has(i)) {
        slotIndex = i;
        break;
      }
    }
    if (slotIndex === undefined) slotIndex = 0;
  }

  const path = `photos/${userId}/${randomUUID()}.jpg`;

  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }

  const { data, error } = await admin.storage
    .from("profile-photos")
    .createSignedUploadUrl(path);

  if (error || !data) {
    res.status(500).json({ error: "storage_error", message: error?.message });
    return;
  }

  res.json({
    uploadUrl: data.signedUrl,
    token: data.token,
    path,
    slotIndex,
    isPrimary: slotIndex === 0,
    expiresIn: 7200,
  });
});

// POST /media/photo/confirm
router.post("/media/photo/confirm", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { path, slotIndex } = req.body as { path?: string; slotIndex?: number };

  if (!path || typeof path !== "string" || !path.startsWith(`photos/${userId}/`) || !path.endsWith(".jpg")) {
    res.status(400).json({ error: "invalid_path", code: "INVALID_PATH", message: "Invalid photo path" });
    return;
  }
  const slot = typeof slotIndex === "number" ? slotIndex : 0;
  if (!Number.isInteger(slot) || slot < 0 || slot >= 6) {
    res.status(400).json({ error: "bad_request", code: "INVALID_PHOTO_SLOT", message: "Photo slot must be between 1 and 6" });
    return;
  }

  const [profile] = await db.select({
    accountStatus: profilesTable.accountStatus,
    profileActive: profilesTable.profileActive,
    profilePaused: profilesTable.profilePaused,
    dateOfBirth: profilesTable.dateOfBirth,
  }).from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
  if (!profile || profile.accountStatus === "banned" || profile.accountStatus === "suspended" ||
      profile.profileActive === false || profile.profilePaused === true || !isAdult(profile.dateOfBirth)) {
    res.status(403).json({ error: "forbidden", code: "USER_NOT_ACTIVE", message: "Account must be active" });
    return;
  }

  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }
  const { data: blob, error: downloadError } = await admin.storage.from("profile-photos").download(path);
  if (downloadError || !blob) {
    res.status(400).json({ error: "file_not_found", code: "FILE_NOT_FOUND", message: "Uploaded file not found" });
    return;
  }

  const buffer = Buffer.from(await blob.arrayBuffer());
  if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
    await admin.storage.from("profile-photos").remove([path]);
    res.status(400).json({ error: "file_too_large", code: "FILE_TOO_LARGE", message: "Photo must be between 1 byte and 2 MB" });
    return;
  }
  if (buffer.length < 3 || buffer[0] !== 0xFF || buffer[1] !== 0xD8 || buffer[2] !== 0xFF) {
    await admin.storage.from("profile-photos").remove([path]);
    res.status(400).json({ error: "invalid_format", code: "INVALID_IMAGE_FORMAT", message: "Only JPEG images are permitted" });
    return;
  }

  const [alreadyConfirmed] = await db.select().from(profilePhotosTable)
    .where(and(eq(profilePhotosTable.userId, userId), eq(profilePhotosTable.storagePath, path)))
    .limit(1);
  if (alreadyConfirmed) {
    res.status(200).json({ id: alreadyConfirmed.id, path: alreadyConfirmed.storagePath, isPrimary: alreadyConfirmed.isPrimary, sortOrder: alreadyConfirmed.sortOrder });
    return;
  }

  try {
    const saved = await db.transaction(async (tx) => {
      const currentPhotos = await tx.select().from(profilePhotosTable)
        .where(eq(profilePhotosTable.userId, userId));
      const existingSlot = currentPhotos.find((photo) => photo.sortOrder === slot);
      if (!existingSlot && currentPhotos.length >= 6) return { kind: "limit" as const };
      // A member's first confirmed photo becomes their profile avatar,
      // even if an earlier upload left the primary flag unset.
      const makePrimary = slot === 0 || !currentPhotos.some((photo) => photo.isPrimary);
      if (makePrimary) {
        await tx.update(profilePhotosTable).set({ isPrimary: false, isBlurred: true })
          .where(eq(profilePhotosTable.userId, userId));
      }
      const [created] = await tx.insert(profilePhotosTable).values({
        userId,
        storagePath: path,
        isPrimary: makePrimary,
        isBlurred: !makePrimary,
        sortOrder: slot as any,
      }).returning();
      if (existingSlot) {
        await tx.delete(profilePhotosTable).where(and(
          eq(profilePhotosTable.id, existingSlot.id),
          eq(profilePhotosTable.userId, userId),
        ));
      }
      return { kind: "saved" as const, photo: created!, oldPath: existingSlot?.storagePath ?? null };
    });

    if (saved.kind === "limit") {
      await admin.storage.from("profile-photos").remove([path]);
      res.status(400).json({ error: "limit_reached", code: "MAX_PHOTOS_REACHED", message: "Maximum six profile photos." });
      return;
    }
    if (saved.oldPath && saved.oldPath !== path) {
      await admin.storage.from("profile-photos").remove([saved.oldPath]);
    }
    // The second confirmed profile photo completes the photo requirement.
    // Finish onboarding automatically once the member's basic identity fields exist.
    await db.execute(sql`
      UPDATE profiles
      SET onboarding_complete = TRUE
      WHERE id = ${userId}
        AND COALESCE(onboarding_complete, FALSE) = FALSE
        AND full_name IS NOT NULL AND btrim(full_name) <> ''
        AND date_of_birth IS NOT NULL
        AND gender IS NOT NULL AND btrim(gender) <> ''
        AND (SELECT count(*)::int FROM profile_photos WHERE user_id = ${userId}) >= 2
    `);

    res.status(201).json({
      id: saved.photo.id,
      path: saved.photo.storagePath,
      isPrimary: saved.photo.isPrimary,
      sortOrder: saved.photo.sortOrder,
    });
  } catch (error) {
    await admin.storage.from("profile-photos").remove([path]);
    throw error;
  }
});

router.get("/media/photo/:photoId/url", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const rawPhotoId = String(req.params.photoId);

  let [photo] = await db
    .select()
    .from(profilePhotosTable)
    .where(eq(profilePhotosTable.id, rawPhotoId))
    .limit(1);

  if (!photo) {
    const targetUserId = rawPhotoId === "primary" ? userId : rawPhotoId;
    const [primaryPhoto] = await db
      .select()
      .from(profilePhotosTable)
      .where(and(eq(profilePhotosTable.userId, targetUserId), eq(profilePhotosTable.isPrimary, true)))
      .limit(1);
    if (primaryPhoto) {
      photo = primaryPhoto;
    }
  }

  if (!photo) {
    res.status(404).json({ error: "not_found", code: "PHOTO_NOT_FOUND", message: "Photo not found" });
    return;
  }

  if (photo.userId !== userId && !(await canViewMemberMedia(userId, photo.userId))) {
    res.status(404).json({ error: "not_found", code: "PROFILE_NOT_AVAILABLE" });
    return;
  }

  if (photo.userId !== userId) {
    const [viewer] = await db
      .select()
      .from(profilesTable)
      .where(eq(profilesTable.id, userId))
      .limit(1);

    if (!viewer || viewer.accountStatus === "banned" || viewer.accountStatus === "suspended" || viewer.profileActive === false || viewer.profilePaused === true) {
      res.status(403).json({ error: "forbidden", code: "VIEWER_NOT_ACTIVE", message: "Active account required" });
      return;
    }

    const [owner] = await db
      .select()
      .from(profilesTable)
      .where(eq(profilesTable.id, photo.userId))
      .limit(1);

    if (!owner || owner.accountStatus !== "active" || owner.profileActive === false || owner.profilePaused === true) {
      res.status(404).json({ error: "not_found", code: "OWNER_INACTIVE", message: "Owner profile inactive" });
      return;
    }

    const [blocked] = await db
      .select()
      .from(reportsTable)
      .where(
        or(
          and(eq(reportsTable.reporterId, userId), eq(reportsTable.reportedId, photo.userId)),
          and(eq(reportsTable.reporterId, photo.userId), eq(reportsTable.reportedId, userId))
        )
      )
      .limit(1);

    if (blocked) {
      res.status(403).json({ error: "forbidden", code: "USER_BLOCKED", message: "Access restricted" });
      return;
    }

    // Blurred/unblurred rule: primary photo visible, secondary photo requires revealed match (Phase 2+)
    if (!photo.isPrimary && photo.sortOrder !== 0) {
      const [match] = await db
        .select()
        .from(matchesTable)
        .where(
          and(
            or(
              and(eq(matchesTable.userA, userId), eq(matchesTable.userB, photo.userId)),
              and(eq(matchesTable.userA, photo.userId), eq(matchesTable.userB, userId))
            ),
            or(
              gte(matchesTable.conversationPhase, 2),
              and(eq(matchesTable.phase1CompleteA, true), eq(matchesTable.phase1CompleteB, true))
            )
          )
        )
        .limit(1);

      if (!match) {
        res.status(403).json({ error: "forbidden", code: "PHOTO_LOCKED", message: "Photo unlocked only after match reveal" });
        return;
      }
    }
  }

  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }

  const { data, error } = await admin.storage
    .from("profile-photos")
    .createSignedUrl(photo.storagePath, 300);

  if (error || !data) {
    res.status(500).json({ error: "signed_url_failed", message: error?.message });
    return;
  }

  res.json({
    photoId: photo.id,
    url: data.signedUrl,
    expiresIn: 300,
    isPrimary: photo.isPrimary,
  });
});

// DELETE /media/photo/:photoId
router.delete("/media/photo/:photoId", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { photoId } = req.params;

  const [photo] = await db
    .select()
    .from(profilePhotosTable)
    .where(and(eq(profilePhotosTable.id, String(photoId)), eq(profilePhotosTable.userId, userId)))
    .limit(1);

  if (!photo) {
    res.status(404).json({ error: "not_found", code: "PHOTO_NOT_FOUND" });
    return;
  }

  const currentPhotos = await db.select()
    .from(profilePhotosTable)
    .where(eq(profilePhotosTable.userId, userId));
  if (currentPhotos.length <= 2) {
    res.status(400).json({
      error: "minimum_photos_required",
      code: "MINIMUM_PHOTOS_REQUIRED",
      message: "Keep at least two profile photos. Upload a replacement before deleting this one.",
    });
    return;
  }

  const admin = getStorageAdmin();
  if (admin && photo.storagePath) {
    await admin.storage.from("profile-photos").remove([photo.storagePath]);
  }

  await db.delete(profilePhotosTable).where(and(eq(profilePhotosTable.id, photo.id), eq(profilePhotosTable.userId, userId)));
  const remainingPhotos = currentPhotos
    .filter((item) => item.id !== photo.id)
    .sort((a, b) => Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  for (const [index, item] of remainingPhotos.entries()) {
    await db.update(profilePhotosTable)
      .set({ isPrimary: index === 0, isBlurred: index !== 0, sortOrder: index as any })
      .where(and(eq(profilePhotosTable.id, item.id), eq(profilePhotosTable.userId, userId)));
  }
  res.json({ success: true, message: "Photo deleted" });
});

// =============================================================================
// VOICE INTRO ENDPOINTS
// =============================================================================

// POST /media/voice/upload-url
router.post("/media/voice/upload-url", requireAuth, async (req, res) => {
  if (!isVoiceIntroEnabled()) {
    res.status(404).json({ error: "not_found", code: "FEATURE_DISABLED" });
    return;
  }

  const userId = (req as AuthedRequest).userId;

  const [userProfile] = await db
    .select()
    .from(profilesTable)
    .where(eq(profilesTable.id, userId))
    .limit(1);

  if (!userProfile || userProfile.accountStatus !== "active" || userProfile.profileActive === false || userProfile.profilePaused === true) {
    res.status(403).json({ error: "forbidden", code: "USER_NOT_ACTIVE", message: "Account must be active" });
    return;
  }

  const path = `voice/${userId}/${randomUUID()}.m4a`;

  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }

  const { data, error } = await admin.storage
    .from("voice-intros")
    .createSignedUploadUrl(path);

  if (error || !data) {
    res.status(500).json({ error: "storage_error", message: error?.message });
    return;
  }

  res.json({
    uploadUrl: data.signedUrl,
    token: data.token,
    path,
    expiresIn: 120,
  });
});

// POST /media/voice/confirm
router.post("/media/voice/confirm", requireAuth, async (req, res) => {
  if (!isVoiceIntroEnabled()) {
    res.status(404).json({ error: "not_found", code: "FEATURE_DISABLED" });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const { path } = req.body as { path?: string };

  if (!path || typeof path !== "string" || !path.startsWith(`voice/${userId}/`)) {
    res.status(400).json({ error: "invalid_path", code: "INVALID_PATH", message: "Invalid voice intro path" });
    return;
  }

  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }

  const { data: blob, error: downloadError } = await admin.storage
    .from("voice-intros")
    .download(path);

  if (downloadError || !blob) {
    res.status(400).json({ error: "file_not_found", code: "FILE_NOT_FOUND", message: "Uploaded file not found" });
    return;
  }

  const arrayBuffer = await blob.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  // Check size cap: 2 MB (2 * 1024 * 1024 = 2,097,152 bytes)
  if (buffer.length > 2 * 1024 * 1024) {
    await admin.storage.from("voice-intros").remove([path]);
    res.status(400).json({ error: "file_too_large", code: "VOICE_INTRO_TOO_LARGE", message: "Voice intro exceeds 2 MB" });
    return;
  }

  // Measure audio duration using music-metadata
  let durationSec = 0;
  try {
    const metadata = await parseBuffer(buffer);
    durationSec = metadata.format.duration || 0;
  } catch {
    durationSec = 0;
  }

  if (durationSec < 1 || durationSec > 30) {
    await admin.storage.from("voice-intros").remove([path]);
    res.status(400).json({
      error: "invalid_duration",
      code: durationSec < 1 ? "VOICE_INTRO_TOO_SHORT" : "VOICE_INTRO_TOO_LONG",
      message: "Voice intro duration must be between 1 and 30 seconds.",
    });
    return;
  }

  const [existingProfile] = await db
    .select({ voiceIntroPath: profilesTable.voiceIntroPath })
    .from(profilesTable)
    .where(eq(profilesTable.id, userId))
    .limit(1);

  if (existingProfile?.voiceIntroPath && existingProfile.voiceIntroPath !== path) {
    await admin.storage.from("voice-intros").remove([existingProfile.voiceIntroPath]);
  }

  const durationMs = Math.round(durationSec * 1000);

  await db
    .update(profilesTable)
    .set({
      voiceIntroPath: path,
      voiceIntroDurationMs: durationMs,
    } as any)
    .where(eq(profilesTable.id, userId));

  res.status(201).json({
    success: true,
    voiceIntroPath: path,
    durationMs,
  });
});

// GET /media/voice/:userId/url
router.get("/media/voice/:userId/url", requireAuth, async (req, res) => {
  if (!isVoiceIntroEnabled()) {
    res.status(404).json({ error: "not_found", code: "FEATURE_DISABLED" });
    return;
  }

  const requesterId = (req as AuthedRequest).userId;
  const rawTarget = String(req.params.userId);
  const targetUserId = rawTarget === "me" ? requesterId : rawTarget;

  let [targetProfile] = await db
    .select()
    .from(profilesTable)
    .where(eq(profilesTable.id, targetUserId))
    .limit(1);

  if (!targetProfile && rawTarget.includes("/")) {
    const [byPath] = await db
      .select()
      .from(profilesTable)
      .where(eq(profilesTable.voiceIntroPath, rawTarget))
      .limit(1);
    if (byPath) targetProfile = byPath;
  }

  if (!targetProfile || !targetProfile.voiceIntroPath) {
    res.status(404).json({ error: "not_found", code: "VOICE_NOT_FOUND" });
    return;
  }

  if (requesterId !== targetUserId) {
    const [viewer] = await db
      .select()
      .from(profilesTable)
      .where(eq(profilesTable.id, requesterId))
      .limit(1);

    if (!viewer || viewer.accountStatus === "banned" || viewer.accountStatus === "suspended" || viewer.profileActive === false || viewer.profilePaused === true) {
      res.status(403).json({ error: "forbidden", code: "VIEWER_NOT_ACTIVE" });
      return;
    }

    if (targetProfile.accountStatus !== "active" || targetProfile.profileActive === false || targetProfile.profilePaused === true) {
      res.status(404).json({ error: "not_found", code: "TARGET_INACTIVE" });
      return;
    }
  }

  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }

  const { data, error } = await admin.storage
    .from("voice-intros")
    .createSignedUrl(targetProfile.voiceIntroPath, 300);

  if (error || !data) {
    res.status(500).json({ error: "signed_url_failed", message: error?.message });
    return;
  }

  res.json({
    userId: targetUserId,
    url: data.signedUrl,
    durationMs: targetProfile.voiceIntroDurationMs,
    expiresIn: 300,
  });
});

// DELETE /media/voice
router.delete("/media/voice", requireAuth, async (req, res) => {
  if (!isVoiceIntroEnabled()) {
    res.status(404).json({ error: "not_found", code: "FEATURE_DISABLED" });
    return;
  }

  const userId = (req as AuthedRequest).userId;

  const [existing] = await db
    .select({ voiceIntroPath: profilesTable.voiceIntroPath })
    .from(profilesTable)
    .where(eq(profilesTable.id, userId))
    .limit(1);

  if (existing?.voiceIntroPath) {
    const admin = getStorageAdmin();
    if (admin) {
      await admin.storage.from("voice-intros").remove([existing.voiceIntroPath]);
    }
  }

  await db
    .update(profilesTable)
    .set({
      voiceIntroPath: null,
      voiceIntroDurationMs: null,
    } as any)
    .where(eq(profilesTable.id, userId));

  res.json({ success: true, message: "Voice intro deleted" });
});

// End-to-end encrypted user-to-user chat attachments.
const CHAT_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
const CHAT_ATTACHMENT_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "text/plain": "txt",
};

async function getChatAttachmentMatch(matchId: string, userId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(matchId)) return null;
  const [match] = await db.select({ id: matchesTable.id, userA: matchesTable.userA, userB: matchesTable.userB, status: matchesTable.status })
    .from(matchesTable)
    .where(and(eq(matchesTable.id, matchId), or(eq(matchesTable.userA, userId), eq(matchesTable.userB, userId))))
    .limit(1);
  return match ?? null;
}

function isChatAttachmentPathForMatch(path: string, match: { id: string; userA: string; userB: string }) {
  const [matchId, fileName, ...extra] = path.split("/");
  return matchId === match.id && extra.length === 0 &&
    /^(?:[a-zA-Z0-9-]+)-[0-9a-f-]{36}\.(?:jpg|png|webp|pdf|docx|txt)$/.test(fileName || "") &&
    (fileName.startsWith(`${match.userA}-`) || fileName.startsWith(`${match.userB}-`));
}

router.post("/media/chat-attachment/upload-url", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const matchId = typeof req.body?.matchId === "string" ? req.body.matchId.trim() : "";
  const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType.toLowerCase().trim() : "";
  const size = Number(req.body?.size);
  const extension = CHAT_ATTACHMENT_TYPES[mimeType];
  if (!extension || !Number.isFinite(size) || size <= 0 || size > CHAT_ATTACHMENT_MAX_BYTES) {
    res.status(400).json({ error: "bad_request", code: "INVALID_CHAT_ATTACHMENT", message: "Choose a supported image or document no larger than 10 MB." });
    return;
  }
  const match = await getChatAttachmentMatch(matchId, userId);
  if (!match || match.status !== "active") {
    res.status(404).json({ error: "not_found", code: "MATCH_NOT_FOUND" });
    return;
  }
  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }
  const path = `${matchId}/${userId}-${randomUUID()}.${extension}`;
  const { data, error } = await admin.storage.from("chat-media").createSignedUploadUrl(path);
  if (error || !data) {
    res.status(500).json({ error: "storage_error", message: error?.message });
    return;
  }
  res.json({ uploadUrl: data.signedUrl, path, maxBytes: CHAT_ATTACHMENT_MAX_BYTES, expiresIn: 120 });
});

router.post("/media/chat-attachment/confirm", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const path = typeof req.body?.path === "string" ? req.body.path : "";
  const [matchId] = path.split("/");
  const match = await getChatAttachmentMatch(matchId, userId);
  if (!match || !isChatAttachmentPathForMatch(path, match)) {
    res.status(404).json({ error: "not_found", code: "CHAT_ATTACHMENT_NOT_FOUND" });
    return;
  }
  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }
  const { data: blob, error } = await admin.storage.from("chat-media").download(path);
  if (error || !blob) {
    res.status(400).json({ error: "file_not_found", code: "CHAT_ATTACHMENT_UPLOAD_MISSING" });
    return;
  }
  const size = blob.size;
  if (size < 17 || size > CHAT_ATTACHMENT_MAX_BYTES + 16) {
    await admin.storage.from("chat-media").remove([path]);
    res.status(400).json({ error: "invalid_size", code: "CHAT_ATTACHMENT_SIZE_INVALID", message: "The encrypted attachment is empty or too large." });
    return;
  }
  res.json({ path, confirmed: true, encryptedSize: size });
});

router.get("/media/chat-attachment/url", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const path = typeof req.query["path"] === "string" ? req.query["path"] : "";
  const [matchId] = path.split("/");
  const match = await getChatAttachmentMatch(matchId, userId);
  if (!match || !isChatAttachmentPathForMatch(path, match)) {
    res.status(404).json({ error: "not_found", code: "CHAT_ATTACHMENT_NOT_FOUND" });
    return;
  }
  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }
  const { data, error } = await admin.storage.from("chat-media").createSignedUrl(path, 300);
  if (error || !data) {
    res.status(404).json({ error: "not_found", code: "CHAT_ATTACHMENT_NOT_FOUND" });
    return;
  }
  res.json({ url: data.signedUrl, expiresIn: 300 });
});

// POST /media/voice-upload — Pre-signed upload URL for 60s chat voice notes
router.post("/media/voice-upload", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const matchId = typeof req.body?.matchId === "string" ? req.body.matchId.trim() : "";
  const requestedExt = typeof req.body?.ext === "string" ? req.body.ext.toLowerCase() : "m4a";
  const ext = requestedExt === "webm" ? "webm" : requestedExt === "m4a" ? "m4a" : null;

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(matchId) || !ext) {
    res.status(400).json({ error: "bad_request", code: "INVALID_VOICE_UPLOAD", message: "A valid match and audio format are required" });
    return;
  }

  const [match] = await db
    .select({ id: matchesTable.id })
    .from(matchesTable)
    .where(and(
      eq(matchesTable.id, matchId),
      eq(matchesTable.status, "active"),
      or(eq(matchesTable.userA, userId), eq(matchesTable.userB, userId)),
    ))
    .limit(1);

  if (!match) {
    res.status(404).json({ error: "not_found", code: "MATCH_NOT_FOUND" });
    return;
  }

  const path = `${matchId}/${userId}-${randomUUID()}.${ext}`;
  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }

  const { data, error } = await admin.storage
    .from("chat-media")
    .createSignedUploadUrl(path);

  if (error || !data) {
    res.status(500).json({ error: "storage_error", message: error?.message });
    return;
  }

  res.json({
    uploadUrl: data.signedUrl,
    token: data.token,
    path,
    bucket: "chat-media",
    maxDurationSeconds: 60,
    expiresIn: 120,
  });
});

// GET /media/chat-voice/url — Signed download URL for a chat voice note
router.get("/media/chat-voice/url", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const path = typeof req.query["path"] === "string" ? req.query["path"] : "";
  const [matchId, fileName, ...extraSegments] = path.split("/");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(matchId) || !fileName || extraSegments.length > 0 || !/^[a-zA-Z0-9-]+\.(m4a|webm)$/.test(fileName)) {
    res.status(400).json({ error: "bad_request", code: "INVALID_VOICE_PATH", message: "A valid voice-note path is required" });
    return;
  }

  const [match] = await db
    .select({ id: matchesTable.id, userA: matchesTable.userA, userB: matchesTable.userB })
    .from(matchesTable)
    .where(and(
      eq(matchesTable.id, matchId),
      or(eq(matchesTable.userA, userId), eq(matchesTable.userB, userId)),
    ))
    .limit(1);

  if (!match || (!fileName.startsWith(`${match.userA}-`) && !fileName.startsWith(`${match.userB}-`))) {
    res.status(404).json({ error: "not_found", code: "VOICE_NOTE_NOT_FOUND" });
    return;
  }

  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }

  const { data, error } = await admin.storage
    .from("chat-media")
    .createSignedUrl(path, 300);

  if (error || !data) {
    res.status(404).json({ error: "not_found", code: "VOICE_NOTE_NOT_FOUND" });
    return;
  }

  res.json({ url: data.signedUrl, expiresIn: 300 });
});

export default router;
