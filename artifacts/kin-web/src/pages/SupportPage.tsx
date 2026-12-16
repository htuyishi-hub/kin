import React from "react";
import { Link } from "wouter";
import { ArrowUpRight, Mail, MessageCircle, ShieldCheck, HelpCircle } from "lucide-react";

export default function SupportPage() {
  return (
    <main className="min-h-screen bg-night text-bone pt-28 pb-24">
      <section className="container mx-auto px-4 lg:px-8 max-w-6xl">
        <div className="max-w-3xl mb-14">
          <p className="text-xs tracking-[.22em] font-bold text-gold uppercase mb-5">KINN support</p>
          <h1 className="text-5xl md:text-7xl font-bold leading-[1.02] tracking-tight mb-6">We're here to help you connect.</h1>
          <p className="text-lg md:text-xl text-bone-dim leading-relaxed">Find help with your account, matches, payments, privacy, safety and the features that make KINN yours.</p>
        </div>
        <div className="grid md:grid-cols-2 gap-5">
          <a href="mailto:tuyishimirehonore3@gmail.com?subject=KINN%20Support" className="rounded-3xl border border-gold/40 bg-ink p-8 hover:border-gold transition-colors">
            <div className="w-12 h-12 rounded-2xl bg-gold/10 flex items-center justify-center mb-6"><Mail className="w-6 h-6 text-gold"/></div>
            <h2 className="text-2xl font-bold mb-3">Contact support</h2>
            <p className="text-bone-dim leading-7 mb-6">Send our team a message about a technical issue, account question, payment or feature.</p>
            <span className="inline-flex items-center gap-2 text-gold font-bold">Email KINN support <ArrowUpRight className="w-4 h-4"/></span>
          </a>
          <Link href="/features/privacy-safety" className="rounded-3xl border border-divider bg-ink p-8 hover:border-gold/50 transition-colors">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 flex items-center justify-center mb-6"><ShieldCheck className="w-6 h-6 text-emerald-400"/></div>
            <h2 className="text-2xl font-bold mb-3">Safety & privacy</h2>
            <p className="text-bone-dim leading-7 mb-6">Learn about visibility, reporting, blocking and the controls that help you stay in charge.</p>
            <span className="inline-flex items-center gap-2 text-gold font-bold">Explore safety <ArrowUpRight className="w-4 h-4"/></span>
          </Link>
          <Link href="/features" className="rounded-3xl border border-divider bg-ink p-8 hover:border-gold/50 transition-colors">
            <div className="w-12 h-12 rounded-2xl bg-sky-500/10 flex items-center justify-center mb-6"><HelpCircle className="w-6 h-6 text-sky-400"/></div>
            <h2 className="text-2xl font-bold mb-3">Feature guide</h2>
            <p className="text-bone-dim leading-7 mb-6">Explore dedicated guides for discovery, Golden Bids, calls, group dating and more.</p>
            <span className="inline-flex items-center gap-2 text-gold font-bold">Browse feature guides <ArrowUpRight className="w-4 h-4"/></span>
          </Link>
          <Link href="/download" className="rounded-3xl border border-divider bg-ink p-8 hover:border-gold/50 transition-colors">
            <div className="w-12 h-12 rounded-2xl bg-violet-500/10 flex items-center justify-center mb-6"><MessageCircle className="w-6 h-6 text-violet-300"/></div>
            <h2 className="text-2xl font-bold mb-3">Download KINN for Android</h2>
            <p className="text-bone-dim leading-7 mb-6">Get the Android app to create your account, meet people and continue your conversations.</p>
            <span className="inline-flex items-center gap-2 text-gold font-bold">Download Android app <ArrowUpRight className="w-4 h-4"/></span>
          </Link>
        </div>
      </section>
    </main>
  );
}