import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { ArrowLeft, Camera, CheckCircle2, Loader2, Star, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { apiFetch } from '@/lib/api';
import { supabase } from '@/lib/supabase';

type PhotoSlot = {
  id: string | null;
  url: string | null;
  storagePath: string | null;
  isPrimary: boolean;
  sortOrder: number;
};

const EMPTY_SLOTS: PhotoSlot[] = Array.from({ length: 6 }, (_, sortOrder) => ({
  id: null, url: null, storagePath: null, isPrimary: false, sortOrder,
}));

const INTENTS = [
  { value: 'Marriage', key: 'seriousMarriage', fallback: 'Marriage' },
  { value: 'Long-term partner', key: 'longTerm', fallback: 'Long-term partner' },
  { value: 'Long-term, open to short', key: 'longTermOpenShort', fallback: 'Long-term, open to short' },
  { value: 'Short-term, open to long', key: 'shortTermOpenLong', fallback: 'Short-term, open to long' },
  { value: 'Short-term fun', key: 'casualDating', fallback: 'Short-term fun' },
  { value: 'New friends', key: 'newFriends', fallback: 'New friends' },
  { value: 'Still figuring it out', key: 'figuringItOut', fallback: 'Still figuring it out' },
] as const;

function normalizeIntent(value: unknown): string {
  if (typeof value !== 'string') return '';
  if (value === 'Serious') return 'Long-term partner';
  if (value === 'Casual') return 'Short-term fun';
  return INTENTS.some((item) => item.value === value) ? value : '';
}

async function compressImage(file: File): Promise<Blob> {
  const imageUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = imageUrl;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Could not read this image.'));
    });

    for (const [maxDim, quality] of [[900, 0.76], [720, 0.64], [640, 0.52]] as const) {
      const scale = Math.min(1, maxDim / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Image processing is unavailable in this browser.');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size > 0 && blob.size <= 2 * 1024 * 1024) return blob;
    }
    throw new Error('This image is too large. Choose another image.');
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

export default function OnboardingOccupation() {
  const [, setLocation] = useLocation();
  const { t } = useTranslation();
  const { token } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [intent, setIntent] = useState('');
  const [slots, setSlots] = useState<PhotoSlot[]>(EMPTY_SLOTS);
  const [loadingPhotos, setLoadingPhotos] = useState(true);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const occupied = useMemo(() => slots.filter((slot) => Boolean(slot.id)).sort((a, b) => a.sortOrder - b.sortOrder), [slots]);
  const photoCount = occupied.length;

  async function loadSavedData() {
    if (!token) {
      setLoadingPhotos(false);
      return;
    }
    try {
      const [profileResponse, photosResponse] = await Promise.all([
        apiFetch('/api/me'),
        apiFetch('/api/me/photos'),
      ]);
      if (profileResponse.ok) {
        const profile = await profileResponse.json();
        const savedIntent = normalizeIntent(profile?.primaryIntent);
        if (savedIntent) setIntent((current) => current || savedIntent);
      }
      if (photosResponse.ok) {
        const photos = await photosResponse.json();
        if (Array.isArray(photos)) {
          const loaded = photos
            .slice()
            .sort((a: any, b: any) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0))
            .slice(0, 6);
          setSlots(Array.from({ length: 6 }, (_, sortOrder) => {
            const photo = loaded.find((item: any) => Number(item.sortOrder ?? 0) === sortOrder);
            return photo
              ? {
                  id: String(photo.id),
                  url: photo.url ?? photo.publicUrl ?? null,
                  storagePath: photo.storagePath ?? null,
                  isPrimary: Boolean(photo.isPrimary),
                  sortOrder,
                }
              : { id: null, url: null, storagePath: null, isPrimary: false, sortOrder };
          }));
        }
      }
    } catch {
      setError(t('common.networkError'));
    } finally {
      setLoadingPhotos(false);
    }
  }

  useEffect(() => {
    void loadSavedData();
  }, [token]);

  async function uploadOnePhoto(file: File, slotIndex: number): Promise<PhotoSlot> {
    const blob = await compressImage(file);
    const uploadUrlResponse = await apiFetch('/api/media/photo/upload-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slotIndex }),
    });
    const uploadInfo = await uploadUrlResponse.json().catch(() => ({}));
    if (!uploadUrlResponse.ok) throw new Error(uploadInfo.message || 'Could not prepare photo upload.');

    const { error: uploadError } = await supabase.storage
      .from('profile-photos')
      .uploadToSignedUrl(uploadInfo.path, uploadInfo.token, blob, { contentType: 'image/jpeg' });
    if (uploadError) throw new Error(uploadError.message || 'Photo upload failed.');

    const confirmResponse = await apiFetch('/api/media/photo/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: uploadInfo.path, slotIndex: uploadInfo.slotIndex ?? slotIndex }),
    });
    const confirmed = await confirmResponse.json().catch(() => ({}));
    if (!confirmResponse.ok) throw new Error(confirmed.message || 'Photo could not be finalized.');

    const signedResponse = await apiFetch(`/api/media/photo/${encodeURIComponent(confirmed.id)}/url`);
    const signed = signedResponse.ok ? await signedResponse.json().catch(() => ({})) : {};
    return {
      id: String(confirmed.id),
      url: signed.url ?? null,
      storagePath: confirmed.path ?? uploadInfo.path,
      isPrimary: Boolean(confirmed.isPrimary),
      sortOrder: Number(confirmed.sortOrder ?? slotIndex),
    };
  }

  async function handlePhotoSelection(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!files.length || uploadingPhotos) return;
    const freeSlots = slots.filter((slot) => !slot.id).map((slot) => slot.sortOrder);
    if (!freeSlots.length) {
      setError('You can add up to six profile photos.');
      return;
    }
    if (files.length > freeSlots.length) {
      setError(`You can add ${freeSlots.length} more photo(s).`);
    } else {
      setError('');
    }

    setUploadingPhotos(true);
    let next = [...slots];
    try {
      for (const [index, file] of files.slice(0, freeSlots.length).entries()) {
        const uploaded = await uploadOnePhoto(file, freeSlots[index]!);
        next = next.map((slot) => slot.sortOrder === uploaded.sortOrder ? uploaded : slot);
        setSlots(next);
      }
    } catch (uploadError: any) {
      setError(uploadError?.message || t('onboarding.personal.saveFailed'));
    } finally {
      setSlots(next);
      setUploadingPhotos(false);
    }
  }

  async function removePhoto(photo: PhotoSlot) {
    if (!photo.id || photoCount <= 2 || uploadingPhotos) return;
    if (!window.confirm('Remove this photo from your profile?')) return;
    const response = await apiFetch(`/api/media/photo/${encodeURIComponent(photo.id)}`, { method: 'DELETE' });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      setError(body.message || t('onboarding.personal.saveFailed'));
      return;
    }
    await loadSavedData();
  }

  async function makePrimary(photo: PhotoSlot) {
    if (!photo.id || photo.isPrimary || uploadingPhotos) return;
    const ordered = [photo, ...occupied.filter((item) => item.id !== photo.id)];
    const response = await apiFetch('/api/media/photo/reorder', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ photoIds: ordered.map((item) => item.id) }),
    });
    if (!response.ok) {
      setError(t('onboarding.personal.saveFailed'));
      return;
    }
    await loadSavedData();
  }

  async function handleContinue(event: React.FormEvent) {
    event.preventDefault();
    if (!intent) {
      setError(t('onboarding.occupation.selectIntent'));
      return;
    }
    if (photoCount < 2) {
      setError(t('onboarding.occupation.photoRequired'));
      return;
    }
    setPending(true);
    setError('');
    try {
      const response = await apiFetch('/api/me/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ primaryGoal: intent }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || t('onboarding.personal.saveFailed'));
      localStorage.removeItem('kin_occupation_draft');
      setLocation('/app');
    } catch (submitError: any) {
      setError(submitError?.message || t('onboarding.personal.saveFailed'));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#0D1117] text-[#F0EDE6]">
      <header className="shrink-0 px-6 pt-6 pb-4 max-w-2xl w-full mx-auto">
        <button type="button" aria-label="Go back" onClick={() => setLocation('/onboarding/personal')} className="p-1 -ml-2 text-white">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <p className="text-xs text-[#A8A49E] mt-4">{t('onboarding.occupation.step')}</p>
        <h1 className="font-serif text-3xl font-bold mt-2">{t('onboarding.occupation.title')}</h1>
        <p className="text-sm text-[#A8A49E] mt-2">{t('onboarding.occupation.intentHint')}</p>
      </header>

      <form onSubmit={handleContinue} className="flex-1 px-6 pb-10 max-w-2xl w-full mx-auto flex flex-col gap-7">
        <section>
          <h2 className="text-xs uppercase tracking-wider font-semibold text-[#A8A49E] mb-3">{t('onboarding.occupation.lookingFor')}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {INTENTS.map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={intent === item.value}
                onClick={() => { setIntent(item.value); setError(''); }}
                className={`text-left rounded-xl border px-4 py-3.5 text-sm font-semibold transition-colors ${intent === item.value ? 'border-[#E94057] bg-[#E94057]/15 text-white' : 'border-[#30363D] bg-[#161B22] text-[#D0D7DE] hover:border-[#8B949E]'}`}
              >
                <span className="flex items-center justify-between gap-3">
                  {t(`onboarding.occupation.${item.key}`, { defaultValue: item.fallback })}
                  {intent === item.value ? <CheckCircle2 className="w-4 h-4 text-[#E94057]" /> : null}
                </span>
              </button>
            ))}
          </div>
          <p className="text-xs text-[#8B949E] mt-3">{t('onboarding.occupation.intentHint')}</p>
        </section>

        <section>
          <div className="flex items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="text-xs uppercase tracking-wider font-semibold text-[#A8A49E]">{t('onboarding.occupation.photoLabel')}</h2>
              <p className="text-sm text-[#A8A49E] mt-1">{t('onboarding.occupation.photoHint')}</p>
            </div>
            <span className={`text-xs font-semibold ${photoCount >= 2 ? 'text-[#3FB950]' : 'text-[#A8A49E]'}`}>{photoCount}/6</span>
          </div>
          <input ref={fileInputRef} type="file" accept="image/*" multiple onChange={handlePhotoSelection} className="hidden" />
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
            {slots.map((photo) => (
              <div key={photo.sortOrder} className="relative aspect-square rounded-xl overflow-hidden border border-[#30363D] bg-[#161B22]">
                {photo.url ? <img src={photo.url} alt="Profile photo" className="w-full h-full object-cover" /> : (
                  <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploadingPhotos || loadingPhotos} className="w-full h-full flex flex-col items-center justify-center gap-1 text-[#8B949E] hover:text-white">
                    <Camera className="w-5 h-5" />
                    <span className="text-[10px]">Add photo</span>
                  </button>
                )}
                {photo.isPrimary && photo.id ? <span className="absolute left-1 top-1 rounded-full bg-[#E94057] p-1"><Star className="w-3 h-3 text-white fill-current" /></span> : null}
                {photo.id && !photo.isPrimary ? <button type="button" onClick={() => void makePrimary(photo)} className="absolute left-1 top-1 rounded-full bg-black/70 p-1 text-white" aria-label="Make primary"><Star className="w-3 h-3" /></button> : null}
                {photo.id && photoCount > 2 ? <button type="button" onClick={() => void removePhoto(photo)} className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white" aria-label="Remove photo"><Trash2 className="w-3 h-3" /></button> : null}
              </div>
            ))}
          </div>
          <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploadingPhotos || loadingPhotos || photoCount >= 6} className="mt-3 inline-flex items-center gap-2 rounded-full border border-[#30363D] px-4 py-2.5 text-sm font-semibold text-[#D0D7DE] hover:border-[#8B949E] disabled:opacity-50">
            {uploadingPhotos ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
            {uploadingPhotos ? 'Uploading…' : 'Add photos'}
          </button>
          {loadingPhotos ? <p className="text-xs text-[#8B949E] mt-2">Loading your saved photos…</p> : null}
          {photoCount < 2 ? <p className="text-xs text-[#E94057] mt-2">{t('onboarding.occupation.minimumPhotos')}</p> : null}
        </section>

        {error ? <p role="alert" className="text-sm text-[#FF6B6B]">{error}</p> : null}
        <button type="submit" disabled={pending || uploadingPhotos || loadingPhotos || !intent || photoCount < 2} className="w-full h-14 rounded-full bg-[#E94057] text-white font-bold text-base disabled:opacity-40 flex items-center justify-center gap-2">
          {pending ? <Loader2 className="w-5 h-5 animate-spin" /> : null}
          {t('onboarding.occupation.finish')}
        </button>
      </form>
    </div>
  );
}
