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
  { slug: "verification", eyebrow: "VERIFICATION", title: "Real people deserve a better place to meet.", lead: "Trust starts with clear signals. KINN brings verification and relationship context into the experience, alongside tools to report and manage unwanted interactions.", icon: BadgeCheck, accent: "from-cyan-300/20 to-emerald-500/5", highlights: ["Verified profile indicators", "Relationship and intention context", "Reporting and moderation pathways"], steps: ["Complete the available verification checks", "Show relevant trust signals on your profile", "Use safety tools whenever something feels wrong"], promise: "More context. More confidence. Better boundaries." },
  { slug: "privacy-safety", eyebrow: "PRIVACY & SAFETY", title: "Your boundaries belong in the product.", lead: "Control who can find you, how you appear and what happens when you need support. Safety is part of the experience, not a footnote.", icon: ShieldCheck, accent: "from-emerald-300/20 to-cyan-500/5", highlights: ["Profile visibility and incognito controls", "Hide, block, report and account controls", "Privacy-aware matching and moderation"], steps: ["Choose the visibility that feels right", "Manage unwanted contact with clear controls", "Report concerns and use support pathways"], promise: "Meet people while staying in control." },
  { slug: "match-controls", eyebrow: "SNOOZE & MATCH CONTROLS", title: "Pause the noise. Keep your peace.", lead: "Life moves in seasons. Snooze gives you room to step back from discovery when you need a breather, while match controls help you manage timing and keep promising conversations moving.", icon: PauseCircle, accent: "from-indigo-300/20 to-amber-400/5", highlights: ["Snooze discovery when you want a break", "Manage opening-message windows", "Use available match extensions and revival options"], steps: ["Choose a pause when life gets busy", "Return to discovery when it feels right", "Manage active matches with clear timing controls"], promise: "Your pace is part of the experience." },
];

function FeatureCard({ feature }: { feature: Feature }) {
  const Icon = feature.icon;
  return (
    <Link href={`/features/${feature.slug}`} className="group rounded-3xl border border-divider bg-ink/70 p-6 hover:border-gold/50 hover:-translate-y-1 transition-all duration-300">
      <div className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${feature.accent} border border-white/10 flex items-center justify-center mb-5`}>
        <Icon className="w-5 h-5 text-gold" />
      </div>
      <p className="text-[10px] tracking-[.2em] uppercase font-bold text-gold mb-2">{feature.eyebrow}</p>
      <h3 className="text-xl font-semibold text-bone mb-2">{feature.title}</h3>
      <p className="text-sm leading-6 text-bone-dim mb-5">{feature.lead}</p>
      <span className="inline-flex items-center gap-2 text-sm font-semibold text-bone group-hover:text-gold">Explore feature <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" /></span>
    </Link>
  );
}

function FeatureOverview() {
  return (
    <main className="min-h-screen bg-night text-bone pt-28 pb-24">
      <section className="container mx-auto px-4 lg:px-8 max-w-7xl">
        <div className="max-w-3xl mb-14">
          <p className="text-xs tracking-[.22em] font-bold text-gold uppercase mb-5">The KINN experience</p>
          <h1 className="text-5xl md:text-7xl leading-[1.02] font-bold tracking-tight mb-6">More ways to meet.<br/><span className="text-gold italic">More room to connect.</span></h1>
          <p className="text-lg md:text-xl text-bone-dim leading-relaxed">Explore every part of KINN, from discovering compatible people to building friendships, dating with intention and meeting as a group.</p>
        </div>
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {features.map((feature) => <FeatureCard key={feature.slug} feature={feature} />)}
        </div>
      </section>
      <section className="container mx-auto px-4 lg:px-8 max-w-7xl mt-20">
        <div className="rounded-[2rem] bg-gold text-night p-8 md:p-12 flex flex-col md:flex-row md:items-center md:justify-between gap-8">
          <div><p className="text-xs uppercase tracking-[.2em] font-bold mb-3">Ready when you are</p><h2 className="text-3xl md:text-4xl font-bold max-w-xl">Your next connection can start here.</h2></div>
          <a href="https://app.kinn.ink" className="inline-flex items-center justify-center gap-2 rounded-full bg-night text-bone px-7 py-4 font-bold">Open KINN <ArrowUpRight className="w-4 h-4"/></a>
        </div>
      </section>
    </main>
  );
}

function FeatureDetail({ feature }: { feature: Feature }) {
  const Icon = feature.icon;
  useEffect(() => { document.title = `${feature.eyebrow} | KINN`; }, [feature]);
  return (
    <main className="min-h-screen bg-night text-bone pt-24">
      <section className="relative overflow-hidden border-b border-divider">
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
            <div className="relative min-h-[340px] flex items-center justify-center">
              <div className="absolute w-72 h-72 md:w-96 md:h-96 rounded-full bg-gold/10 blur-3xl"/>
              <div className="relative w-64 h-80 md:w-72 md:h-[25rem] rounded-[2.5rem] border border-white/15 bg-[#1B1B1B]/90 shadow-2xl p-5 rotate-[-4deg]">
                <div className="flex items-center justify-between mb-8"><span className="font-serif text-xl font-bold">kinn</span><span className="text-[10px] text-gold tracking-widest">KINN CONNECTIONS</span></div>
                <div className={`h-36 md:h-44 rounded-[1.7rem] bg-gradient-to-br ${feature.accent} border border-white/10 flex items-center justify-center mb-5`}><Icon className="w-16 h-16 text-gold" strokeWidth={1.2}/></div>
                <p className="text-[10px] uppercase tracking-[.2em] text-gold font-bold mb-2">{feature.eyebrow}</p>
                <h2 className="text-2xl font-bold leading-tight">{feature.promise}</h2>
                <div className="flex gap-2 mt-6"><span className="h-1.5 rounded-full bg-gold w-10"/><span className="h-1.5 rounded-full bg-white/15 w-7"/><span className="h-1.5 rounded-full bg-white/15 w-7"/></div>
              </div>
              <div className="absolute bottom-4 right-0 md:right-8 rounded-2xl border border-divider bg-ink px-5 py-4 shadow-xl"><div className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="w-4 h-4 text-emerald-400"/> Built around your boundaries</div></div>
            </div>
          </div>
        </div>
      </section>
      {feature.slug === "social" && <section className="container mx-auto grid max-w-7xl gap-6 px-4 py-16 lg:grid-cols-[1.05fr_.95fr] lg:px-8">
        <div className="overflow-hidden rounded-[2rem] border border-divider bg-ink p-5 shadow-xl"><img src="/images/couple2.jpg" alt="Friends sharing a moment" className="h-64 w-full rounded-[1.5rem] object-cover"/><div className="flex items-center justify-between py-5"><div><p className="text-xs font-bold uppercase tracking-widest text-emerald-500">KINN STORIES</p><h2 className="mt-2 font-serif text-3xl font-bold">A moment can start a conversation.</h2></div><Heart className="h-7 w-7 text-gold"/></div><div className="rounded-2xl bg-night p-5"><p className="text-xs font-bold uppercase tracking-widest text-gold">COMMUNITY QUESTION</p><p className="mt-2 font-serif text-2xl">What is one thing you wish more people knew about your city?</p><p className="mt-3 text-sm text-bone-dim">Join the conversation. Share a point of view. Find common ground.</p></div></div>
        <div className="flex flex-col justify-center rounded-[2rem] border border-divider bg-ink p-8"><p className="text-xs font-bold uppercase tracking-[.2em] text-gold">MORE THAN A MATCH</p><h2 className="mt-4 font-serif text-4xl font-bold leading-tight">A community that gives connection room to grow.</h2><p className="mt-5 leading-7 text-bone-dim">KINN Social is where people can share moments, follow conversations and discover common interests. Not every introduction needs to begin with a swipe or a match.</p><div className="mt-7 space-y-3">{["Stories and everyday moments","Community posts and reactions","Shared interests and new conversations"].map((item) => <div key={item} className="rounded-xl border border-divider bg-night p-4 font-semibold">{item}</div>)}</div></div>
      </section>}
      {feature.slug === "match-controls" && <section className="container mx-auto grid max-w-7xl gap-6 px-4 py-16 md:grid-cols-2 lg:px-8"><div className="rounded-[2rem] border border-divider bg-ink p-8"><PauseCircle className="h-10 w-10 text-gold"/><p className="mt-5 text-xs font-bold uppercase tracking-widest text-gold">SNOOZE</p><h2 className="mt-3 font-serif text-3xl font-bold">Take a breather. Come back on your terms.</h2><p className="mt-4 leading-7 text-bone-dim">When you need a little space, Snooze gives you a way to pause discovery instead of feeling like you have to keep showing up every day.</p></div><div className="rounded-[2rem] border border-divider bg-ink p-8"><Bell className="h-10 w-10 text-gold"/><p className="mt-5 text-xs font-bold uppercase tracking-widest text-gold">MATCH CONTROLS</p><h2 className="mt-3 font-serif text-3xl font-bold">Keep a good conversation moving.</h2><p className="mt-4 leading-7 text-bone-dim">Manage opening windows, extensions and eligible revival options with clearer timing and fewer missed moments.</p></div></section>}
      {feature.slug === "group-dating" && <section className="container mx-auto px-4 lg:px-8 max-w-7xl py-16 grid md:grid-cols-2 gap-6">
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
      <section className="container mx-auto px-4 lg:px-8 max-w-7xl py-20 md:py-28 grid lg:grid-cols-2 gap-14">
        <div><p className="text-xs tracking-[.2em] uppercase text-gold font-bold mb-4">Why it matters</p><h2 className="text-3xl md:text-5xl font-bold leading-tight mb-7">Designed around the way people actually connect.</h2><p className="text-bone-dim leading-7">{feature.promise} KINN brings the right tools together in one considered experience, so you can spend less time navigating and more time connecting.</p></div>
        <div className="space-y-4">{feature.highlights.map((item, index) => <div key={item} className="flex gap-4 rounded-2xl border border-divider bg-ink/60 p-5"><span className="w-9 h-9 shrink-0 rounded-xl bg-gold/10 text-gold flex items-center justify-center font-bold">0{index+1}</span><p className="text-base md:text-lg font-medium leading-7">{item}</p></div>)}</div>
      </section>
      <section className="bg-ink border-y border-divider py-20 md:py-24">
        <div className="container mx-auto px-4 lg:px-8 max-w-7xl">
          <div className="max-w-2xl mb-12"><p className="text-xs tracking-[.2em] uppercase text-gold font-bold mb-4">How it comes together</p><h2 className="text-3xl md:text-5xl font-bold">Three simple moves.</h2></div>
          <div className="grid md:grid-cols-3 gap-5">{feature.steps.map((step, index) => <div key={step} className="rounded-3xl border border-divider bg-night p-7"><span className="text-4xl font-serif text-gold/70">0{index+1}</span><p className="text-lg font-semibold mt-8 leading-7">{step}</p></div>)}</div>
        </div>
      </section>
      <section className="bg-ink border-y border-divider py-20">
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
      <section className="container mx-auto px-4 lg:px-8 max-w-7xl py-20">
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
