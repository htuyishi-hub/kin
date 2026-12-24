import React, { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Loader2, ArrowLeft } from 'lucide-react';
import { KinnLogo } from '@/components/KinnLogo';
import { useTranslation } from '@workspace/i18n';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchProfileRouting,
  isValidEmail,
  signInWithGoogle,
  signUpWithPassword,
} from '@/lib/authService';

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" className="shrink-0" aria-hidden="true">
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z" />
      <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z" />
    </svg>
  );
}

export default function EmailScreen() {
  const [, setLocation] = useLocation();
  const { t } = useTranslation();
  const { user, isLoading, setSession, signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isPending, setIsPending] = useState(false);
  const [isPendingGoogle, setIsPendingGoogle] = useState(false);

  useEffect(() => {
    if (isLoading || !user) return;
    let active = true;
    fetchProfileRouting(user.id).then((routing) => {
      if (active) setLocation(routing.onboardingComplete ? '/app' : '/onboarding/personal');
    });
    return () => { active = false; };
  }, [user, isLoading, setLocation]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanedEmail = email.trim().toLowerCase();
    if (!cleanedEmail) return setError(t('auth.email.enterEmail'));
    if (!isValidEmail(cleanedEmail)) return setError(t('auth.email.invalidFormat'));
    if (!password) return setError(t('auth.email.enterPassword'));
    if (password.length < 6) return setError(t('auth.email.passwordTooShort'));

    setError('');
    setIsPending(true);
    try {
      const result = await signUpWithPassword(cleanedEmail, password);
      if (!result.success || !result.user) {
        setError(result.error || t('auth.email.signUpFailed'));
        return;
      }

      // KINN currently uses password signup without email verification.
      // Never send a new member into protected onboarding without a session.
      if (!result.session) {
        setError('The account was created, but Supabase did not return a sign-in session. Email confirmation may still be enabled in the project settings. Please contact support so we can activate the account safely.');
        return;
      }

      await setSession(result.session);
      await signIn(result.session.access_token, result.user.id);
      const routing = await fetchProfileRouting(result.user.id);
      setLocation(routing.onboardingComplete ? '/app' : '/onboarding/personal');
    } catch (err: any) {
      setError(err?.message || t('auth.email.signUpFailed'));
    } finally {
      setIsPending(false);
    }
  }

  async function handleGoogleSignIn() {
    setError('');
    setIsPendingGoogle(true);
    try {
      const result = await signInWithGoogle();
      if (!result.success && result.error !== 'Canceled') {
        setError(result.error || t('errors.generic'));
      } else if (result.user && result.session) {
        await setSession(result.session);
        await signIn(result.session.access_token, result.user.id);
        const routing = await fetchProfileRouting(result.user.id);
        setLocation(routing.onboardingComplete ? '/app' : '/onboarding/personal');
      }
    } catch (err: any) {
      setError(err?.message || t('errors.generic'));
    } finally {
      setIsPendingGoogle(false);
    }
  }

  return (
    <main className="kinn-auth-page min-h-[100svh] px-5 py-6 text-[#F7F5EF] sm:px-8 sm:py-10">
      <div className="mx-auto flex min-h-[calc(100svh-3rem)] w-full max-w-6xl items-center justify-center">
        <div className="grid w-full overflow-hidden rounded-[2rem] border border-white/[0.08] bg-[#151515] shadow-[0_35px_100px_rgba(0,0,0,.42)] lg:min-h-[680px] lg:grid-cols-[.88fr_1.12fr]">
          <aside className="kinn-auth-aside relative hidden flex-col justify-between overflow-hidden p-10 lg:flex">
            <div className="relative z-10 flex items-center gap-3"><KinnLogo size={42}/><span className="text-sm font-bold tracking-[.2em]">KINN</span></div>
            <div className="relative z-10 max-w-sm">
              <span className="text-[10px] font-bold uppercase tracking-[.24em] text-[#FFC629]">Start with intention</span>
              <h2 className="mt-5 font-serif text-5xl font-bold leading-[1.04] tracking-tight">A good connection begins with <span className="text-[#FFC629]">being yourself.</span></h2>
              <p className="mt-5 text-sm leading-7 text-[#B7B4AC]">Create a space for genuine introductions and the relationships that matter.</p>
            </div>
            <div className="relative z-10 text-[10px] uppercase tracking-[.2em] text-[#77736B]">Purpose before attraction</div>
            <div className="kinn-auth-aside-orb" />
          </aside>

          <section className="flex flex-col justify-between px-6 py-7 sm:px-12 sm:py-10 lg:px-16">
            <div>
              <div className="flex items-center justify-between">
                <button type="button" onClick={() => setLocation('/')} className="inline-flex items-center gap-2 rounded-full px-1 py-2 text-sm font-semibold text-[#B7B4AC] transition hover:text-[#FFC629]"><ArrowLeft size={16}/> {t('common.back')}</button>
                <div className="flex items-center gap-2 lg:hidden"><KinnLogo size={30}/><span className="text-xs font-bold tracking-[.18em]">KINN</span></div>
              </div>
              <div className="mt-10 max-w-md">
                <span className="text-[10px] font-bold uppercase tracking-[.24em] text-[#FFC629]">Your next chapter</span>
                <h1 className="mt-3 font-serif text-4xl font-bold leading-tight tracking-[-.035em] sm:text-5xl">{t('auth.email.createAccount')}</h1>
                <p className="mt-3 text-sm leading-6 text-[#B7B4AC]">A few details are all we need to get started.</p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="my-9 flex w-full max-w-md flex-col gap-5">
              <div className="space-y-2">
                <label htmlFor="signup-email" className="block text-[11px] font-bold uppercase tracking-[.16em] text-[#B7B4AC]">{t('auth.email.inputLabel')}</label>
                <input id="signup-email" type="email" autoComplete="email" placeholder={t('auth.email.placeholder')} value={email}
                  onChange={(e) => { setEmail(e.target.value); setError(''); }}
                  className={`kinn-auth-input h-14 w-full rounded-2xl border px-5 text-base text-[#F7F5EF] outline-none transition-all placeholder:text-[#6F6B63] ${error ? 'border-[#E5534B]' : 'border-white/10 focus:border-[#FFC629]/70'}`} />
              </div>
              <div className="space-y-2">
                <label htmlFor="signup-password" className="block text-[11px] font-bold uppercase tracking-[.16em] text-[#B7B4AC]">{t('auth.email.passwordLabel')}</label>
                <input id="signup-password" type="password" autoComplete="new-password" placeholder={t('auth.email.passwordPlaceholder')} value={password}
                  onChange={(e) => { setPassword(e.target.value); setError(''); }}
                  className={`kinn-auth-input h-14 w-full rounded-2xl border px-5 text-base text-[#F7F5EF] outline-none transition-all placeholder:text-[#6F6B63] ${error ? 'border-[#E5534B]' : 'border-white/10 focus:border-[#FFC629]/70'}`} />
                <p className="text-[11px] text-[#77736B]">Use at least 6 characters.</p>
                {error && <p role="alert" className="text-sm leading-5 text-[#FF8177]">{error}</p>}
              </div>
              <button type="submit" disabled={isPending || isPendingGoogle}
                className="inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[#FFC629] text-sm font-bold text-[#101010] shadow-[0_10px_30px_rgba(255,198,41,.14)] transition hover:-translate-y-0.5 hover:bg-[#FFD45B] disabled:cursor-not-allowed disabled:opacity-60">
                {isPending ? <Loader2 className="h-5 w-5 animate-spin"/> : t('auth.email.createAccount')}
              </button>
              <div className="flex items-center gap-4"><span className="h-px flex-1 bg-white/10"/><span className="text-[10px] font-bold uppercase tracking-[.2em] text-[#77736B]">{t('auth.email.orDivider')}</span><span className="h-px flex-1 bg-white/10"/></div>
              <button type="button" onClick={handleGoogleSignIn} disabled={isPending || isPendingGoogle}
                className="inline-flex h-14 w-full items-center justify-center gap-3 rounded-full bg-white text-sm font-semibold text-[#202124] shadow-sm transition hover:bg-[#F4F4F4] disabled:opacity-60">
                {isPendingGoogle ? <Loader2 className="h-5 w-5 animate-spin"/> : <><GoogleIcon/><span>{t('auth.email.continueWithGoogle')}</span></>}
              </button>
            </form>

            <div className="border-t border-white/[0.08] pt-5 text-center text-sm text-[#B7B4AC]">
              {t('auth.email.alreadyHaveAccount')} <button type="button" onClick={() => setLocation('/signin')} className="font-bold text-[#FFC629] transition hover:text-[#FFD45B]">{t('auth.email.signInAction')}</button>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
