import React from "react";
import { Link } from "wouter";
import { Download, ExternalLink, Smartphone } from "lucide-react";

const APP_URL = "https://ap.kinn.ink/";
const LATEST_APK_URL = "https://github.com/htuyishi-hub/kin/releases/latest/download/app-release.apk";
const LATEST_RELEASE_URL = "https://github.com/htuyishi-hub/kin/releases/latest";

export default function DownloadPage() {
  return (
    <main className="min-h-screen bg-night text-bone pt-24 pb-20">
      <div className="container mx-auto px-4 max-w-2xl">
        <header className="text-center mb-10 space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gold/10 border border-gold/30 text-gold text-xs font-semibold uppercase tracking-wider">
            <Download className="w-3.5 h-3.5" /><span>Get KINN</span>
          </div>
          <h1 className="font-serif text-4xl md:text-5xl font-bold text-bone">
            KINN, <span className="text-gold">connection with intention.</span>
          </h1>
          <p className="text-bone-dim text-base max-w-xl mx-auto">
            Choose the dedicated Android app, or open KINN in your browser on any device.
          </p>
        </header>

        <section className="p-6 md:p-8 rounded-2xl bg-ink-raised border border-gold/30 shadow-xl space-y-5">
          <div className="flex items-center gap-3">
            <Smartphone className="w-6 h-6 text-gold" />
            <h2 className="font-serif text-2xl font-bold text-bone">Android app</h2>
          </div>
          <p className="text-sm text-bone-dim leading-relaxed">Download the KINN Android app directly to your device.</p>
          <a href={LATEST_APK_URL} className="w-full py-4 px-5 rounded-xl bg-gold text-night font-bold text-base flex items-center justify-center gap-2 hover:bg-gold/90 transition-all shadow-lg">
            <Download className="w-5 h-5" /><span>Download Android app (APK)</span>
          </a>
          <a href={LATEST_RELEASE_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 w-full text-sm text-bone-dim hover:text-gold transition-colors">
            <span>View release history</span><ExternalLink className="w-3.5 h-3.5" />
          </a>
        </section>

        <section className="mt-6 p-6 md:p-8 rounded-2xl bg-ink-raised border border-divider shadow-xl space-y-5">
          <h2 className="font-serif text-2xl font-bold text-bone">Other devices</h2>
          <p className="text-sm text-bone-dim leading-relaxed">
            Open the KINN browser app on your phone, tablet or computer. Its welcome screen offers installation when your browser supports it.
          </p>
          <a href={APP_URL} className="w-full py-4 px-5 rounded-xl border border-gold/40 text-gold font-bold text-base flex items-center justify-center gap-2 hover:bg-gold/10 transition-all">
            <ExternalLink className="w-5 h-5" /><span>Open KINN in browser</span>
          </a>
          <p className="text-xs text-bone-dim">On iPhone and iPad, open in Safari and use Share → Add to Home Screen. A native iOS app is coming.</p>
        </section>

        <div className="text-center pt-8 mt-8 border-t border-divider">
          <Link href="/" className="px-6 py-2.5 text-sm rounded-full border border-bone-ghost/60 text-bone hover:bg-bone hover:text-night transition-colors">Back to KINN</Link>
        </div>
      </div>
    </main>
  );
}
