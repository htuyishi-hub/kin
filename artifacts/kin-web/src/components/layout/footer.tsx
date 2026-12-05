import { Link } from "wouter";
import { ShieldCheck, MapPin, Mail, Users } from "lucide-react";
import { KinnLogo } from "@/components/KinnLogo";
import { useTranslation } from "@workspace/i18n";

export function Footer() {
  const { t } = useTranslation();
  return (
    <footer className="bg-ink border-t border-divider py-14 md:py-20">
      <div className="container mx-auto px-4 lg:px-8 grid grid-cols-1 md:grid-cols-4 gap-10">
        <div className="col-span-1 md:col-span-2 space-y-4">
          <Link href="/" className="flex items-center gap-2.5 font-serif text-3xl font-bold text-bone"><KinnLogo size={36}/><span>kinn</span></Link>
          <p className="text-bone-dim max-w-md text-sm leading-relaxed">Abantu bawe bari hano. A relationship and social-discovery platform built for real people, meaningful dates and community.</p>
          <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-bone-dim">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-night border border-divider"><MapPin className="w-3.5 h-3.5 text-gold"/>Kigali · Huye · Rubavu · Musanze</span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-night border border-divider"><ShieldCheck className="w-3.5 h-3.5 text-emerald-400"/>{t("marriage.price")} · {t("marriage.duration")}</span>
          </div>
        </div>

        <div className="space-y-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-bone">Discover KINN</h4>
          <ul className="space-y-2.5 text-sm text-bone-dim">
            <li><Link href="/features" className="hover:text-gold transition-colors">All features</Link></li>
            <li><Link href="/features/discover" className="hover:text-gold transition-colors">Discover & matching</Link></li>
            <li><Link href="/features/social" className="hover:text-gold transition-colors">KINN Social</Link></li>
            <li><Link href="/features/group-dating" className="inline-flex items-center gap-1.5 hover:text-gold transition-colors"><Users className="w-3.5 h-3.5"/>Group dating</Link></li>
            <li><Link href="/features/voice-video-calls" className="hover:text-gold transition-colors">Voice & video calls</Link></li>
            <li><Link href="/features/marriage-room" className="hover:text-gold transition-colors">Marriage Room</Link></li>
            <li><Link href="/features/verification" className="hover:text-gold transition-colors">Verification</Link></li>
          </ul>
        </div>

        <div className="space-y-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-bone">Trust & get started</h4>
          <ul className="space-y-2.5 text-sm text-bone-dim">
            <li><Link href="/features/privacy-safety" className="hover:text-gold transition-colors">Privacy & safety</Link></li>
            <li><Link href="/terms" className="hover:text-gold transition-colors">Terms of Service</Link></li>
            <li><Link href="/download" className="hover:text-gold transition-colors text-gold font-medium">Download Android APK</Link></li>
            <li><a href="https://app.kinn.ink" className="hover:text-gold transition-colors">Open Web App</a></li>
            <li><a href="mailto:tuyishimirehonore3@gmail.com" className="inline-flex items-center gap-1.5 hover:text-gold transition-colors"><Mail className="w-3.5 h-3.5"/><span>Support</span></a></li>
          </ul>
        </div>
      </div>
      <div className="container mx-auto px-4 lg:px-8 mt-12 pt-8 border-t border-divider flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-bone-ghost">
        <p>© 2026 kinn. All rights reserved.</p><p>Built for real connections 🇷🇼 · 18+ Community</p>
      </div>
    </footer>
  );
}