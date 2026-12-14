import React, { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { ArrowRight, Sparkles } from 'lucide-react';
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
    }).catch(() => undefined);
    return () => { active = false; };
  }, [user, isLoading, setLocation]);

  async function selectLanguage(next: SupportedLanguage) {
    await changeLanguage(next);
    setLanguage(next);
  }

  return (
    <main className="kinn-auth-page kinn-welcome relative min-h-[100svh] overflow-hidden text-[#F7F5EF]">
      <div className="kinn-welcome-grain pointer-events-none absolute inset-0" />
      <div className="relative z-10 mx-auto flex min-h-[100svh] w-full max-w-7xl flex-col px-6 pb-8 pt-6 sm:px-10 lg:px-16">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <KinnLogo size={42} />
            <span className="text-lg font-semibold tracking-[.18em] text-[#F7F5EF]">KINN</span>
          </div>
          <div className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.045] p-1 backdrop-blur-xl">
            {(['en', 'rw'] as SupportedLanguage[]).map((lang) => (
              <button key={lang} type="button" onClick={() => selectLanguage(lang)}
                aria-pressed={language === lang}
                className={`min-w-11 rounded-full px-3 py-2 text-[11px] font-bold tracking-wider transition-all duration-300 ${language === lang ? 'bg-[#FFC629] text-[#101010] shadow-[0_3px_14px_rgba(255,198,41,.22)]' : 'text-[#B7B4AC] hover:text-white'}`}>
                {lang.toUpperCase()}
              </button>
            ))}
          </div>
        </header>

        <section className="grid flex-1 items-center gap-8 py-12 lg:grid-cols-[1.08fr_.92fr] lg:gap-16 lg:py-16">
          <div className="order-2 mx-auto w-full max-w-xl text-center lg:order-1 lg:mx-0 lg:text-left">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#FFC629]/20 bg-[#FFC629]/[0.07] px-4 py-2 text-[10px] font-bold uppercase tracking-[.22em] text-[#FFC629]">
              <Sparkles size={13} /> A more meaningful way to meet
            </div>
            <h1 className="font-serif text-[clamp(2.7rem,7vw,5.6rem)] font-bold leading-[.98] tracking-[-.055em] text-[#F7F5EF]">
              Connection, <span className="text-[#FFC629]">with</span><br className="hidden sm:block" /> intention.
            </h1>
            <p className="mx-auto mt-6 max-w-md text-base leading-7 text-[#B7B4AC] sm:text-lg sm:leading-8 lg:mx-0">
              {t('welcome.tagline')}
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row lg:max-w-lg">
              <button type="button" onClick={() => setLocation('/signup')}
                className="group inline-flex h-14 flex-1 items-center justify-center gap-3 rounded-full bg-[#FFC629] px-7 text-sm font-bold text-[#101010] shadow-[0_12px_36px_rgba(255,198,41,.18)] transition duration-300 hover:-translate-y-0.5 hover:bg-[#FFD45B] hover:shadow-[0_18px_48px_rgba(255,198,41,.25)] active:scale-[.98]">
                {t('auth.email.createAccount')} <ArrowRight size={17} className="transition-transform group-hover:translate-x-1" />
              </button>
              <button type="button" onClick={() => setLocation('/signin')}
                className="inline-flex h-14 flex-1 items-center justify-center rounded-full border border-white/15 bg-white/[0.035] px-7 text-sm font-semibold text-[#F7F5EF] transition hover:border-[#FFC629]/50 hover:bg-white/[0.07]">
                {t('welcome.alreadyHaveAccount')} <span className="ml-1.5 text-[#FFC629]">{t('welcome.signInAction')}</span>
              </button>
            </div>
            <p className="mt-6 text-[10px] font-medium uppercase tracking-[.2em] text-[#6F6B63]">Built around trust. Made for real connection.</p>
          </div>

          <div className="order-1 flex min-h-[260px] items-center justify-center lg:order-2 lg:min-h-[560px]">
            <div className="kinn-orbit-stage relative flex aspect-square w-[min(74vw,390px)] items-center justify-center lg:w-[min(38vw,490px)]">
              <div className="kinn-orbit kinn-orbit-one" />
              <div className="kinn-orbit kinn-orbit-two" />
              <div className="kinn-orbit kinn-orbit-three" />
              <div className="kinn-welcome-glow kinn-welcome-glow-one" />
              <div className="kinn-welcome-glow kinn-welcome-glow-two" />
              <div className="relative z-10 rounded-[2.4rem] border border-white/10 bg-[#171717]/90 p-5 shadow-[0_35px_100px_rgba(0,0,0,.5)] backdrop-blur-xl sm:p-7">
                <KinnLogo size={clampLogoSize()} className="drop-shadow-[0_0_34px_rgba(255,198,41,.24)]" />
              </div>
              <span className="kinn-spark kinn-spark-a">✦</span>
              <span className="kinn-spark kinn-spark-b">✧</span>
              <span className="kinn-orbit-caption">MEET WITH MEANING</span>
            </div>
          </div>
        </section>

        <footer className="flex items-center justify-center border-t border-white/[0.07] pt-5 text-[10px] font-medium uppercase tracking-[.2em] text-[#6F6B63]">
          Purpose before attraction <span className="mx-3 text-[#FFC629]">✦</span> People before profiles
        </footer>
      </div>
    </main>
  );
}

function clampLogoSize() {
  if (typeof window === 'undefined') return 190;
  return Math.min(230, Math.max(150, Math.round(window.innerWidth * 0.28)));
}
