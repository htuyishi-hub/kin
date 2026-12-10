import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { getSupabaseClient } from '../lib/supabase';

const API_URL =
  process.env.EXPO_PUBLIC_API_URL ??
  process.env.VITE_API_URL ??
  (process.env.EXPO_PUBLIC_DOMAIN
    ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
    : 'https://kin-x81d.onrender.com');
export type PhotoUploadResult =
  | { success: true; photoId?: string; signedUrl: string; publicUrl: string; storagePath: string }
  | { success: false; error: string; code: 'permission_denied' | 'cancelled' | 'compression_failed' | 'upload_failed' | 'db_failed' | 'not_configured' };

interface CachedUrl {
  url: string;
  expiresAt: number;
}

const photoSignedUrlCache = new Map<string, CachedUrl>();

export async function getPhotoSignedUrl(photoId: string, forceRefresh = false): Promise<string | null> {
  if (!photoId) return null;
  const isExpiredUrlRefresh = forceRefresh && (photoId.startsWith('http://') || photoId.startsWith('https://'));
  if ((photoId.startsWith('http://') || photoId.startsWith('https://')) && !forceRefresh) {
    return photoId;
  }
  const lookupId = isExpiredUrlRefresh ? 'primary' : photoId;

  const cached = photoSignedUrlCache.get(lookupId);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.url;
  }

  try {
    const client = getSupabaseClient();
    const { data: sessionData } = await client.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) return null;

    const res = await fetch(lookupId === 'primary' ? `${API_URL}/api/media/photo` : `${API_URL}/api/media/photo/${encodeURIComponent(lookupId)}/url`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!res.ok) {
      photoSignedUrlCache.delete(lookupId);
      return null;
    }

    const data = await res.json();
    const resolvedUrl = lookupId === 'primary'
      ? (Array.isArray(data?.photos) ? data.photos.find((photo: any) => photo.isPrimary)?.url : null)
      : data?.url;
    if (resolvedUrl) {
      photoSignedUrlCache.set(lookupId, {
        url: resolvedUrl,
        expiresAt: Date.now() + Math.max(30, (data.expiresIn || 300) - 30) * 1000,
      });
      return resolvedUrl;
    }
  } catch (err) {
    console.warn('[getPhotoSignedUrl] Failed to fetch signed URL:', err);
  }
  return null;
}

export async function requestMediaPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
  return status === 'granted';
}

export async function pickImages(maxSelection: number): Promise<string[]> {
  const hasPermission = await requestMediaPermission();
  if (!hasPermission) throw new Error('Camera roll access denied.');
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: Math.max(1, Math.min(6, maxSelection)),
    allowsEditing: false,
    quality: 1,
    exif: false,
  });
  if (result.canceled || !result.assets?.length) return [];
  return result.assets.slice(0, maxSelection).map(asset => asset.uri).filter(Boolean);
}

export async function pickImage(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
    exif: false,
  });
  if (result.canceled || !result.assets?.[0]?.uri) return null;
  return result.assets[0].uri;
}

function decodeBase64ToArrayBuffer(base64: string): ArrayBuffer {
  // Avoid relying on atob, which is not consistently available in all
  // React Native/Hermes runtimes used by older installed Android builds.
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = base64.replace(/[^A-Za-z0-9+/]/g, "").replace(/=+$/, "");
  const output = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let accumulator = 0;
  let bits = 0;
  let offset = 0;

  for (let index = 0; index < clean.length; index++) {
    const value = alphabet.indexOf(clean[index]);
    if (value < 0) continue;
    accumulator = (accumulator << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output[offset++] = (accumulator >> bits) & 0xff;
      accumulator &= (1 << bits) - 1;
    }
  }

  return output.slice(0, offset).buffer;
}

export async function compressImage(localUri: string): Promise<string> {
  const compressed = await ImageManipulator.manipulateAsync(
    localUri,
    [{ resize: { width: 800, height: 800 } }],
    {
      compress: 0.72,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: false,
    }
  );
  return compressed.uri;
}

export async function uploadToStorage(
  userId: string,
  compressedUri: string,
  isPrimary: boolean,
  slotIndex: number = 0
): Promise<{ signedUrl: string; publicUrl: string; storagePath: string; photoId?: string }> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase not configured');

  const { data: sessionData } = await client.auth.getSession();
  const token = sessionData?.session?.access_token;
  if (!token) throw new Error('Not authenticated');

  // 1. Request short-lived signed upload URL from server
  const uploadUrlRes = await fetch(`${API_URL}/api/media/photo/upload-url`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ slotIndex }),
  });

  if (!uploadUrlRes.ok) {
    const err = await uploadUrlRes.json().catch(() => ({}));
    throw new Error(`Upload request failed: ${err.message || uploadUrlRes.statusText}`);
  }

  const { path, token: uploadToken, slotIndex: returnedSlot } = await uploadUrlRes.json();
  if (!path || !uploadToken || typeof path !== "string" || typeof uploadToken !== "string") {
    throw new Error("The server did not return a valid signed upload token.");
  }

  // 2. Read compressed file binary
  let binary: Uint8Array;
  if (Platform.OS === 'web') {
    const fileResponse = await fetch(compressedUri);
    if (!fileResponse.ok) throw new Error('Could not read the selected image.');
    binary = new Uint8Array(await fileResponse.arrayBuffer());
  } else {
    const fileBase64 = await FileSystem.readAsStringAsync(compressedUri, {
      encoding: 'base64',
    });
    binary = new Uint8Array(decodeBase64ToArrayBuffer(fileBase64));
  }
  if (binary.length === 0 || binary.length > 2 * 1024 * 1024) {
    throw new Error('Photo must be smaller than 2 MB after compression.');
  }

  // 3. Upload binary directly to signed upload URL
  // React Native's fetch implementation is more reliable with an ArrayBuffer
  // than a Uint8Array view when Supabase Storage sends the signed upload request.
  const fileBody = binary.buffer.slice(
    binary.byteOffset,
    binary.byteOffset + binary.byteLength,
  ) as ArrayBuffer;
  const { error: uploadError } = await client.storage
    .from('profile-photos')
    .uploadToSignedUrl(path, uploadToken, fileBody, { contentType: 'image/jpeg' });

  if (uploadError) {
    console.warn('[photo-upload] signed storage upload failed:', uploadError.message);
    throw new Error(`Storage upload failed: ${uploadError.message}`);
  }

  // 4. Confirm upload with server (checks ownership, 2 MB size limit and JPEG signature)
  const confirmRes = await fetch(`${API_URL}/api/media/photo/confirm`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ path, slotIndex: returnedSlot }),
  });

  if (!confirmRes.ok) {
    const err = await confirmRes.json().catch(() => ({}));
    throw new Error(`Confirmation failed: ${err.message || confirmRes.statusText}`);
  }

  const confirmed = await confirmRes.json();

  // 5. Fetch a usable signed display URL. Do not report success if the
  // photo cannot be rendered immediately; the caller must not fill a blank slot.
  const signedUrl = await getPhotoSignedUrl(confirmed.id, true);
  if (!signedUrl) {
    throw new Error('Photo was saved, but its display URL could not be loaded. Refresh your profile before retrying.');
  }

  return {
    photoId: confirmed.id,
    signedUrl,
    publicUrl: signedUrl,
    storagePath: path,
  };
}

export async function handlePhotoUploadFromUri(
  userId: string,
  localUri: string,
  slotIndex: number
): Promise<PhotoUploadResult> {
  if (!getSupabaseClient()) {
    return { success: false, error: 'Supabase not configured', code: 'not_configured' };
  }
  try {
    const compressedUri = await compressImage(localUri);
    const result = await uploadToStorage(userId, compressedUri, slotIndex === 0, slotIndex);
    return {
      success: true,
      photoId: result.photoId,
      signedUrl: result.signedUrl,
      publicUrl: result.publicUrl,
      storagePath: result.storagePath,
    };
  } catch (err: any) {
    const message = err?.message || 'Photo upload failed.';
    const uploadError = message.includes('Storage upload') || message.includes('Upload request') || message.includes('Confirmation failed');
    return { success: false, error: message, code: uploadError ? 'upload_failed' : 'compression_failed' };
  }
}

export async function handlePhotoUpload(
  userId: string,
  isPrimary: boolean = true,
  slotIndex: number = 0
): Promise<PhotoUploadResult> {
  try {
    const hasPermission = await requestMediaPermission();
    if (!hasPermission) return { success: false, error: 'Camera roll access denied.', code: 'permission_denied' };
    const localUri = await pickImage();
    if (!localUri) return { success: false, error: 'No image selected.', code: 'cancelled' };
    return await handlePhotoUploadFromUri(userId, localUri, slotIndex);
  } catch (err: any) {
    return { success: false, error: err?.message || 'Photo selection failed.', code: 'permission_denied' };
  }
}
