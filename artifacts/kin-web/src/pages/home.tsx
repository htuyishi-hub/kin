import React, { useState } from "react";
import { Link } from "wouter";
import {
  Download,
  ShieldCheck,
  MapPin,
  Flame,
  Trophy,
  Heart,
  Mic,
  EyeOff,
  Sparkles,
  ChevronDown,
  ArrowUpRight,
  Lock,
  Smartphone,
  Users,
  Video,
} from "lucide-react";
import { PwaInstallButton } from "@/components/pwa-install-button";
import { RwandaMapAnimation } from "@/components/rwanda-map";
import { useTranslation } from "react-i18next";

const FAQS = [
  {
    qEn: "Who can join kinn?",
    aEn: "Any verified adult (18+) physically located in Rwanda — university students, graduates, and working professionals across Kigali, Huye, Rubavu, and Musanze.",
    qRw: "Ninde wemerewe kwinjira kuri kinn?",
    aRw: "Umuntu wese ufite imyaka 18+ uherereye mu Rwanda — abanyeshuri ba kaminuza, abarangije kwiga, n'abakozi muri Kigali, Huye, Rubavu, na Musanze.",
  },
  {
    qEn: "How does the Rwanda-Only GPS Shield stop bots?",
    aEn: "kinn verifies your real device GPS coordinates inside Rwanda (-2.84° to -1.04° lat, 28.86° to 30.90° lng) and rejects foreign or spoofed locations automatically.",
    qRw: "GPS yo mu Rwanda irinda ite abashukanyi?",
    aRw: "kinn igenzura aho uherereye mu Rwanda ukoresheje GPS ya nyayo, igahita yanga konti zose ziva hanze y'igihugu cyangwa zikoresha amayeri.",
  },
  {
    qEn: "How does the marriage room work?",
    aEn: "The marriage room costs 4,000 RWF for two months. Access is activated after payment review.",
    qRw: "Icyumba cy'abashaka gushyingirwa gikora gite?",
    aRw: "Icyumba cy'abashaka gushyingirwa kigura 4,000 RWF mu mezi abiri. Gufungurirwa bibaho nyuma yo kugenzura ubwishyu.",
  },
  {
    qEn: "Can I hide my profile from friends, coworkers, or exes?",
    aEn: "Yes. Use 1-Tap Phone Contact Import in Privacy Settings to block specific numbers so you remain 100% mutually invisible, or enable Incognito Mode.",
    qRw: "Nshobora guhisha umwirondoro wanjye inshuti cyangwa abavandimwe?",
    aRw: "Yego. Hitamo nimero mu mazina ya telefone yawe muri Settings cyangwa ufungure Incognito Mode kugira ngo utagaragara.",
  },
];

export default function Home() {
  const { i18n } = useTranslation();
  const isRw = i18n.language === "rw";
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const base = import.meta.env.BASE_URL;
  const images = [
    `${base}images/couple1.jpg`,
    `${base}images/couple2.jpg`,
    `${base}images/couple3.jpg`,
    `${base}images/couple4.jpg`,
    `${base}images/couple5.jpg`,
    `${base}images/couple6.jpg`,
  ];

  return (
    <main className="min-h-screen bg-night text-bone overflow-hidden">
      {/* HERO SECTION */}
      <section className="relative min-h-[94vh] flex items-center justify-center pt-20 pb-48 overflow-hidden">
        {/* Layer 1 — Rwanda map */}
        <div className="absolute inset-0 z-[1] flex items-center justify-center">
          <div className="w-full h-full max-w-5xl mx-auto relative">
            <RwandaMapAnimation />
          </div>
        </div>

        {/* Layer 2 — radial vignette */}
        <div
          className="absolute inset-0 z-[2] pointer-events-none"
          style={{
            background:
              "radial-gradient(ellipse 72% 60% at 50% 45%, transparent 0%, rgba(13,17,23,0.85) 70%, #0D1117 100%)",
          }}
        />

        {/* Layer 3 — hero text + CTAs */}
        <div className="relative z-[3] container mx-auto px-4 lg:px-8 flex flex-col items-center text-center">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 mb-6 border border-gold/35 rounded-full text-gold text-xs font-semibold tracking-[0.16em] uppercase backdrop-blur-md bg-night/50">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>{isRw ? "🇷🇼 Mu Rwanda Hose · Kigali · Huye · Rubavu" : "🇷🇼 Live Across Rwanda · Kigali · Huye · Rubavu"}</span>
          </div>

          <h1
            className="font-serif text-5xl sm:text-6xl md:text-7xl lg:text-8xl font-bold text-bone mb-6 leading-[1.03] max-w-4xl tracking-tight"
            style={{ textShadow: "0 2px 40px rgba(0,0,0,0.9)" }}
          >
            {isRw ? (
              <>
                Abantu bawe <br />
                <span className="italic text-gold">bari hano.</span>
              </>
            ) : (
              <>
                Meet Real People <br />
                <span className="italic text-gold">Across Rwanda.</span>
              </>
            )}
          </h1>

          <p
            className="text-base sm:text-lg md:text-xl text-bone-dim max-w-2xl mb-10 font-medium leading-relaxed"
            style={{ textShadow: "0 1px 16px rgba(0,0,0,0.95)" }}
          >
            {isRw
              ? "Urubuga rwo guhura n'abantu bemejwe mu Rwanda."
              : "A verified dating platform for people across Rwanda."}
          </p>

          <div className="flex flex-col sm:flex-row items-center gap-3.5 w-full sm:w-auto">
            <a
              href="https://app.kinn.ink"
              className="bg-gold text-night hover:bg-gold/90 font-bold px-8 py-4 text-base rounded-full inline-flex items-center justify-center gap-2 transition-all shadow-xl shadow-gold/20 hover:scale-[1.02] w-full sm:w-auto"
            >
              <span>{isRw ? "Fungura Web App" : "Open Web App"}</span>
              <ArrowUpRight className="w-5 h-5" />
            </a>
            <Link
              href="/download"
              className="bg-ink-raised border border-divider text-bone hover:border-gold/50 font-semibold px-7 py-4 text-base rounded-full inline-flex items-center justify-center gap-2 transition-colors backdrop-blur-sm w-full sm:w-auto"
            >
              <Download className="w-5 h-5 text-gold" />
              <span>{isRw ? "Kuramo Android APK" : "Download Android APK"}</span>
            </Link>
          </div>
        </div>

        {/* Layer 4 — seamless photo strip */}
        <div className="absolute bottom-0 left-0 right-0 z-[4]" style={{ height: "190px" }}>
          <div
            className="absolute inset-x-0 top-0 h-20 pointer-events-none z-10"
            style={{ background: "linear-gradient(to bottom, #0D1117, transparent)" }}
          />
          <div
            className="absolute inset-x-0 bottom-0 h-20 pointer-events-none z-10"
            style={{ background: "linear-gradient(to top, #0D1117, transparent)" }}
          />
          <div className="photo-strip h-full overflow-hidden">
            <div className="photo-strip-inner h-full flex">
              {[...images, ...images, ...images, ...images].map((src, i) => (
                <div key={i} className="flex-shrink-0 h-full" style={{ width: "260px" }}>
                  <img
                    src={src}
                    alt=""
                    aria-hidden="true"
                    className="w-full h-full object-cover"
                    style={{ filter: "brightness(0.5) saturate(0.85)" }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ENTERPRISE TRUST & METRICS BAR */}
      <section className="bg-ink border-y border-divider py-10">
        <div className="container mx-auto px-4 lg:px-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 text-center">
            <div className="p-4 rounded-2xl bg-night/50 border border-divider/60">
              <div className="text-2xl md:text-3xl font-serif font-bold text-gold mb-1">100% RW</div>
              <div className="text-xs font-semibold uppercase tracking-wider text-bone-dim">
                {isRw ? "GPS yo mu Rwanda gusa" : "Hardware GPS Geofence"}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-night/50 border border-divider/60">
              <div className="text-2xl md:text-3xl font-serif font-bold text-emerald-400 mb-1">✓ Verified</div>
              <div className="text-xs font-semibold uppercase tracking-wider text-bone-dim">
                {isRw ? "Kwemeza isura na kamera" : "Live Selfie & UR Badges"}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-night/50 border border-divider/60">
              <div className="text-2xl md:text-3xl font-serif font-bold text-bone mb-1">4,000 RWF</div>
              <div className="text-xs font-semibold uppercase tracking-wider text-bone-dim">
                {isRw ? "Icyumba cyo gushyingirwa" : "Marriage Room · 2 months"}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-night/50 border border-divider/60">
              <div className="text-2xl md:text-3xl font-serif font-bold text-sky-400 mb-1">8:00 PM</div>
              <div className="text-xs font-semibold uppercase tracking-wider text-bone-dim">
                {isRw ? "Rush Blind Speed Date" : "Live 3-Min Blind Rush"}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* KINN DESTINATION DISCOVERY — every dedicated experience gets a meaningful preview */}
      <section id="explore" className="py-24 bg-night relative">
        <div className="container mx-auto px-4 lg:px-8 max-w-7xl">
          <div className="max-w-3xl mb-14">
            <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-gold/10 border border-gold/30 text-gold text-xs font-bold uppercase tracking-widest mb-5">
              {isRw ? "Menya isi ya KINN" : "Explore the KINN experience"}
            </span>
            <h2 className="font-serif text-4xl md:text-6xl font-bold text-bone leading-[1.05] mb-5">
              {isRw ? "Hari byinshi byo guhura." : "More ways to make a connection."}
            </h2>
            <p className="text-bone-dim text-base md:text-lg leading-relaxed max-w-2xl">
              {isRw
                ? "Buri gice cya KINN gifite umwihariko wacyo. Hitamo icyo ushaka kumenya, urebe uko gikora n'uko cyagufasha."
                : "Discover the parts of KINN that fit the way you want to connect. Each experience has its own story, details and guide."}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 md:gap-5">
            {[
              { slug: "discover", eyebrow: "01 / DISCOVER", title: isRw ? "Menya abantu bashya" : "Discover people", desc: isRw ? "Reba abantu bashobora guhuza n'ubuzima bwawe, ibyo ukunda n'indimi uvuga." : "Explore people through intentions, interests, languages and the details that make a connection feel natural.", icon: <Heart className="w-6 h-6" />, tone: "from-rose-400/20" },
              { slug: "profiles", eyebrow: "02 / YOUR PROFILE", title: isRw ? "Erekana uwo uri we" : "Make your profile yours", desc: isRw ? "Sangiza inkuru yawe, amafoto, amajwi n'ibikuranga." : "Go beyond photos with prompts, voice, interests and the details people can actually connect with.", icon: <Sparkles className="w-6 h-6" />, tone: "from-fuchsia-400/20" },
              { slug: "likes", eyebrow: "03 / LIKES", title: isRw ? "Menya abakugaragarije urukundo" : "See who's interested", desc: isRw ? "Reba abakukunze, usuzume imyirondoro yabo ku gihe cyawe." : "A clearer place to review incoming interest, admirers and standout Golden Bids.", icon: <Heart className="w-6 h-6" />, tone: "from-pink-400/20" },
              { slug: "chat", eyebrow: "04 / CONVERSATIONS", title: isRw ? "Tangira ikiganiro gifite ireme" : "Start a better conversation", desc: isRw ? "Koresha ubutumwa, amajwi n'ibitekerezo bituma ikiganiro gikomeza." : "Move beyond a simple hello with prompts, reactions, voice notes and thoughtful date invitations.", icon: <Mic className="w-6 h-6" />, tone: "from-sky-400/20" },
              { slug: "voice-video-calls", eyebrow: "05 / VOICE & VIDEO", title: isRw ? "Mumenyane imbonankubone" : "Feel closer, face to face", desc: isRw ? "Hamagara mu buryo bw'amajwi cyangwa amashusho utatanze nimero yawe." : "Meet in private in-app voice and video rooms without sharing your personal number.", icon: <Video className="w-6 h-6" />, tone: "from-violet-400/20" },
              { slug: "social", eyebrow: "06 / KINN SOCIAL", title: isRw ? "Hura n'abantu mu muryango mugari" : "Connect beyond dating", desc: isRw ? "Sangiza ibitekerezo, inkuru n'ibiganiro n'abandi." : "Stories, shared interests and community conversations give connection room to grow.", icon: <Users className="w-6 h-6" />, tone: "from-emerald-400/20" },
              { slug: "group-dating", eyebrow: "07 / DOUBLE DATES", title: isRw ? "Inshuti zihure n'izindi nshuti" : "Bring your people together", desc: isRw ? "Tegura Double Date cyangwa Group Hangout hamwe n'inshuti zawe." : "Pair up for a Double Date or bring a crew together for a shared Group Hangout.", icon: <Users className="w-6 h-6" />, tone: "from-lime-400/20" },
              { slug: "rush", eyebrow: "08 / KINN RUSH", title: isRw ? "Reka ikiganiro kibanze" : "Let conversation come first", desc: isRw ? "Injira mu biganiro byihuse, uhitemo niba mwakomeza kumenyana." : "A scheduled blind speed-date experience where mutual choice decides what happens next.", icon: <Flame className="w-6 h-6" />, tone: "from-orange-400/20" },
              { slug: "marriage-room", eyebrow: "09 / MARRIAGE ROOM", title: isRw ? "Ku bashaka umubano ukomeye" : "For serious intentions", desc: isRw ? "Ahantu hihariye ku bashaka umukunzi w'ubuzima." : "A focused space for people who are intentional about finding a life partner.", icon: <Trophy className="w-6 h-6" />, tone: "from-amber-400/20" },
              { slug: "golden-bid", eyebrow: "10 / GOLDEN BID", title: isRw ? "Garagaza ko ushishikajwe" : "Make your interest stand out", desc: isRw ? "Ohereza ikimenyetso cyihariye ku muntu wifuza kumenya." : "A distinctive way to express special interest while keeping mutual matching in place.", icon: <Sparkles className="w-6 h-6" />, tone: "from-yellow-400/20" },
              { slug: "secret-crush", eyebrow: "11 / SECRET CRUSH", title: isRw ? "Akabanga gashobora kuvamo urukundo" : "A private little spark", desc: isRw ? "Garagaza ko hari umuntu wagukoze ku mutima mu ibanga." : "A discreet signal that only becomes a reveal when interest is mutual.", icon: <EyeOff className="w-6 h-6" />, tone: "from-pink-400/20" },
              { slug: "verification", eyebrow: "12 / VERIFICATION", title: isRw ? "Icyizere gitangirira hano" : "Trust starts with context", desc: isRw ? "Sobanukirwa ibimenyetso byo kwemeza konti n'uburyo bwo kwizerana." : "Understand profile verification, trust signals and the context behind member badges.", icon: <ShieldCheck className="w-6 h-6" />, tone: "from-cyan-400/20" },
              { slug: "privacy-safety", eyebrow: "13 / PRIVACY & SAFETY", title: isRw ? "Wowe ugena imipaka yawe" : "Your boundaries, your control", desc: isRw ? "Menya uburyo bwo kurinda ubuzima bwawe bwite no gucunga abo muhura." : "Explore Incognito, visibility, blocking, reporting and the tools that help you stay in control.", icon: <Lock className="w-6 h-6" />, tone: "from-teal-400/20" },
              { slug: "match-controls", eyebrow: "14 / MATCH CONTROLS", title: isRw ? "Tanga umwanya ku mubano" : "Give a connection room", desc: isRw ? "Genzura igihe, kongera igihe no gukomeza umubano." : "Understand match timing, extensions and the ways to keep a promising conversation moving.", icon: <Smartphone className="w-6 h-6" />, tone: "from-indigo-400/20" },
            ].map((item) => (
              <Link
                key={item.slug}
                href={"/features/" + item.slug}
                className="group relative min-h-[260px] overflow-hidden rounded-[1.7rem] border border-divider bg-ink p-6 md:p-7 flex flex-col justify-between transition-all duration-300 hover:-translate-y-1 hover:border-gold/55"
              >
                <div className={"absolute inset-0 bg-gradient-to-br " + item.tone + " to-transparent opacity-70 group-hover:opacity-100 transition-opacity"} />
                <div className="relative z-10 flex items-start justify-between gap-4">
                  <span className="text-[10px] md:text-xs font-bold tracking-[.16em] text-bone-dim">{item.eyebrow}</span>
                  <span className="w-12 h-12 rounded-2xl bg-night/80 border border-divider flex items-center justify-center text-gold group-hover:scale-105 transition-transform">{item.icon}</span>
                </div>
                <div className="relative z-10 mt-12">
                  <h3 className="font-serif text-2xl md:text-3xl font-bold text-bone leading-tight mb-3">{item.title}</h3>
                  <p className="text-sm text-bone-dim leading-relaxed max-w-md">{item.desc}</p>
                  <span className="inline-flex items-center gap-2 mt-6 text-sm font-bold text-gold">
                    {isRw ? "Menya birambuye" : "Explore this experience"}
                    <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-1 group-hover:-translate-y-1" />
                  </span>
                </div>
              </Link>
            ))}
          </div>

          <div className="mt-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-3xl border border-divider bg-ink/70 p-6 md:p-8">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.18em] text-gold mb-2">{isRw ? "Ukeneye ubufasha?" : "Need a hand?"}</p>
              <h3 className="font-serif text-2xl md:text-3xl font-bold text-bone">{isRw ? "Dore ibisobanuro n'ubufasha bya KINN." : "Find answers, guidance and support."}</h3>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/support" className="inline-flex items-center gap-2 rounded-full border border-divider px-5 py-3 text-sm font-semibold text-bone hover:border-gold/50">{isRw ? "Ubufasha" : "Support"} <ArrowUpRight className="w-4 h-4"/></Link>
              <Link href="/features" className="inline-flex items-center gap-2 rounded-full bg-gold px-5 py-3 text-sm font-bold text-night">{isRw ? "Reba byose" : "All experiences"} <ArrowUpRight className="w-4 h-4"/></Link>
            </div>
          </div>
        </div>
      </section>

      {/* ENTERPRISE SAFETY & RWANDA GPS SHIELD */}
      <section id="safety" className="py-24 bg-ink border-y border-divider relative overflow-hidden">
        <div className="container mx-auto px-4 lg:px-8 max-w-6xl">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div className="space-y-6">
              <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold uppercase tracking-widest">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{isRw ? "Umutekano n'Ubuzima Bwite" : "Zero-Bot & Physical Safety"}</span>
              </span>
              <h2 className="font-serif text-4xl md:text-5xl font-bold text-bone leading-tight">
                {isRw ? "Abantu ba nyabo bari mu Rwanda gusa." : "100% real locals. Zero foreign bots."}
              </h2>
              <p className="text-bone-dim text-base leading-relaxed">
                {isRw
                  ? "kinn ikoresha GPS ya nyayo ikemeza ko uri mu Rwanda, ikaguha uburenganzira bwo guhisha inshuti zawe, ndetse no gusangiza aho uri mu gihe cyo guhura."
                  : "Every account is anchored by hardware GPS geofencing inside Rwanda and mandatory Rwandan phone verification—eliminating fake overseas profiles."}
              </p>

              <div className="space-y-3 pt-2">
                <SafetyRow
                  icon={<Lock className="w-4 h-4 text-emerald-400" />}
                  title={isRw ? "GPS yo mu Rwanda Gusa" : "Strict Rwanda GPS Geofence"}
                  desc={isRw ? "Konti zose ziva hanze y'u Rwanda zirahagarikwa." : "Automatically blocks spoofed or foreign coordinates outside Rwanda."}
                />
                <SafetyRow
                  icon={<EyeOff className="w-4 h-4 text-gold" />}
                  title={isRw ? "Hisha Inshuti & Umuryango" : "1-Tap Phone Contact Shield"}
                  desc={isRw ? "Funga nimero z'inshuti cyangwa abo mukorana mu kanya gato." : "Import contacts to stay 100% mutually invisible to friends, coworkers, and exes."}
                />
                <SafetyRow
                  icon={<MapPin className="w-4 h-4 text-sky-400" />}
                  title={isRw ? "Aho Uri & SOS ku Nshuti" : "Live Date Location & 1-Tap SOS"}
                  desc={isRw ? "Reba iminota asigaje kugera aho muhurira nohereze SOS igihe bibaye ngombwa." : "Real-time walking ETA in chat plus 1-tap WhatsApp SOS GPS dispatch to your bestie."}
                />
              </div>
            </div>

            <div className="bg-night border border-divider rounded-3xl p-7 md:p-9 space-y-5 shadow-2xl">
              <div className="flex items-center justify-between border-b border-divider pb-4">
                <span className="text-xs font-mono uppercase tracking-wider text-emerald-400">
                  ● GPS SHIELD ACTIVE
                </span>
                <span className="text-xs font-semibold text-bone-dim">RWANDA (-2.84° to -1.04°)</span>
              </div>
              <div className="space-y-3">
                <div className="p-4 rounded-2xl bg-ink border border-emerald-500/30 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold text-bone">📍 Kimihurura, Gasabo</div>
                    <div className="text-xs text-bone-dim">Hardware GPS Verified · ✓</div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-bold">
                    ALLOWED
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-ink border border-divider flex items-center justify-between opacity-75">
                  <div>
                    <div className="text-sm font-bold text-bone">📍 UR Huye Campus, Huye</div>
                    <div className="text-xs text-bone-dim">Smart Travel Shift Detected</div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-400 text-xs font-bold">
                    SYNCED
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-ink border border-[#FF6B6B]/30 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold text-[#FF6B6B]">🚫 Foreign / Spoofed IP-GPS</div>
                    <div className="text-xs text-bone-dim">403 LOCATION_UNSUPPORTED</div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[#FF6B6B]/15 text-[#FF6B6B] text-xs font-bold">
                    BLOCKED
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Marriage room membership */}
      <section id="pricing" className="py-24 bg-night">
        <div className="container mx-auto px-4 lg:px-8 max-w-5xl">
          <div className="text-center mb-14">
            <span className="inline-block px-3.5 py-1 rounded-full bg-gold/10 border border-gold/30 text-gold text-xs font-bold uppercase tracking-widest mb-4">
              {isRw ? "Gushyingirwa" : "Marriage"}
            </span>
            <h2 className="font-serif text-4xl md:text-5xl font-bold text-bone mb-4">
              {isRw ? "Icyumba cy'abashaka gushyingirwa" : "Marriage room"}
            </h2>
            <p className="text-bone-dim text-base">
              {isRw
                ? "4,000 RWF mu mezi abiri."
                : "4,000 RWF for two months."}
            </p>
          </div>

          <div className="mx-auto max-w-md rounded-3xl border border-gold/40 bg-ink p-8 text-center">
            <div className="font-serif text-4xl font-bold text-bone">4,000 RWF</div>
            <p className="mt-2 text-sm text-bone-dim">{isRw ? "Amezi 2" : "2 months"}</p>
            <a href="https://app.kinn.ink" className="mt-6 inline-flex rounded-full bg-gold px-7 py-3 text-sm font-bold text-night">
              {isRw ? "Fungura kinn" : "Open kinn"}
            </a>
          </div>
        </div>
      </section>

      {/* FAQ SECTION */}
      <section id="faq" className="py-20 bg-ink border-t border-divider">
        <div className="container mx-auto px-4 lg:px-8 max-w-3xl">
          <h2 className="font-serif text-3xl md:text-4xl font-bold text-bone text-center mb-10">
            {isRw ? "Ibibazo Bikunze Kubazwa" : "Frequently Asked Questions"}
          </h2>
          <div className="space-y-3">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={idx} className="bg-night border border-divider rounded-2xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-6 py-4 flex items-center justify-between text-left cursor-pointer"
                  >
                    <span className="font-semibold text-sm md:text-base text-bone">
                      {isRw ? item.qRw : item.qEn}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-gold transition-transform ${isOpen ? "rotate-180" : ""}`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-4 text-sm text-bone-dim leading-relaxed">
                      {isRw ? item.aRw : item.aEn}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* INSTALL / CTA SECTION */}
      <section id="install" className="py-24 bg-night border-t border-divider relative overflow-hidden">
        <div className="container mx-auto px-4 lg:px-8 relative z-10">
          <div className="max-w-4xl mx-auto bg-ink border border-gold/30 rounded-3xl p-8 md:p-16 text-center shadow-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-mono mb-4">
              <Smartphone className="w-3.5 h-3.5" />
              <span>Android APK · iOS PWA · Web App</span>
            </div>
            <h2 className="font-serif text-4xl md:text-5xl font-bold text-bone mb-5">
              {isRw ? "Witeguye guhura n'uwawe?" : "Ready to meet your person?"}
            </h2>
            <p className="text-bone-dim text-base md:text-lg mb-10 max-w-2xl mx-auto">
              {isRw
                ? "Fungura kinn muri browser cyangwa ukuremo Android APK kuri telefone yawe."
                : "Join verified daters across Kigali, Huye, Rubavu, and Musanze in under 60 seconds."}
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <a
                href="https://app.kinn.ink"
                className="bg-gold text-night hover:bg-gold/90 font-bold px-8 py-4 text-base rounded-full inline-flex items-center justify-center gap-2 transition-all shadow-lg w-full sm:w-auto"
              >
                <span>{isRw ? "Fungura Web App" : "Open Web App"}</span>
                <ArrowUpRight className="w-5 h-5" />
              </a>
              <Link
                href="/download"
                className="bg-ink-raised border border-divider text-bone hover:border-gold/50 font-bold px-8 py-4 text-base rounded-full inline-flex items-center justify-center gap-2.5 transition-all w-full sm:w-auto"
              >
                <Download className="w-5 h-5 text-gold" />
                <span>{isRw ? "Kuramo Android APK" : "Download Android APK"}</span>
              </Link>
              <PwaInstallButton className="px-8 py-4 text-base w-full sm:w-auto rounded-full" />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

function FeatureCard({
  icon,
  badge,
  title,
  desc,
}: {
  icon: React.ReactNode;
  badge: string;
  title: string;
  desc: string;
}) {
  const destinations: Record<string, string> = {
    Discovery: "discover", "Live Event": "rush", Leaderboard: "discover",
    "Chat Playground": "chat", Admirers: "secret-crush", "Intent Badges": "profiles",
    "Group dating": "group-dating", "Voice & Video": "voice-video-calls", "Golden Bid": "golden-bid",
  };
  return (
    <Link href={"/features/" + (destinations[badge] ?? "discover")} className="block p-7 rounded-3xl bg-ink border border-divider hover:border-gold/50 hover:-translate-y-1 transition-all duration-300 flex flex-col gap-3 group">
      <div className="flex items-center justify-between">
        <div className="w-10 h-10 rounded-2xl bg-night border border-divider flex items-center justify-center">
          {icon}
        </div>
        <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-night border border-divider text-bone-dim">
          {badge}
        </span>
      </div>
      <h3 className="font-serif text-xl font-bold text-bone mt-1">{title}</h3>
      <p className="text-sm text-bone-dim leading-relaxed">{desc}</p>
      <span className="inline-flex items-center gap-2 text-xs font-bold text-gold mt-2">Explore feature <ArrowUpRight className="w-3.5 h-3.5"/></span>
    </Link>
  );
}

function SafetyRow({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-night/60 border border-divider">
      <div className="mt-0.5 shrink-0">{icon}</div>
      <div>
        <div className="text-sm font-bold text-bone">{title}</div>
        <div className="text-xs text-bone-dim mt-0.5">{desc}</div>
      </div>
    </div>
  );
}
