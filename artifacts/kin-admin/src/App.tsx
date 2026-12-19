import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import {
  AlertCircle,
  Activity,
  Database,
  HardDrive,
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleDollarSign,
  FileImage,
  Fingerprint,
  LoaderCircle,
  LogOut,
  RefreshCw,
  Shield,
  ShieldAlert,
  UserRoundCheck,
  UsersRound,
  X,
} from "lucide-react";
import {
  changeLanguage,
  getCurrentLanguage,
  useTranslation,
  type SupportedLanguage,
} from "@workspace/i18n";
import { APP_NAME } from "./config";

type AdminQueue = "payments" | "selfies" | "posts" | "reports" | "appeals" | "members";
type AccessState = "loading" | "signed-out" | "checking" | "allowed" | "denied" | "error";
type QueueItem = {
  id: string;
  userId?: string;
  authorId?: string;
  authorName?: string | null;
  fullName?: string | null;
  phoneNumber?: string | null;
  productType?: string;
  amountRwf?: number;
  metadata?: Record<string, unknown> | null;
  selfieUrl?: string;
  profilePhotoUrls?: string[];
  reportedName?: string | null;
  reportedId?: string | null;
  postText?: string | null;
  text?: string | null;
  photoUrls?: string[];
  reason?: string;
  details?: string | null;
  explanation?: string;
  createdAt?: string;
  email?: string | null;
  accountStatus?: string | null;
  profileActive?: boolean | null;
  selfieStatus?: string | null;
  phoneVerified?: boolean | null;
  institutionVerified?: boolean | null;
  lastActive?: string | null;
};
type MemberDetails = {
  member: QueueItem & { profilePaused?: boolean; institution?: string | null; campus?: string | null };
  reports: Array<{ id: string; reason: string; details: string | null; status: string; createdAt: string; resolvedAt: string | null }>;
  audit: Array<{ id: string; actorId: string; action: string; reason: string; createdAt: string }>;
};
type AuditEntry = {
  id: string;
  actorId: string;
  action: string;
  reason: string;
  details: Record<string, unknown> | null;
  createdAt: string;
};
type SystemSnapshot = {
  status: "healthy" | "degraded";
  checkedAt: string;
  onlineUsers: number;
  totalUsers: number;
  database: { status: "healthy" | "unavailable"; sizeBytes: number | null; latencyMs: number | null };
  storage: { status: "healthy" | "unavailable"; sizeBytes: number | null; objectCount: number | null; buckets: Array<{ name: string; sizeBytes: number; objectCount: number }> };
  server: { status: "healthy"; uptimeSeconds: number; memoryRssBytes: number; memoryHeapUsedBytes: number; memoryHeapTotalBytes: number; nodeVersion: string };
};

type UserAnalytics = {
  totalUsers: number;
  points: Array<{ date: string; userCount: number }>;
  updatedAt: string;
};

const QUEUE_PATHS: Record<AdminQueue, string> = {
  payments: "/api/admin/payments/pending",
  selfies: "/api/admin/selfie-verifications",
  posts: "/api/admin/posts/pending",
  reports: "/api/admin/reports",
  appeals: "/api/admin/account-appeals",
  members: "/api/admin/members",
};

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const API_BASE_URL = import.meta.env.VITE_API_URL?.replace(/\/+$/, "");
const HAS_CONFIG = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && API_BASE_URL);

function createSupabaseClient(): SupabaseClient | null {
  if (!HAS_CONFIG) return null;
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      storage: window.localStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
  });
}

function LanguageToggle() {
  const { t } = useTranslation();
  const [language, setLanguage] = useState<SupportedLanguage>(getCurrentLanguage());

  async function selectLanguage(next: SupportedLanguage) {
    await changeLanguage(next);
    localStorage.setItem("kin_language", next);
    setLanguage(next);
  }

  return (
    <div className="flex items-center rounded-full border border-white/10 bg-white/[0.03] p-1" aria-label={t("admin.language")}>
      {(["en", "rw"] as const).map((next) => (
        <button
          key={next}
          type="button"
          onClick={() => void selectLanguage(next)}
          className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
            language === next ? "bg-[#C9A84C] text-[#111318]" : "text-white/60 hover:text-white"
          }`}
          aria-pressed={language === next}
        >
          {next.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

function Spinner({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-sm text-white/55" role="status">
      <LoaderCircle className="h-5 w-5 animate-spin text-[#C9A84C]" />
      {label}
    </div>
  );
}

function App() {
  const { t } = useTranslation();
  const supabase = useMemo(createSupabaseClient, []);
  const [session, setSession] = useState<Session | null>(null);
  const [access, setAccess] = useState<AccessState>(HAS_CONFIG ? "loading" : "error");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [showSecuritySettings, setShowSecuritySettings] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [passwordUpdateMessage, setPasswordUpdateMessage] = useState("");
  const [passwordUpdateError, setPasswordUpdateError] = useState("");
  const [passwordUpdating, setPasswordUpdating] = useState(false);
  const [queue, setQueue] = useState<AdminQueue>("payments");
  const [activeSection, setActiveSection] = useState<"overview" | "system">("overview");
  const [systemSnapshot, setSystemSnapshot] = useState<SystemSnapshot | null>(null);
  const [systemLoading, setSystemLoading] = useState(false);
  const [systemError, setSystemError] = useState("");
  const [items, setItems] = useState<QueueItem[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [queueError, setQueueError] = useState("");
  const [memberSearch, setMemberSearch] = useState("");
  const [appliedMemberSearch, setAppliedMemberSearch] = useState("");
  const [userAnalytics, setUserAnalytics] = useState<UserAnalytics | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [analyticsError, setAnalyticsError] = useState("");
  const analyticsRequestInFlight = useRef(false);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAccess(nextSession ? "checking" : "signed-out");
      setAuthError("");
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setAuthError(t("admin.authFailed"));
        setAccess("error");
        return;
      }
      setSession(data.session);
      setAccess(data.session ? "checking" : "signed-out");
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase, t]);

  useEffect(() => {
    if (!session || !API_BASE_URL) return;
    let active = true;
    setAccess("checking");
    void fetch(`${API_BASE_URL}/api/admin/status`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Admin access check failed");
        const result = await response.json() as { isAdmin?: boolean };
        if (active) setAccess(result.isAdmin ? "allowed" : "denied");
      })
      .catch(() => {
        if (active) {
          setAuthError(t("admin.authFailed"));
          setAccess("error");
        }
      });

    return () => {
      active = false;
    };
  }, [session, t]);

  const loadSystemSnapshot = useCallback(async () => {
    if (!session || !API_BASE_URL) return;
    setSystemLoading(true);
    setSystemError("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/system/overview`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`System monitor request failed (${response.status})`);
      setSystemSnapshot(await response.json() as SystemSnapshot);
    } catch {
      setSystemError("System telemetry is temporarily unavailable. The dashboard will retry automatically.");
    } finally {
      setSystemLoading(false);
    }
  }, [session]);

  const loadQueue = useCallback(async () => {
    if (!session || !API_BASE_URL) return;
    setLoadingQueue(true);
    setQueueError("");
    try {
      const memberQuery = queue === "members" && appliedMemberSearch ? `?q=${encodeURIComponent(appliedMemberSearch)}` : "";
      const response = await fetch(`${API_BASE_URL}${QUEUE_PATHS[queue]}${memberQuery}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!response.ok) throw new Error(`Queue request failed (${response.status})`);
      const data: unknown = await response.json();
      setItems(Array.isArray(data) ? data as QueueItem[] : []);
    } catch {
      setQueueError(t("admin.loadFailed"));
      setItems([]);
    } finally {
      setLoadingQueue(false);
    }
  }, [appliedMemberSearch, queue, session, t]);

  const loadUserAnalytics = useCallback(async () => {
    if (!session || !API_BASE_URL || analyticsRequestInFlight.current) return;
    analyticsRequestInFlight.current = true;
    setLoadingAnalytics(true);
    setAnalyticsError("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/analytics/users`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!response.ok) throw new Error("User analytics request failed");
      const data: unknown = await response.json();
      if (
        !data ||
        typeof data !== "object" ||
        !("totalUsers" in data) ||
        typeof data.totalUsers !== "number" ||
        !("points" in data) ||
        !Array.isArray(data.points) ||
        !("updatedAt" in data) ||
        typeof data.updatedAt !== "string"
      ) {
        throw new Error("Invalid user analytics response");
      }
      setUserAnalytics(data as UserAnalytics);
    } catch {
      setAnalyticsError(t("admin.analyticsFailed"));
    } finally {
      analyticsRequestInFlight.current = false;
      setLoadingAnalytics(false);
    }
  }, [session, t]);

  useEffect(() => {
    if (access === "allowed") void loadQueue();
  }, [access, loadQueue]);

  useEffect(() => {
    if (access !== "allowed") return;
    void loadUserAnalytics();
    const intervalId = window.setInterval(() => void loadUserAnalytics(), 15_000);
    return () => window.clearInterval(intervalId);
  }, [access, loadUserAnalytics]);

  useEffect(() => {
    if (access !== "allowed" || session?.user.id !== "cec4c60c-9899-4605-929a-7ed95db21ee0") return;
    void loadSystemSnapshot();
    const intervalId = window.setInterval(() => void loadSystemSnapshot(), 10_000);
    return () => window.clearInterval(intervalId);
  }, [access, loadSystemSnapshot, session?.user.id]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setAuthError("");
    setAccess("checking");
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) {
      setAuthError(t("admin.signInFailed"));
      setAccess("signed-out");
    }
  }

  async function signInWithGoogle() {
    if (!supabase) return;
    setAuthError("");
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) setAuthError(error.message || t("admin.authFailed"));
  }

  async function updateOwnPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !session || passwordUpdating) return;
    setPasswordUpdateMessage("");
    setPasswordUpdateError("");
    if (session.user.id !== "cec4c60c-9899-4605-929a-7ed95db21ee0" || session.user.email?.toLowerCase() !== "tuyishimirehonore3@gmail.com") {
      setPasswordUpdateError("This password setup is restricted to the designated Super Admin account.");
      return;
    }
    if (newPassword.length < 12) {
      setPasswordUpdateError("Use at least 12 characters for the new password.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordUpdateError("The password confirmation does not match.");
      return;
    }
    setPasswordUpdating(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordUpdateMessage("Password updated successfully. We can now sign in with email and password.");
    } catch (error) {
      setPasswordUpdateError(error instanceof Error ? error.message : "Could not update the password. Please try again.");
    } finally {
      setPasswordUpdating(false);
    }
  }

  async function signOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) setAuthError(t("admin.authFailed"));
    else {
      setItems([]);
      setPassword("");
    }
  }

  async function review(item: QueueItem, endpoint: string, body: Record<string, unknown>) {
    const itemId = item.userId ?? item.id;
    if (!session || !API_BASE_URL || !itemId || workingId) return;
    setWorkingId(itemId);
    setQueueError("");
    try {
      const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`Review request failed (${response.status})`);
      await loadQueue();
    } catch {
      setQueueError(t("admin.reviewFailed"));
    } finally {
      setWorkingId(null);
    }
  }

  async function approvePayment(item: QueueItem) {
    const transactionId = window.prompt(t("admin.transactionPrompt"));
    if (!transactionId?.trim()) return;
    await review(item, `/api/admin/payments/${item.id}/approve`, {
      momoTransactionId: transactionId.trim(),
    });
  }

  const tabs: { key: AdminQueue; label: string; icon: ReactNode }[] = [
    { key: "payments", label: t("admin.payments"), icon: <CircleDollarSign /> },
    { key: "selfies", label: t("admin.selfies"), icon: <Fingerprint /> },
    { key: "posts", label: t("admin.posts"), icon: <FileImage /> },
    { key: "reports", label: t("admin.reports"), icon: <ShieldAlert /> },
    { key: "appeals", label: t("admin.appeals"), icon: <UsersRound /> },
    { key: "members", label: "Members", icon: <UsersRound /> },
  ];

  if (!HAS_CONFIG) {
    return (
      <Shell>
        <Header />
        <Notice icon={<AlertCircle />} title={t("admin.configurationMissing")} />
      </Shell>
    );
  }

  if (access === "loading" || access === "checking") {
    return (
      <Shell>
        <Header />
        <Spinner label={t("admin.checkingAccess")} />
      </Shell>
    );
  }

  if (access === "signed-out" || access === "error") {
    return (
      <Shell>
        <Header />
        <section className="mx-auto w-full max-w-md rounded-3xl border border-white/10 bg-[#151a20]/90 p-7 shadow-2xl shadow-black/30 sm:p-9">
          <div className="mb-7 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#C9A84C]/15 text-[#C9A84C]">
            <Shield className="h-6 w-6" />
          </div>
          <h1 className="font-[Manrope] text-2xl font-extrabold tracking-tight">{t("admin.title")}</h1>
          <form onSubmit={signIn} className="mt-7 space-y-4">
            <label className="block space-y-2 text-sm font-medium text-white/75">
              {t("admin.email")}
              <input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0D1117] px-4 py-3 text-white outline-none transition placeholder:text-white/25 focus:border-[#C9A84C]/70"
              />
            </label>
            <label className="block space-y-2 text-sm font-medium text-white/75">
              {t("admin.password")}
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0D1117] px-4 py-3 text-white outline-none transition placeholder:text-white/25 focus:border-[#C9A84C]/70"
              />
            </label>
            {authError && <p role="alert" className="flex gap-2 text-sm text-rose-300"><AlertCircle className="h-4 w-4 shrink-0" />{authError}</p>}
            <button type="submit" className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C9A84C] px-4 py-3 font-bold text-[#141414] transition hover:bg-[#dfbd68]">
              {t("admin.signIn")}
              <ArrowUpRight className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => void signInWithGoogle()} className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 px-4 py-3 font-semibold text-white/85 transition hover:bg-white/[0.06]">
              Continue with Google
            </button>
          </form>
        </section>
      </Shell>
    );
  }

  if (access === "denied") {
    return (
      <Shell>
        <Header />
        <Notice
          icon={<ShieldAlert />}
          title={t("admin.notAuthorized")}
          action={<button onClick={() => void signOut()} className="mt-5 rounded-xl border border-white/10 px-4 py-2 text-sm font-semibold hover:bg-white/5">{t("admin.signOut")}</button>}
        />
      </Shell>
    );
  }

  return (
    <div className="admin-app min-h-screen">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <div className="admin-mark">k</div>
          <div><strong>kinn</strong><span>ADMIN CONSOLE</span></div>
        </div>
        <div className="admin-workspace-label">WORKSPACE</div>
        <nav className="admin-nav" aria-label="Admin sections">
          <button type="button" onClick={() => setActiveSection("overview")} className={`admin-nav-item ${activeSection === "overview" ? "active" : ""}`} aria-current={activeSection === "overview" ? "page" : undefined}>
            <Shield className="h-4 w-4" /> Overview
          </button>
          {session?.user.id === "cec4c60c-9899-4605-929a-7ed95db21ee0" && <button type="button" onClick={() => setActiveSection("system")} className={`admin-nav-item ${activeSection === "system" ? "active" : ""}`} aria-current={activeSection === "system" ? "page" : undefined}>
            <Activity className="h-4 w-4" /> System Monitor <span className="ml-auto rounded-full bg-[#C9A84C]/15 px-2 py-0.5 text-[10px] font-bold text-[#E4C977]">SUPER</span>
          </button>}
          {tabs.map((tab) => (
            <button key={tab.key} type="button" onClick={() => { setQueue(tab.key); setActiveSection("overview"); }} className={`admin-nav-item ${queue === tab.key ? "selected" : ""}`} aria-pressed={queue === tab.key}>
              <span className="admin-nav-icon">{tab.icon}</span>
              <span>{tab.label}</span>
              <ChevronRight className="admin-nav-chevron h-4 w-4" />
            </button>
          ))}
        </nav>
        <div className="admin-sidebar-bottom">
          <div className="admin-secure"><Shield className="h-4 w-4" /><span>Protected admin session</span><i /></div>
          <div className="admin-user">
            <div className="admin-avatar">{session?.user.email?.slice(0,1).toUpperCase() || "A"}</div>
            <div className="min-w-0 flex-1"><strong>Super Admin</strong><span>{session?.user.email}</span></div>
            <button type="button" onClick={() => void signOut()} aria-label={t("admin.signOut")} title={t("admin.signOut")}><LogOut className="h-4 w-4" /></button>
          </div>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <div><span className="admin-topbar-kicker">KINN / OPERATIONS</span><strong>Administration</strong></div>
          <div className="admin-topbar-actions"><LanguageToggle />{session?.user.id === "cec4c60c-9899-4605-929a-7ed95db21ee0" && <button type="button" onClick={() => { setShowSecuritySettings((value) => !value); setPasswordUpdateMessage(""); setPasswordUpdateError(""); }} className="admin-signout"><Shield className="h-4 w-4" /><span>Account security</span></button>}<span className="admin-topbar-email">{session?.user.email}</span><button type="button" onClick={() => void signOut()} className="admin-signout"><LogOut className="h-4 w-4" /><span>{t("admin.signOut")}</span></button></div>
        </header>

        <main className="admin-content">
          {showSecuritySettings && session?.user.id === "cec4c60c-9899-4605-929a-7ed95db21ee0" && (
            <section className="mb-6 max-w-2xl rounded-2xl border border-[#C9A84C]/25 bg-[#151a20] p-5 sm:p-6" aria-labelledby="account-security-title">
              <div className="flex items-start justify-between gap-3">
                <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#C9A84C]">Super Admin account</p><h2 id="account-security-title" className="mt-1 text-lg font-bold">Set email and password sign-in</h2><p className="mt-2 text-sm text-white/55">We are updating the password on the currently signed-in Google account. No email or SMTP step is required.</p></div>
                <button type="button" onClick={() => setShowSecuritySettings(false)} aria-label="Close account security" className="rounded-lg p-2 text-white/55 hover:bg-white/5">×</button>
              </div>
              <form onSubmit={updateOwnPassword} className="mt-5 grid gap-3 sm:grid-cols-2">
                <label className="grid gap-2 text-xs font-semibold text-white/70">New password<input type="password" autoComplete="new-password" minLength={12} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="rounded-xl border border-white/10 bg-[#0D1117] px-3 py-3 text-sm text-white outline-none focus:border-[#C9A84C]/70" /></label>
                <label className="grid gap-2 text-xs font-semibold text-white/70">Confirm new password<input type="password" autoComplete="new-password" minLength={12} required value={confirmNewPassword} onChange={(event) => setConfirmNewPassword(event.target.value)} className="rounded-xl border border-white/10 bg-[#0D1117] px-3 py-3 text-sm text-white outline-none focus:border-[#C9A84C]/70" /></label>
                {passwordUpdateError && <p role="alert" className="sm:col-span-2 text-sm text-rose-300">{passwordUpdateError}</p>}
                {passwordUpdateMessage && <p role="status" className="sm:col-span-2 text-sm text-emerald-300">{passwordUpdateMessage}</p>}
                <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3"><span className="text-xs text-white/40">Minimum 12 characters. Password is never sent to our API or logged.</span><button type="submit" disabled={passwordUpdating || newPassword.length < 12 || newPassword !== confirmNewPassword} className="rounded-xl bg-[#C9A84C] px-4 py-2.5 text-sm font-bold text-[#141414] disabled:opacity-40">{passwordUpdating ? "Updating…" : "Set password"}</button></div>
              </form>
            </section>
          )}
          {activeSection === "system" && session?.user.id === "cec4c60c-9899-4605-929a-7ed95db21ee0" ? (
            <SystemMonitorPanel snapshot={systemSnapshot} loading={systemLoading} error={systemError} onRefresh={() => void loadSystemSnapshot()} />
          ) : (
          <>
          <section className="admin-welcome">
            <div><div className="admin-eyebrow"><i /> CONTROL CENTRE</div><h1>Good to see you.</h1><p>Here’s what’s happening across the KINN community.</p></div>
            <button type="button" onClick={() => { void loadQueue(); void loadUserAnalytics(); }} disabled={loadingQueue || loadingAnalytics} className="admin-refresh"><RefreshCw className={`h-4 w-4 ${loadingQueue || loadingAnalytics ? "animate-spin" : ""}`} /> Refresh data</button>
          </section>

          <section className="admin-stat-grid" aria-label="Platform overview">
            <article className="admin-stat-card"><div className="admin-stat-top"><span>Total members</span><UsersRound /></div><strong>{userAnalytics ? userAnalytics.totalUsers.toLocaleString() : "—"}</strong><small>Registered KINN accounts</small></article>
            <article className="admin-stat-card"><div className="admin-stat-top"><span>Selected queue</span><CircleDollarSign /></div><strong>{items.length}</strong><small>{queue === "members" ? "Member records found" : `${tabs.find((tab) => tab.key === queue)?.label} awaiting review`}</small></article>
            <article className="admin-stat-card"><div className="admin-stat-top"><span>Admin access</span><Fingerprint /></div><strong className="!text-2xl">Protected</strong><small>Server-verified administrator session</small></article>
            <article className="admin-stat-card"><div className="admin-stat-top"><span>Languages</span><ShieldAlert /></div><strong className="!text-2xl">EN / RW</strong><small>English and Kinyarwanda interface</small></article>
          </section>

          <UserGrowthPanel analytics={userAnalytics} loading={loadingAnalytics} error={analyticsError} onRefresh={() => void loadUserAnalytics()} />

          <section className="admin-queue-section">
            <div className="admin-section-heading"><div><div className="admin-eyebrow">REVIEW WORKSPACE</div><h2>Manage the community</h2><p>Review requests carefully and keep KINN safe and trusted.</p></div><span className="admin-live"><i /> SECURE WORKSPACE</span></div>
            <div className="admin-queue-tabs">
              {tabs.map((tab) => <button key={tab.key} type="button" onClick={() => setQueue(tab.key)} className={queue === tab.key ? "active" : ""} aria-pressed={queue === tab.key}><span>{tab.icon}</span>{tab.label}<b>{queue === tab.key ? items.length : ""}</b></button>)}
            </div>
            <div className="admin-queue-panel">
              {queue === "members" && (
                <form
                  className="flex flex-col gap-2 border-b border-white/[0.07] p-4 sm:flex-row"
                  onSubmit={(event) => { event.preventDefault(); setAppliedMemberSearch(memberSearch.trim()); }}
                >
                  <input
                    value={memberSearch}
                    onChange={(event) => setMemberSearch(event.target.value)}
                    placeholder="Search by name, email, phone or member ID"
                    aria-label="Search KINN members"
                    className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0D1117] px-4 py-3 text-sm text-white outline-none placeholder:text-white/35 focus:border-[#C9A84C]/70"
                  />
                  <button type="submit" disabled={loadingQueue || (memberSearch.trim().length === 1)} className="rounded-xl bg-[#C9A84C] px-5 py-3 text-sm font-bold text-[#141414] disabled:opacity-40">Search members</button>
                </form>
              )}
              <div className="admin-queue-toolbar"><div><strong>{tabs.find((tab) => tab.key === queue)?.label}</strong><span>{loadingQueue ? t("admin.loading") : queue === "members" ? `${items.length} members shown · up to 50 results` : `${items.length} items awaiting review`}</span></div><button type="button" onClick={() => void loadQueue()} disabled={loadingQueue}><RefreshCw className={`h-4 w-4 ${loadingQueue ? "animate-spin" : ""}`} /> Refresh queue</button></div>
              {queueError && <div role="alert" className="m-4 flex items-center gap-2 rounded-xl border border-rose-400/20 bg-rose-400/[0.07] px-4 py-3 text-sm text-rose-200"><AlertCircle className="h-4 w-4 shrink-0" />{queueError}</div>}
              {loadingQueue ? <Spinner label={t("admin.loading")} /> : items.length === 0 ? <div className="admin-empty"><div><Check className="h-6 w-6" /></div><strong>{t("admin.empty")}</strong><p>There are no items waiting in this queue right now.</p></div> : <div className="divide-y divide-white/[0.07]">{items.map((item) => <ReviewCard key={item.id} item={item} accessToken={session?.access_token ?? ""} queue={queue} busy={workingId === item.id || workingId === item.userId} onApprovePayment={() => void approvePayment(item)} onReview={(endpoint, body) => void review(item, endpoint, body)} />)}</div>}
            </div>
          </section>
          </>
          )}
          <footer className="admin-footer"><Shield className="h-3.5 w-3.5" /> KINN Admin · Access is monitored and protected</footer>
        </main>
      </div>
    </div>
  );
}


function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes)) return "Unavailable";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = units[0];
  for (let index = 1; value >= 1024 && index < units.length; index += 1) {
    value /= 1024;
    unit = units[index];
  }
  return `${value.toFixed(1)} ${unit}`;
}

function SystemMonitorPanel({ snapshot, loading, error, onRefresh }: {
  snapshot: SystemSnapshot | null;
  loading: boolean;
  error: string;
  onRefresh: () => void;
}) {
  const age = snapshot ? Math.max(0, Math.round((Date.now() - new Date(snapshot.checkedAt).getTime()) / 1000)) : null;
  const card = "rounded-2xl border border-white/[0.08] bg-[#11161d]/85 p-5";
  const metric = "mt-2 text-3xl font-extrabold tabular-nums text-[#E4C977]";
  const statusClass = (ok: boolean) => ok ? "text-emerald-300" : "text-rose-300";
  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><div className="admin-eyebrow"><i /> SUPER ADMIN / INFRASTRUCTURE</div><h1 className="mt-2 text-3xl font-extrabold">System Monitor</h1><p className="mt-2 text-sm text-white/50">Live platform activity, database capacity and service health.</p></div>
        <div className="flex items-center gap-3"><span className="admin-live"><i /> AUTO-REFRESH · 10 SEC</span><button type="button" onClick={onRefresh} disabled={loading} className="admin-refresh"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh</button></div>
      </div>
      {error && <div role="alert" className="rounded-xl border border-rose-400/20 bg-rose-400/[0.07] p-4 text-sm text-rose-200">{error}</div>}
      {!snapshot && loading && <div className="admin-empty">Connecting to KINN infrastructure…</div>}
      {snapshot && <>
        <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${snapshot.status === "healthy" ? "border-emerald-400/20 bg-emerald-400/[0.05]" : "border-amber-400/20 bg-amber-400/[0.05]"}`}>
          <div className="flex items-center gap-3"><span className={`h-2.5 w-2.5 rounded-full ${snapshot.status === "healthy" ? "bg-emerald-400" : "bg-amber-400"}`} /><div><strong>{snapshot.status === "healthy" ? "KINN systems operational" : "Some telemetry needs attention"}</strong><p className="text-xs text-white/45">Checked {age === null ? "—" : age < 5 ? "just now" : `${age}s ago`}</p></div></div>
          <span className="text-xs text-white/40">Server timestamp: {new Date(snapshot.checkedAt).toLocaleTimeString()}</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <article className={card}><div className="flex items-center justify-between text-sm text-white/55"><span>Online now</span><Activity className="h-4 w-4 text-emerald-300" /></div><strong className={metric}>{snapshot.onlineUsers.toLocaleString()}</strong><p className="mt-1 text-xs text-white/40">Active within the last 2 minutes</p></article>
          <article className={card}><div className="flex items-center justify-between text-sm text-white/55"><span>Registered users</span><UsersRound className="h-4 w-4" /></div><strong className={metric}>{snapshot.totalUsers.toLocaleString()}</strong><p className="mt-1 text-xs text-white/40">Total member accounts</p></article>
          <article className={card}><div className="flex items-center justify-between text-sm text-white/55"><span>Database size</span><Database className="h-4 w-4" /></div><strong className={metric}>{formatBytes(snapshot.database.sizeBytes)}</strong><p className={`mt-1 text-xs ${statusClass(snapshot.database.status === "healthy")}`}>{snapshot.database.latencyMs === null ? "Database check unavailable" : `Database query · ${snapshot.database.latencyMs} ms`}</p></article>
          <article className={card}><div className="flex items-center justify-between text-sm text-white/55"><span>Storage used</span><HardDrive className="h-4 w-4" /></div><strong className={metric}>{formatBytes(snapshot.storage.sizeBytes)}</strong><p className="mt-1 text-xs text-white/40">{snapshot.storage.objectCount === null ? "Storage usage unavailable" : `${snapshot.storage.objectCount.toLocaleString()} stored objects`}</p></article>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <section className={card}><h2 className="font-bold">Database & file storage</h2><p className="mt-1 text-xs text-white/40">Usage values are measured from Postgres metadata and may differ slightly from provider billing totals.</p><div className="mt-5 space-y-3"><div className="flex justify-between text-sm"><span className="text-white/55">PostgreSQL database</span><strong>{formatBytes(snapshot.database.sizeBytes)}</strong></div><div className="flex justify-between text-sm"><span className="text-white/55">Supabase Storage</span><strong>{formatBytes(snapshot.storage.sizeBytes)}</strong></div><div className="flex justify-between text-sm"><span className="text-white/55">Objects stored</span><strong>{snapshot.storage.objectCount?.toLocaleString() ?? "—"}</strong></div></div><div className="mt-5 border-t border-white/[0.07] pt-4"><h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-white/45">Storage by bucket</h3>{snapshot.storage.buckets.length ? snapshot.storage.buckets.map(bucket => <div key={bucket.name} className="mb-2 flex items-center justify-between gap-3 text-sm"><span className="truncate text-white/65">{bucket.name} <span className="text-white/30">({bucket.objectCount})</span></span><strong className="tabular-nums">{formatBytes(bucket.sizeBytes)}</strong></div>) : <p className="text-xs text-white/40">No bucket usage data returned.</p>}</div></section>
          <section className={card}><h2 className="font-bold">API server</h2><div className="mt-4 flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-emerald-400" /><strong className="text-emerald-300">Responding</strong></div><div className="mt-5 space-y-3 text-sm"><div className="flex justify-between"><span className="text-white/50">Process uptime</span><strong>{Math.floor(snapshot.server.uptimeSeconds / 3600)}h {Math.floor((snapshot.server.uptimeSeconds % 3600) / 60)}m</strong></div><div className="flex justify-between"><span className="text-white/50">Memory in use (RSS)</span><strong>{formatBytes(snapshot.server.memoryRssBytes)}</strong></div><div className="flex justify-between"><span className="text-white/50">Node heap</span><strong>{formatBytes(snapshot.server.memoryHeapUsedBytes)} / {formatBytes(snapshot.server.memoryHeapTotalBytes)}</strong></div><div className="flex justify-between"><span className="text-white/50">Runtime</span><strong>{snapshot.server.nodeVersion}</strong></div><div className="flex justify-between"><span className="text-white/50">Database connectivity</span><strong className={statusClass(snapshot.database.status === "healthy")}>{snapshot.database.status}</strong></div><div className="flex justify-between"><span className="text-white/50">Storage metadata</span><strong className={statusClass(snapshot.storage.status === "healthy")}>{snapshot.storage.status}</strong></div></div><p className="mt-5 border-t border-white/[0.07] pt-4 text-xs leading-5 text-white/35">Memory and uptime describe the Node.js process, not Render host-level CPU or disk limits. Online count is based on recent authenticated activity and is an estimate, not a count of open screens.</p></section>
        </div>
      </>}
    </section>
  );
}

function UserGrowthPanel({
  analytics,
  loading,
  error,
  onRefresh,
}: {
  analytics: UserAnalytics | null;
  loading: boolean;
  error: string;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  const points = analytics?.points ?? [];
  const chartWidth = 640;
  const chartHeight = 160;
  const padding = 12;
  const values = points.map((point) => point.userCount);
  const minValue = values.length ? Math.min(...values) : 0;
  const maxValue = values.length ? Math.max(...values) : 0;
  const valueRange = Math.max(maxValue - minValue, 1);
  const chartPoints = points.map((point, index) => {
    const x = padding + (index / Math.max(points.length - 1, 1)) * (chartWidth - padding * 2);
    const y = chartHeight - padding - ((point.userCount - minValue) / valueRange) * (chartHeight - padding * 2);
    return `${x},${y}`;
  }).join(" ");
  const firstDate = points[0]?.date;
  const lastDate = points[points.length - 1]?.date;
  const dateLabel = (date: string | undefined) =>
    date ? new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";

  return (
    <section className="mb-6 rounded-3xl border border-white/[0.08] bg-[#11161d]/80 p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">{t("admin.userGrowth")}</h2>
          <p className="mt-1 text-xs text-white/40">{t("admin.last30Days")}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/[0.07] px-3 py-1.5 text-xs font-semibold text-emerald-200">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            {t("admin.live")}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label={t("admin.refresh")}
            className="rounded-xl border border-white/10 p-2 text-white/60 transition hover:text-white disabled:opacity-40"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-[200px_1fr] md:items-center">
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-white/40">{t("admin.totalUsers")}</p>
          <p className="mt-2 text-4xl font-extrabold tabular-nums text-[#E4C977]">
            {analytics ? analytics.totalUsers.toLocaleString() : "—"}
          </p>
        </div>
        <div className="min-w-0">
          {analytics ? (
            <>
              <svg
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                preserveAspectRatio="none"
                role="img"
                aria-label={t("admin.userGrowthChart", { count: analytics.totalUsers })}
                className="h-36 w-full overflow-visible"
              >
                <line x1={padding} y1={chartHeight - padding} x2={chartWidth - padding} y2={chartHeight - padding} stroke="rgba(255,255,255,0.12)" />
                <polyline
                  points={chartPoints}
                  fill="none"
                  stroke="#C9A84C"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {points.length > 0 && (
                  <circle
                    cx={chartWidth - padding}
                    cy={chartPoints.split(" ").at(-1)?.split(",")[1]}
                    r="5"
                    fill="#C9A84C"
                  />
                )}
              </svg>
              <div className="flex justify-between text-[11px] text-white/40">
                <span>{dateLabel(firstDate)}</span>
                <span>{dateLabel(lastDate)}</span>
              </div>
            </>
          ) : loading ? (
            <div className="flex h-36 items-center justify-center gap-2 text-sm text-white/45">
              <LoaderCircle className="h-4 w-4 animate-spin" />
              {t("admin.loading")}
            </div>
          ) : (
            <p className="flex h-36 items-center justify-center text-sm text-white/45">{t("admin.noAnalytics")}</p>
          )}
          {error && <p role="alert" className="mt-2 text-xs text-rose-300">{error}</p>}
          {analytics && (
            <p className="mt-2 text-right text-[11px] text-white/35">
              {t("admin.updatedAt", { time: new Date(analytics.updatedAt).toLocaleTimeString() })}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function Header() {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#C9A84C] font-[Manrope] text-lg font-extrabold text-[#111318]">k</div>
      <div>
        <p className="font-[Manrope] text-base font-extrabold tracking-tight">
          {APP_NAME} <span className="font-medium text-white/45">{t("admin.panel")}</span>
        </p>
        <p className="text-[11px] text-white/35">{t("admin.title")}</p>
      </div>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-10 px-4 py-10">
      <div className="flex w-full max-w-md items-center justify-between">
        <Header />
        <LanguageToggle />
      </div>
      {children}
    </main>
  );
}

function Notice({ icon, title, action }: { icon: ReactNode; title: string; action?: ReactNode }) {
  return (
    <section className="w-full max-w-md rounded-3xl border border-white/10 bg-[#151a20]/90 p-8 text-center shadow-2xl shadow-black/30">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-300/10 text-amber-200 [&>svg]:h-6 [&>svg]:w-6">{icon}</div>
      <h1 className="font-[Manrope] text-lg font-bold">{title}</h1>
      {action}
    </section>
  );
}

function ReviewCard({
  item,
  accessToken,
  queue,
  busy,
  onApprovePayment,
  onReview,
}: {
  item: QueueItem;
  accessToken: string;
  queue: AdminQueue;
  busy: boolean;
  onApprovePayment: () => void;
  onReview: (endpoint: string, body: Record<string, unknown>) => void;
}) {
  const { t } = useTranslation();
  const buttonClass = "inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-45";
  const approveClass = `${buttonClass} bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25`;
  const neutralClass = `${buttonClass} border border-white/10 bg-white/[0.04] text-white/75 hover:bg-white/[0.08]`;
  const dangerClass = `${buttonClass} bg-rose-500/15 text-rose-200 hover:bg-rose-500/25`;
  const reviewPath = (suffix: string) => {
    const route = queue === "appeals" ? "account-appeals" : queue;
    return `/api/admin/${route}/${item.id}/${suffix}`;
  };

  return (
    <article className="p-5 sm:p-6">
      {queue === "payments" && (
        <>
          <h3 className="font-bold">{item.fullName || item.userId}</h3>
          <p className="mt-1 text-sm text-white/55">{item.phoneNumber} · {item.productType} · {item.amountRwf} RWF</p>
          {item.metadata && <pre className="mt-3 overflow-auto rounded-xl bg-black/20 p-3 text-xs text-white/50">{JSON.stringify(item.metadata, null, 2)}</pre>}
          <div className="mt-4 flex flex-wrap gap-2">
            {item.productType === "marriage_room_access" ? (
              <button type="button" disabled={busy} onClick={onApprovePayment} className={approveClass}><Check className="h-4 w-4" />{t("admin.approve")}</button>
            ) : (
              <span className="self-center text-xs text-white/45">{t("admin.disabledPayment")}</span>
            )}
            <button type="button" disabled={busy} onClick={() => onReview(`/api/admin/payments/${item.id}/reject`, {})} className={neutralClass}><X className="h-4 w-4" />{t("admin.reject")}</button>
          </div>
        </>
      )}
      {queue === "selfies" && (
        <SelfieReviewWorkspace item={item} busy={busy} accessToken={accessToken} onReview={onReview} />
      )}
      {queue === "posts" && (
        <>
          <h3 className="font-bold">{item.authorName || item.authorId}</h3>
          {item.text && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-white/65">{item.text}</p>}
          <PhotoGrid urls={item.photoUrls} alt={t("admin.postPhotoAlt")} />
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => onReview(`/api/admin/posts/${item.id}/review`, { decision: "approve" })} className={approveClass}><Check className="h-4 w-4" />{t("admin.approvePost")}</button>
            <button type="button" disabled={busy} onClick={() => onReview(`/api/admin/posts/${item.id}/review`, { decision: "reject" })} className={neutralClass}><X className="h-4 w-4" />{t("admin.rejectPost")}</button>
            <button type="button" disabled={busy} onClick={() => onReview(`/api/admin/posts/${item.id}/review`, { decision: "reject", banAccount: true })} className={dangerClass}><ShieldAlert className="h-4 w-4" />{t("admin.rejectAndBan")}</button>
          </div>
        </>
      )}
      {queue === "reports" && (
        <>
          <h3 className="font-bold">{item.reportedName || item.reportedId} <span className="text-white/45">· {item.reason}</span></h3>
          {item.postText && <p className="mt-2 text-sm text-white/65">{item.postText}</p>}
          {item.details && <p className="mt-1 text-sm text-white/50">{item.details}</p>}
          <PhotoGrid urls={item.photoUrls} alt={t("admin.reportPhotoAlt")} />
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => onReview(reviewPath("review"), { decision: "confirm" })} className={approveClass}>{t("admin.confirmAndHide")}</button>
            {item.reportedId && <button type="button" disabled={busy} onClick={() => onReview(reviewPath("review"), { decision: "confirm", banAccount: true })} className={dangerClass}>{t("admin.confirmAndBan")}</button>}
            <button type="button" disabled={busy} onClick={() => onReview(reviewPath("review"), { decision: "dismiss" })} className={neutralClass}>{t("admin.dismiss")}</button>
          </div>
        </>
      )}
      {queue === "members" && (
        <MemberWorkspace item={item} accessToken={accessToken} busy={busy} onReview={onReview} />
      )}
      {queue === "appeals" && (
        <>
          <h3 className="font-bold">{item.fullName || item.userId}</h3>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-white/60">{item.explanation}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => onReview(reviewPath("review"), { decision: "reinstate" })} className={approveClass}>{t("admin.reinstate")}</button>
            <button type="button" disabled={busy} onClick={() => onReview(reviewPath("review"), { decision: "uphold" })} className={neutralClass}>{t("admin.uphold")}</button>
          </div>
        </>
      )}
    </article>
  );
}

function MemberWorkspace({
  item,
  accessToken,
  busy,
  onReview,
}: {
  item: QueueItem;
  accessToken: string;
  busy: boolean;
  onReview: (endpoint: string, body: Record<string, unknown>) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [details, setDetails] = useState<MemberDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [decision, setDecision] = useState<"suspend" | "restore" | null>(null);
  const [reason, setReason] = useState("");

  async function toggleDetails() {
    if (expanded) {
      setExpanded(false);
      return;
    }
    setExpanded(true);
    if (details) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/members/${item.id}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!response.ok) throw new Error("Member details request failed");
      setDetails(await response.json() as MemberDetails);
    } catch {
      setError("Could not load this member’s account history.");
    } finally {
      setLoading(false);
    }
  }

  const member = details?.member ?? item;
  function submitStatusChange() {
    if (!decision || reason.trim().length < 3 || busy) return;
    onReview(`/api/admin/members/${item.id}/status`, { decision, reason: reason.trim() });
    setDecision(null);
    setReason("");
    setDetails(null);
    setExpanded(false);
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <h3 className="truncate text-base font-bold">{member.fullName || "KINN member"}</h3>
          <p className="mt-1 break-all text-xs text-white/50">{member.email || member.phoneNumber || member.id}</p>
          <p className="mt-1 text-[11px] text-white/35">Member ID · {member.id}</p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-full border border-white/10 px-3 py-1.5 text-white/70">{member.accountStatus || "status unknown"}</span>
          <span className="rounded-full border border-white/10 px-3 py-1.5 text-white/70">Selfie: {member.selfieStatus || "none"}</span>
          <span className={`rounded-full border px-3 py-1.5 ${member.profileActive ? "border-emerald-400/20 text-emerald-200" : "border-amber-400/20 text-amber-200"}`}>{member.profileActive ? "Profile active" : "Profile inactive"}</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-white/45">
        <span>Phone verified: {member.phoneVerified ? "Yes" : "No"}</span>
        <span>Institution verified: {member.institutionVerified ? "Yes" : "No"}</span>
        <span>Joined: {member.createdAt ? new Date(member.createdAt).toLocaleDateString() : "Unknown"}</span>
        <span>Last active: {member.lastActive ? new Date(member.lastActive).toLocaleString() : "Unknown"}</span>
      </div>
      <button type="button" onClick={() => void toggleDetails()} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3.5 py-2.5 text-xs font-semibold text-white/75 transition hover:bg-white/[0.06]">
        {expanded ? "Hide account history" : "Open member record"}
        <ChevronRight className={`h-4 w-4 transition ${expanded ? "rotate-90" : ""}`} />
      </button>
      {member.accountStatus === "active" && (
        <button type="button" disabled={busy} onClick={() => setDecision("suspend")} className="ml-2 rounded-xl border border-amber-300/20 px-3.5 py-2.5 text-xs font-semibold text-amber-200 disabled:opacity-40">Suspend member</button>
      )}
      {member.accountStatus === "suspended" && (
        <button type="button" disabled={busy} onClick={() => setDecision("restore")} className="ml-2 rounded-xl border border-emerald-300/20 px-3.5 py-2.5 text-xs font-semibold text-emerald-200 disabled:opacity-40">Restore member</button>
      )}
      {decision && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDecision(null); }}>
          <section className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#151a20] p-5 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="member-status-title">
            <h4 id="member-status-title" className="text-lg font-bold">{decision === "suspend" ? "Suspend this member?" : "Restore this member?"}</h4>
            <p className="mt-2 text-sm text-white/55">{decision === "suspend" ? "The member’s profile will be deactivated. This does not permanently ban the account." : "The member’s account will return to active status and the profile will be reactivated."}</p>
            <label className="mt-4 block text-xs font-semibold text-white/70" htmlFor={`member-action-reason-${item.id}`}>Reason required</label>
            <textarea id={`member-action-reason-${item.id}`} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} rows={4} placeholder="Record the reason for this account action…" className="mt-2 w-full rounded-xl border border-white/10 bg-[#0D1117] p-3 text-sm text-white outline-none focus:border-[#C9A84C]/70" />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setDecision(null)} disabled={busy} className="rounded-xl border border-white/10 px-4 py-2.5 text-xs font-semibold text-white/70">Cancel</button>
              <button type="button" onClick={submitStatusChange} disabled={busy || reason.trim().length < 3} className="rounded-xl bg-[#C9A84C] px-4 py-2.5 text-xs font-bold text-[#141414] disabled:opacity-40">{busy ? "Saving…" : "Confirm action"}</button>
            </div>
          </section>
        </div>
      )}
      {expanded && (
        <div className="grid gap-4 border-t border-white/[0.07] pt-4 lg:grid-cols-2">
          {loading ? <p className="text-sm text-white/45">Loading member history…</p> : error ? <p role="alert" className="text-sm text-rose-300">{error}</p> : details && (
            <>
              <section className="rounded-2xl border border-white/[0.08] p-4">
                <h4 className="text-sm font-bold">Verification and admin history</h4>
                {details.audit.length ? <ol className="mt-3 space-y-3">{details.audit.map((entry) => (
                  <li key={entry.id} className="border-l-2 border-[#C9A84C]/50 pl-3">
                    <p className="text-xs font-semibold text-white/80">{entry.action.replaceAll("_", " ")}</p>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-white/60">{entry.reason}</p>
                    <p className="mt-1 text-[11px] text-white/35">{new Date(entry.createdAt).toLocaleString()} · Admin {entry.actorId}</p>
                  </li>
                ))}</ol> : <p className="mt-3 text-sm text-white/40">No recorded admin decisions.</p>}
              </section>
              <section className="rounded-2xl border border-white/[0.08] p-4">
                <h4 className="text-sm font-bold">Reports about this member</h4>
                {details.reports.length ? <ol className="mt-3 space-y-3">{details.reports.map((report) => (
                  <li key={report.id} className="border-l-2 border-amber-300/40 pl-3">
                    <div className="flex flex-wrap justify-between gap-2"><strong className="text-xs text-white/80">{report.reason}</strong><span className="text-[11px] text-white/40">{report.status}</span></div>
                    {report.details && <p className="mt-1 whitespace-pre-wrap text-sm text-white/55">{report.details}</p>}
                    <p className="mt-1 text-[11px] text-white/35">{new Date(report.createdAt).toLocaleString()}</p>
                  </li>
                ))}</ol> : <p className="mt-3 text-sm text-white/40">No reports are recorded for this member.</p>}
              </section>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function SelfieReviewWorkspace({
  item,
  busy,
  accessToken,
  onReview,
}: {
  item: QueueItem;
  busy: boolean;
  accessToken: string;
  onReview: (endpoint: string, body: Record<string, unknown>) => void;
}) {
  const { t } = useTranslation();
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditError, setAuditError] = useState("");
  const [expandedImage, setExpandedImage] = useState<string | null>(null);
  const [decision, setDecision] = useState<"approve" | "reject" | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [showAllPhotos, setShowAllPhotos] = useState(false);
  const profilePhotos = item.profilePhotoUrls ?? [];
  const endpoint = `/api/admin/selfie-verifications/${item.userId}/review`;

  useEffect(() => {
    let active = true;
    setAuditLoading(true);
    setAuditError("");
    void fetch(`${API_BASE_URL}/api/admin/audit/${item.userId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Audit request failed (${response.status})`);
        return await response.json() as AuditEntry[];
      })
      .then((entries) => {
        if (active) setAuditEntries(Array.isArray(entries) ? entries : []);
      })
      .catch(() => {
        if (active) setAuditError("Could not load this member’s review history.");
      })
      .finally(() => {
        if (active) setAuditLoading(false);
      });
    return () => { active = false; };
  }, [item.userId, accessToken]);

  function confirmDecision() {
    if (!decision || busy) return;
    onReview(endpoint, { decision, reviewNote: reviewNote.trim() });
    setDecision(null);
    setReviewNote("");
  }

  return (
    <section className="verification-case">
      <div className="verification-case-heading">
        <div>
          <div className="verification-eyebrow"><Fingerprint className="h-4 w-4" /> IDENTITY REVIEW · PENDING</div>
          <h3>{item.fullName || "KINN member"}</h3>
          <p>Review the submitted selfie against the member’s existing profile photos.</p>
        </div>
        <span className="verification-status">Awaiting decision</span>
      </div>

      <div className="verification-evidence-grid">
        <div className="verification-evidence-primary">
          <div className="verification-evidence-label"><span>SUBMITTED VERIFICATION SELFIE</span><span>Private evidence</span></div>
          {item.selfieUrl ? (
            <button type="button" className="verification-selfie-button" onClick={() => setExpandedImage(item.selfieUrl!)} aria-label="Enlarge submitted verification selfie">
              <img src={item.selfieUrl} alt={t("admin.selfieAlt")} />
              <span><ArrowUpRight className="h-4 w-4" /> Enlarge image</span>
            </button>
          ) : <div className="verification-missing">Verification image unavailable</div>}
          <div className="verification-evidence-caption">Submitted by this member for identity verification.</div>
        </div>

        <div className="verification-profile-evidence">
          <div className="verification-evidence-label"><span>PROFILE PHOTOS</span><span>{profilePhotos.length} available</span></div>
          {profilePhotos.length ? (
            <div className="verification-profile-grid">
              {profilePhotos.slice(0, showAllPhotos ? 6 : 4).map((url, index) => (
                <button type="button" key={url} onClick={() => setExpandedImage(url)} aria-label={`Enlarge profile photo ${index + 1}`}>
                  <img src={url} alt={t("admin.profilePhotoAlt")} loading="lazy" />
                  <span>{index + 1}</span>
                </button>
              ))}
            </div>
          ) : <div className="verification-missing">No profile photos were returned.</div>}
          {profilePhotos.length > 4 && <button type="button" className="verification-show-more" onClick={() => setShowAllPhotos((value) => !value)}>{showAllPhotos ? "Show fewer photos" : "Show all profile photos"}</button>}
          <div className="verification-evidence-caption">Use these images as supporting context. Make the decision based on the submitted evidence and KINN’s verification policy.</div>
        </div>
      </div>

      <div className="verification-member-id"><span>MEMBER REFERENCE</span><code>{item.userId}</code></div>
      <div className="verification-member-id"><span>MEMBER REFERENCE</span><code>{item.userId}</code></div>
      <section className="mt-5 rounded-2xl border border-white/[0.08] bg-black/10 p-4 sm:p-5" aria-labelledby="verification-history-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 id="verification-history-title" className="text-sm font-bold text-white">Verification history</h4>
            <p className="mt-1 text-xs text-white/45">Previous decisions and the reasons recorded by administrators.</p>
          </div>
          <span className="rounded-full border border-white/10 px-2.5 py-1 text-[11px] text-white/55">{auditEntries.length} records</span>
        </div>
        {auditLoading ? (
          <p className="mt-4 text-sm text-white/45">Loading member history…</p>
        ) : auditError ? (
          <p role="alert" className="mt-4 text-sm text-rose-300">{auditError}</p>
        ) : auditEntries.length === 0 ? (
          <p className="mt-4 text-sm text-white/45">No previous verification decisions are recorded.</p>
        ) : (
          <ol className="mt-4 space-y-3">
            {auditEntries.map((entry) => (
              <li key={entry.id} className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className={entry.action.endsWith("approved") ? "text-sm text-emerald-200" : "text-sm text-rose-200"}>
                    {entry.action.endsWith("approved") ? "Verification approved" : "Verification rejected"}
                  </strong>
                  <time className="text-[11px] text-white/40" dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString()}</time>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-white/70">{entry.reason}</p>
                <p className="mt-2 break-all text-[11px] text-white/35">Administrator: {entry.actorId}</p>
              </li>
            ))}
          </ol>
        )}
      </section>
      <div className="verification-actions">
        <div><strong>Review outcome</strong><span>Choose only after checking the available evidence.</span></div>
        <div className="verification-action-buttons">
          <button type="button" disabled={busy} onClick={() => setDecision("reject")} className="verification-reject"><X className="h-4 w-4" /> Request resubmission</button>
          <button type="button" disabled={busy} onClick={() => setDecision("approve")} className="verification-approve"><UserRoundCheck className="h-4 w-4" /> Approve verification</button>
        </div>
      </div>

      {decision && (
        <div className="verification-confirm-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDecision(null); }}>
          <section className="verification-confirm" role="dialog" aria-modal="true" aria-labelledby="verification-confirm-title">
            <div className={decision === "approve" ? "verification-confirm-icon success" : "verification-confirm-icon warning"}>{decision === "approve" ? <UserRoundCheck /> : <AlertCircle />}</div>
            <h4 id="verification-confirm-title">{decision === "approve" ? "Approve this verification?" : "Reject this submission?"}</h4>
            <p>{decision === "approve" ? "The member’s verification status will be marked as verified." : "The submission will be rejected and its stored selfie evidence will be removed. The member can submit again."}</p>
            <label className="verification-note-label" htmlFor="verification-review-note">Decision reason <span>Required · saved in the audit history</span></label>
            <textarea id="verification-review-note" value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} maxLength={1000} rows={4} placeholder={decision === "approve" ? "Explain why the submitted evidence meets verification requirements…" : "Explain what needs to be corrected before the member resubmits…"} />
            <div className="verification-note-footer"><span>Do not include unnecessary sensitive information.</span><span>{reviewNote.length}/1000</span></div>
            <div className="verification-confirm-actions">
              <button type="button" onClick={() => setDecision(null)} disabled={busy}>Go back</button>
              <button type="button" onClick={confirmDecision} disabled={busy || reviewNote.trim().length < 3} className={decision === "approve" ? "confirm-approve" : "confirm-reject"}>{busy ? "Saving…" : decision === "approve" ? "Confirm approval" : "Confirm rejection"}</button>
            </div>
          </section>
        </div>
      )}

      {expandedImage && (
        <div className="verification-lightbox" role="dialog" aria-modal="true" aria-label="Verification evidence image" onMouseDown={(event) => { if (event.target === event.currentTarget) setExpandedImage(null); }}>
          <button type="button" onClick={() => setExpandedImage(null)} aria-label="Close image viewer"><X className="h-5 w-5" /></button>
          <img src={expandedImage} alt="Enlarged verification evidence" />
          <span>Private verification evidence · close when finished reviewing</span>
        </div>
      )}
    </section>
  );
}

function PhotoGrid({ urls, alt }: { urls?: string[]; alt: string }) {
  if (!urls?.length) return null;
  return (
    <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {urls.map((url) => (
        <a key={url} href={url} target="_blank" rel="noreferrer" className="group relative overflow-hidden rounded-xl bg-black/20">
          <img src={url} alt={alt} loading="lazy" className="max-h-80 min-h-32 w-full object-contain transition group-hover:scale-[1.02]" />
          <span className="absolute bottom-2 right-2 rounded-lg bg-black/65 p-1.5 text-white/70 opacity-0 transition group-hover:opacity-100">
            <ArrowUpRight className="h-3.5 w-3.5" />
          </span>
        </a>
      ))}
    </div>
  );
}

export default App;
