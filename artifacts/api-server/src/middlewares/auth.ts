import { Request, Response, NextFunction } from "express";
import { eq } from "drizzle-orm";
import { db, profilePhotosTable } from "@workspace/db";
import { verifyTokenAsync } from "../lib/jwt.js";\nimport { touchUserActivity } from "../lib/activity.js";

export interface AuthedRequest extends Request {
  userId: string;
  userEmail?: string | null;
  userPhone?: string | null;
  userName?: string | null;
}

const REQUIRED_PROFILE_PHOTOS = 2;

function isPhotoSetupRequest(req: Request): boolean {
  const path = req.originalUrl.split("?")[0].replace(/^\/api(?=\/)/, "");
  if (path === "/me" || path.startsWith("/me/")) return true;
  if (req.method === "GET" && path === "/media/photo") return true;
  return req.method === "POST" && (
    path === "/media/photo/upload-url" ||
    path === "/media/photo/confirm"
  );
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const auth = req.headers.authorization;

  // Temp debug logs to diagnose missing/invalid auth in browser builds.
  // Safe: does not log the full JWT.
  try {
    (req as any).log?.info?.(
      {
        hasAuthHeader: Boolean(auth),
        authScheme: typeof auth === "string" ? auth.slice(0, 7) : null,
      },
      "requireAuth: auth header check",
    );
  } catch {
    // ignore logging failures
  }

  if (!auth?.startsWith("Bearer ")) {
    res.status(401).json({ error: "unauthorized", message: "Missing bearer token" });
    return;
  }

  let verified: Awaited<ReturnType<typeof verifyTokenAsync>>;
  try {
    verified = await verifyTokenAsync(auth.slice(7));
  } catch (err) {
    try {
      (req as any).log?.warn?.(
        { reason: err instanceof Error ? err.message : String(err) },
        "requireAuth: token verification failed",
      );
    } catch {
      // ignore logging failures
    }
    res.status(401).json({ error: "unauthorized", message: "Invalid or expired token" });
    return;
  }

  (req as AuthedRequest).userId = verified.userId;
  (req as AuthedRequest).userEmail = verified.email;
  (req as AuthedRequest).userPhone = verified.phone;
  (req as AuthedRequest).userName = verified.fullName;\n  void touchUserActivity(verified.userId);

  try {
    (req as any).log?.info?.({ userId: verified.userId }, "requireAuth: verified token");
  } catch {
    // ignore logging failures
  }

  // Allow only explicitly allowlisted administrators to reach admin endpoints
  // without completing member photo onboarding. This does not bypass the
  // two-photo requirement for ordinary member endpoints.
  const path = req.originalUrl.split("?")[0].replace(/^\/api(?=\/)/, "");
  const adminIds = new Set(
    (process.env.ADMIN_USER_IDS ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
  const isAllowlistedAdminRoute =
    (path === "/admin" || path.startsWith("/admin/")) &&
    adminIds.has(verified.userId);

  // Members must save two profile photos before using KINN's protected features.
  // Keep the profile and photo setup endpoints available so an incomplete member
  // can finish onboarding and repair their photos without being locked out.
  if (!isPhotoSetupRequest(req) && !isAllowlistedAdminRoute) {
    try {
      const photos = await db.select({ id: profilePhotosTable.id })
        .from(profilePhotosTable)
        .where(eq(profilePhotosTable.userId, verified.userId))
        .limit(REQUIRED_PROFILE_PHOTOS);

      if (photos.length < REQUIRED_PROFILE_PHOTOS) {
        res.status(403).json({
          error: "profile_photos_required",
          code: "PROFILE_PHOTOS_REQUIRED",
          required: REQUIRED_PROFILE_PHOTOS,
          uploaded: photos.length,
          message: "Upload two profile photos to continue using KINN.",
        });
        return;
      }
    } catch (err) {
      try {
        (req as any).log?.error?.(
          { reason: err instanceof Error ? err.message : String(err) },
          "requireAuth: profile photo requirement check failed",
        );
      } catch {
        // ignore logging failures
      }
      res.status(503).json({
        error: "profile_photo_check_unavailable",
        code: "PROFILE_PHOTO_CHECK_UNAVAILABLE",
        message: "We could not verify your profile photos. Please try again.",
      });
      return;
    }
  }

  next();
}
