import React, { useEffect } from "react";
import { Link, useRoute } from "wouter";
import {
  ArrowRight, ArrowUpRight, BadgeCheck, Bell, Compass, Crown, Eye,
  Flame, Heart, Lock, MessageCircle, Mic, ShieldCheck, Sparkles,
  Users, Video, WandSparkles, PauseCircle, type LucideIcon,
} from "lucide-react";

type Feature = {
  slug: string;
  eyebrow: string;
  title: string;
  lead: string;
  icon: LucideIcon;
  accent: string;
  highlights: string[];
  steps: string[];
  promise: string;
};

const features: Feature[] = [
  { slug: "discover", eyebrow: "DISCOVER", title: "Meet people who fit your life.", lead: "A thoughtful discovery experience built around more than a swipe. Explore people by intention, language, interests and the things that make a connection feel natural.", icon: Compass, accent: "from-amber-300/25 to-orange-500/5", highlights: ["Intentions, languages and interests in one place", "Profiles with prompts, voice and meaningful details", "A discovery experience designed for real compatibility"], steps: ["Set the kind of connection you are open to", "Explore profiles with context that matters", "Like someone and start with a better conversation"], promise: "Less guessing. More meaningful introductions." },
  { slug: "profiles", eyebrow: "YOUR PROFILE", title: "A profile with a little more you.", lead: "Show the person behind the pictures. Add your story, the languages you speak, your interests, prompts and the details people can actually connect with.", icon: Sparkles, accent: "from-fuchsia-300/20 to-amber-400/5", highlights: ["Photo collections you can arrange", "Profile prompts people can respond to", "Language, interest and relationship-intention details"], steps: ["Choose the photos that feel like you", "Answer prompts in your own voice", "Keep your profile fresh as life changes"], promise: "Make it easier for the right people to see you." },
  { slug: "likes", eyebrow: "LIKES & ADMIRERS", title: "Know when someone is interested.", lead: "Bring your incoming likes, standout interest and Golden Bids into one clear place, so you can choose who deserves a closer look.", icon: Heart, accent: "from-rose-300/25 to-amber-400/5", highlights: ["A dedicated place for people who like you", "Golden Bids stand out from regular likes", "Clear paths from mutual interest to a match"], steps: ["See who has shown interest", "Review profiles at your pace", "Connect when the interest is mutual"], promise: "A little less uncertainty around a first move." },
  { slug: "chat", eyebrow: "CONVERSATIONS", title: "Start with something worth answering.", lead: "KINN helps matches move beyond a simple hello with opening prompts, reactions, voice notes and thoughtful ways to plan a date.", icon: MessageCircle, accent: "from-sky-300/20 to-indigo-500/5", highlights: ["Two-sided opening-message exchange", "Voice notes and expressive reactions", "Date invitations after both people are ready"], steps: ["Match with someone you like", "Break the ice with a prompt or your own words", "Build momentum at a pace that feels right"], promise: "Better beginnings make better conversations." },
  { slug: "voice-video-calls", eyebrow: "VOICE & VIDEO", title: "Make the connection feel closer.", lead: "Move from messages to face-to-face conversation with in-app voice and video calls, without sharing your personal number.", icon: Video, accent: "from-violet-300/20 to-sky-500/5", highlights: ["Private in-app voice and video rooms", "Call controls for camera and microphone", "A free video allowance with optional extra time"], steps: ["Open an eligible match conversation", "Choose voice or video", "Talk in a private in-app room"], promise: "A more human way to get to know each other." },
  { slug: "social", eyebrow: "KINN SOCIAL", title: "A place to connect beyond dating.", lead: "Share moments, follow conversations and discover what is happening around your community. Social gives connection room to grow naturally.", icon: Users, accent: "from-emerald-300/20 to-teal-500/5", highlights: ["Stories and social posts", "Community conversations and reactions", "A dedicated group-dating direction"], steps: ["Share a moment or join a conversation", "Discover people and shared interests", "Take a connection from social to a date"], promise: "Connection is bigger than one profile at a time." },
  { slug: "group-dating", eyebrow: "DOUBLE DATE & GROUP HANGOUTS", title: "First dates are better with your people.", lead: "Pair up with one friend for a Double Date, or bring a bigger crew together around an activity. Discover other pairs and groups, match together, and start with a shared conversation.", icon: Users, accent: "from-lime-300/20 to-emerald-500/5", highlights: ["Double Date: invite a friend and browse pairs shown side by side", "One like from either person can start a mutual pair match", "A match opens a shared four-person conversation", "Move to a one-to-one chat with someone from the other pair", "Group Hangouts: create a larger crew around a specific activity and time", "Choose whether group profiles appear more often or are hidden"], steps: ["Choose Double Date for a pair or Group Hangout for a bigger crew", "Invite friends and complete your shared group profile", "Browse other pairs or groups in Discovery", "Like a group; when interest is mutual, everyone joins the group chat", "Agree on a plan together, with consent and safety controls"], promise: "Meet together. Make the first move together." },
  { slug: "rush", eyebrow: "KINN RUSH", title: "A little spontaneity. A real conversation.", lead: "Join a scheduled blind speed-date experience where the conversation comes first and the reveal happens only when both people choose it.", icon: Flame, accent: "from-orange-300/25 to-rose-500/5", highlights: ["Scheduled live speed-date sessions", "A short, focused conversation", "Mutual reveal and match controls"], steps: ["Join a live Rush session", "Meet someone through conversation", "Choose together whether to reveal and match"], promise: "Let personality make the first impression." },
  { slug: "marriage-room", eyebrow: "MARRIAGE ROOM", title: "Make room for serious intentions.", lead: "A dedicated space for people who are intentional about finding a life partner, with a more focused relationship journey.", icon: Crown, accent: "from-amber-200/25 to-yellow-500/5", highlights: ["A dedicated serious-relationship space", "Clear intention and profile context", "A focused experience for people seeking commitment"], steps: ["Choose serious relationship intentions", "Explore the dedicated space", "Build a connection with clarity and care"], promise: "For people who know what they are looking for." },
  { slug: "golden-bid", eyebrow: "GOLDEN BID", title: "Make your interest impossible to miss.", lead: "A Golden Bid is KINN's standout way to show someone you are especially interested. It places your intention in front of them with a distinct signal, without skipping the need for a mutual match.", icon: Sparkles, accent: "from-amber-300/25 to-yellow-500/5", highlights: ["A standout signal alongside your like", "A dedicated place for incoming Golden Bids", "Clear sender and recipient status", "A mutual match is still required before chat"], steps: ["Find someone you would really like to meet", "Send a Golden Bid from their profile", "They see your standout interest in Likes", "If they like you back, start the conversation"], promise: "Show genuine interest with a little more intention." },
  { slug: "secret-crush", eyebrow: "SECRET CRUSH", title: "A little hint. A possible spark.", lead: "Let someone know they have caught your attention without turning a private feeling into a public announcement.", icon: Eye, accent: "from-pink-300/20 to-violet-500/5", highlights: ["A discreet way to express interest", "A reveal only when interest is mutual", "A gentle path from curiosity to connection"], steps: ["Choose someone you are interested in", "Send a private signal", "Discover a mutual spark if they respond too"], promise: "A brave little move, with privacy built in." },
  { slug: "verification", eyebrow: "OPTIONAL VERIFICATION", title: "A useful signal, never a gate to connection.", lead: "KINN offers optional live-photo review so people can see when a profile has completed an identity check. Everyone can take part in the experience unless there is a safety reason to restrict an account.", icon: BadgeCheck, accent: "from-cyan-300/20 to-emerald-500/5", highlights: ["Optional front-camera live-photo review", "Clear status on profiles after review", "Reporting and safety tools for everyone"], steps: ["Choose whether to submit a live front-camera photo", "The review team checks the submission", "Your profile badge updates when the review is complete"], promise: "More context. Equal access. Better boundaries." },
  { slug: "privacy-safety", eyebrow: "PRIVACY & SAFETY", title: "Your boundaries belong in the product.", lead: "Control who can find you, how you appear and what happens when you need support. Safety is part of the experience, not a footnote.", icon: ShieldCheck, accent: "from-emerald-300/20 to-cyan-500/5", highlights: ["Profile visibility and incognito controls", "Hide, block, report and account controls", "Privacy-aware matching and moderation"], steps: ["Choose the visibility that feels right", "Manage unwanted contact with clear controls", "Report concerns and use support pathways"], promise: "Meet people while staying in control." },
  { slug: "match-controls", eyebrow: "SNOOZE & MATCH CONTROLS", title: "Pause the noise. Keep your peace.", lead: "Life moves in seasons. Snooze gives you room to step back from discovery when you need a breather, while match controls help you manage timing and keep promising conversations moving.", icon: PauseCircle, accent: "from-indigo-300/20 to-amber-400/5", highlights: ["Snooze discovery when you want a break", "Manage opening-message windows", "Use available match extensions and revival options"], steps: ["Choose a pause when life gets busy", "Return to discovery when it feels right", "Manage active matches with clear timing controls"], promise: "Your pace is part of the experience." },
];

const featurePhotos: Record<string, string> = {
  discover: '/images/couple1.jpg', profiles: '/images/couple2.jpg', likes: '/images/couple3.jpg',
  chat: '/images/couple4.jpg', 'voice-video-calls': '/images/couple5.jpg', social: '/images/couple2.jpg',
  'group-dating': '/images/couple6.jpg', rush: '/images/couple3.jpg', 'marriage-room': '/images/couple1.jpg',
  'golden-bid': '/images/couple4.jpg', 'secret-crush': '/images/couple5.jpg',
  verification: '/images/couple6.jpg', 'privacy-safety': '/images/couple2.jpg', 'match-controls': '/images/couple3.jpg',
};

function FeatureCard({ feature, index }: { feature: Feature; index: number }) {
  const Icon = feature.icon;
  const featured = ["social", "privacy-safety", "match-controls", "golden-bid"].includes(feature.slug);
  return (
    <Link href={`/features/${feature.slug}`} className={`kinn-scroll-reveal kinn-feature-tile group relative isolate flex min-h-[390px] flex-col overflow-hidden rounded-[2rem] border border-white/10 bg-[#2b2027] p-6 shadow-[0_18px_55px_rgba(0,0,0,.22)] transition duration-500 hover:-translate-y-2 hover:border-white/25 hover:shadow-[0_30px_75px_rgba(0,0,0,.32)] md:p-7 ${featured ? "kinn-feature-tile-featured" : ""}`}>
      <div className={`kinn-feature-glow absolute inset-0 -z-10 bg-gradient-to-br ${feature.accent} opacity-90`} />
      <div className="absolute -right-12 -top-14 -z-10 h-64 w-64 rounded-full border border-white/10 transition duration-700 group-hover:scale-125 group-hover:rotate-12" />
      <div className="flex items-center justify-between gap-3">
        <span className="rounded-full border border-white/15 bg-black/20 px-3 py-1.5 text-[11px] font-black tracking-[.16em] text-white">{String(index + 1).padStart(2, "0")} / {feature.eyebrow}</span>
        <span className="grid h-12 w-12 place-items-center rounded-2xl border border-white/20 bg-white/10 text-white shadow-lg backdrop-blur transition duration-300 group-hover:rotate-[-9deg] group-hover:scale-110"><Icon className="h-6 w-6"/></span>
      </div>
      <div className="relative my-7 flex min-h-[132px] flex-1 items-center justify-center">
        <div className="kinn-feature-orbit absolute h-36 w-36 rounded-full border border-white/20"/>
        <div className="kinn-feature-orbit kinn-feature-orbit-two absolute h-48 w-48 rounded-full border border-white/10"/>
        <div className="relative grid h-28 w-28 place-items-center rounded-[2rem] border border-white/30 bg-white/15 text-white shadow-[0_18px_45px_rgba(0,0,0,.2)] backdrop-blur-xl transition duration-500 group-hover:scale-110 group-hover:-rotate-6">
          <Icon className="h-14 w-14" strokeWidth={1.35}/>
        </div>
        <span className="absolute left-[8%] top-2 rounded-full border border-white/20 bg-black/20 px-3 py-2 text-[11px] font-bold leading-snug text-white backdrop-blur">{feature.highlights[0]}</span>
        <span className="absolute bottom-1 right-[3%] max-w-[65%] rounded-full border border-white/20 bg-black/25 px-3 py-2 text-[10px] font-bold text-white/90 backdrop-blur">{feature.highlights[1] || "Made for meaningful connection"}</span>
      </div>
      <div className="mt-auto">
        <h3 className="max-w-xl font-serif text-3xl font-semibold leading-[1.04] tracking-tight text-white md:text-[2rem]">{feature.title}</h3>
        <p className="mt-3 line-clamp-3 max-w-xl text-sm leading-6 text-white/90">{feature.lead}</p>
        <span className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-extrabold text-white transition group-hover:bg-white group-hover:text-[#211e27]">Explore this experience <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1"/></span>
      </div>
    </Link>
  );
}

function FeatureOverview() {
  const groups = [
    { title: "The KINN moves worth discovering first", description: "Stand out, take a breath, protect your space and make your next move feel intentional.", slugs: ["golden-bid", "match-controls", "privacy-safety", "secret-crush", "rush"] },
    { title: "Find people who feel like your people", description: "Discover profiles with more context, and see who is already interested.", slugs: ["discover", "profiles", "likes", "marriage-room"] },
    { title: "Turn a spark into something real", description: "From a better first message to shared experiences and face-to-face moments.", slugs: ["chat", "social", "voice-video-calls", "group-dating"] },
    { title: "Confidence comes standard", description: "Trust signals and support tools are here when you need them.", slugs: ["verification"] },
  ];
  return (
    <main className="kinn-feature-overview min-h-screen bg-[#fff9f3] pb-24 pt-28 text-[#302526]">
      <section className="container mx-auto max-w-7xl px-4 lg:px-8">
        <div className="relative mb-16 overflow-hidden rounded-[2.5rem] bg-[#302526] px-7 py-14 text-white shadow-[0_30px_80px_rgba(48,37,38,.22)] md:px-14 md:py-20">
          <div className="absolute -right-20 -top-28 h-96 w-96 rounded-full border border-white/10"/><div className="absolute -right-4 -top-12 h-64 w-64 rounded-full border border-white/10"/>
          <p className="relative text-xs font-black uppercase tracking-[.24em] text-[#ffb4a8]">THE KINN EXPERIENCE · 13 WAYS TO CONNECT</p>
          <h1 className="relative mt-5 max-w-4xl font-serif text-5xl font-semibold leading-[.98] tracking-tight md:text-7xl">A connection for every kind of <em className="text-[#ffb4a8]">you.</em></h1>
          <p className="relative mt-6 max-w-2xl text-base leading-7 text-white/75 md:text-lg">Explore every part of KINN—from the first discovery to deeper conversations, bold moves, shared experiences and the freedom to choose your own pace.</p>
          <a href="https://app.kinn.ink" className="relative mt-8 inline-flex items-center gap-3 rounded-full bg-[#f15d50] px-7 py-4 font-extrabold text-white shadow-xl shadow-black/20 transition hover:-translate-y-1 hover:bg-[#df4c42]">Step inside KINN <ArrowUpRight className="h-5 w-5"/></a>
        </div>
        {groups.map((group) => (
          <section key={group.title} className="kinn-scroll-reveal mb-16">
            <div className="mb-7 flex flex-col gap-2 md:flex-row md:items-end md:justify-between"><div><p className="text-[10px] font-black uppercase tracking-[.22em] text-[#d65c50]">EXPLORE THE POSSIBILITIES</p><h2 className="mt-2 font-serif text-3xl font-semibold md:text-4xl">{group.title}</h2></div><p className="max-w-md text-sm font-medium leading-6 text-[#554648]">{group.description}</p></div>
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{group.slugs.map((slug) => { const feature = features.find((item) => item.slug === slug); return feature ? <FeatureCard key={feature.slug} feature={feature} index={features.indexOf(feature)}/> : null; })}</div>
          </section>
        ))}
        <section className="container mx-auto max-w-7xl">
          <div className="kinn-feature-final relative overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-[#ef6255] via-[#d95462] to-[#7959ac] p-8 text-white shadow-[0_28px_70px_rgba(217,84,98,.24)] md:p-14">
            <div className="absolute -right-12 -top-24 h-80 w-80 rounded-full border border-white/20"/><div className="relative max-w-3xl"><p className="text-xs font-black uppercase tracking-[.22em] text-white/75">YOUR NEXT CHAPTER</p><h2 className="mt-4 font-serif text-4xl font-semibold leading-tight md:text-6xl">Don't just scroll past connection. Step into it.</h2><p className="mt-5 max-w-xl leading-7 text-white/80">Discover the tools, meet the community and find the kind of connection that feels like yours.</p><a href="https://app.kinn.ink" className="mt-8 inline-flex items-center gap-3 rounded-full bg-white px-7 py-4 font-extrabold text-[#d95462] shadow-xl transition hover:-translate-y-1">Explore KINN now <ArrowUpRight/></a></div>
          </div>
        </section>
      </section>
    </main>
  );
}

function FeatureDetail({ feature }: { feature: Feature }) {
  const Icon = feature.icon;
  useEffect(() => { document.title = `${feature.eyebrow} | KINN`; }, [feature]);
  return (
    <main className="min-h-screen bg-night text-bone pt-24">
      <section className="kinn-detail-hero relative overflow-hidden border-b border-divider">
        <div className={`absolute inset-0 bg-gradient-to-br ${feature.accent} opacity-80`} />
        <div className="absolute -right-24 -top-20 w-[34rem] h-[34rem] rounded-full border border-white/10" />
        <div className="absolute -right-8 top-0 w-[22rem] h-[22rem] rounded-full border border-white/10" />
        <div className="relative container mx-auto px-4 lg:px-8 max-w-7xl py-20 md:py-28">
          <Link href="/features" className="inline-flex items-center gap-2 text-sm text-bone-dim hover:text-gold mb-12">← All features</Link>
          <div className="grid lg:grid-cols-[1.1fr_.9fr] gap-14 items-center">
            <div>
              <p className="text-xs tracking-[.22em] font-bold text-gold uppercase mb-5">{feature.eyebrow}</p>
              <h1 className="text-5xl md:text-7xl font-bold leading-[1.02] tracking-tight mb-7 max-w-3xl">{feature.title}</h1>
              <p className="text-lg md:text-xl text-bone-dim leading-relaxed max-w-2xl mb-9">{feature.lead}</p>
              <div className="flex flex-wrap gap-3">
                <a href="https://app.kinn.ink" className="inline-flex items-center gap-2 rounded-full bg-gold text-night px-7 py-4 font-bold">Try KINN <ArrowUpRight className="w-4 h-4"/></a>
                <Link href="/support" className="inline-flex items-center gap-2 rounded-full border border-divider bg-ink/70 px-7 py-4 font-semibold hover:border-gold/50">Get support <ArrowUpRight className="w-4 h-4"/></Link>
              </div>
            </div>
            <div className="kinn-scroll-reveal relative">
              <div className="kinn-detail-photo-wrap">
                <img src={featurePhotos[feature.slug] || '/images/couple1.jpg'} alt="Black African couple sharing a genuine moment" className="kinn-detail-photo"/>
                <div className="kinn-detail-photo-caption"><span>{feature.eyebrow}</span><strong>{feature.promise}</strong></div>
              </div>
              <div className="kinn-detail-photo-stamp"><Icon className="h-5 w-5"/><span>THE KINN EXPERIENCE</span></div>
            </div>
          </div>
        </div>
      </section>
      {feature.slug === "marriage-room" && <section className="kinn-scroll-reveal bg-[#f7efe5] text-[#302526]">
        <div className="container mx-auto max-w-7xl px-4 py-16 lg:px-8 md:py-24">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-black uppercase tracking-[.24em] text-[#a66b35]">A more intentional kind of connection</p>
            <h2 className="mt-5 font-serif text-4xl font-semibold leading-tight md:text-6xl">Love with the future in mind.</h2>
            <p className="mt-6 text-lg leading-8 text-[#655653]">Marriage Room is for people who are ready to date with purpose. It gives serious intentions their own space, so the possibility of building a life together is part of the conversation from the beginning.</p>
          </div>
          <div className="mt-14 grid items-stretch gap-5 md:grid-cols-3">
            <article className="overflow-hidden rounded-[1.8rem] bg-white shadow-[0_16px_45px_rgba(48,37,38,.08)]">
              <img src="/images/couple2.jpg" alt="A couple sharing a thoughtful conversation" className="h-64 w-full object-cover"/>
              <div className="p-7"><p className="text-xs font-black uppercase tracking-[.18em] text-[#a66b35]">01 · Be clear</p><h3 className="mt-3 font-serif text-2xl font-semibold">Lead with intention.</h3><p className="mt-3 leading-7 text-[#655653]">Make it clear that you are exploring a serious relationship, and meet others who are approaching connection with similar purpose.</p></div>
            </article>
            <article className="overflow-hidden rounded-[1.8rem] bg-white shadow-[0_16px_45px_rgba(48,37,38,.08)]">
              <img src="/images/couple4.jpg" alt="A couple enjoying time together" className="h-64 w-full object-cover"/>
              <div className="p-7"><p className="text-xs font-black uppercase tracking-[.18em] text-[#a66b35]">02 · Get to know</p><h3 className="mt-3 font-serif text-2xl font-semibold">Look beyond the first impression.</h3><p className="mt-3 leading-7 text-[#655653]">Explore the person behind the profile—their values, hopes and the kind of partnership they want to build.</p></div>
            </article>
            <article className="overflow-hidden rounded-[1.8rem] bg-white shadow-[0_16px_45px_rgba(48,37,38,.08)]">
              <img src="/images/couple6.jpg" alt="A joyful couple spending time together outdoors" className="h-64 w-full object-cover"/>
              <div className="p-7"><p className="text-xs font-black uppercase tracking-[.18em] text-[#a66b35]">03 · Build together</p><h3 className="mt-3 font-serif text-2xl font-semibold">Let trust grow naturally.</h3><p className="mt-3 leading-7 text-[#655653]">Take time to talk, understand one another and decide together whether the connection has a future.</p></div>
            </article>
          </div>
        </div>
        <div className="border-y border-[#dfd0c0] bg-[#eee1d3]">
          <div className="container mx-auto grid max-w-7xl gap-10 px-4 py-16 lg:grid-cols-[.9fr_1.1fr] lg:items-center lg:px-8 md:py-20">
            <div><p className="text-xs font-black uppercase tracking-[.22em] text-[#a66b35]">What matters here</p><h2 className="mt-4 font-serif text-4xl font-semibold leading-tight md:text-5xl">A shared direction matters as much as a spark.</h2></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-[#d8c6b5] bg-white/70 p-5"><h3 className="font-bold">Honest intentions</h3><p className="mt-2 text-sm leading-6 text-[#655653]">Be open about seeking a committed, long-term partnership.</p></div>
              <div className="rounded-2xl border border-[#d8c6b5] bg-white/70 p-5"><h3 className="font-bold">Meaningful context</h3><p className="mt-2 text-sm leading-6 text-[#655653]">Use profile details and conversations to learn what matters to each other.</p></div>
              <div className="rounded-2xl border border-[#d8c6b5] bg-white/70 p-5"><h3 className="font-bold">Mutual choice</h3><p className="mt-2 text-sm leading-6 text-[#655653]">A serious intention never replaces mutual interest, comfort or consent.</p></div>
              <div className="rounded-2xl border border-[#d8c6b5] bg-white/70 p-5"><h3 className="font-bold">Your own pace</h3><p className="mt-2 text-sm leading-6 text-[#655653]">There is no deadline for deciding whether someone is right for you.</p></div>
            </div>
          </div>
        </div>
        <div className="container mx-auto max-w-5xl px-4 py-16 text-center lg:px-8 md:py-24">
          <p className="text-xs font-black uppercase tracking-[.22em] text-[#a66b35]">The Marriage Room promise</p>
          <h2 className="mx-auto mt-5 max-w-3xl font-serif text-4xl font-semibold leading-tight md:text-6xl">Not a race to the altar. A space to find the right person to walk beside.</h2>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-[#655653]">Marriage Room makes space for commitment-minded people to meet with clarity, care and room for something real to grow.</p>
        </div>
      </section>}
      {feature.slug === "social" && <section className="kinn-scroll-reveal container mx-auto grid max-w-7xl gap-6 px-4 py-16 lg:grid-cols-[1.05fr_.95fr] lg:px-8">
        <div className="overflow-hidden rounded-[2rem] border border-divider bg-ink p-5 shadow-xl"><img src="/images/couple2.jpg" alt="Friends sharing a moment" className="h-64 w-full rounded-[1.5rem] object-cover"/><div className="flex items-center justify-between py-5"><div><p className="text-xs font-bold uppercase tracking-widest text-emerald-500">KINN STORIES</p><h2 className="mt-2 font-serif text-3xl font-bold">A moment can start a conversation.</h2></div><Heart className="h-7 w-7 text-gold"/></div><div className="rounded-2xl bg-night p-5"><p className="text-xs font-bold uppercase tracking-widest text-gold">COMMUNITY QUESTION</p><p className="mt-2 font-serif text-2xl">What is one thing you wish more people knew about your community?</p><p className="mt-3 text-sm text-bone-dim">Join the conversation. Share a point of view. Find common ground.</p></div></div>
        <div className="flex flex-col justify-center rounded-[2rem] border border-divider bg-ink p-8"><p className="text-xs font-bold uppercase tracking-[.2em] text-gold">MORE THAN A MATCH</p><h2 className="mt-4 font-serif text-4xl font-bold leading-tight">A community that gives connection room to grow.</h2><p className="mt-5 leading-7 text-bone-dim">KINN Social is where people can share moments, follow conversations and discover common interests. Not every introduction needs to begin with a swipe or a match.</p><div className="mt-7 space-y-3">{["Stories and everyday moments","Community posts and reactions","Shared interests and new conversations"].map((item) => <div key={item} className="rounded-xl border border-divider bg-night p-4 font-semibold">{item}</div>)}</div></div>
      </section>}
      {feature.slug === "match-controls" && <section className="kinn-scroll-reveal container mx-auto grid max-w-7xl gap-6 px-4 py-16 md:grid-cols-2 lg:px-8"><div className="rounded-[2rem] border border-divider bg-ink p-8"><PauseCircle className="h-10 w-10 text-gold"/><p className="mt-5 text-xs font-bold uppercase tracking-widest text-gold">SNOOZE</p><h2 className="mt-3 font-serif text-3xl font-bold">Take a breather. Come back on your terms.</h2><p className="mt-4 leading-7 text-bone-dim">When you need a little space, Snooze gives you a way to pause discovery instead of feeling like you have to keep showing up every day.</p></div><div className="rounded-[2rem] border border-divider bg-ink p-8"><Bell className="h-10 w-10 text-gold"/><p className="mt-5 text-xs font-bold uppercase tracking-widest text-gold">MATCH CONTROLS</p><h2 className="mt-3 font-serif text-3xl font-bold">Keep a good conversation moving.</h2><p className="mt-4 leading-7 text-bone-dim">Manage opening windows, extensions and eligible revival options with clearer timing and fewer missed moments.</p></div></section>}
      {feature.slug === "group-dating" && <section className="kinn-scroll-reveal container mx-auto px-4 lg:px-8 max-w-7xl py-16 grid md:grid-cols-2 gap-6">
        <div className="rounded-3xl border border-gold/30 bg-ink p-8">
          <p className="text-xs tracking-[.2em] text-gold font-bold mb-3">DOUBLE DATE</p>
          <h2 className="text-3xl font-bold mb-4">You + your friend. Them + their friend.</h2>
          <p className="text-bone-dim leading-7 mb-6">Both people appear side by side in Discovery. Either person can send the pair's like. When the other pair likes back, all four people enter the same group chat. You can also move to a direct conversation with one person from the other pair.</p>
          <div className="grid grid-cols-2 gap-3"><div className="rounded-2xl bg-night border border-divider p-4 text-center"><Users className="w-7 h-7 text-gold mx-auto mb-2"/><span className="text-sm font-semibold">Your pair</span></div><div className="rounded-2xl bg-night border border-divider p-4 text-center"><Users className="w-7 h-7 text-gold mx-auto mb-2"/><span className="text-sm font-semibold">Their pair</span></div></div>
        </div>
        <div className="rounded-3xl border border-divider bg-ink p-8">
          <p className="text-xs tracking-[.2em] text-gold font-bold mb-3">GROUP HANGOUTS</p>
          <h2 className="text-3xl font-bold mb-4">A whole crew. A plan worth making.</h2>
          <p className="text-bone-dim leading-7 mb-6">Invite at least two friends and choose an activity and time. Browse other groups with plans, match as groups and continue in a shared conversation.</p>
          <div className="flex flex-wrap gap-2">{["Karaoke","Mini-golf","A night out","Coffee & games"].map((item) => <span key={item} className="px-3 py-2 rounded-full bg-night border border-divider text-sm">{item}</span>)}</div>
        </div>
      </section>}
      <section className="kinn-scroll-reveal container mx-auto px-4 lg:px-8 max-w-7xl py-20 md:py-28 grid lg:grid-cols-2 gap-14">
        <div><p className="text-xs tracking-[.2em] uppercase text-gold font-bold mb-4">Why it matters</p><h2 className="text-3xl md:text-5xl font-bold leading-tight mb-7">Designed around the way people actually connect.</h2><p className="text-bone-dim leading-7">{feature.promise} KINN brings the right tools together in one considered experience, so you can spend less time navigating and more time connecting.</p></div>
        <div className="space-y-4">{feature.highlights.map((item, index) => <div key={item} className="flex gap-4 rounded-2xl border border-divider bg-ink/60 p-5"><span className="w-9 h-9 shrink-0 rounded-xl bg-gold/10 text-gold flex items-center justify-center font-bold">0{index+1}</span><p className="text-base md:text-lg font-medium leading-7">{item}</p></div>)}</div>
      </section>
      <section className="kinn-scroll-reveal bg-ink border-y border-divider py-20 md:py-24">
        <div className="container mx-auto px-4 lg:px-8 max-w-7xl">
          <div className="max-w-2xl mb-12"><p className="text-xs tracking-[.2em] uppercase text-gold font-bold mb-4">How it comes together</p><h2 className="text-3xl md:text-5xl font-bold">Three simple moves.</h2></div>
          <div className="grid md:grid-cols-3 gap-5">{feature.steps.map((step, index) => <div key={step} className="rounded-3xl border border-divider bg-night p-7"><span className="text-4xl font-serif text-gold/70">0{index+1}</span><p className="text-lg font-semibold mt-8 leading-7">{step}</p></div>)}</div>
        </div>
      </section>
      <section className="kinn-scroll-reveal bg-ink border-y border-divider py-20">
        <div className="container mx-auto px-4 lg:px-8 max-w-3xl">
          <p className="text-xs tracking-[.2em] uppercase text-gold font-bold mb-4 text-center">Need to know</p>
          <h2 className="text-3xl md:text-5xl font-bold text-center mb-10">Frequently asked questions</h2>
          <div className="space-y-3">
            <details className="rounded-2xl border border-divider bg-night p-5"><summary className="cursor-pointer font-semibold">How do I access this feature?</summary><p className="text-sm leading-7 text-bone-dim mt-4">Open KINN and navigate to the section shown in this guide. If the feature is not available to your account, check eligibility or contact support.</p></details>
            <details className="rounded-2xl border border-divider bg-night p-5"><summary className="cursor-pointer font-semibold">Does this feature guarantee a match?</summary><p className="text-sm leading-7 text-bone-dim mt-4">No. KINN features help people express interest and connect, but a match or conversation always depends on mutual interest and the relevant account controls.</p></details>
            <details className="rounded-2xl border border-divider bg-night p-5"><summary className="cursor-pointer font-semibold">Where can I get help?</summary><p className="text-sm leading-7 text-bone-dim mt-4">Visit the dedicated KINN Support page for account, feature, payment, privacy and safety assistance.</p><Link href="/support" className="inline-flex mt-3 text-gold font-semibold">Visit KINN Support <ArrowUpRight className="w-4 h-4 ml-1"/></Link></details>
          </div>
        </div>
      </section>
      <section className="kinn-scroll-reveal container mx-auto px-4 lg:px-8 max-w-7xl py-20">
        <div className="rounded-[2rem] border border-gold/25 bg-gradient-to-br from-gold/10 to-transparent p-8 md:p-12 flex flex-col md:flex-row md:items-center md:justify-between gap-8">
          <div><p className="text-xs uppercase tracking-[.2em] text-gold font-bold mb-3">The KINN difference</p><h2 className="text-3xl md:text-4xl font-bold max-w-2xl">{feature.promise}</h2></div>
          <a href="https://app.kinn.ink" className="shrink-0 inline-flex items-center justify-center gap-2 rounded-full bg-gold text-night px-7 py-4 font-bold">Get started <ArrowUpRight className="w-4 h-4"/></a>
        </div>
        <div className="mt-10 flex flex-wrap gap-x-6 gap-y-3 text-sm text-bone-dim"><Link href="/features" className="hover:text-gold">All features</Link><Link href="/features/group-dating" className="hover:text-gold">Group dating</Link><Link href="/terms" className="hover:text-gold">Terms</Link></div>
      </section>
    </main>
  );
}

export default function FeaturePage() {
  const [, params] = useRoute("/features/:slug");
  const [, groupRoute] = useRoute("/group-dating");
  const slug = groupRoute ? "group-dating" : params?.slug;
  const feature = features.find((item) => item.slug === slug);
  if (!slug) return <FeatureOverview />;
  if (!feature) return <FeatureOverview />;
  return <FeatureDetail feature={feature} />;
}
