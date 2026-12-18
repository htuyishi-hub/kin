import React from "react";
import { Link } from "wouter";
import {
  ArrowRight, ArrowUpRight, EyeOff, Flame, Heart,
  LockKeyhole, MessageCircle, Mic, PauseCircle, ShieldCheck, Sparkles,
  Users, Video, Compass, Smartphone,
} from "lucide-react";
import { useTranslation } from "react-i18next";

const base = import.meta.env.BASE_URL;
const photos = ["couple1.jpg", "couple2.jpg", "couple3.jpg", "couple4.jpg", "couple5.jpg", "couple6.jpg"].map((name) => base + "images/" + name);

const experiences = [
  { slug: "discover", no: "01", label: "DISCOVER", title: "Meet beyond the usual swipe.", body: "Find people through intentions, interests, languages and the details that make someone memorable.", icon: Compass, tone: "coral", visual: "discover" },
  { slug: "social", no: "02", label: "KINN SOCIAL", title: "Your people. Your conversations. Your corner.", body: "A social space for stories, shared interests and conversations that can grow into something real.", icon: Users, tone: "mint", visual: "social" },
  { slug: "privacy-safety", no: "03", label: "YOUR PRIVACY", title: "Be seen on your terms.", body: "Turn on Incognito, manage who can find you, and keep control of the moments when you want a little space.", icon: EyeOff, tone: "violet", visual: "privacy" },
  { slug: "match-controls", no: "04", label: "SNOOZE & MATCH CONTROLS", title: "Pause the noise. Keep your peace.", body: "Need a break? Snooze is the softer way to step back. Return when you're ready, without making connection feel like a full-time job.", icon: PauseCircle, tone: "blue", visual: "snooze" },
  { slug: "golden-bid", no: "05", label: "GOLDEN BID", title: "Make one bold move unforgettable.", body: "A standout signal for someone who really caught your attention. More intention, without skipping mutual interest.", icon: Sparkles, tone: "gold", visual: "golden" },
  { slug: "rush", no: "06", label: "KINN RUSH", title: "Let the conversation do the talking.", body: "A little spontaneity, a focused conversation, and a mutual choice about what happens next.", icon: Flame, tone: "orange", visual: "rush" },
  { slug: "group-dating", no: "07", label: "DOUBLE DATE & HANGOUTS", title: "Bring your friends into the story.", body: "Meet as pairs or bring a crew. Shared plans make first introductions feel lighter.", icon: Users, tone: "mint", visual: "groups" },
  { slug: "voice-video-calls", no: "08", label: "VOICE & VIDEO", title: "Hear the smile. Feel the moment.", body: "Move from messages to private in-app voice and video conversations when it feels right.", icon: Video, tone: "violet", visual: "calls" },
];

function PrimaryCTA({ children = "Explore KINN" }: { children?: React.ReactNode }) {
  return <Link href="/download" className="kinn-cta inline-flex items-center justify-center gap-3 rounded-full bg-[#F15D50] px-8 py-4 text-base font-extrabold text-white shadow-[0_14px_40px_rgba(241,93,80,.32)] transition duration-300 hover:-translate-y-1 hover:bg-[#df4c42] focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-[#F15D50]">{children}<ArrowUpRight className="h-5 w-5"/></Link>;
}

function MiniVisual({ kind }: { kind: string }) {
  if (kind === "social") return <div className="kinn-social-ui">
    <div className="flex items-center justify-between"><span className="font-serif text-xl font-bold text-[#2c2020]">KINN <span className="text-[#ef6254]">social</span></span><span className="rounded-full bg-[#e6f4ee] px-3 py-1 text-[10px] font-bold text-[#227b65]">YOUR COMMUNITY</span></div>
    <div className="mt-5 grid grid-cols-[1.1fr_.9fr] gap-3">
      <div className="relative overflow-hidden rounded-2xl"><img src={photos[1]} alt="Friends sharing a moment" className="h-44 w-full object-cover"/><span className="absolute bottom-3 left-3 rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-[#302526]">A moment worth sharing</span></div>
      <div className="flex flex-col gap-3"><div className="rounded-2xl bg-[#fff0e8] p-3"><span className="text-[10px] font-bold uppercase tracking-widest text-[#d45b4e]">THE CONVERSATION</span><p className="mt-2 font-serif text-lg leading-tight text-[#302526]">What makes a place feel like home?</p><p className="mt-2 text-xs text-[#8a7472]">28 people joining in</p></div><div className="rounded-2xl bg-[#e8f2ed] p-3"><Users className="h-5 w-5 text-[#2c826c]"/><p className="mt-2 text-sm font-bold text-[#302526]">Find your circle</p><p className="text-xs text-[#786f6a]">Shared interests, real people.</p></div></div>
    </div>
    <div className="mt-4 flex items-center gap-2 text-xs font-bold text-[#6d5e5c]"><span className="h-2 w-2 rounded-full bg-[#ef6254]"/> STORIES <span className="h-2 w-2 rounded-full bg-[#2c826c]"/> COMMUNITY <span className="h-2 w-2 rounded-full bg-[#9a78ca]"/> INTERESTS</div>
  </div>;
  if (kind === "privacy") return <div className="kinn-phone-ui">
    <div className="flex items-center justify-between"><span className="font-bold text-[#302526]">Your visibility</span><LockKeyhole className="h-5 w-5 text-[#7356a8]"/></div>
    <div className="mt-5 space-y-3">
      <div className="flex items-center gap-3 rounded-2xl bg-[#f2eafb] p-4"><span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-[#7959ac]"><EyeOff/></span><div className="flex-1"><p className="font-bold text-[#302526]">Incognito mode</p><p className="text-xs text-[#7b6e80]">Choose when you appear</p></div><span className="h-6 w-11 rounded-full bg-[#7959ac] p-1"><span className="ml-auto block h-4 w-4 rounded-full bg-white"/></span></div>
      <div className="flex items-center gap-3 rounded-2xl bg-[#f8eee8] p-4"><span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-[#d65e50]"><ShieldCheck/></span><div><p className="font-bold text-[#302526]">Your boundaries</p><p className="text-xs text-[#7b6e80]">Block, report and manage access</p></div></div>
      <div className="rounded-2xl border border-dashed border-[#d8c8d7] p-3 text-center text-xs font-semibold text-[#7959ac]">YOU'RE IN CONTROL · ALWAYS</div>
    </div>
  </div>;
  if (kind === "snooze") return <div className="kinn-phone-ui text-center"><div className="mx-auto grid h-16 w-16 place-items-center rounded-[1.4rem] bg-[#e6efff] text-[#5279c9]"><PauseCircle className="h-9 w-9"/></div><p className="mt-5 text-xs font-bold uppercase tracking-[.2em] text-[#5279c9]">A LITTLE BREATHING ROOM</p><h3 className="mt-2 font-serif text-3xl font-semibold text-[#302526]">Take your time.</h3><p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-[#756b70]">Snooze your discovery when life gets busy. Come back when you're ready.</p><div className="mt-5 rounded-full bg-[#5279c9] px-5 py-3 text-sm font-bold text-white shadow-lg shadow-blue-200">Snooze is your pause button</div></div>;
  if (kind === "golden") return <div className="kinn-golden-ui"><div className="mx-auto grid h-20 w-20 place-items-center rounded-[1.8rem] bg-gradient-to-br from-[#ffe99a] to-[#e9a92e] text-[#79501a] shadow-xl shadow-amber-300/50"><Sparkles className="h-10 w-10"/></div><p className="mt-4 text-center text-[10px] font-black uppercase tracking-[.24em] text-[#a06a18]">GOLDEN BID</p><h3 className="mt-2 text-center font-serif text-3xl font-bold text-[#382718]">Stand out from the crowd.</h3><p className="mt-2 text-center text-sm text-[#866b4d]">One special signal. A mutual spark still makes the match.</p><div className="mt-5 rounded-full bg-[#33261b] px-5 py-3 text-center text-sm font-bold text-[#ffe7a0]">Send a Golden Bid <ArrowUpRight className="ml-1 inline h-4 w-4"/></div></div>;
  if (kind === "rush") return <div className="kinn-phone-ui text-center"><div className="mx-auto grid h-16 w-16 place-items-center rounded-[1.4rem] bg-[#fff0e3] text-[#f07a35]"><Flame className="h-9 w-9"/></div><p className="mt-5 text-xs font-bold uppercase tracking-[.2em] text-[#e87939]">KINN RUSH</p><h3 className="mt-2 font-serif text-3xl font-semibold text-[#302526]">No long intro. Just a real conversation.</h3><div className="mt-5 flex justify-center gap-2"><span className="rounded-full bg-[#fff0e3] px-3 py-2 text-xs font-bold text-[#bb683a]">Meet</span><span className="rounded-full bg-[#fff0e3] px-3 py-2 text-xs font-bold text-[#bb683a]">Talk</span><span className="rounded-full bg-[#fff0e3] px-3 py-2 text-xs font-bold text-[#bb683a]">Choose</span></div></div>;
  if (kind === "groups") return <div className="kinn-phone-ui"><div className="flex items-center justify-between"><span className="font-bold text-[#302526]">Make it a group thing</span><Users className="text-[#25836d]"/></div><div className="mt-5 grid grid-cols-2 gap-3">{[photos[2], photos[3]].map((src, i)=><div key={src} className="overflow-hidden rounded-2xl bg-[#e9f4ed]"><img src={src} alt={i===0?"Friends together":"A shared outing"} className="h-28 w-full object-cover"/><p className="p-3 text-xs font-bold text-[#315d4e]">{i===0?"Double Date":"Group Hangout"}</p></div>)}</div><p className="mt-4 text-sm leading-6 text-[#766c70]">Bring your people. Meet their people. Let the good stories begin.</p></div>;
  if (kind === "calls") return <div className="kinn-phone-ui text-center"><img src={photos[4]} alt="A warm shared moment" className="mx-auto h-32 w-32 rounded-full object-cover ring-8 ring-[#eee8f8]"/><p className="mt-4 font-serif text-2xl font-bold text-[#302526]">A voice changes everything.</p><div className="mt-5 flex justify-center gap-4"><span className="grid h-12 w-12 place-items-center rounded-full bg-[#e8e0f7] text-[#7356a8]"><Mic/></span><span className="grid h-12 w-12 place-items-center rounded-full bg-[#e1f1e9] text-[#27816a]"><Video/></span><span className="grid h-12 w-12 place-items-center rounded-full bg-[#fce6e1] text-[#d95d50]"><Heart/></span></div></div>;
  return <div className="kinn-discover-ui"><img src={photos[0]} alt="A couple enjoying time together" className="h-52 w-full rounded-[1.5rem] object-cover"/><div className="mt-4 flex items-center justify-between"><div><p className="font-serif text-2xl font-bold text-[#302526]">Meet someone new.</p><p className="text-xs text-[#847779]">More than a first impression.</p></div><span className="grid h-12 w-12 place-items-center rounded-full bg-[#fde5df] text-[#e45c50]"><Heart className="fill-current"/></span></div><div className="mt-4 flex gap-2"><span className="rounded-full bg-[#fce9e3] px-3 py-2 text-xs font-bold text-[#b95449]">Shared interests</span><span className="rounded-full bg-[#e5f3ed] px-3 py-2 text-xs font-bold text-[#2b826b]">Intentional</span></div></div>;
}

function ExperienceCard({ item, index }: { item: typeof experiences[number]; index: number }) {
  const Icon = item.icon;
  return <Link href={"/features/" + item.slug} className={"kinn-experience-card group tone-" + item.tone + (index === 1 ? " kinn-social-card" : "")}>
    <div className="relative z-10 flex items-center justify-between"><span className="text-[10px] font-black tracking-[.2em]">{item.no} / {item.label}</span><span className="grid h-11 w-11 place-items-center rounded-2xl bg-white/80 shadow-sm transition duration-300 group-hover:rotate-[-8deg] group-hover:scale-110"><Icon className="h-5 w-5"/></span></div>
    <div className="kinn-card-visual"><MiniVisual kind={item.visual}/></div>
    <div className="relative z-10 mt-6"><h3 className="max-w-lg font-serif text-3xl font-semibold leading-[1.05] tracking-tight md:text-4xl">{item.title}</h3><p className="mt-3 max-w-lg text-sm leading-6 opacity-75 md:text-base">{item.body}</p><span className="mt-5 inline-flex items-center gap-2 text-sm font-extrabold">Discover this feature <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-1 group-hover:-translate-y-1"/></span></div>
  </Link>;
}

export default function Home() {
  const { i18n } = useTranslation();
  const isRw = i18n.language === "rw";
  return <main className="kinn-home min-h-screen overflow-hidden bg-[#fff9f3] text-[#302526]">
    <section className="kinn-hero relative">
      <div className="kinn-hero-orb kinn-orb-one"/><div className="kinn-hero-orb kinn-orb-two"/>
      <div className="container relative z-10 mx-auto grid max-w-7xl items-center gap-12 px-4 pb-20 pt-28 lg:grid-cols-[.9fr_1.1fr] lg:px-8 lg:pb-28 lg:pt-32">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#e7c9bd] bg-white/80 px-4 py-2 text-[10px] font-black uppercase tracking-[.2em] text-[#b94f45] shadow-sm"><span className="h-2 w-2 animate-pulse rounded-full bg-[#27947f]"/>{isRw ? "Umubano wubakiye ku baturage ba Afurika" : "AFRICAN-FOCUSED CONNECTION"}</div>
          <h1 className="mt-7 font-serif text-6xl font-semibold leading-[.94] tracking-[-.055em] sm:text-7xl lg:text-[5.7rem]">{isRw ? <>Hura. Menyana. <em className="text-[#ed6255]">Uhuze.</em></> : <>Your world.<br/>Your people.<br/><em className="text-[#ed6255]">Your KINN.</em></>}</h1>
          <p className="mt-7 max-w-xl text-lg leading-8 text-[#6c5b5c] md:text-xl">{isRw ? "Yatekerejwe ku baturage bo muri Afurika, imico yabo n'uburyo bwabo bwo kubana. Menyana n'abantu, wubake ubucuti n'imibanire ifite ireme n'iyo mutuye kure." : "Built with African communities, cultures and ways of connecting in mind. Meet people, build friendships, explore relationships and create meaningful connections across distance."}</p>
          <div className="mt-9 flex flex-col gap-4 sm:flex-row sm:items-center"><PrimaryCTA>{isRw ? "Kuramo porogaramu ya Android" : "Download Android app"}</PrimaryCTA><Link href="/features" className="inline-flex items-center justify-center gap-2 rounded-full border border-[#d9c9c1] bg-white/75 px-7 py-4 text-sm font-extrabold text-[#423436] transition hover:-translate-y-1 hover:border-[#ed6255]">{isRw ? "Menya ibirimo" : "Explore every experience"} <ArrowRight className="h-4 w-4"/></Link></div>
          <div className="mt-7 flex flex-wrap gap-2 text-[10px] font-black uppercase tracking-[.12em]">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#e4f3eb] px-3 py-2 text-[#24785f]"><span className="h-2 w-2 rounded-full bg-[#27947f]"/> Android · Available now</span>
            <span className="rounded-full border border-[#e7c9bd] bg-white/70 px-3 py-2 text-[#8b7778]">Apple · Coming soon</span>
            <span className="rounded-full border border-[#e7c9bd] bg-white/70 px-3 py-2 text-[#8b7778]">Windows · Coming soon</span>
            <span className="rounded-full border border-[#e7c9bd] bg-white/70 px-3 py-2 text-[#8b7778]">Linux · Coming soon</span>
          </div>
          <div className="mt-9 flex flex-wrap gap-x-5 gap-y-3 text-xs font-bold text-[#897779]"><span className="inline-flex items-center gap-2"><Heart className="h-4 w-4 text-[#ed6255]"/> Meaningful connection</span><span className="inline-flex items-center gap-2"><Users className="h-4 w-4 text-[#268b76]"/> Real community</span><span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[#7959ac]"/> Your control</span></div>
        </div>
        <div className="kinn-hero-art relative mx-auto w-full max-w-[690px]">
          <div className="kinn-hero-photo"><img src={photos[0]} alt="A real couple sharing a joyful moment"/><div className="absolute inset-0 bg-gradient-to-t from-[#1e1717]/60 via-transparent to-transparent"/><div className="absolute bottom-6 left-6 right-6 text-white"><span className="text-[10px] font-black uppercase tracking-[.22em] text-white/75">A WORLD OF POSSIBILITY</span><p className="mt-2 max-w-sm font-serif text-3xl leading-tight md:text-4xl">The best connections start with a hello.</p></div></div>
          <div className="kinn-float-pill kinn-float-top"><span className="grid h-10 w-10 place-items-center rounded-full bg-[#fff0e8] text-[#e65e51]"><Sparkles/></span><div><p className="text-xs font-black text-[#332627]">A little more magic</p><p className="text-[10px] text-[#897779]">In every interaction</p></div></div>
          <div className="kinn-float-pill kinn-float-bottom"><span className="grid h-10 w-10 place-items-center rounded-full bg-[#e5f3ed] text-[#25836d]"><ShieldCheck/></span><div><p className="text-xs font-black text-[#332627]">Your space. Your rules.</p><p className="text-[10px] text-[#897779]">Privacy is part of the design</p></div></div>
          <div className="kinn-sparkle kinn-sparkle-one">✳</div><div className="kinn-sparkle kinn-sparkle-two">✦</div>
        </div>
      </div>
      <div className="kinn-marquee" aria-label="Discover, connect, express yourself, take control"><div className="kinn-marquee-track">{Array.from({length:2}).map((_,i)=><span key={i}>DISCOVER <b>✳</b> CONNECT <b>✳</b> BE YOURSELF <b>✳</b> FIND YOUR PEOPLE <b>✳</b> TAKE CONTROL <b>✳</b> MAKE A BOLD MOVE <b>✳</b></span>)}</div></div>
    </section>

    <section className="kinn-intro-section px-4 py-20 md:py-28">
      <div className="mx-auto max-w-7xl">
        <div className="grid gap-8 md:grid-cols-[.8fr_1.2fr] md:items-end"><div><p className="kinn-eyebrow">{isRw ? "YATEKEREJWE KU BANYAFURIKA" : "BUILT WITH AFRICAN COMMUNITIES IN MIND"}</p><h2 className="mt-4 max-w-md font-serif text-4xl font-semibold leading-tight md:text-5xl">Connection has more than one shape.</h2></div><p className="max-w-2xl text-lg leading-8 text-[#746466]">Across African communities, distance, busy lives and limited ways to meet can make connection harder. KINN creates more ways to meet, communicate and build relationships — whether people live close together or far apart.</p></div>
        <div className="mt-12 grid gap-4 md:grid-cols-3"><div className="kinn-pillar pillar-coral"><Heart/><h3>Find your spark</h3><p>Discover people with more context and more intention.</p></div><div className="kinn-pillar pillar-mint"><Users/><h3>Find your people</h3><p>Join conversations, share moments and grow your circle.</p></div><div className="kinn-pillar pillar-violet"><ShieldCheck/><h3>Stay in your power</h3><p>Shape your visibility and choose your own pace.</p></div></div>
      </div>
    </section>

    <section id="experiences" className="kinn-experiences-section px-4 py-20 md:py-28">
      <div className="mx-auto max-w-7xl">
        <div className="mb-12 flex flex-col gap-6 md:flex-row md:items-end md:justify-between"><div className="max-w-2xl"><p className="kinn-eyebrow">THE KINN EXPERIENCE</p><h2 className="mt-4 font-serif text-5xl font-semibold leading-[1.02] tracking-tight md:text-6xl">Little details.<br/><em className="text-[#ed6255]">Big difference.</em></h2><p className="mt-5 max-w-xl text-base leading-7 text-[#76686a] md:text-lg">Explore the experiences that make KINN feel different. Each one opens into its own guide, so you can see exactly what it's about.</p></div><Link href="/features" className="inline-flex shrink-0 items-center gap-2 self-start rounded-full border border-[#d8c9c2] bg-white px-5 py-3 text-sm font-extrabold transition hover:border-[#ed6255] md:self-auto">See all features <ArrowUpRight className="h-4 w-4"/></Link></div>
        <div className="grid gap-5 lg:grid-cols-2">{experiences.map((item,index)=><ExperienceCard key={item.slug} item={item} index={index}/>)}</div>
      </div>
    </section>

    <section className="kinn-social-feature relative overflow-hidden px-4 py-20 md:py-28">
      <div className="absolute -right-32 top-0 h-96 w-96 rounded-full bg-[#a7d7c3]/30 blur-3xl"/><div className="relative mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[1fr_1fr]">
        <div className="relative order-2 lg:order-1"><div className="kinn-social-showcase"><img src={photos[1]} alt="Friends enjoying a shared moment" className="h-72 w-full rounded-[2rem] object-cover md:h-[26rem]"/><div className="kinn-social-note"><span className="text-[10px] font-black uppercase tracking-[.18em] text-[#24836c]">KINN SOCIAL</span><p className="mt-2 font-serif text-2xl font-semibold text-[#302526]">The conversation doesn't stop at hello.</p><p className="mt-2 text-sm leading-6 text-[#75686a]">Share a moment. Find your circle. Be part of something.</p></div></div></div>
        <div className="relative order-1 lg:order-2"><p className="kinn-eyebrow">A SOCIAL WORLD THAT FEELS ALIVE</p><h2 className="mt-4 font-serif text-5xl font-semibold leading-[1.02] md:text-6xl">Not just profiles.<br/><em className="text-[#26866f]">A whole community.</em></h2><p className="mt-6 max-w-xl text-lg leading-8 text-[#6d6062]">KINN Social gives people more ways to show up. Follow the stories, join the conversations, discover shared interests and let connections happen naturally — without every interaction needing to start with a match.</p><ul className="mt-7 space-y-3 text-sm font-semibold text-[#4c4143]"><li className="flex items-center gap-3"><span className="grid h-8 w-8 place-items-center rounded-xl bg-[#e1f1e9] text-[#26866f]"><Sparkles className="h-4 w-4"/></span> Stories and moments worth sharing</li><li className="flex items-center gap-3"><span className="grid h-8 w-8 place-items-center rounded-xl bg-[#fff0e8] text-[#e45d50]"><MessageCircle className="h-4 w-4"/></span> Conversations around shared interests</li><li className="flex items-center gap-3"><span className="grid h-8 w-8 place-items-center rounded-xl bg-[#eee8f8] text-[#7959ac]"><Users className="h-4 w-4"/></span> More ways to find your people</li></ul><Link href="/features/social" className="kinn-cta mt-9 inline-flex items-center gap-3 rounded-full bg-[#267f6b] px-7 py-4 font-extrabold text-white shadow-xl shadow-emerald-900/15 transition hover:-translate-y-1 hover:bg-[#1e6e5c]">Step into KINN Social <ArrowUpRight/></Link></div>
      </div>
    </section>

    <section className="kinn-install-section px-4 py-20 md:py-28">
      <div className="kinn-install-card mx-auto max-w-7xl overflow-hidden rounded-[2.5rem] px-6 py-14 text-center md:px-12 md:py-20">
        <div className="relative z-10 mx-auto max-w-3xl"><div className="mx-auto grid h-16 w-16 place-items-center rounded-[1.4rem] bg-white/15 text-white backdrop-blur"><Smartphone className="h-8 w-8"/></div><p className="mt-6 text-xs font-black uppercase tracking-[.24em] text-white/75">YOUR NEXT CHAPTER STARTS HERE</p><h2 className="mt-4 font-serif text-5xl font-semibold leading-[1.02] text-white md:text-7xl">Ready to see what<br/><em className="text-[#ffe49b]">KINN feels like?</em></h2><p className="mx-auto mt-6 max-w-xl text-base leading-7 text-white/80 md:text-lg">Download the Android app to explore the experience and find your people.</p><div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row"><a href="/download" className="kinn-install-cta inline-flex items-center justify-center gap-3 rounded-full bg-white px-8 py-4 text-base font-black text-[#d94f45] shadow-2xl transition hover:-translate-y-1 hover:bg-[#fff1e8]">Download Android app <ArrowUpRight/></a></div><p className="mt-6 text-xs text-white/55">A better way to meet. At your pace.</p></div>
      </div>
    </section>
  </main>;
}
