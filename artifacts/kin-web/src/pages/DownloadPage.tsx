import React, { useEffect, useState } from "react";
import { Link } from "wouter";
import { Download, ExternalLink, Smartphone, Apple, Monitor, Laptop, ArrowUpRight, Globe, CheckCircle2 } from "lucide-react";

const APP_URL = "https://app.kinn.ink/welcome";
const LATEST_APK_URL = "https://github.com/htuyishi-hub/kin/releases/latest/download/app-release.apk";
const LATEST_RELEASE_URL = "https://github.com/htuyishi-hub/kin/releases/latest";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

const platforms = [
  { name: "Android", detail: "Install KINN on an Android phone or tablet. Chrome can show the install prompt; otherwise use the browser menu and choose Install app or Add to Home screen.", icon: Smartphone, label: "Install on Android" },
  { name: "iPhone", detail: "On iPhone, open KINN in Safari, tap Share, then choose Add to Home Screen. iOS completes the installation from Safari.", icon: Apple, label: "Install on iPhone" },
  { name: "iPad", detail: "On iPad, open KINN in Safari, tap Share, then choose Add to Home Screen.", icon: Apple, label: "Install on iPad" },
  { name: "Windows", detail: "Use Edge or Chrome. Choose Install KINN from the address bar install icon or the browser menu.", icon: Monitor, label: "Install on Windows" },
  { name: "Mac", detail: "In Safari, choose File → Add to Dock. Chrome also offers Install KINN from its menu.", icon: Laptop, label: "Install on Mac" },
  { name: "Linux", detail: "In Chrome or another supported Chromium browser, open the browser menu and choose Install KINN.", icon: Laptop, label: "Install on Linux" },
];

export default function DownloadPage() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [selectedPlatform, setSelectedPlatform] = useState<string | null>(null);
  const [installMessage, setInstallMessage] = useState("");

  useEffect(() => {
    const captureInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", captureInstallPrompt);
    return () => window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
  }, []);

  const handleInstall = async (platform: string) => {
    setSelectedPlatform(platform);
    setInstallMessage("");
    if (!installPrompt) {
      setInstallMessage("Your browser has not offered an automatic install prompt. Follow the installation steps shown for this device. This button will not open the app.");
      return;
    }
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    setInstallPrompt(null);
    setInstallMessage(choice.outcome === "accepted"
      ? "The installation prompt was accepted. Follow your device's instructions to finish adding KINN."
      : "Installation was not completed. You can try again from your browser menu.");
  };

  return (
    <main className="min-h-screen bg-night text-bone pt-24 pb-20">
      <div className="container mx-auto px-4 max-w-4xl">
        <header className="text-center mb-12 space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gold/10 border border-gold/30 text-gold text-xs font-semibold uppercase tracking-wider">
            <Download className="w-3.5 h-3.5" /><span>Ready for your device</span>
          </div>
          <h1 className="font-serif text-4xl md:text-5xl font-bold text-bone">
            Get KINN on <span className="text-gold">your device</span>
          </h1>
          <p className="text-bone-dim text-base max-w-2xl mx-auto">
            Install KINN on your device, or choose to open it in your browser. Installing and opening are separate actions.
          </p>
        </header>

        <section className="p-6 md:p-8 rounded-2xl bg-ink-raised border border-gold/30 shadow-xl space-y-5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full uppercase tracking-wide">PWA available</span>
            <span className="text-xs text-bone-ghost">Phones · Tablets · Computers</span>
          </div>
          <div>
            <h2 className="font-serif text-2xl font-bold text-bone">KINN Lite</h2>
            <p className="mt-2 text-sm text-bone-dim leading-relaxed">Add KINN to your device for an app-like experience. Where automatic installation is unavailable, we'll show the steps instead of sending you into the app.</p>
          </div>
          <button type="button" onClick={() => handleInstall("your device")} className="w-full py-4 px-5 rounded-xl bg-gold text-night font-bold text-base flex items-center justify-center gap-2 hover:bg-gold/90 transition-all shadow-lg">
            <Download className="w-5 h-5" /><span>Install KINN Lite</span>
          </button>
          <a href={APP_URL} target="_blank" rel="noopener noreferrer" className="w-full py-3.5 px-5 rounded-xl border border-bone-ghost/40 text-bone font-semibold text-base flex items-center justify-center gap-2 hover:bg-white/5 transition-all">
            <Globe className="w-5 h-5"/><span>Open KINN in browser</span><ExternalLink className="w-4 h-4"/>
          </a>
          {installMessage && (
            <p role="status" className="rounded-xl border border-gold/30 bg-gold/10 p-4 text-sm leading-relaxed text-bone-dim">{installMessage}</p>
          )}
        </section>

        <section className="mt-8 p-6 md:p-8 rounded-2xl bg-ink-raised border border-divider shadow-xl space-y-5">
          <div className="space-y-2">
            <h2 className="font-serif text-2xl font-bold text-bone">Choose your device</h2>
            <p className="text-sm text-bone-dim">The install button starts the browser's installation flow when supported. Otherwise, it displays the exact next steps here.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {platforms.map(({ name, detail, icon: Icon, label }) => (
              <article key={name} className="p-4 rounded-xl bg-night border border-divider space-y-3">
                <div className="flex items-center gap-3"><Icon className="w-5 h-5 text-gold"/><h3 className="font-bold text-bone">{name}</h3></div>
                <p className="text-sm text-bone-dim leading-relaxed">{detail}</p>
                <button type="button" onClick={() => handleInstall(name)} className="inline-flex items-center gap-2 rounded-full border border-gold/40 px-4 py-2 text-sm font-bold text-gold hover:bg-gold/10 transition-colors">{label}<Download className="w-4 h-4"/></button>
                {selectedPlatform === name && (
                  <p role="status" className="rounded-lg bg-gold/10 p-3 text-xs leading-relaxed text-bone-dim">{detail}</p>
                )}
              </article>
            ))}
          </div>
        </section>

        <section className="mt-8 p-6 md:p-8 rounded-2xl bg-ink-raised border border-divider shadow-xl space-y-5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h2 className="font-serif text-2xl font-bold text-bone">Dedicated Android app</h2>
            <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full uppercase tracking-wide">APK available</span>
          </div>
          <p className="text-sm text-bone-dim leading-relaxed">Prefer the dedicated Android application? This link downloads the APK file; it does not open the PWA.</p>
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
