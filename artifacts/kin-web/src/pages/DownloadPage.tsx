import React from "react";
import { Link } from "wouter";
import { Apple, Download, ExternalLink, Smartphone, ShieldAlert } from "lucide-react";

// GitHub's latest-release redirect always serves the APK from the newest published KINN build.
const LATEST_APK_URL =
  "https://github.com/htuyishi-hub/kin/releases/latest/download/app-release.apk";
const LATEST_RELEASE_URL = "https://github.com/htuyishi-hub/kin/releases/latest";
const APPLE_PWA_URL = "https://app.kinn.ink";

export default function DownloadPage() {
  return (
    <main className="min-h-screen bg-night text-bone pt-24 pb-20">
      <div className="container mx-auto px-4 max-w-3xl">
        <div className="text-center mb-12 space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gold/10 border border-gold/30 text-gold text-xs font-semibold uppercase tracking-wider">
            <Smartphone className="w-3.5 h-3.5" />
            <span>Get KINN</span>
          </div>
          <h1 className="font-serif text-4xl md:text-5xl font-bold text-bone">
            Get <span className="text-gold">kinn</span> on your phone
          </h1>
          <p className="text-bone-dim text-base max-w-lg mx-auto">
            Choose the KINN experience for your device.
          </p>
        </div>

        <section className="p-7 md:p-9 rounded-2xl bg-ink-raised border border-gold/30 shadow-xl space-y-6">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full uppercase tracking-wide">
              Latest test build
            </span>
            <span className="text-xs text-bone-ghost">Android · APK</span>
          </div>
          <div className="space-y-2">
            <h2 className="font-serif text-2xl font-bold text-bone">KINN for Android</h2>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-bone-ghost">
              <span>Version <strong className="text-bone">1.0.0</strong></span>
              <span aria-hidden="true">·</span>
              <span>Build <strong className="text-bone">20261214152112</strong></span>
            </div>
            <p className="text-sm text-bone-dim leading-relaxed">
              The download always points to the newest published Android release.
            </p>
          </div>
          <a
            href={LATEST_APK_URL}
            className="w-full py-4 px-5 rounded-xl bg-gold text-night font-bold text-base flex items-center justify-center gap-2 hover:bg-gold/90 transition-all shadow-lg"
          >
            <Download className="w-5 h-5" />
            <span>Download for Android</span>
          </a>
          <a
            href={LATEST_RELEASE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 w-full text-sm text-bone-dim hover:text-gold transition-colors"
          >
            <span>View release history and build notes</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </section>

        <section className="mt-8 p-7 md:p-9 rounded-2xl bg-ink-raised border border-divider shadow-xl space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-serif text-2xl font-bold text-bone">KINN for iPhone</h2>
            <span className="text-xs text-bone-ghost">Apple · Web App</span>
          </div>
          <p className="text-sm text-bone-dim leading-relaxed">
            Open KINN on your iPhone and add it to your Home Screen to use it like an app.
          </p>
          <a
            href={APPLE_PWA_URL}
            className="w-full py-4 px-5 rounded-xl bg-gold text-night font-bold text-base flex items-center justify-center gap-2 hover:bg-gold/90 transition-all shadow-lg"
          >
            <Apple className="w-5 h-5" />
            <span>Download for Apple</span>
            <ExternalLink className="w-4 h-4" />
          </a>
          <ol className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-bone-dim">
            <li className="p-4 rounded-xl bg-night border border-divider space-y-2">
              <div className="font-bold text-gold text-sm">1. Open in Safari</div>
              <p>Visit KINN using Safari on your iPhone.</p>
            </li>
            <li className="p-4 rounded-xl bg-night border border-divider space-y-2">
              <div className="font-bold text-gold text-sm">2. Add to Home Screen</div>
              <p>Tap Share, then choose Add to Home Screen.</p>
            </li>
            <li className="p-4 rounded-xl bg-night border border-divider space-y-2">
              <div className="font-bold text-gold text-sm">3. Add</div>
              <p>Keep Open as Web App enabled, then tap Add.</p>
            </li>
          </ol>
        </section>

        <div className="mt-8 flex items-start gap-3 p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-bone-dim">
          <ShieldAlert className="w-5 h-5 text-amber-300 shrink-0" />
          <p>
            The iPhone version is a web app, not an App Store download. Use the official KINN website to open it.
          </p>
        </div>

        <div className="text-center pt-8 mt-8 border-t border-divider">
          <Link
            href="/"
            className="px-6 py-2.5 text-sm rounded-full border border-bone-ghost/60 text-bone hover:bg-bone hover:text-night transition-colors"
          >
            Back to KINN
          </Link>
        </div>
      </div>
    </main>
  );
}
