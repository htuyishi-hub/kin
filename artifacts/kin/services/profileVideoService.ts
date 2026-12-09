import * as FileSystem from "expo-file-system/legacy";
import type { ImagePickerAsset } from "expo-image-picker";
import { getSupabaseClient } from "../lib/supabase";

export type ProfileVideo = {
  id: string;
  url: string | null;
  caption: string | null;
  mimeType: string;
  fileSizeBytes: number;
  sortOrder: number;
  createdAt: string;
};

const MAX_VIDEO_BYTES = 6 * 1024 * 1024;

export async function uploadProfileVideo(
  asset: ImagePickerAsset,
  token: string,
  apiBaseUrl: string,
  caption: string,
): Promise<ProfileVideo> {
  const mimeType = (asset.mimeType || "video/mp4").toLowerCase();
  if (!["video/mp4", "video/quicktime", "video/webm"].includes(mimeType)) {
    throw new Error("Choose an MP4, MOV or WebM video.");
  }
  if (asset.fileSize && asset.fileSize > MAX_VIDEO_BYTES) {
    throw new Error("Video exceeds the 6 MB limit.");
  }

  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const storageClient = getSupabaseClient();
  const uploadUrlResponse = await fetch(`${apiBaseUrl}/api/media/video/upload-url`, {
    method: "POST",
    headers,
    body: JSON.stringify({ mimeType }),
  });
  const uploadInfo = await uploadUrlResponse.json().catch(() => ({}));
  if (!uploadUrlResponse.ok) throw new Error(uploadInfo.message || "Could not prepare video upload.");

  const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: "base64" });
  const binary = Uint8Array.from(atob(base64).split("").map((character) => character.charCodeAt(0)));
  const { error: uploadError } = await storageClient.storage
    .from("profile-videos")
    .uploadToSignedUrl(uploadInfo.path, uploadInfo.token, binary, { contentType: mimeType });
  if (uploadError) throw new Error(uploadError.message || "Video upload failed. Please try again.");

  const confirmResponse = await fetch(`${apiBaseUrl}/api/media/video/confirm`, {
    method: "POST",
    headers,
    body: JSON.stringify({ path: uploadInfo.path, mimeType, caption: caption.trim() }),
  });
  const confirmed = await confirmResponse.json().catch(() => ({}));
  if (!confirmResponse.ok) throw new Error(confirmed.message || "Video could not be finalized.");
  return confirmed as ProfileVideo;
}
