import * as FileSystem from "expo-file-system/legacy";
import type { ImagePickerAsset } from "expo-image-picker";
import { Platform } from "react-native";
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

const MAX_VIDEO_BYTES = 25 * 1024 * 1024;

async function getSelectedVideoSize(asset: ImagePickerAsset): Promise<number | null> {
  if (typeof asset.fileSize === "number" && Number.isFinite(asset.fileSize)) return asset.fileSize;
  if (Platform.OS === "web" && asset.file) return asset.file.size;
  if (Platform.OS !== "web") {
    try {
      const info = await FileSystem.getInfoAsync(asset.uri);
      if (info.exists && typeof info.size === "number") return info.size;
    } catch {
      // The server still enforces the limit after upload.
    }
  }
  return null;
}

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

  if (typeof asset.duration === "number" && Number.isFinite(asset.duration) && asset.duration > 30_000) {
    throw new Error("Choose a video that is 30 seconds or shorter.");
  }

  const selectedSize = await getSelectedVideoSize(asset);
  if (selectedSize !== null && (selectedSize <= 0 || selectedSize > MAX_VIDEO_BYTES)) {
    throw new Error("Choose a video that is 25 MB or smaller.");
  }

  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const uploadUrlResponse = await fetch(`${apiBaseUrl}/api/media/video/upload-url`, {
    method: "POST",
    headers,
    body: JSON.stringify({ mimeType }),
  });
  const uploadInfo = await uploadUrlResponse.json().catch(() => ({}));
  if (!uploadUrlResponse.ok || !uploadInfo.uploadUrl || !uploadInfo.path) {
    throw new Error(uploadInfo.message || "Could not prepare video upload.");
  }

  // Upload through the Supabase SDK with the signed token. This is the
  // supported signed-upload flow and behaves consistently on native and web.
  const storageClient = getSupabaseClient();
  if (!storageClient) throw new Error("Media storage is not configured.");

  let uploadBody: Blob | Uint8Array;
  if (Platform.OS === "web") {
    const file = asset.file ?? await fetch(asset.uri).then((response) => {
      if (!response.ok) throw new Error("Could not read the selected video.");
      return response.blob();
    });
    if (!file || file.size <= 0 || file.size > MAX_VIDEO_BYTES) {
      throw new Error("Choose a video that is 25 MB or smaller.");
    }
    uploadBody = file;
  } else {
    const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: "base64" });
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let index = 0; index < binaryString.length; index++) bytes[index] = binaryString.charCodeAt(index);
    if (bytes.length <= 0 || bytes.length > MAX_VIDEO_BYTES) {
      throw new Error("Choose a video that is 25 MB or smaller.");
    }
    uploadBody = bytes;
  }

  const { error: uploadError } = await storageClient.storage
    .from("profile-videos")
    .uploadToSignedUrl(uploadInfo.path, uploadInfo.token, uploadBody, { contentType: mimeType });
  if (uploadError) throw new Error(uploadError.message || "Video upload failed. Please try again.");

  const confirmResponse = await fetch(`${apiBaseUrl}/api/media/video/confirm`, {
    method: "POST",
    headers,
    body: JSON.stringify({ path: uploadInfo.path, mimeType, caption: caption.trim() }),
  });
  const confirmed = await confirmResponse.json().catch(() => ({}));
  if (!confirmResponse.ok || !confirmed.id) {
    throw new Error(confirmed.message || "Video could not be finalized.");
  }
  return confirmed as ProfileVideo;
}
