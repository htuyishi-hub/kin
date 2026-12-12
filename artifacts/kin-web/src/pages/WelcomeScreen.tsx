import React, { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Loader2 } from 'lucide-react';
import { useTranslation, changeLanguage, getCurrentLanguage, type SupportedLanguage } from '@workspace/i18n';
import { WelcomeAnimation } from '@/components/WelcomeAnimation';
import { useAuth } from '@/contexts/AuthContext';
import { fetchProfileRouting, signInWithGoogle } from '@/lib/authService';

export default function WelcomeScreen() {
  const [, setLocation] = useLocation();
  const { user, isLoading } = useAuth();
  const { t } = useTranslation();
  const [currentLang, setCurrentLang] = useState<SupportedLanguage>(getCurrentLanguage());
  const [isGooglePending, setIsGooglePending] = useState(false);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (!isLoading && user) {
      let active = true;
      fetchProfileRouting(user.id)
        .then((routing) => {
          if (active) setLocation(routing.nextRoute);
        })
        .catch(() => {
          // Keep the welcome screen available if profile routing is temporarily unavailable.
        });
      return () => {
        active = false;
      };
    }
  }, [user, isLoading, setLocation]);

  async function handleLanguageSelect(lang: SupportedLanguage) {
    await changeLanguage(lang);
    setCurrentLang(lang);
    try {
      localStorage.setItem('kin_language', lang);
    } catch {
      // non-fatal
    }
  }

  async function handleGoogleSignIn() {
    if (isGooglePending) return;
    setAuthError('');
    setIsGooglePending(true);
    try {
      const result = await signInWithGoogle();
      if (!result.success) {
        setAuthError(result.error || t('errors.generic'));
        setIsGooglePending(false);
      }
    } catch (error: any) {
      setAuthError(error?.message || t('errors.generic'));
      setIsGooglePending(false);
    }
  }

  return (
    <div className="flex-1 flex flex-col justify-between px-6 py-8 relative bg-[#0D1117] text-[#F0EDE6] select-none overflow-hidden">
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle 300px at 50% 35%, rgba(255,198,41,0.16) 0%, rgba(201,168,76,0.08) 52%, transparent 82%)',
        }}
      />

      <div className="absolute top-4 right-6 z-30 flex items-center bg-[#161B22]/90 backdrop-blur border border-[#30363D] rounded-full p-1 gap-1">
        <button
          type="button"
          onClick={() => handleLanguageSelect('en')}
          className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
            currentLang === 'en'
              ? 'bg-[#FFC629] text-[#101010]'
              : 'text-[#8B949E] hover:text-[#F0EDE6]'
          }`}
          aria-label="Switch to English"
        >
          EN
        </button>
        <button
          type="button"
          onClick={() => handleLanguageSelect('rw')}
          className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
            currentLang === 'rw'
              ? 'bg-[#FFC629] text-[#101010]'
              : 'text-[#8B949E] hover:text-[#F0EDE6]'
          }`}
          aria-label="Hindura mu Kinyarwanda"
        >
          RW
        </button>
      </div>

      <div className="absolute inset-0 z-0 pointer-events-none">
        <WelcomeAnimation tagline={t('welcome.tagline')} />
      </div>

      <div className="flex-1 min-h-[380px]" />

      <div className="flex flex-col items-center gap-3 w-full relative z-10 pb-4">
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={isGooglePending || isLoading}
          aria-busy={isGooglePending}
          className="w-full h-14 bg-[#FFC629] text-[#101010] rounded-full flex items-center justify-center gap-3 font-bold text-[15px] hover:bg-[#FFD45C] active:scale-[0.98] transition-all shadow-[0_8px_28px_rgba(255,198,41,0.18)] disabled:opacity-65 cursor-pointer"
        >
          {isGooglePending ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z" />
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z" />
              <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 1.25 12s.45 3.82 1.25 5.42l4.03-3.15z" />
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z" />
            </svg>
          )}
          <span>{isGooglePending ? t('common.loading') : t('auth.signIn.continueWithGoogle')}</span>
        </button>

        {authError && (
          <p role="alert" className="w-full text-center text-sm text-[#FF8B83] px-2">
            {authError}
          </p>
        )}

        <button
          type="button"
          onClick={() => setLocation('/signin')}
          className="flex items-center gap-1.5 py-2 mt-1 text-sm cursor-pointer hover:opacity-90 transition-opacity"
        >
          <span className="text-[#A8A49E]">{t('welcome.alreadyHaveAccount')}</span>
          <span className="font-semibold text-[#FFC629]">{t('welcome.signInAction')}</span>
        </button>
      </div>
    </div>
  );
}
