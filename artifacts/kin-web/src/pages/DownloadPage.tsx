import React from "react";
import { Link } from "wouter";
import { Download, ExternalLink, Smartphone, Apple, Monitor, Laptop } from "lucide-react";

// GitHub's latest-release redirect always serves the APK from the newest published KINN build.
const LATEST_APK_URL =
  "https://github.com/htuyishi-hub/kin/releases/latest/download/app-release.apk";
const LATEST_RELEASE_URL = "https://github.com/htuyishi-hub/kin/releases/latest";
const API_BASE_URL = import.meta.env.VITE_API_URL?.replace(/\\/+$/, "");

const upcomingPlatforms = [
  { name: "Apple", detail: "iPhone and iPad", icon: Apple },
  { name: "Windows", detail: "Desktop application", icon: Monitor },
  { name: "Linux", detail: "Desktop application", icon: Laptop },
];

export default function DownloadPage() {
  return (
    <main className="min-h-screen bg-night text-bone pt-24 pb-20">
      <div className="container mx-auto px-4 max-w-3xl">
        <div className="text-center mb-12 space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gold/10 border border-gold/30 text-gold text-xs font-semibold uppercase tracking-wider">
            <Smartphone className="w-3.5 h-3.5" />
            <span>Platform availability</span>
          </div>
          <h1 className="font-serif text-4xl md:text-5xl font-bold text-bone">
            KINN is launching on <span className="text-gold">Android</span>
          </h1>
          <p className="text-bone-dim text-base max-w-lg mx-auto">
            Android is available now. Apple, Windows and Linux applications are coming soon.
          </p>
        </div>

        <section className="p-7 md:p-9 rounded-2xl bg-ink-raised border border-gold/30 shadow-xl space-y-6">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full uppercase tracking-wide">
              Available now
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
              Get the latest published Android release. The download link always points to the newest APK.
            </p>
          </div>
          <a
            href={LATEST_APK_URL}
            onClick={() => { if (API_BASE_URL) void fetch(`${API_BASE_URL}/api/download-events`, { method: "POST", keepalive: true }).catch(() => undefined); }}
            className="w-full py-4 px-5 rounded-xl bg-gold text-night font-bold text-base flex items-center justify-center gap-2 hover:bg-gold/90 transition-all shadow-lg"
          >
            <Download className="w-5 h-5" />
            <span>Download KINN for Android</span>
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
          <div className="space-y-2">
            <h2 className="font-serif text-2xl font-bold text-bone">More platforms are on the way</h2>
            <p className="text-sm text-bone-dim leading-relaxed">
              We are preparing KINN experiences for more of the devices and systems people use every day.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {upcomingPlatforms.map(({ name, detail, icon: Icon }) => (
              <div key={name} className="p-4 rounded-xl bg-night border border-divider space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Icon className="w-5 h-5 text-gold" />
                  <span className="text-[10px] font-bold uppercase tracking-wide text-gold bg-gold/10 border border-gold/20 px-2 py-1 rounded-full">
                    Coming soon
                  </span>
                </div>
                <div>
                  <h3 className="font-bold text-bone">{name}</h3>
                  <p className="text-xs text-bone-dim mt-1">{detail}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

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
