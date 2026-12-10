import { Router } from "express";
import { randomUUID } from "crypto";
import { eq, and, or, ne, sql, notExists, exists, asc, desc, lt, count, inArray } from "drizzle-orm";
import {
  db,
  profilesTable,
  reportsTable,
  postsTable,
  postLikesTable,
  postCommentsTable,
  postHidesTable,
  postImpressionsTable,
  interestsTable,
} from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth.js";
import { getStorageAdmin } from "../lib/storage.js";
import { logger } from "../lib/logger.js";
import { containsContactInfo, containsExternalLink } from "../lib/contentPolicy.js";

const router = Router();

// Flag check
function isFeedEnabled(): boolean {
  return process.env.FEED_ENABLED !== "false";
}

// Active-account helper; identity review never controls feed access.
function isActiveMember(profile: {
  accountStatus?: string | null;
  profileActive?: boolean | null;
  profilePaused?: boolean | null;
}): boolean {
  if (profile.accountStatus === "banned" || profile.accountStatus === "suspended") return false;
  if (profile.profileActive === false || profile.profilePaused === true) return false;
  return true;
}

// Age calculator
function calculateAge(dateOfBirth: string | null): number | null {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  if (isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
  return age;
}

// =============================================================================
// POST MEDIA ENDPOINTS
// =============================================================================

// POST /posts/media/upload-url — issue a short-lived signed URL for one video.
router.post("/posts/media/video/upload-url", requireAuth, async (req, res) => {
  if (!isFeedEnabled()) {
    res.status(404).json({ error: "not_found", code: "FEATURE_DISABLED", message: "Posts feed is disabled" });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const [userProfile] = await db.select().from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
  if (!userProfile || !isActiveMember(userProfile)) {
    res.status(403).json({ error: "forbidden", code: "USER_NOT_ELIGIBLE", message: "Active account required" });
    return;
  }

  const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType.toLowerCase() : "";
  const extension = mimeType === "video/mp4" ? "mp4" : mimeType === "video/quicktime" ? "mov" : null;
  if (!extension) {
    res.status(400).json({ error: "invalid_format", code: "UNSUPPORTED_VIDEO_TYPE", message: "Choose an MP4 or MOV video." });
    return;
  }

  const path = `posts/${userId}/${randomUUID()}.${extension}`;
  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }

  const { data, error } = await admin.storage.from("post-videos").createSignedUploadUrl(path);
  if (error || !data) {
    res.status(500).json({ error: "storage_error", message: error?.message });
    return;
  }

  res.json({ uploadUrl: data.signedUrl, token: data.token, path, expiresIn: 120, maxBytes: 6 * 1024 * 1024, expiresIn: 7200 });
});

// POST /posts/media/video/confirm — verify that the uploaded object is a real MP4/MOV file.
router.post("/posts/media/video/confirm", requireAuth, async (req, res) => {
  if (!isFeedEnabled()) {
    res.status(404).json({ error: "not_found", code: "FEATURE_DISABLED", message: "Posts feed is disabled" });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const { path, mimeType } = req.body as { path?: string; mimeType?: string };
  const expectedExtension = mimeType === "video/mp4" ? ".mp4" : mimeType === "video/quicktime" ? ".mov" : null;
  if (!path || typeof path !== "string" || !path.startsWith(`posts/${userId}/`) ||
      !expectedExtension || !path.endsWith(expectedExtension)) {
    res.status(400).json({ error: "invalid_path", code: "INVALID_PATH", message: "Invalid video path or type" });
    return;
  }

  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }

  const { data: blob, error } = await admin.storage.from("post-videos").download(path);
  if (error || !blob) {
    res.status(400).json({ error: "file_not_found", code: "FILE_NOT_FOUND", message: "Uploaded video not found" });
    return;
  }

  const bytes = Buffer.from(await blob.arrayBuffer());
  const isIsoBmff = bytes.length >= 12 &&
    bytes.toString("ascii", 4, 8) === "ftyp";
  if (bytes.length < 12 || bytes.length > 6 * 1024 * 1024 || !isIsoBmff) {
    await admin.storage.from("post-videos").remove([path]);
    res.status(400).json({
      error: "invalid_format",
      code: bytes.length > 6 * 1024 * 1024 ? "FILE_TOO_LARGE" : "INVALID_VIDEO_FORMAT",
      message: "Choose a valid MP4 or MOV video no larger than 6 MB.",
    });
    return;
  }

  res.json({ path, confirmed: true, mimeType, fileSizeBytes: bytes.length });
});

// POST /posts/media/upload-url — existing JPEG photo upload.
router.post("/posts/media/upload-url", requireAuth, async (req, res) => {
  if (!isFeedEnabled()) {
    res.status(404).json({ error: "not_found", code: "FEATURE_DISABLED", message: "Posts feed is disabled" });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const [userProfile] = await db.select().from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);

  if (!userProfile || !isActiveMember(userProfile)) {
    res.status(403).json({ error: "forbidden", code: "USER_NOT_ELIGIBLE", message: "Active account required" });
    return;
  }

  const path = `posts/${userId}/${randomUUID()}.jpg`;
  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }

  const { data, error } = await admin.storage.from("post-photos").createSignedUploadUrl(path);
  if (error || !data) {
    res.status(500).json({ error: "storage_error", message: error?.message });
    return;
  }

  res.json({ uploadUrl: data.signedUrl, token: data.token, path, expiresIn: 120 });
});

// POST /posts/media/confirm — existing JPEG photo verification.
router.post("/posts/media/confirm", requireAuth, async (req, res) => {
  if (!isFeedEnabled()) {
    res.status(404).json({ error: "not_found", code: "FEATURE_DISABLED", message: "Posts feed is disabled" });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const { path } = req.body as { path?: string };
  if (!path || typeof path !== "string" || !path.startsWith(`posts/${userId}/`) || !path.endsWith(".jpg")) {
    res.status(400).json({ error: "invalid_path", code: "INVALID_PATH", message: "Invalid photo path" });
    return;
  }

  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }

  const { data: blob, error: downloadError } = await admin.storage.from("post-photos").download(path);
  if (downloadError || !blob) {
    res.status(400).json({ error: "file_not_found", code: "FILE_NOT_FOUND", message: "Uploaded file not found" });
    return;
  }

  const buffer = Buffer.from(await blob.arrayBuffer());
  if (buffer.length > 2 * 1024 * 1024) {
    await admin.storage.from("post-photos").remove([path]);
    res.status(400).json({ error: "file_too_large", code: "FILE_TOO_LARGE", message: "Photo exceeds 2 MB" });
    return;
  }
  if (buffer.length < 3 || buffer[0] !== 0xFF || buffer[1] !== 0xD8 || buffer[2] !== 0xFF) {
    await admin.storage.from("post-photos").remove([path]);
    res.status(400).json({ error: "invalid_format", code: "INVALID_IMAGE_FORMAT", message: "Only JPEG images are permitted" });
    return;
  }
  res.json({ path, confirmed: true });
});

// =============================================================================
// POSTS CRUD ENDPOINTS
// =============================================================================

router.get("/posts/:postId/comments", requireAuth, async (req, res) => {
  if (!isFeedEnabled()) {
    res.status(404).json({ error: "not_found", code: "FEATURE_DISABLED" });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const [viewer] = await db.select().from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
  if (!viewer || !isActiveMember(viewer)) {
    res.status(403).json({ error: "forbidden", code: "USER_NOT_ELIGIBLE" });
    return;
  }

  const postId = String(req.params.postId);
  const [post] = await db
    .select({ id: postsTable.id })
    .from(postsTable)
    .where(and(
      eq(postsTable.id, postId),
      eq(postsTable.hidden, false),
      inArray(postsTable.moderationStatus, ["pending", "approved"]),
      sql`${postsTable.expiresAt} > now()`,
    ))
    .limit(1);
  if (!post) {
    res.status(404).json({ error: "not_found", code: "POST_NOT_FOUND" });
    return;
  }

  const comments = await db
    .select({
      id: postCommentsTable.id,
      authorId: postCommentsTable.authorId,
      firstName: profilesTable.fullName,
      text: postCommentsTable.text,
      createdAt: postCommentsTable.createdAt,
    })
    .from(postCommentsTable)
    .innerJoin(profilesTable, eq(postCommentsTable.authorId, profilesTable.id))
    .where(eq(postCommentsTable.postId, postId))
    .orderBy(asc(postCommentsTable.createdAt))
    .limit(100);

  res.json(comments.map((comment) => ({
    ...comment,
    firstName: comment.firstName?.trim().split(" ")[0] ?? "Member",
  })));
});

router.post("/posts/:postId/comments", requireAuth, async (req, res) => {
  if (!isFeedEnabled()) {
    res.status(404).json({ error: "not_found", code: "FEATURE_DISABLED" });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const [profile] = await db.select().from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
  if (!profile || !isActiveMember(profile)) {
    res.status(403).json({ error: "forbidden", code: "USER_NOT_ELIGIBLE" });
    return;
  }

  const { text } = req.body as { text?: string };
  const trimmedText = typeof text === "string" ? text.trim() : "";
  if (containsExternalLink(trimmedText)) {
    res.status(400).json({ error: "bad_request", code: "LINKS_NOT_ALLOWED" });
    return;
  }
  if (!trimmedText || trimmedText.length > 300 || containsContactInfo(trimmedText)) {
    res.status(400).json({ error: "bad_request", code: "INVALID_COMMENT" });
    return;
  }

  const postId = String(req.params.postId);
  const [post] = await db
    .select({ id: postsTable.id })
    .from(postsTable)
    .where(and(
      eq(postsTable.id, postId),
      eq(postsTable.hidden, false),
      inArray(postsTable.moderationStatus, ["pending", "approved"]),
      sql`${postsTable.expiresAt} > now()`,
    ))
    .limit(1);
  if (!post) {
    res.status(404).json({ error: "not_found", code: "POST_NOT_FOUND" });
    return;
  }

  const [comment] = await db
    .insert(postCommentsTable)
    .values({ postId, authorId: userId, text: trimmedText })
    .returning();

  res.status(201).json({
    id: comment!.id,
    authorId: userId,
    firstName: profile.fullName?.trim().split(" ")[0] ?? "Member",
    text: comment!.text,
    createdAt: comment!.createdAt.toISOString(),
  });
});

router.get("/posts/notifications", requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const [likes, comments] = await Promise.all([
    db
      .select({
        postId: postsTable.id,
        actorId: postLikesTable.userId,
        actorName: profilesTable.fullName,
        createdAt: postLikesTable.createdAt,
      })
      .from(postLikesTable)
      .innerJoin(postsTable, eq(postLikesTable.postId, postsTable.id))
      .innerJoin(profilesTable, eq(postLikesTable.userId, profilesTable.id))
      .where(and(eq(postsTable.authorId, userId), ne(postLikesTable.userId, userId)))
      .orderBy(desc(postLikesTable.createdAt))
      .limit(50),
    db
      .select({
        id: postCommentsTable.id,
        postId: postCommentsTable.postId,
        actorId: postCommentsTable.authorId,
        actorName: profilesTable.fullName,
        createdAt: postCommentsTable.createdAt,
        text: postCommentsTable.text,
      })
      .from(postCommentsTable)
      .innerJoin(postsTable, eq(postCommentsTable.postId, postsTable.id))
      .innerJoin(profilesTable, eq(postCommentsTable.authorId, profilesTable.id))
      .where(and(eq(postsTable.authorId, userId), ne(postCommentsTable.authorId, userId)))
      .orderBy(desc(postCommentsTable.createdAt))
      .limit(50),
  ]);

  res.json(
    [
      ...likes.map((item) => ({ ...item, id: `${item.postId}:${item.actorId}`, type: "like" as const })),
      ...comments.map((item) => ({ ...item, type: "comment" as const })),
    ]
      .map((item) => ({
        ...item,
        actorName: item.actorName?.trim().split(" ")[0] ?? "Member",
      }))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 100),
  );
});

// POST /posts — Create a new post
router.post("/posts", requireAuth, async (req, res) => {
  if (!isFeedEnabled()) {
    res.status(404).json({ error: "not_found", code: "FEATURE_DISABLED", message: "Posts feed is disabled" });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const [userProfile] = await db.select().from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);

  if (!userProfile || !isActiveMember(userProfile)) {
    res.status(403).json({ error: "forbidden", code: "USER_NOT_ELIGIBLE", message: "Active account required" });
    return;
  }

  const { text, photoPaths, videoPath } = req.body as { text?: string; photoPaths?: string[]; videoPath?: string };

  if (!text || typeof text !== "string") {
    res.status(400).json({ error: "bad_request", code: "INVALID_TEXT", message: "Post text is required" });
    return;
  }

  const trimmedText = text.trim();
  if (trimmedText.length === 0 || trimmedText.length > 200) {
    res.status(400).json({ error: "bad_request", code: "POST_TOO_LONG", message: "Post must be 200 characters or fewer" });
    return;
  }
  if (containsExternalLink(trimmedText)) {
    res.status(400).json({ error: "bad_request", code: "LINKS_NOT_ALLOWED", message: "Links are not allowed in posts" });
    return;
  }
  if (containsContactInfo(trimmedText)) {
    res.status(400).json({ error: "bad_request", code: "POST_CONTACT_INFO", message: "Contact information is not allowed in posts" });
    return;
  }

  const safePhotoPaths: string[] = [];
  if (Array.isArray(photoPaths)) {
    if (photoPaths.length > 10) {
      res.status(400).json({ error: "bad_request", code: "TOO_MANY_PHOTOS", message: "Maximum 10 photos per post" });
      return;
    }
    for (const p of photoPaths) {
      if (typeof p === "string" && p.startsWith(`posts/${userId}/`) && p.endsWith(".jpg")) safePhotoPaths.push(p);
    }
  }

  const safeVideoPath = typeof videoPath === "string" &&
    videoPath.startsWith(`posts/${userId}/`) &&
    (videoPath.endsWith(".mp4") || videoPath.endsWith(".mov"))
      ? videoPath
      : null;

  if (videoPath && !safeVideoPath) {
    res.status(400).json({ error: "bad_request", code: "INVALID_POST_VIDEO", message: "Invalid video path" });
    return;
  }
  if (safeVideoPath && safePhotoPaths.length > 0) {
    res.status(400).json({ error: "bad_request", code: "MIXED_POST_MEDIA_NOT_ALLOWED", message: "Choose either up to 10 photos or one video per post." });
    return;
  }
  if (!safeVideoPath && safePhotoPaths.length === 0) {
    res.status(400).json({ error: "bad_request", code: "POST_MEDIA_REQUIRED", message: "Add at least one photo or one video." });
    return;
  }
  if (!Array.isArray(photoPaths ?? []) || safePhotoPaths.length !== (photoPaths ?? []).length ||
      new Set(safePhotoPaths).size !== safePhotoPaths.length) {
    res.status(400).json({ error: "bad_request", code: "INVALID_POST_PHOTOS", message: "One or more post photos are invalid" });
    return;
  }
  if (safeVideoPath && (photoPaths?.length ?? 0) > 0) {
    res.status(400).json({ error: "bad_request", code: "MIXED_POST_MEDIA_NOT_ALLOWED", message: "Choose either photos or a video." });
    return;
  }

  const admin = getStorageAdmin();
  if (!admin) {
    res.status(503).json({ error: "storage_not_configured", code: "STORAGE_NOT_CONFIGURED" });
    return;
  }

  if (safeVideoPath) {
    const { data: blob, error } = await admin.storage.from("post-videos").download(safeVideoPath);
    if (error || !blob) {
      res.status(400).json({ error: "invalid_media", code: "POST_VIDEO_NOT_FOUND", message: "The post video is missing. Please upload it again." });
      return;
    }
    const bytes = Buffer.from(await blob.arrayBuffer());
    if (bytes.length < 12 || bytes.length > 6 * 1024 * 1024 || bytes.toString("ascii", 4, 8) !== "ftyp") {
      res.status(400).json({ error: "invalid_media", code: "INVALID_POST_VIDEO", message: "Choose a valid MP4 or MOV video no larger than 6 MB." });
      return;
    }
  } else {
    for (const path of safePhotoPaths) {
      const { data: blob, error } = await admin.storage.from("post-photos").download(path);
      if (error || !blob) {
        res.status(400).json({ error: "invalid_media", code: "POST_PHOTO_NOT_FOUND", message: "A post photo is missing. Please upload it again." });
        return;
      }
      const bytes = Buffer.from(await blob.arrayBuffer());
      if (bytes.length < 3 || bytes.length > 2 * 1024 * 1024 ||
          bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
        res.status(400).json({ error: "invalid_media", code: "INVALID_POST_PHOTO", message: "A post photo is invalid. Please choose a JPEG photo under 2 MB." });
        return;
      }
    }
  }

  // 1. Max 1 post per day
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recentPosts = await db
    .select({ id: postsTable.id })
    .from(postsTable)
    .where(and(eq(postsTable.authorId, userId), sql`${postsTable.createdAt} >= ${oneDayAgo}`))
    .limit(1);

  if (recentPosts.length > 0) {
    res.status(400).json({ error: "limit_reached", code: "POST_DAILY_LIMIT", message: "Maximum 1 post per day" });
    return;
  }

  // 2. Max 3 live posts
  const activePosts = await db
    .select({ id: postsTable.id })
    .from(postsTable)
    .where(and(
      eq(postsTable.authorId, userId),
      inArray(postsTable.moderationStatus, ["pending", "approved"]),
      sql`${postsTable.expiresAt} > now()`,
    ));

  if (activePosts.length >= 3) {
    res.status(400).json({ error: "limit_reached", code: "MAX_ACTIVE_POSTS", message: "Maximum 3 live posts" });
    return;
  }

  // 3. Posts expire after 7 days
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const [newPost] = await db
    .insert(postsTable)
    .values({
      authorId: userId,
      text: trimmedText,
      photoPaths: safePhotoPaths,
      videoPath: safeVideoPath,
      expiresAt,
      hidden: false,
      moderationStatus: "pending",
      likeCount: 0,
      impressions: 0,
    })
    .returning();

  // Generate short-lived signed URLs for the newly published media.
  const photoUrls: string[] = [];
  if (newPost!.photoPaths?.length) {
    for (const p of newPost!.photoPaths) {
      const { data } = await admin.storage.from("post-photos").createSignedUrl(p, 300);
      if (data?.signedUrl) photoUrls.push(data.signedUrl);
    }
  }
  let videoUrl: string | null = null;
  if (newPost!.videoPath) {
    const { data } = await admin.storage.from("post-videos").createSignedUrl(newPost!.videoPath, 3600);
    videoUrl = data?.signedUrl ?? null;
  }

  const firstName = userProfile.fullName?.trim().split(" ")[0] ?? "Member";
  const age = calculateAge(userProfile.dateOfBirth);
  const location = userProfile.campusName || userProfile.city || null;
  const isVerified = userProfile.selfieStatus === "verified";

  res.status(201).json({
    id: newPost!.id,
    authorId: newPost!.authorId,
    firstName,
    age,
    location,
    isVerified,
    text: newPost!.text,
    photoUrls,
    videoUrl,
    mediaType: videoUrl ? "video" : "photos",
    createdAt: newPost!.createdAt.toISOString(),
    isLiked: false,
    isOwn: true,
    moderationStatus: "pending",
    likeCount: null, // author sees count only when > 0
  });
});

// GET /posts — Feed query
router.get("/posts", requireAuth, async (req, res) => {
  if (!isFeedEnabled()) {
    res.status(404).json({ error: "not_found", code: "FEATURE_DISABLED", message: "Posts feed is disabled" });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const [viewer] = await db.select().from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);

  if (!viewer || !isActiveMember(viewer)) {
    res.status(403).json({ error: "forbidden", code: "VIEWER_NOT_ELIGIBLE", message: "Active account required" });
    return;
  }

  const FEED_MAX_IMPRESSIONS = Number(process.env.FEED_MAX_IMPRESSIONS ?? 40);

  // 1. Viewer daily impression cap: max 30 distinct posts per day
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const todayImpressions = await db
    .select({ count: count() })
    .from(postImpressionsTable)
    .where(and(eq(postImpressionsTable.viewerId, userId), sql`${postImpressionsTable.createdAt} >= ${oneDayAgo}`));

  const totalImpressionsToday = todayImpressions[0]?.count ?? 0;
  if (totalImpressionsToday >= 30) {
    res.json({
      posts: [],
      nextCursor: null,
      totalImpressionsToday,
    });
    return;
  }

  const limitParam = Math.min(Math.max(Number(req.query["limit"] ?? 10), 1), 20);
  const remainingAllowance = 30 - totalImpressionsToday;
  const effectiveLimit = Math.min(limitParam, remainingAllowance);

  const cursor = req.query["cursor"] as string | undefined;
  const cursorDate = cursor ? new Date(cursor) : null;

  // Build visibility conditions:
  // - Post not hidden and not expired
  // - Author active
  // - Intent is informational and never filters feed visibility
  // - Matchable under hidden tier & crossing rules
  // - Neither blocked nor reported the other
  // - Author not hidden by viewer
  // - Exposure cap: impressions < FEED_MAX_IMPRESSIONS OR viewer has already viewed it
  const baseConditions = [
    eq(postsTable.hidden, false),
    inArray(postsTable.moderationStatus, ["pending", "approved"]),
    sql`${postsTable.expiresAt} > now()`,
    cursorDate && !isNaN(cursorDate.getTime()) ? lt(postsTable.createdAt, cursorDate) : undefined,

    // Author active

    // Incognito authors are visible only to viewers who have already liked them.
    or(
      eq(profilesTable.id, userId),
      eq(profilesTable.isIncognito, false),
      exists(db.select({ id: interestsTable.id }).from(interestsTable).where(
        and(eq(interestsTable.fromUser, userId), eq(interestsTable.toUser, profilesTable.id))
      ))
    ),

    eq(profilesTable.accountStatus, "active"),
    eq(profilesTable.profileActive, true),
    sql`(${profilesTable.profilePaused} IS FALSE OR ${profilesTable.profilePaused} IS NULL)`,
    

    // Intent never excludes a post from the feed
    

    // Neither has reported or blocked the other
    notExists(
      db
        .select()
        .from(reportsTable)
        .where(
          or(
            and(eq(reportsTable.reporterId, userId), eq(reportsTable.reportedId, postsTable.authorId)),
            and(eq(reportsTable.reporterId, postsTable.authorId), eq(reportsTable.reportedId, userId))
          )
        )
    ),

    // Author not hidden by viewer
    notExists(
      db
        .select()
        .from(postHidesTable)
        .where(and(eq(postHidesTable.userId, userId), eq(postHidesTable.authorId, postsTable.authorId)))
    ),

    // Exposure cap
    sql`(
      ${postsTable.impressions} < ${FEED_MAX_IMPRESSIONS}
      OR EXISTS (
        SELECT 1 FROM post_impressions
        WHERE post_id = ${postsTable.id} AND viewer_id = ${userId}
      )
    )`,
  ].filter(Boolean);

  const candidatePosts = await db
    .select({
      id: postsTable.id,
      authorId: postsTable.authorId,
      text: postsTable.text,
      photoPaths: postsTable.photoPaths,
      videoPath: postsTable.videoPath,
      createdAt: postsTable.createdAt,
      likeCount: postsTable.likeCount,
      impressions: postsTable.impressions,
      authorFullName: profilesTable.fullName,
      authorDateOfBirth: profilesTable.dateOfBirth,
      authorCampusName: profilesTable.campusName,
      authorCity: profilesTable.city,
      authorSelfieStatus: profilesTable.selfieStatus,
    })
    .from(postsTable)
    .innerJoin(profilesTable, eq(postsTable.authorId, profilesTable.id))
    .where(and(...baseConditions))
    .orderBy(desc(postsTable.createdAt)) // ORDERING: Newest first. Never by likes!
    .limit(effectiveLimit);

  if (candidatePosts.length === 0) {
    res.json({
      posts: [],
      nextCursor: null,
      totalImpressionsToday,
    });
    return;
  }

  const postIds = candidatePosts.map((p) => p.id);

  // Fetch likes from viewer
  const viewerLikes = await db
    .select({ postId: postLikesTable.postId })
    .from(postLikesTable)
    .where(and(eq(postLikesTable.userId, userId), inArray(postLikesTable.postId, postIds)));
  const likedPostIds = new Set(viewerLikes.map((l) => l.postId));

  // Check existing impressions to track new ones
  const existingImpressions = await db
    .select({ postId: postImpressionsTable.postId })
    .from(postImpressionsTable)
    .where(and(eq(postImpressionsTable.viewerId, userId), inArray(postImpressionsTable.postId, postIds)));
  const recordedImpressionPostIds = new Set(existingImpressions.map((i) => i.postId));

  // Track impressions for unrecorded posts
  const newImpressionPostIds = postIds.filter((id) => !recordedImpressionPostIds.has(id));
  if (newImpressionPostIds.length > 0) {
    try {
      await db
        .insert(postImpressionsTable)
        .values(newImpressionPostIds.map((pId) => ({ postId: pId, viewerId: userId })))
        .onConflictDoNothing();

      await db
        .update(postsTable)
        .set({ impressions: sql`${postsTable.impressions} + 1` })
        .where(inArray(postsTable.id, newImpressionPostIds));
    } catch (err: any) {
      logger.warn({ err: err?.message }, "Failed to record post impressions");
    }
  }

  // Generate short-lived signed URLs for private post photos and videos.
  const admin = getStorageAdmin();
  const signedPhotoUrlMap = new Map<string, string>();
  const signedVideoUrlMap = new Map<string, string>();
  const allPhotoPaths = candidatePosts.flatMap((p) => (p.photoPaths as string[]) ?? []);
  if (admin) {
    await Promise.all([
      ...allPhotoPaths.map(async (path) => {
        try {
          const { data } = await admin.storage.from("post-photos").createSignedUrl(path, 300);
          if (data?.signedUrl) signedPhotoUrlMap.set(path, data.signedUrl);
        } catch {
          // An unavailable photo is omitted rather than exposing a storage path.
        }
      }),
      ...candidatePosts.filter((p) => p.videoPath).map(async (post) => {
        try {
          const { data } = await admin.storage.from("post-videos").createSignedUrl(post.videoPath!, 3600);
          if (data?.signedUrl) signedVideoUrlMap.set(post.id, data.signedUrl);
        } catch {
          // An unavailable video is omitted rather than exposing a storage path.
        }
      }),
    ]);
  }

  const formattedPosts = candidatePosts.map((p) => {
    const isOwn = p.authorId === userId;
    const firstName = p.authorFullName?.trim().split(" ")[0] ?? "Member";
    const age = calculateAge(p.authorDateOfBirth);
    const location = p.authorCampusName || p.authorCity || null;
    const isVerified = p.authorSelfieStatus === "verified";
    const photoUrls = ((p.photoPaths as string[]) ?? [])
      .map((path) => signedPhotoUrlMap.get(path))
      .filter((u): u is string => Boolean(u));

    return {
      id: p.id,
      authorId: p.authorId,
      firstName,
      age,
      location,
      isVerified,
      text: p.text,
      photoUrls,
      videoUrl: signedVideoUrlMap.get(p.id) ?? null,
      mediaType: signedVideoUrlMap.has(p.id) ? "video" : "photos",
      createdAt: p.createdAt.toISOString(),
      isLiked: likedPostIds.has(p.id),
      isOwn,
      // Private likes: author sees count ONLY when > 0; viewers NEVER see any count
      likeCount: isOwn && p.likeCount > 0 ? p.likeCount : null,
    };
  });

  const nextCursor =
    candidatePosts.length === effectiveLimit
      ? candidatePosts[candidatePosts.length - 1].createdAt.toISOString()
      : null;

  res.json({
    posts: formattedPosts,
    nextCursor,
    totalImpressionsToday: totalImpressionsToday + newImpressionPostIds.length,
  });
});

// DELETE /posts/:postId — Delete own post
router.delete("/posts/:postId", requireAuth, async (req, res) => {
  if (!isFeedEnabled()) {
    res.status(404).json({ error: "not_found", code: "FEATURE_DISABLED", message: "Posts feed is disabled" });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const postId = String(req.params.postId);

  const [post] = await db
    .select()
    .from(postsTable)
    .where(and(eq(postsTable.id, postId), eq(postsTable.authorId, userId)))
    .limit(1);

  if (!post) {
    res.status(404).json({ error: "not_found", code: "POST_NOT_FOUND", message: "Post not found or unauthorized" });
    return;
  }

  // Remove all media objects from their private storage buckets.
  const admin = getStorageAdmin();
  if (admin) {
    try {
      if (post.photoPaths?.length) await admin.storage.from("post-photos").remove(post.photoPaths as string[]);
      if (post.videoPath) await admin.storage.from("post-videos").remove([post.videoPath]);
    } catch (err: any) {
      logger.warn({ err: err?.message, postId }, "Failed to delete post media from storage");
    }
  }

  await db.delete(postsTable).where(eq(postsTable.id, postId));

  res.json({ success: true });
});

// POST /posts/:postId/like — Toggle private like
router.post("/posts/:postId/like", requireAuth, async (req, res) => {
  if (!isFeedEnabled()) {
    res.status(404).json({ error: "not_found", code: "FEATURE_DISABLED", message: "Posts feed is disabled" });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const postId = String(req.params.postId);

  const [viewer] = await db.select().from(profilesTable).where(eq(profilesTable.id, userId)).limit(1);
  if (!viewer || !isActiveMember(viewer)) {
    res.status(403).json({ error: "forbidden", code: "VIEWER_NOT_ELIGIBLE", message: "Active account required" });
    return;
  }

  const [post] = await db.select().from(postsTable).where(eq(postsTable.id, postId)).limit(1);
  if (!post) {
    res.status(404).json({ error: "not_found", code: "POST_NOT_FOUND", message: "Post not found" });
    return;
  }

  // Check if viewer already liked
  const [existingLike] = await db
    .select()
    .from(postLikesTable)
    .where(and(eq(postLikesTable.postId, postId), eq(postLikesTable.userId, userId)))
    .limit(1);

  if (existingLike) {
    // Toggle OFF: Remove like
    await db
      .delete(postLikesTable)
      .where(and(eq(postLikesTable.postId, postId), eq(postLikesTable.userId, userId)));

    // Decrement like count
    if (post.likeCount > 0) {
      await db
        .update(postsTable)
        .set({ likeCount: sql`GREATEST(0, ${postsTable.likeCount} - 1)` })
        .where(eq(postsTable.id, postId));
    }

    res.json({ liked: false });
    return;
  }

  // Rate limit: 50 likes per day
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const dailyLikes = await db
    .select({ count: count() })
    .from(postLikesTable)
    .where(and(eq(postLikesTable.userId, userId), sql`${postLikesTable.createdAt} >= ${oneDayAgo}`));

  if ((dailyLikes[0]?.count ?? 0) >= 50) {
    res.status(429).json({ error: "rate_limited", code: "LIKE_RATE_LIMIT", message: "Daily like limit reached" });
    return;
  }

  // Insert like
  await db.insert(postLikesTable).values({ postId, userId });

  // Eligibility to increment counter:
  // 1. Account older than 7 days
  const viewerAgeMs = Date.now() - new Date(viewer.createdAt ?? 0).getTime();
  const isOlderThan7Days = viewerAgeMs >= 7 * 24 * 60 * 60 * 1000;

  // 2. Ignore likes from the author's invite chain (inviter, invitees, siblings invited by the same person)
  const [author] = await db.select().from(profilesTable).where(eq(profilesTable.id, post.authorId)).limit(1);

  let inInviteChain = false;
  if (author) {
    const isInviter = viewer.id === author.invitedByProfile;
    const isInvitee = author.id === viewer.invitedByProfile;
    const isSibling =
      Boolean(author.invitedByProfile && viewer.invitedByProfile) &&
      author.invitedByProfile === viewer.invitedByProfile;
    inInviteChain = isInviter || isInvitee || isSibling;
  }

  if (isOlderThan7Days && !inInviteChain) {
    await db
      .update(postsTable)
      .set({ likeCount: sql`${postsTable.likeCount} + 1` })
      .where(eq(postsTable.id, postId));
  }

  res.json({ liked: true });
});

// POST /posts/:postId/hide-author — Hide all posts from this author
router.post("/posts/:postId/hide-author", requireAuth, async (req, res) => {
  if (!isFeedEnabled()) {
    res.status(404).json({ error: "not_found", code: "FEATURE_DISABLED", message: "Posts feed is disabled" });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const postId = String(req.params.postId);

  const [post] = await db.select().from(postsTable).where(eq(postsTable.id, postId)).limit(1);
  if (!post) {
    res.status(404).json({ error: "not_found", code: "POST_NOT_FOUND", message: "Post not found" });
    return;
  }

  await db
    .insert(postHidesTable)
    .values({ userId, authorId: post.authorId })
    .onConflictDoNothing();

  res.json({ hidden: true });
});

// POST /posts/:postId/report — Report post and preserve evidence
router.post("/posts/:postId/report", requireAuth, async (req, res) => {
  if (!isFeedEnabled()) {
    res.status(404).json({ error: "not_found", code: "FEATURE_DISABLED", message: "Posts feed is disabled" });
    return;
  }

  const userId = (req as AuthedRequest).userId;
  const postId = String(req.params.postId);
  const { reason, details } = req.body as { reason?: string; details?: string };
  const validReasons = ["exploitation", "wrong_intent", "harassment", "fake_profile", "underage", "other"];

  if (typeof reason !== "string" || !validReasons.includes(reason)) {
    res.status(400).json({ error: "bad_request", code: "REPORT_REASON_REQUIRED" });
    return;
  }

  const [post] = await db.select().from(postsTable).where(eq(postsTable.id, postId)).limit(1);
  if (!post) {
    res.status(404).json({ error: "not_found", code: "POST_NOT_FOUND", message: "Post not found" });
    return;
  }

  // Evidence preservation in private 'report-evidence' storage bucket
  const admin = getStorageAdmin();
  if (admin) {
    try {
      const evidenceData = {
        postId: post.id,
        authorId: post.authorId,
        text: post.text,
        photoPaths: post.photoPaths,
        reporterId: userId,
        reason,
        details: details ?? null,
        reportedAt: new Date().toISOString(),
      };

      const evidenceJsonPath = `evidence/${postId}/${randomUUID()}.json`;
      await admin.storage
        .from("report-evidence")
        .upload(evidenceJsonPath, Buffer.from(JSON.stringify(evidenceData, null, 2)), {
          contentType: "application/json",
          upsert: true,
        });

      // Copy photos to evidence bucket so they survive post deletion
      if (post.photoPaths && post.photoPaths.length > 0) {
        for (const p of post.photoPaths as string[]) {
          const { data: blob } = await admin.storage.from("post-photos").download(p);
          if (blob) {
            const buf = Buffer.from(await blob.arrayBuffer());
            const fileName = p.split("/").pop();
            await admin.storage
              .from("report-evidence")
              .upload(`evidence/${postId}/${fileName}`, buf, {
                contentType: "image/jpeg",
                upsert: true,
              });
          }
        }
      }
    } catch (err: any) {
      logger.warn({ err: err?.message, postId }, "Evidence backup to report-evidence bucket failed");
    }
  }

  // Insert report row
  await db.insert(reportsTable).values({
    reporterId: userId,
    reportedId: post.authorId,
    postId: post.id,
    reason,
    details: details ?? "Post reported by member",
    status: "pending",
  });

  res.json({ reported: true });
});

export default router;
