import React, { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { useTranslation, changeLanguage, getCurrentLanguage, type SupportedLanguage } from '@workspace/i18n';
import { useAuth } from '@/contexts/AuthContext';
import { fetchProfileRouting } from '@/lib/authService';
import { KinnLogo } from '@/components/KinnLogo';
import { WelcomeAnimation } from '@/components/WelcomeAnimation';

function RevealWords({ text, startDelay = 0, className = '' }: { text: string; startDelay?: number; className?: string }) {
  return (
    <span className={className}>
      {text.split(/\s+/).filter(Boolean).map((word, index) => (
        <span key={index} className="kinn-word-reveal inline-block mr-[0.25em]"
          style={{ animationDelay: `${startDelay + index * 190}ms` }}>
          {word}
        </span>
      ))}
    </span>
  );
}

export default function WelcomeScreen() {
  const [, setLocation] = useLocation();
  const { t } = useTranslation();
  const { user, isLoading } = useAuth();
  const [language, setLanguage] = useState<SupportedLanguage>(getCurrentLanguage());
  const [logoComplete, setLogoComplete] = useState(false);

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
    <main className="kinn-auth-page kinn-welcome relative flex h-[100svh] min-h-0 w-full flex-col overflow-hidden text-[#F7F5EF]">
      <div className="kinn-welcome-grain pointer-events-none absolute inset-0" />
      <div className="relative z-10 mx-auto flex h-full w-full max-w-7xl flex-col px-4 pb-2 pt-2 sm:px-10 sm:pb-4 sm:pt-4 lg:px-16">
        <header className="flex shrink-0 items-center justify-between">
          <div className="flex items-center gap-3">
            <KinnLogo size={38} />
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

        <section className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-center">
          <div className="kinn-welcome-animation h-[clamp(88px,14svh,128px)] w-full max-w-[320px] shrink-0 overflow-hidden">
            <WelcomeAnimation onComplete={() => setLogoComplete(true)} />
          </div>

          <div className="mx-auto flex w-full max-w-2xl shrink-0 flex-col items-center">
            {logoComplete && (
              <>
                <h1 className="font-serif text-[clamp(1.9rem,7.1vw,4.8rem)] font-bold leading-[.98] tracking-[-.055em] text-[#F7F5EF]">
                  <RevealWords text="Connection," startDelay={120} />
                  <span className="text-[#FFC629]"><RevealWords text="with" startDelay={480} /></span>
                  <br />
                  <RevealWords text="intention." startDelay={760} />
                </h1>
                <p className="mx-auto mt-2 max-w-md text-[13px] leading-[1.35] text-[#B7B4AC] sm:mt-3 sm:text-lg sm:leading-6">
                  <RevealWords text={t('welcome.tagline')} startDelay={1120} />
                </p>

                <div className="kinn-welcome-actions mx-auto mt-3 flex w-full max-w-lg flex-col gap-2 sm:mt-5 sm:flex-row">
                  <button type="button" onClick={() => setLocation('/signup')}
                    className="inline-flex h-12 flex-1 items-center justify-center rounded-full bg-[#FFC629] px-7 text-sm font-bold text-[#101010] shadow-[0_10px_30px_rgba(255,198,41,.16)] transition duration-300 hover:-translate-y-0.5 hover:bg-[#FFD45B] active:scale-[.98]">
                    {t('auth.email.createAccount')}
                  </button>
                  <button type="button" onClick={() => setLocation('/signin')}
                    className="inline-flex h-12 flex-1 items-center justify-center rounded-full border border-white/15 bg-white/[0.035] px-7 text-sm font-semibold text-[#F7F5EF] transition hover:border-[#FFC629]/50 hover:bg-white/[0.07]">
                    {t('welcome.alreadyHaveAccount')} <span className="ml-1.5 text-[#FFC629]">{t('welcome.signInAction')}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
