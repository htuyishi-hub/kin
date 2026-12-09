import React, { useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { Loader2, Camera, CheckCircle2, Wine, Cigarette, Dumbbell, PawPrint, ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { apiFetch } from '@/lib/api';

async function compressImageToDataUrl(file: File, maxDim = 720): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function OnboardingOccupation() {
  const [, setLocation] = useLocation();
  const { t } = useTranslation();
  const { token } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [occupation, setOccupation] = useState('');
  const [intent, setIntent] = useState('');
  const [lifestyle, setLifestyle] = useState<Record<string, string[]>>({
    lifestyleDrinking: [], lifestyleSmoking: [], lifestyleExercise: [], lifestylePets: [],
  });
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [hasPhoto, setHasPhoto] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [error, setError] = useState('');
  const [isPending, setIsPending] = useState(false);
  const lifestyleAnswered = Object.values(lifestyle).filter((answers) => answers.length > 0).length;

  // Restore saved profile, photos, or draft data
  React.useEffect(() => {
    let active = true;

    async function loadSavedData() {
      try {
        const rawDraft = localStorage.getItem('kin_occupation_draft');
        const draft = rawDraft ? JSON.parse(rawDraft) : null;

        let profile: any = null;
        if (token) {
          const [meRes, photosRes] = await Promise.all([
            apiFetch('/api/me', { headers: { Authorization: `Bearer ${token}` } }),
            apiFetch('/api/me/photos', { headers: { Authorization: `Bearer ${token}` } }),
          ]);
          if (meRes.ok) {
            try {
              profile = await meRes.json();
            } catch {}
          }
          if (photosRes.ok) {
            try {
              const photos = await photosRes.json();
              if (active && Array.isArray(photos) && photos.length > 0) {
                setHasPhoto(true);
                setPhotoPreview(photos[0].publicUrl || photos[0].storagePath || null);
              }
            } catch {}
          }
        }

        if (!active) return;

        const initialOcc = draft?.occupation || profile?.faculty || '';
        let initialIntent = draft?.intent || '';
        if (!initialIntent && profile?.primaryIntent) {
          const pi = String(profile.primaryIntent).toLowerCase();
          const intentValues: Record<string, string> = {
            'long-term partner': 'long_term_partner',
            'long-term, open to short': 'long_term_open_short',
            'short-term, open to long': 'short_term_open_long',
            'short-term fun': 'short_term_fun',
            'new friends': 'new_friends',
            'still figuring it out': 'figuring_it_out',
          };
          initialIntent = intentValues[pi] || (
            pi.includes('marriage') ? 'long_term_partner' :
            pi.includes('serious') || pi.includes('long') ? 'long_term_partner' :
            pi.includes('casual') ? 'short_term_fun' : ''
          );
        }

        if (initialOcc && !occupation) setOccupation(initialOcc);
        if (initialIntent) setIntent(initialIntent);
        if (profile) {
          setLifestyle({
            lifestyleDrinking: profile.lifestyleDrinking || [],
            lifestyleSmoking: profile.lifestyleSmoking || [],
            lifestyleExercise: profile.lifestyleExercise || [],
            lifestylePets: profile.lifestylePets || [],
          });
        }
      } catch {}
    }

    loadSavedData();
    return () => {
      active = false;
    };
  }, [token]);

  function saveDraft(occ: string, int: string) {
    try {
      localStorage.setItem('kin_occupation_draft', JSON.stringify({ occupation: occ, intent: int }));
    } catch {}
  }

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setIsUploadingPhoto(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const res = await apiFetch('/api/me/photos', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          publicUrl: dataUrl,
          base64Data: dataUrl,
          isPrimary: true,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.message || t('onboarding.personal.saveFailed'));
        return;
      }
      setPhotoPreview(dataUrl);
      setHasPhoto(true);
    } catch {
      setError(t('onboarding.personal.saveFailed'));
    } finally {
      setIsUploadingPhoto(false);
    }
  }

  async function handleSubmit(e: React.FormEvent, skipOptional = false) {
    e.preventDefault();
    if (!skipOptional && lifestyleAnswered < 4) {
      setError('Answer all four lifestyle questions or choose Skip.');
      return;
    }
    if (!hasPhoto) {
      setError(t('onboarding.occupation.photoRequired'));
      return;
    }

    setError('');
    setIsPending(true);
    const occupationValue = skipOptional ? '' : occupation.trim();
    const intentValue = skipOptional ? '' : intent;
    saveDraft(occupationValue, intentValue);

    try {
      const res = await apiFetch('/api/me/onboarding', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          ...(occupationValue ? { occupation: occupationValue } : {}),
          ...(intentValue ? { primaryGoal: intentValue } : {}),
          ...(occupationValue ? { locationType: occupationValue === 'Student' ? 'Campus' : 'City' } : {}),
          ...(!skipOptional ? lifestyle : {
            lifestyleDrinking: [], lifestyleSmoking: [], lifestyleExercise: [], lifestylePets: [],
          }),
        }),
      });

      let data: any = null;
      try {
        data = await res.json();
      } catch {}

      if (!res.ok) {
        setError(data?.message || t('onboarding.personal.saveFailed'));
        return;
      }

      localStorage.removeItem('kin_personal_draft');
      localStorage.removeItem('kin_occupation_draft');

      setLocation('/app');
    } catch (err: any) {
      setError(err?.message || t('onboarding.personal.saveFailed'));
    } finally {
      setIsPending(false);
    }
  }

  return (
    <div className="h-[100dvh] flex flex-col bg-[#121212] text-white select-none">
      <header className="shrink-0 px-6 pt-5 pb-4">
        <div className="flex items-center gap-4">
          <button type="button" aria-label="Go back" onClick={() => setLocation('/onboarding/personal')} className="p-1 -ml-2 text-white"><ArrowLeft className="w-7 h-7" /></button>
          <div className="flex-1 h-1.5 rounded-full bg-black overflow-hidden"><div className="h-full w-3/4 rounded-full bg-[#E94057]" /></div>
          <button type="button" onClick={() => void handleSubmit(new Event('submit') as unknown as React.FormEvent, true)} disabled={isPending || isUploadingPhoto || !hasPhoto} className="font-semibold text-base disabled:opacity-40">Skip</button>
        </div>
        <h1 className="mt-8 text-[34px] leading-[1.12] font-bold tracking-tight">Let's talk lifestyle habits</h1>
        <p className="mt-3 text-[17px] leading-snug text-[#BDBDBD]">Do their habits match yours? You go first.</p>
      </header>

      <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto px-6 pb-5">
        <div className="flex flex-col">
          {([
            { key: 'lifestyleDrinking', title: 'How often do you drink?', icon: Wine, options: ['Not for me', 'Sober', 'Sober curious', 'On special occasions', 'Socially on weekends', 'Most nights'] },
            { key: 'lifestyleSmoking', title: 'How often do you smoke?', icon: Cigarette, options: ['Social smoker', 'Smoker when drinking', 'Non-smoker', 'Smoker', 'Trying to quit'] },
            { key: 'lifestyleExercise', title: 'Do you work out?', icon: Dumbbell, options: ['Everyday', 'Often', 'Sometimes', 'Never'] },
            { key: 'lifestylePets', title: 'Do you have any pets?', icon: PawPrint, options: ['Dog', 'Cat', 'Reptile', 'Amphibian', 'Bird', 'Fish', "Don't have but love", 'Other', 'Turtle', 'Hamster', 'Rabbit', 'Pet-free', 'All the pets', 'Want a pet', 'Allergic to pets'] },
          ] as const).map((question, index) => {
            const Icon = question.icon;
            return (
              <section key={question.key} className={index === 0 ? 'py-4' : 'py-4 border-t border-[#333333]'}>
                <h2 className="flex items-center gap-3 text-[17px] font-semibold mb-3"><Icon className="w-5 h-5 shrink-0 text-[#8D96A5]" strokeWidth={1.8} />{question.title}</h2>
                <div className="flex flex-wrap gap-2.5">
                  {question.options.map((option) => {
                    const selected = lifestyle[question.key].includes(option);
                    return <button key={option} type="button" aria-pressed={selected} onClick={() => { setLifestyle((current) => ({ ...current, [question.key]: selected ? [] : [option] })); setError(''); }} className={`min-h-11 px-4 py-2 rounded-full text-[15px] font-medium border transition-colors ${selected ? 'border-[#E94057] bg-[#E94057] text-white' : 'border-transparent bg-[#292929] text-[#F4F4F4] hover:bg-[#383838]'}`}>{option}</button>;
                  })}
                </div>
              </section>
            );
          })}
          <section className="border-t border-[#333333] py-4">
            <label className="text-sm font-semibold text-[#D7D7D7]">{t('onboarding.occupation.photoLabel')} <span className="text-[#E94057]">*</span></label>
            <input ref={fileInputRef} type="file" accept="image/*" onChange={handlePhotoSelected} className="hidden" />
            <button type="button" onClick={() => fileInputRef.current?.click()} disabled={isUploadingPhoto} className={`mt-3 w-full p-3 rounded-xl border flex items-center gap-3 ${hasPhoto ? 'border-[#3FB950] bg-[#3FB950]/10' : 'border-dashed border-[#555] bg-[#202020]'}`}>
              {photoPreview ? <img src={photoPreview} alt="Profile" className="w-11 h-11 rounded-lg object-cover" /> : <Camera className="w-6 h-6 text-[#A1A1AA]" />}
              <span className="flex-1 text-left text-sm">{isUploadingPhoto ? 'Uploading…' : hasPhoto ? t('onboarding.occupation.photoUploaded') : t('onboarding.occupation.uploadPhoto')}</span>
              {hasPhoto && <CheckCircle2 className="w-5 h-5 text-[#3FB950]" />}
            </button>
          </section>
          {error && <p role="alert" className="text-sm text-[#FF7777] py-2">{error}</p>}
        </div>
      </form>

      <footer className="shrink-0 px-6 pt-3 pb-[max(18px,env(safe-area-inset-bottom))] bg-[#121212]">
        <button type="button" onClick={(event) => void handleSubmit(event as unknown as React.FormEvent)} disabled={isPending || isUploadingPhoto || !hasPhoto || lifestyleAnswered < 4} className="w-full h-14 rounded-full bg-[#494344] text-white font-bold text-lg disabled:opacity-100 disabled:text-[#999] enabled:bg-[#E94057] enabled:text-white transition-colors">
          {isPending ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : `Next ${lifestyleAnswered}/4`}
        </button>
      </footer>
    </div>
  );
}
