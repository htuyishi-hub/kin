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
  signInWithPassword,
} from '@/lib/authService';

function GoogleIcon() {
  return (
    <main className="kinn-auth-page min-h-[100svh] px-5 py-6 text-[#F7F5EF] sm:px-8 sm:py-10">
      <div className="mx-auto flex min-h-[calc(100svh-3rem)] w-full max-w-6xl items-center justify-center">
        <div className="grid w-full overflow-hidden rounded-[2rem] border border-white/[0.08] bg-[#151515] shadow-[0_35px_100px_rgba(0,0,0,.42)] lg:min-h-[680px] lg:grid-cols-[.88fr_1.12fr]">
          <aside className="kinn-auth-aside relative hidden flex-col justify-between overflow-hidden p-10 lg:flex">
            <div className="relative z-10 flex items-center gap-3"><KinnLogo size={42}/><span className="text-sm font-bold tracking-[.2em]">KINN</span></div>
            <div className="relative z-10 max-w-sm">
              <span className="text-[10px] font-bold uppercase tracking-[.24em] text-[#FFC629]">Good to see you again</span>
              <h2 className="mt-5 font-serif text-5xl font-bold leading-[1.04] tracking-tight">Your story is still <span className="text-[#FFC629]">unfolding.</span></h2>
              <p className="mt-5 text-sm leading-7 text-[#B7B4AC]">Come back to meaningful conversations and the connections you are building.</p>
            </div>
            <div className="relative z-10 text-[10px] uppercase tracking-[.2em] text-[#77736B]">A trusted introduction network</div>
            <div className="kinn-auth-aside-orb" />
          </aside>

          <section className="flex flex-col justify-between px-6 py-7 sm:px-12 sm:py-10 lg:px-16">
            <div>
              <div className="flex items-center justify-between">
                <button onClick={() => setLocation('/')} className="inline-flex items-center gap-2 rounded-full px-1 py-2 text-sm font-semibold text-[#B7B4AC] transition hover:text-[#FFC629]"><ArrowLeft size={16}/> {t('common.back')}</button>
                <div className="flex items-center gap-2 lg:hidden"><KinnLogo size={30}/><span className="text-xs font-bold tracking-[.18em]">KINN</span></div>
              </div>
              <div className="mt-10 max-w-md">
                <span className="text-[10px] font-bold uppercase tracking-[.24em] text-[#FFC629]">Welcome back</span>
                <h1 className="mt-3 font-serif text-4xl font-bold leading-tight tracking-[-.035em] sm:text-5xl">{t('auth.signIn.title')}</h1>
                <p className="mt-3 text-sm leading-6 text-[#B7B4AC]">Sign in to continue where your connections left off.</p>
                {sessionExpired && <div role="status" className="mt-4 rounded-xl border border-[#FFC629]/25 bg-[#FFC629]/[0.08] px-4 py-3 text-xs leading-5 text-[#E8D9A9]">Your session expired. Sign in again to continue. Your saved onboarding draft remains on this device.</div>}
              </div>
            </div>

            <form onSubmit={handleSubmit} className="my-9 flex w-full max-w-md flex-col gap-5">
              <div className="space-y-2">
                <label htmlFor="signin-email" className="block text-[11px] font-bold uppercase tracking-[.16em] text-[#B7B4AC]">{t('auth.signIn.emailLabel')}</label>
                <input id="signin-email" type="email" autoComplete="email" placeholder={t('auth.signIn.emailPlaceholder')} value={email}
                  onChange={(e) => { setEmail(e.target.value); setError(''); setIsNotFound(false); }}
                  className={`kinn-auth-input h-14 w-full rounded-2xl border px-5 text-base text-[#F7F5EF] outline-none transition-all placeholder:text-[#6F6B63] ${error ? 'border-[#E5534B]' : 'border-white/10 focus:border-[#FFC629]/70'}`} />
              </div>
              <div className="space-y-2">
                <label htmlFor="signin-password" className="block text-[11px] font-bold uppercase tracking-[.16em] text-[#B7B4AC]">{t('auth.signIn.passwordLabel')}</label>
                <input id="signin-password" type="password" autoComplete="current-password" placeholder={t('auth.signIn.passwordPlaceholder')} value={password}
                  onChange={(e) => { setPassword(e.target.value); setError(''); setIsNotFound(false); }}
                  className={`kinn-auth-input h-14 w-full rounded-2xl border px-5 text-base text-[#F7F5EF] outline-none transition-all placeholder:text-[#6F6B63] ${error ? 'border-[#E5534B]' : 'border-white/10 focus:border-[#FFC629]/70'}`} />
                {error && <div role="alert" className="rounded-xl border border-[#E5534B]/30 bg-[#E5534B]/10 p-3 text-sm text-[#FF8177]">{error}
                  {isNotFound && <button type="button" onClick={() => setLocation('/signup')} className="ml-2 font-bold text-[#FFC629] underline">{t('auth.signIn.createAccount')}</button>}
                </div>}
              </div>
              <button type="submit" disabled={isPending || isPendingGoogle}
                className="inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[#FFC629] text-sm font-bold text-[#101010] shadow-[0_10px_30px_rgba(255,198,41,.14)] transition hover:-translate-y-0.5 hover:bg-[#FFD45B] disabled:cursor-not-allowed disabled:opacity-60">
                {isPending ? <Loader2 className="h-5 w-5 animate-spin"/> : t('auth.signIn.submit')}
              </button>
              <div className="flex items-center gap-4"><span className="h-px flex-1 bg-white/10"/><span className="text-[10px] font-bold uppercase tracking-[.2em] text-[#77736B]">{t('auth.signIn.orDivider')}</span><span className="h-px flex-1 bg-white/10"/></div>
              <button type="button" onClick={handleGoogleSignIn} disabled={isPending || isPendingGoogle}
                className="inline-flex h-14 w-full items-center justify-center gap-3 rounded-full bg-white text-sm font-semibold text-[#202124] shadow-sm transition hover:bg-[#F4F4F4] disabled:opacity-60">
                {isPendingGoogle ? <Loader2 className="h-5 w-5 animate-spin"/> : <><GoogleIcon/><span>{t('auth.signIn.continueWithGoogle')}</span></>}
              </button>
              <button type="button" onClick={() => setLocation('/forgot-account')} className="self-center py-1 text-xs font-semibold text-[#B7B4AC] transition hover:text-[#FFC629] hover:underline">{t('auth.signIn.forgotAccount')}</button>
            </form>

            <div className="border-t border-white/[0.08] pt-5 text-center text-sm text-[#B7B4AC]">
              {t('auth.signIn.noAccount')} <button onClick={() => setLocation('/signup')} className="font-bold text-[#FFC629] transition hover:text-[#FFD45B]">{t('auth.signIn.createAccount')}</button>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
