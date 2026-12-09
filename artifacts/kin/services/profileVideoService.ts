import * as FileSystem from "expo-file-system/legacy";
import type { ImagePickerAsset } from "expo-image-picker";
import { Platform } from "react-native";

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
    throw new Error("Choose a video that is 6 MB or smaller.");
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

  // Send the original file directly to the signed Storage URL. Native uploads use
  // the file URI so large videos are not expanded into base64 in JavaScript memory.
  if (Platform.OS === "web") {
    const file = asset.file ?? await fetch(asset.uri).then((response) => {
      if (!response.ok) throw new Error("Could not read the selected video.");
      return response.blob();
    });
    if (!file || file.size <= 0 || file.size > MAX_VIDEO_BYTES) {
      throw new Error("Choose a video smaller than 6 MB.");
    }
    const storageResponse = await fetch(uploadInfo.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": mimeType },
      body: file,
    });
    if (!storageResponse.ok) {
      const message = await storageResponse.text().catch(() => "");
      throw new Error(message || "Video upload failed. Please try again.");
    }
  } else {
    const storageResponse = await FileSystem.uploadAsync(uploadInfo.uploadUrl, asset.uri, {
      httpMethod: "PUT",
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: { "Content-Type": mimeType },
    });
    if (storageResponse.status < 200 || storageResponse.status >= 300) {
      throw new Error(storageResponse.body || "Video upload failed. Please try again.");
    }
  }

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
