import React, { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { useTranslation, changeLanguage, getCurrentLanguage, type SupportedLanguage } from '@workspace/i18n';
import { useAuth } from '@/contexts/AuthContext';
import { fetchProfileRouting } from '@/lib/authService';
import { KinnLogo } from '@/components/KinnLogo';

export default function WelcomeScreen() {
  const [, setLocation] = useLocation();
  const { t } = useTranslation();
  const { user, isLoading } = useAuth();
  const [language, setLanguage] = useState<SupportedLanguage>(getCurrentLanguage());

  useEffect(() => {
    if (isLoading || !user) return;
    let active = true;
    fetchProfileRouting(user.id).then((routing) => {
      if (active) setLocation(routing.nextRoute);
    }).catch(() => {
      // Keep Welcome available if profile routing is temporarily unavailable.
    });
    return () => { active = false; };
  }, [user, isLoading, setLocation]);

  async function selectLanguage(next: SupportedLanguage) {
    await changeLanguage(next);
    setLanguage(next);
  }

  return (
    <main className="relative flex min-h-[100svh] flex-col overflow-hidden bg-[#101010] text-[#F7F5EF]">
      <style>{`
        @keyframes kinnGlowA {
          0%, 100% { transform: translate(-50%, -50%) rotate(-12deg) scale(.96); opacity: .48; }
          50% { transform: translate(-50%, -50%) rotate(12deg) scale(1.08); opacity: .9; }
        }
        @keyframes kinnGlowB {
          0%, 100% { transform: translate(-50%, -50%) rotate(18deg) scale(1.08); opacity: .28; }
          50% { transform: translate(-50%, -50%) rotate(-18deg) scale(.92); opacity: .72; }
        }
        @media (prefers-reduced-motion: reduce) {
          .kinn-glow { animation: none !important; }
        }
      `}</style>
      <div className="absolute right-5 top-6 z-20 flex rounded-full border border-[#353535] bg-[#1D1D1D] p-1">
        {(['en', 'rw'] as SupportedLanguage[]).map((lang) => (
          <button key={lang} type="button" onClick={() => selectLanguage(lang)}
            aria-pressed={language === lang}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${language === lang ? 'bg-[#FFC629] text-[#101010]' : 'text-[#B7B4AC]'}`}>
            {lang.toUpperCase()}
          </button>
        ))}
      </div>
      <section className="relative flex flex-1 items-center justify-center">
        <div className="relative flex h-64 w-64 items-center justify-center">
          <div className="kinn-glow absolute left-1/2 top-1/2 h-52 w-32 rounded-full bg-[#FFC629]/35 blur-3xl" style={{ animation: 'kinnGlowA 6s ease-in-out infinite' }} />
          <div className="kinn-glow absolute left-1/2 top-1/2 h-44 w-36 rounded-full bg-[#D99D00]/35 blur-3xl" style={{ animation: 'kinnGlowB 7s ease-in-out infinite' }} />
          <KinnLogo size={136} className="relative z-10 drop-shadow-[0_0_24px_rgba(255,198,41,0.22)]" />
        </div>
        <p className="absolute top-[62%] max-w-sm px-8 text-center text-base leading-7 text-[#F7F5EF]">
          {t('welcome.tagline')}
        </p>
      </section>
      <section className="mx-auto flex w-full max-w-md flex-col items-center gap-3 px-6 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
        <button type="button" onClick={() => setLocation('/signup')}
          className="h-14 w-full rounded-full bg-[#FFC629] text-[15px] font-semibold text-[#101010] shadow-[0_8px_28px_rgba(255,198,41,0.16)] transition hover:bg-[#D99D00] active:scale-[0.98]">
          {t('auth.email.createAccount')}
        </button>
        <button type="button" onClick={() => setLocation('/signin')}
          className="rounded-full px-3 py-2 text-sm text-[#B7B4AC]">
          {t('welcome.alreadyHaveAccount')} <span className="font-semibold text-[#FFC629]">{t('welcome.signInAction')}</span>
        </button>
      </section>
    </main>
  );
}
