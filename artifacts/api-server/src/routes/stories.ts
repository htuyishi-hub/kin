import { Router } from "express";
import { randomUUID } from "crypto";
import { asc, desc, eq, gt, inArray, sql, and, or, exists } from "drizzle-orm";
import {
  db,
  profilesTable,
  profilePhotosTable,
  storiesTable,
  photoCommentsTable,
  interestsTable,
} from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { containsExternalLink } from "../lib/contentPolicy.js";
import { getStorageAdmin } from "../lib/storage.js";

const router = Router();

// GET /stories — Active 24h stories grouped by user (with isOwn and viewsCount)
router.get("/stories", requireAuth, async (req, res) => {
  const callerId = (req as AuthedRequest).userId;
  const now = new Date();
  const rows = await db
    .select({
      id: storiesTable.id,
      userId: storiesTable.userId,
      mediaUrl: storiesTable.mediaUrl,
      caption: storiesTable.caption,
      locationName: storiesTable.locationName,
      createdAt: storiesTable.createdAt,
      expiresAt: storiesTable.expiresAt,
      fullName: profilesTable.fullName,
      selfieStatus: profilesTable.selfieStatus,
      facultyFlair: profilesTable.facultyFlair,
    })
    .from(storiesTable)
    .innerJoin(profilesTable, eq(storiesTable.userId, profilesTable.id))
    .where(and(
      gt(storiesTable.expiresAt, now),
      or(
        eq(profilesTable.id, callerId),
        eq(profilesTable.isIncognito, false),
        exists(db.select({ id: interestsTable.id }).from(interestsTable).where(
          and(eq(interestsTable.fromUser, callerId), eq(interestsTable.toUser, profilesTable.id))
        ))
      )
    ))
    .orderBy(desc(storiesTable.createdAt))
    .limit(60);

  const storageAdmin = getStorageAdmin();
  const storyIds = rows.map((r) => r.id);
  const viewCountMap = new Map<string, number>();
  if (storyIds.length > 0) {
    try {
      const vcRes: any = await db.execute(
        sql`SELECT story_id, COUNT(*)::int AS cnt FROM story_views WHERE story_id = ANY(${storyIds}::uuid[]) GROUP BY story_id`,
      );
      for (const vr of vcRes?.rows ?? []) {
        viewCountMap.set(String(vr.story_id), Number(vr.cnt) || 0);
      }
    } catch {}
  }

  const userIds = Array.from(new Set(rows.map((r) => r.userId)));
  const photos = userIds.length
    ? await db
        .select({
          userId: profilePhotosTable.userId,
          publicUrl: profilePhotosTable.publicUrl,
          storagePath: profilePhotosTable.storagePath,
        })
        .from(profilePhotosTable)
        .where(inArray(profilePhotosTable.userId, userIds))
        .orderBy(asc(profilePhotosTable.sortOrder))
    : [];

  const avatarMap = new Map<string, string>();
  for (const ph of photos) {
    if (!avatarMap.has(ph.userId)) {
      let url: string | null = null;
      if (storageAdmin && ph.storagePath) {
        const { data } = await storageAdmin.storage.from("profile-photos").createSignedUrl(ph.storagePath, 300);
        if (data?.signedUrl) url = data.signedUrl;
      } else if (!ph.storagePath && ph.publicUrl) {
        url = ph.publicUrl;
      }
      if (url) avatarMap.set(ph.userId, url);
    }
  }

  const grouped = new Map<
    string,
    {
      userId: string;
      isOwn: boolean;
      displayName: string;
      avatarUrl: string | null;
      isVerified: boolean;
      facultyFlair: string | null;
      stories: Array<{
        id: string;
        mediaUrl: string;
        mediaType: "image" | "video";
        caption: string | null;
        locationName: string | null;
        viewsCount: number;
        createdAt: string;
      }>;
    }
  >();

  for (const r of rows) {
    let resolvedMediaUrl = r.mediaUrl;
    if (storageAdmin && r.mediaUrl && !r.mediaUrl.startsWith("http://") && !r.mediaUrl.startsWith("https://")) {
      const bucket = r.mediaUrl.startsWith("stories/") ? "story-media" : "profile-photos";
      const { data } = await storageAdmin.storage.from(bucket).createSignedUrl(r.mediaUrl, 300);
      if (data?.signedUrl) resolvedMediaUrl = data.signedUrl;
    }
    if (!grouped.has(r.userId)) {
      grouped.set(r.userId, {
        userId: r.userId,
        isOwn: r.userId === callerId,
        displayName: r.fullName?.trim().split(" ")[0] ?? "kinn Member",
        avatarUrl: avatarMap.get(r.userId) ?? resolvedMediaUrl,
        isVerified: r.selfieStatus === "verified",
        facultyFlair: r.facultyFlair ?? null,
        stories: [],
      });
    }
    const extension = r.mediaUrl.split("?")[0]?.split(".").pop()?.toLowerCase() ?? "";
    const mediaType = ["mp4", "mov", "webm"].includes(extension) ? "video" : "image";
    grouped.get(r.userId)!.stories.push({
      id: r.id,
      mediaUrl: resolvedMediaUrl,
      mediaType,
      caption: r.caption ?? null,
      locationName: r.locationName ?? null,
      viewsCount: viewCountMap.get(r.id) ?? 0,
      createdAt: r.createdAt.toISOString(),
    });
  }

  res.json(Array.from(grouped.values()));
});

// Private story uploads are validated before they are attached to a 24-hour story.
const STORY_BUCKET = "story-media";
const MAX_STORY_MEDIA_BYTES = 6 * 1024 * 1024;
const STORY_MEDIA_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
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

function isValidStoryMedia(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === "image/jpeg") return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimeType === "image/png") return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimeType === "image/webp") return buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
  if (mimeType === "video/webm") return buffer.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
  return (mimeType === "video/mp4" || mimeType === "video/quicktime") && buffer.length >= 12 && buffer.toString("ascii", 4, 8) === "ftyp";
}

router.post("/stories/upload-url", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType.toLowerCase() : "";
  const extension = STORY_MEDIA_EXTENSIONS[mimeType];
  if (!extension) {
    res.status(400).json({ error: "invalid_format", code: "UNSUPPORTED_STORY_MEDIA" });
    return;
  }
  const [profile] = await db.select({ accountStatus: profilesTable.accountStatus, profileActive: profilesTable.profileActive, profilePaused: profilesTable.profilePaused, dateOfBirth: profilesTable.dateOfBirth })
    .from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
  if (!profile || profile.accountStatus === "banned" || profile.accountStatus === "suspended" || profile.profileActive === false || profile.profilePaused === true || !isAdult(profile.dateOfBirth)) {
    res.status(403).json({ error: "forbidden", code: "USER_NOT_ACTIVE" });
    return;
  }
  const storage = getStorageAdmin();
  if (!storage) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }
  const path = `stories/${userId}/${randomUUID()}.${extension}`;
  const { data, error } = await storage.storage.from(STORY_BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    res.status(500).json({ error: "storage_error", message: error?.message });
    return;
  }
  res.json({ uploadUrl: data.signedUrl, token: data.token, path, mimeType, maxBytes: MAX_STORY_MEDIA_BYTES, expiresIn: 7200 });
});

// POST /stories — Post a 24h ephemeral story
router.post("/stories", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const { mediaUrl, caption, locationName } = req.body as {
    mediaUrl?: string;
    caption?: string;
    locationName?: string;
  };

  if (containsExternalLink(caption ?? "") || containsExternalLink(locationName ?? "")) {
    res.status(400).json({ error: "bad_request", code: "LINKS_NOT_ALLOWED" });
    return;
  }

  const [storyAuthor] = await db.select({
    accountStatus: profilesTable.accountStatus,
    profileActive: profilesTable.profileActive,
    profilePaused: profilesTable.profilePaused,
    dateOfBirth: profilesTable.dateOfBirth,
  }).from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
  if (!storyAuthor || storyAuthor.accountStatus === "banned" || storyAuthor.accountStatus === "suspended" ||
      storyAuthor.profileActive === false || storyAuthor.profilePaused === true || !isAdult(storyAuthor.dateOfBirth)) {
    res.status(403).json({ error: "forbidden", code: "USER_NOT_ACTIVE" });
    return;
  }

  let resolvedUrl = mediaUrl?.trim();
  if (resolvedUrl) {
    // A selected story must be an object uploaded to this member's own story folder.
    if (!resolvedUrl.startsWith(`stories/${userId}/`) || resolvedUrl.includes("..")) {
      res.status(400).json({ error: "invalid_path", code: "INVALID_STORY_MEDIA_PATH" });
      return;
    }
    const extension = resolvedUrl.split(".").pop()?.toLowerCase() ?? "";
    const mimeType = Object.entries(STORY_MEDIA_EXTENSIONS).find(([, ext]) => ext === extension)?.[0];
    const storage = getStorageAdmin();
    if (!mimeType || !storage) {
      res.status(400).json({ error: "invalid_format", code: "UNSUPPORTED_STORY_MEDIA" });
      return;
    }
    const { data: blob, error } = await storage.storage.from(STORY_BUCKET).download(resolvedUrl);
    if (error || !blob) {
      res.status(400).json({ error: "file_not_found", code: "STORY_MEDIA_NOT_FOUND" });
      return;
    }
    const buffer = Buffer.from(await blob.arrayBuffer());
    if (buffer.length <= 0 || buffer.length > MAX_STORY_MEDIA_BYTES || !isValidStoryMedia(buffer, mimeType)) {
      await storage.storage.from(STORY_BUCKET).remove([resolvedUrl]);
      res.status(400).json({ error: "invalid_media", code: buffer.length > MAX_STORY_MEDIA_BYTES ? "STORY_MEDIA_TOO_LARGE" : "INVALID_STORY_MEDIA" });
      return;
    }
  } else {
    const [ph] = await db
      .select({ publicUrl: profilePhotosTable.publicUrl, storagePath: profilePhotosTable.storagePath })
      .from(profilePhotosTable)
      .where(eq(profilePhotosTable.userId, userId))
      .orderBy(asc(profilePhotosTable.sortOrder))
      .limit(1);
    resolvedUrl = ph?.storagePath || ph?.publicUrl || "";
  }

  if (!resolvedUrl) {
    res.status(400).json({ error: "photo_required" });
    return;
  }

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const [created] = await db
    .insert(storiesTable)
    .values({
      userId,
      mediaUrl: resolvedUrl,
      caption: caption?.trim().slice(0, 140) || null,
      locationName: locationName?.trim().slice(0, 60) || "Across KINN",
      expiresAt,
    })
    .returning();

  res.status(201).json(created);
});

// POST /stories/:id/view — Record story view
router.post("/stories/:id/view", requireAuth, async (req, res) => {
  const viewerId = (req as AuthedRequest).userId;
  const storyId = String(req.params["id"] ?? "");
  try {
    await db.execute(
      sql`INSERT INTO story_views (story_id, viewer_id) VALUES (${storyId}::uuid, ${viewerId}::uuid) ON CONFLICT (story_id, viewer_id) DO NOTHING`,
    );
  } catch {}
  res.json({ recorded: true });
});

// GET /stories/:id/viewers — List viewers for story owner ("Who Viewed My Story")
router.get("/stories/:id/viewers", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const storyId = String(req.params["id"] ?? "");

  const [story] = await db
    .select({ userId: storiesTable.userId })
    .from(storiesTable)
    .where(eq(storiesTable.id, storyId))
    .limit(1);

  if (!story || story.userId !== userId) {
    res.json({ viewers: [] });
    return;
  }

  const rowsRes: any = await db.execute(
    sql`
      SELECT sv.viewer_id, sv.viewed_at, p.full_name, p.campus_name, p.selfie_status,
             (SELECT pp.storage_path FROM profile_photos pp WHERE pp.user_id = p.id ORDER BY pp.is_primary DESC, pp.sort_order ASC LIMIT 1) AS avatar_path
      FROM story_views sv
      INNER JOIN profiles p ON sv.viewer_id = p.id
      WHERE sv.story_id = ${storyId}::uuid AND sv.viewer_id <> ${userId}::uuid
      ORDER BY sv.viewed_at DESC
      LIMIT 50
    `,
  );

  const admin = getStorageAdmin();
  const viewers = await Promise.all((rowsRes?.rows ?? []).map(async (r: any) => {
    let avatarUrl: string | null = null;
    if (admin && r.avatar_path) {
      const { data } = await admin.storage.from("profile-photos").createSignedUrl(String(r.avatar_path), 300);
      avatarUrl = data?.signedUrl ?? null;
    }
    return {
      id: r.viewer_id,
      displayName: r.full_name ? String(r.full_name).trim().split(" ")[0] : "Member",
      avatarUrl,
      campus: r.campus_name ?? null,
      isVerified: r.selfie_status === "verified",
      viewedAt: r.viewed_at ? new Date(r.viewed_at).toISOString() : new Date().toISOString(),
    };
  }));

  res.json({ viewers });
});

// POST /stories/:id/highlight — Pin story into permanent Highlight Album
router.post("/stories/:id/highlight", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const storyId = String(req.params["id"] ?? "");
  const category = String((req.body as any)?.category || "Cafes").trim().slice(0, 40);

  await db.execute(
    sql`UPDATE stories SET is_highlight = TRUE, highlight_category = ${category} WHERE id = ${storyId}::uuid AND user_id = ${userId}::uuid`,
  );

  res.json({ highlighted: true, category });
});

// GET /stories/highlights — Get permanent Highlight Albums for user
router.get("/stories/highlights", requireAuth, async (req, res) => {
  const callerId = (req as AuthedRequest).userId;
  const targetUserId = typeof req.query.userId === "string" && req.query.userId ? req.query.userId : callerId;

  const rowsRes: any = await db.execute(
    sql`
      SELECT id, media_url, caption, location_name, highlight_category, created_at
      FROM stories
      WHERE user_id = ${targetUserId}::uuid AND is_highlight = TRUE
      ORDER BY created_at DESC
      LIMIT 30
    `,
  );

  const albumsMap = new Map<string, any[]>();
  const storageAdmin = getStorageAdmin();
  for (const r of rowsRes?.rows ?? []) {
    const cat = r.highlight_category || "Highlights";
    const list = albumsMap.get(cat) ?? [];
    let mediaUrl = String(r.media_url ?? "");
    if (storageAdmin && mediaUrl && !mediaUrl.startsWith("http://") && !mediaUrl.startsWith("https://")) {
      const bucket = mediaUrl.startsWith("stories/") ? STORY_BUCKET : "profile-photos";
      const { data } = await storageAdmin.storage.from(bucket).createSignedUrl(mediaUrl, 300);
      if (data?.signedUrl) mediaUrl = data.signedUrl;
    }
    const extension = String(r.media_url ?? "").split("?")[0]?.split(".").pop()?.toLowerCase() ?? "";
    list.push({
      id: r.id,
      mediaUrl,
      mediaType: ["mp4", "mov", "webm"].includes(extension) ? "video" : "image",
      caption: r.caption ?? null,
      locationName: r.location_name ?? null,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    });
    albumsMap.set(cat, list);
  }

  const albums = Array.from(albumsMap.entries()).map(([category, items]) => ({
    category,
    coverUrl: items[0]?.mediaUrl ?? null,
    items,
  }));

  res.json({ albums });
});

// POST /stories/:id/reply — Reply to a story for free
router.post("/stories/:id/reply", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const storyId = String(req.params["id"] ?? "");
  const { messageText, giftType } = req.body as {
    messageText?: string;
    giftType?: "rose" | "none";
  };

  if (containsExternalLink(messageText ?? "")) {
    res.status(400).json({ error: "bad_request", code: "LINKS_NOT_ALLOWED" });
    return;
  }

  const [story] = await db
    .select()
    .from(storiesTable)
    .where(eq(storiesTable.id, storyId))
    .limit(1);

  if (!story) {
    res.status(404).json({ error: "not_found" });
    return;
  }

  await db.insert(photoCommentsTable).values({
    senderId: userId,
    targetProfileId: story.userId,
    photoUrl: story.mediaUrl,
    commentText: (messageText?.trim() || "🔥").slice(0, 140),
    giftType: "comment",
    amountRwf: 0,
  } as any);

  res.json({ success: true, giftType: "none" });
});

export default router;
