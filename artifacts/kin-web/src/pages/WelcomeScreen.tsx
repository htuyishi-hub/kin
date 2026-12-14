import React, { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { useTranslation, changeLanguage, getCurrentLanguage, type SupportedLanguage } from '@workspace/i18n';
import { useAuth } from '@/contexts/AuthContext';
import { fetchProfileRouting } from '@/lib/authService';
import { KinnLogo } from '@/components/KinnLogo';
import { WelcomeAnimation } from '@/components/WelcomeAnimation';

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
    }).catch(() => undefined);
    return () => { active = false; };
  }, [user, isLoading, setLocation]);

  async function selectLanguage(next: SupportedLanguage) {
    await changeLanguage(next);
    setLanguage(next);
  }

  return (
    <main className="kinn-auth-page kinn-welcome relative min-h-[100svh] overflow-x-hidden overflow-y-auto text-[#F7F5EF]">
      <div className="kinn-welcome-grain pointer-events-none absolute inset-0" />
      <div className="relative z-10 mx-auto flex min-h-[100svh] w-full max-w-7xl flex-col px-5 pb-5 pt-5 sm:px-10 sm:pb-7 sm:pt-6 lg:px-16">
        <header className="flex w-full items-center justify-between">
          <div className="flex items-center gap-3">
            <KinnLogo size={42} />
            <span className="text-lg font-semibold tracking-[.18em] text-[#F7F5EF]">KINN</span>
          </div>
          <div className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.045] p-1 backdrop-blur-xl">
            {(['en', 'rw'] as SupportedLanguage[]).map((lang) => (
              <button key={lang} type="button" onClick={() => selectLanguage(lang)}
                aria-pressed={language === lang}
                className={`min-w-10 rounded-full px-3 py-2 text-[11px] font-bold tracking-wider transition-all duration-300 ${language === lang ? 'bg-[#FFC629] text-[#101010] shadow-[0_3px_14px_rgba(255,198,41,.22)]' : 'text-[#B7B4AC] hover:text-white'}`}>
                {lang.toUpperCase()}
              </button>
            ))}
          </div>
        </header>

        <section className="flex w-full flex-1 flex-col items-center justify-center gap-2 py-3 text-center sm:gap-3 sm:py-5">
          <div className="h-[clamp(145px,23svh,220px)] w-full max-w-[420px] overflow-hidden">
            <WelcomeAnimation />
          </div>

          <div className="mx-auto w-full max-w-2xl">
            <p className="mb-4 text-[10px] font-bold uppercase tracking-[.22em] text-[#FFC629] sm:mb-5">
              A more meaningful way to meet
            </p>
            <h1 className="font-serif text-[clamp(2.45rem,8vw,5.25rem)] font-bold leading-[.98] tracking-[-.055em] text-[#F7F5EF]">
              Connection, <span className="text-[#FFC629]">with</span><br />
              intention.
            </h1>
            <p className="mx-auto mt-4 max-w-md text-base leading-7 text-[#B7B4AC] sm:mt-5 sm:text-lg">
              {t('welcome.tagline')}
            </p>

            <div className="mx-auto mt-6 flex w-full max-w-lg flex-col gap-3 sm:mt-7 sm:flex-row">
              <button type="button" onClick={() => setLocation('/signup')}
                className="inline-flex h-13 min-h-13 flex-1 items-center justify-center rounded-full bg-[#FFC629] px-7 text-sm font-bold text-[#101010] shadow-[0_10px_30px_rgba(255,198,41,.16)] transition duration-300 hover:-translate-y-0.5 hover:bg-[#FFD45B] active:scale-[.98]">
                {t('auth.email.createAccount')}
              </button>
              <button type="button" onClick={() => setLocation('/signin')}
                className="inline-flex h-13 min-h-13 flex-1 items-center justify-center rounded-full border border-white/15 bg-white/[0.035] px-7 text-sm font-semibold text-[#F7F5EF] transition hover:border-[#FFC629]/50 hover:bg-white/[0.07]">
                {t('welcome.alreadyHaveAccount')} <span className="ml-1.5 text-[#FFC629]">{t('welcome.signInAction')}</span>
              </button>
            </div>

            <p className="mt-5 text-[10px] font-medium uppercase tracking-[.18em] text-[#8F897E] sm:mt-6">
              Built around trust. Made for real connection.
            </p>
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-white/[0.07] pt-4 text-center text-[10px] font-medium uppercase tracking-[.16em] text-[#8F897E]">
          <span>Purpose before attraction</span>
          <span className="text-[#FFC629]" aria-hidden="true">✦</span>
          <span>People before profiles</span>
        </footer>
      </div>
    </main>
  );
}
