import React from "react";
import { Link } from "wouter";
import { Download, ExternalLink, Smartphone, Apple, Monitor, Laptop, Globe, Share, PlusSquare, Chrome } from "lucide-react";

const APP_URL = "https://app.kinn.ink/welcome";
const LATEST_APK_URL = "https://github.com/htuyishi-hub/kin/releases/latest/download/app-release.apk";
const LATEST_RELEASE_URL = "https://github.com/htuyishi-hub/kin/releases/latest";

const installGuides = [
  { name: "iPhone & iPad", detail: "Open KINN in Safari. Tap Share, then Add to Home Screen.", icon: Apple, note: "No App Store download required" },
  { name: "Android", detail: "Open KINN in Chrome. Tap Install app, or use the menu and choose Add to Home screen.", icon: Smartphone, note: "PWA works alongside the native APK" },
  { name: "Windows", detail: "Open KINN in Chrome or Edge. Use the install icon in the address bar, or choose Install this site as an app.", icon: Monitor, note: "Installs as a desktop app" },
  { name: "Mac", detail: "Open KINN in Safari and choose File → Add to Dock, or use Chrome's Install option.", icon: Apple, note: "Works on supported modern browsers" },
  { name: "Linux", detail: "Open KINN in Chrome or Edge. Use the browser's Install page/app option.", icon: Laptop, note: "Runs as an installed web app" },
];

export default function DownloadPage() {
  return (
    <main className="min-h-screen bg-night text-bone pt-24 pb-20">
      <div className="container mx-auto px-4 max-w-4xl">
        <div className="text-center mb-12 space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gold/10 border border-gold/30 text-gold text-xs font-semibold uppercase tracking-wider">
            <Globe className="w-3.5 h-3.5" /><span>Available across your devices</span>
          </div>
          <h1 className="font-serif text-4xl md:text-5xl font-bold text-bone">
            Get KINN on <span className="text-gold">your device</span>
          </h1>
          <p className="text-bone-dim text-base max-w-2xl mx-auto">
            Use KINN in your browser or install it on your home screen. The lightweight web app works across phones, tablets and computers—no app store required.
          </p>
        </div>

        <section className="p-7 md:p-9 rounded-2xl bg-ink-raised border border-gold/30 shadow-xl space-y-6">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full uppercase tracking-wide">Available now · PWA</span>
            <span className="text-xs text-bone-ghost">iOS · Android · Windows · macOS · Linux</span>
          </div>
          <div className="space-y-2">
            <h2 className="font-serif text-2xl font-bold text-bone">KINN for every screen</h2>
            <p className="text-sm text-bone-dim leading-relaxed">
              Open the KINN web app on your device. Add it to your home screen or desktop for an app-like experience, with quick access whenever you need it.
            </p>
          </div>
          <a href={APP_URL} className="w-full py-4 px-5 rounded-xl bg-gold text-night font-bold text-base flex items-center justify-center gap-2 hover:bg-gold/90 transition-all shadow-lg">
            <Globe className="w-5 h-5" /><span>Open KINN</span><ExternalLink className="w-4 h-4" />
          </a>
          <p className="text-xs text-bone-ghost text-center">No installation needed to get started. Installation steps are below.</p>
        </section>

        <section className="mt-8 p-7 md:p-9 rounded-2xl bg-ink-raised border border-divider shadow-xl space-y-5">
          <div className="space-y-2">
            <h2 className="font-serif text-2xl font-bold text-bone">Install KINN on your device</h2>
            <p className="text-sm text-bone-dim leading-relaxed">The exact wording may vary slightly by browser version.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {installGuides.map(({ name, detail, icon: Icon, note }) => (
              <div key={name} className="p-4 rounded-xl bg-night border border-divider space-y-3">
                <div className="flex items-center gap-3"><Icon className="w-5 h-5 text-gold" /><h3 className="font-bold text-bone">{name}</h3></div>
                <p className="text-sm text-bone-dim leading-relaxed">{detail}</p>
                <p className="text-xs text-gold">{note}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-bone-ghost">If your browser does not offer installation, you can still use KINN directly at app.kinn.ink.</p>
        </section>

        <section className="mt-8 p-7 md:p-9 rounded-2xl bg-ink-raised border border-divider shadow-xl space-y-5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h2 className="font-serif text-2xl font-bold text-bone">Native Android app</h2>
            <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full uppercase tracking-wide">Available now</span>
          </div>
          <p className="text-sm text-bone-dim leading-relaxed">Prefer the dedicated Android app? Download the latest published APK. This is separate from the installable PWA.</p>
          <a href={LATEST_APK_URL} className="w-full py-4 px-5 rounded-xl border border-gold/40 text-gold font-bold text-base flex items-center justify-center gap-2 hover:bg-gold/10 transition-all">
            <Download className="w-5 h-5" /><span>Download Android APK</span>
          </a>
          <a href={LATEST_RELEASE_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 w-full text-sm text-bone-dim hover:text-gold transition-colors">
            <span>View release history and build notes</span><ExternalLink className="w-3.5 h-3.5" />
          </a>
        </section>

        <div className="text-center pt-8 mt-8 border-t border-divider">
          <Link href="/" className="px-6 py-2.5 text-sm rounded-full border border-bone-ghost/60 text-bone hover:bg-bone hover:text-night transition-colors">Back to KINN</Link>
        </div>
      </div>
    </main>
  );
}
