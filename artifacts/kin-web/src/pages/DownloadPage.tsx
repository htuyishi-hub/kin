import React from "react";
import { Link } from "wouter";
import { Download, ExternalLink, Smartphone, Apple, Monitor, Laptop, Globe, ArrowUpRight } from "lucide-react";

const APP_URL = "https://app.kinn.ink/welcome";
const LATEST_APK_URL = "https://github.com/htuyishi-hub/kin/releases/latest/download/app-release.apk";
const LATEST_RELEASE_URL = "https://github.com/htuyishi-hub/kin/releases/latest";

const platforms = [
  { name: "iPhone & iPad", detail: "Install KINN from Safari using Share → Add to Home Screen.", icon: Apple, label: "Open KINN PWA", note: "The same lightweight PWA; no App Store app yet." },
  { name: "Android · KINN Lite", detail: "Install the lightweight KINN PWA from Chrome using Install app or Add to Home screen.", icon: Smartphone, label: "Open KINN Lite (PWA)", note: "Lightweight web installation." },
  { name: "Windows", detail: "Open KINN in Edge or Chrome and choose Install this site as an app.", icon: Monitor, label: "Open KINN for Windows", note: "Same PWA, installed from your browser." },
  { name: "macOS", detail: "Open KINN in Safari and choose File → Add to Dock, or use Chrome's Install option.", icon: Laptop, label: "Open KINN for Mac", note: "Same PWA, installed from your browser." },
  { name: "Linux", detail: "Open KINN in Chrome or another supported browser and choose Install app.", icon: Laptop, label: "Open KINN for Linux", note: "Same PWA, installed from your browser." },
];

export default function DownloadPage() {
  return (
    <main className="min-h-screen bg-night text-bone pt-24 pb-20">
      <div className="container mx-auto px-4 max-w-4xl">
        <header className="text-center mb-12 space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gold/10 border border-gold/30 text-gold text-xs font-semibold uppercase tracking-wider">
            <Globe className="w-3.5 h-3.5" /><span>One KINN experience across your devices</span>
          </div>
          <h1 className="font-serif text-4xl md:text-5xl font-bold text-bone">
            Get KINN on <span className="text-gold">your device</span>
          </h1>
          <p className="text-bone-dim text-base max-w-2xl mx-auto">
            Choose your device below. Today, each option opens the same lightweight KINN PWA; your browser provides the installation steps. Dedicated platform apps will replace these options as they become available.
          </p>
        </header>

        <section className="p-6 md:p-8 rounded-2xl bg-ink-raised border border-gold/30 shadow-xl space-y-5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full uppercase tracking-wide">Available now · PWA</span>
            <span className="text-xs text-bone-ghost">iOS · Android · Windows · macOS · Linux</span>
          </div>
          <div>
            <h2 className="font-serif text-2xl font-bold text-bone">KINN Lite · Progressive Web App</h2>
            <p className="mt-2 text-sm text-bone-dim leading-relaxed">One lightweight installation for phones, tablets and computers. Open it now, then use your browser's install option to add KINN to your home screen or desktop.</p>
          </div>
          <a href={APP_URL} className="w-full py-4 px-5 rounded-xl bg-gold text-night font-bold text-base flex items-center justify-center gap-2 hover:bg-gold/90 transition-all shadow-lg">
            <Globe className="w-5 h-5" /><span>Open KINN PWA</span><ArrowUpRight className="w-4 h-4"/>
          </a>
        </section>

        <section className="mt-8 p-6 md:p-8 rounded-2xl bg-ink-raised border border-divider shadow-xl space-y-5">
          <div className="space-y-2">
            <h2 className="font-serif text-2xl font-bold text-bone">Choose your device</h2>
            <p className="text-sm text-bone-dim">Every button below opens the same PWA for now. Follow the short installation instructions for your device.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {platforms.map(({ name, detail, icon: Icon, label, note }) => (
              <article key={name} className="p-4 rounded-xl bg-night border border-divider space-y-3">
                <div className="flex items-center gap-3"><Icon className="w-5 h-5 text-gold"/><h3 className="font-bold text-bone">{name}</h3></div>
                <p className="text-sm text-bone-dim leading-relaxed">{detail}</p>
                <a href={APP_URL} className="inline-flex items-center gap-2 rounded-full border border-gold/40 px-4 py-2 text-sm font-bold text-gold hover:bg-gold/10 transition-colors">{label}<ArrowUpRight className="w-4 h-4"/></a>
                <p className="text-xs text-bone-ghost">{note}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-8 p-6 md:p-8 rounded-2xl bg-ink-raised border border-divider shadow-xl space-y-5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h2 className="font-serif text-2xl font-bold text-bone">Dedicated Android app</h2>
            <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full uppercase tracking-wide">APK available</span>
          </div>
          <p className="text-sm text-bone-dim leading-relaxed">Prefer the dedicated Android application instead of the PWA? Download the published Android APK separately.</p>
          <a href={LATEST_APK_URL} className="w-full py-4 px-5 rounded-xl border border-gold/40 text-gold font-bold text-base flex items-center justify-center gap-2 hover:bg-gold/10 transition-all">
            <Download className="w-5 h-5"/><span>Download Android app (APK)</span>
          </a>
          <a href={LATEST_RELEASE_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 w-full text-sm text-bone-dim hover:text-gold transition-colors">
            <span>View release history and build notes</span><ExternalLink className="w-3.5 h-3.5"/>
          </a>
        </section>

        <div className="text-center pt-8 mt-8 border-t border-divider">
          <Link href="/" className="px-6 py-2.5 text-sm rounded-full border border-bone-ghost/60 text-bone hover:bg-bone hover:text-night transition-colors">Back to KINN</Link>
        </div>
      </div>
    </main>
  );
}
