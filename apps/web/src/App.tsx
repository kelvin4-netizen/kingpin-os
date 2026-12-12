import { useEffect, useRef, useState, type FormEvent } from "react";
import Tasks from "./Tasks";
import Projects from "./Projects";
import Notes from "./Notes";
import Dashboard from "./Dashboard";
import Focus from "./Focus";
import Analytics from "./Analytics";
import Calendar from "./Calendar";
import CommandPalette from "./CommandPalette";
import SettingsPage from "./SettingsPage";
import { usePrefs, type Prefs } from "./prefs";
import System from "./System";
import Network from "./Network";
import Devices from "./Devices";
import Security from "./Security";
import Assistant from "./Assistant";
import { getOfflineStatus, offlineApiFallback, rememberApiSuccess, retryOfflineSync } from "./offline";
import { LayoutDashboard, ListChecks, FolderKanban, NotebookPen, Settings, LogOut, Timer, BarChart3, CalendarDays, Search, Monitor, Wifi, Router, ShieldCheck, Bot } from "lucide-react";

type User = { id: string; email: string; username: string };
async function api(path: string, body?: unknown, method = body ? "POST" : "GET") {
  try {
    const r = await fetch(`/api${path}`, { method, credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error ?? "Request failed");
    rememberApiSuccess(path, method, data);
    return data;
  } catch (error) {
    if (error instanceof TypeError || !navigator.onLine) return offlineApiFallback(path, body, method);
    throw error;
  }
}

function AuthScreen({ onAuth }: { onAuth: (u: User) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(""); setBusy(true);
    const form = new FormData(e.currentTarget);
    const f = { email: String(form.get("email") ?? ""), password: String(form.get("password") ?? ""), ...(mode === "register" ? { username: String(form.get("username") ?? "") } : {}) };
    try { onAuth((await api(`/auth/${mode}`, f)).user); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }
  const field = "w-full rounded-md bg-ink border border-line px-3 py-2 text-sm placeholder:text-muted";
  return (
    <main className="min-h-dvh grid place-items-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-3 rounded-xl border border-line bg-panel p-6">
        <h1 className="flex items-center gap-3 text-2xl font-semibold tracking-tight"><img src="/icons/icon-192.png" alt="" className="h-10 w-10 rounded-lg border border-white/10" />KINGPIN OS</h1>
        <p className="text-sm text-muted">Your System. Your Workspace. Your Command Center.</p>
        <input className={field} name="email" type="email" placeholder="Email" required aria-label="Email" />
        {mode === "register" && <input className={field} name="username" placeholder="Username" required aria-label="Username" />}
        <input className={field} name="password" type="password" placeholder="Password (8+ characters)" required minLength={8} aria-label="Password" />
        {err && <p role="alert" className="text-sm text-kp">{err}</p>}
        <button disabled={busy} className="w-full rounded-md bg-kp py-2 text-sm font-medium disabled:opacity-60">
          {busy ? "Working…" : mode === "login" ? "Sign in" : "Create account"}</button>
        <button type="button" className="w-full text-sm text-muted hover:text-white"
          onClick={() => { setMode(mode === "login" ? "register" : "login"); setErr(""); }}>
          {mode === "login" ? "Need an account? Register" : "Have an account? Sign in"}</button>
      </form>
    </main>
  );
}

function BootScreen({ ready }: { ready: boolean }) {
  const [phase, setPhase] = useState(0);
  const [progress, setProgress] = useState(4);
  const phases = ["ESTABLISHING LOCAL KERNEL LINK", "VERIFYING SECURE SESSION", "READING SYSTEM TELEMETRY", "PREPARING COMMAND CENTER"];

  useEffect(() => {
    const t = window.setInterval(() => setPhase((p) => Math.min(phases.length - 1, p + 1)), 360);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    const t = window.setInterval(() => setProgress((p) => Math.min(ready ? 100 : 92, p + (ready ? 8 : 2))), 45);
    return () => window.clearInterval(t);
  }, [ready]);

  return (
    <main className="kp-boot-screen grid min-h-dvh place-items-center overflow-hidden px-5 py-10" role="status" aria-live="polite">
      <div className="kp-boot-grid pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="kp-boot-orbit pointer-events-none absolute left-1/2 top-1/2 h-[26rem] w-[26rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-kp/10" aria-hidden="true" />
      <section className="kp-boot-panel relative w-full max-w-xl overflow-hidden rounded-2xl border border-white/10 bg-[#101013]/95 p-6 shadow-2xl md:p-9">
        <div className="kp-boot-scanline pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="relative">
          <header className="flex items-center justify-between gap-4 border-b border-white/10 pb-5">
            <div className="flex items-center gap-3"><img src="/icons/icon-192.png" alt="" className="kp-boot-logo h-12 w-12 rounded-xl border border-white/10" /><div><p className="text-[10px] font-semibold uppercase tracking-[.3em] text-kp">KINGPIN OS</p><h1 className="mt-1 text-lg font-semibold tracking-wide">CORE INITIALIZATION</h1></div></div>
            <span className="rounded-full border border-kp/25 bg-kp/10 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-widest text-kp">{ready ? "READY" : "BOOTING"}</span>
          </header>
          <div className="mt-6 flex items-center justify-between text-[10px] uppercase tracking-[.2em] text-muted"><span>Local workspace</span><span>Boot sequence 01 / 04</span></div>
          <div className="mt-4 space-y-3 font-mono text-xs">
            {phases.map((line, i) => <div key={line} className={`flex items-center gap-3 ${i <= phase ? "text-white/85" : "text-white/25"}`}><span className={`kp-boot-dot h-1.5 w-1.5 rounded-full ${i < phase || ready ? "bg-emerald-400" : i === phase ? "bg-kp" : "bg-white/15"}`} />{line}<span className="ml-auto text-[9px] text-muted">{i < phase || ready ? "OK" : i === phase ? "SYNC" : "WAIT"}</span></div>)}
          </div>
          <div className="mt-7 flex items-end justify-between"><span className="text-[10px] font-semibold uppercase tracking-[.22em] text-muted">{ready ? "Access granted · opening workspace" : phases[phase]}</span><span className="font-mono text-sm tabular-nums text-kp">{String(progress).padStart(2, "0")}%</span></div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10"><div className="kp-boot-progress h-full rounded-full bg-gradient-to-r from-kp via-[#ff765e] to-amber-300" style={{ width: `${progress}%` }} /></div>
          <p className="mt-5 text-[9px] uppercase tracking-[.18em] text-white/30">Secure local session <span className="mx-2 text-kp">/</span> Personal command environment</p>
        </div>
      </section>
    </main>
  );
}
const NAV = [["Dashboard", LayoutDashboard], ["Tasks", ListChecks], ["Projects", FolderKanban], ["Notes", NotebookPen], ["Focus", Timer], ["Analytics", BarChart3], ["Calendar", CalendarDays], ["System", Monitor], ["Network", Wifi], ["Devices", Router], ["Security", ShieldCheck], ["Companion", Bot], ["Settings", Settings]] as const;

function Shell({ user, prefs, setPrefs, onLogout }: { user: User; prefs: Prefs; setPrefs: (p: Prefs) => void; onLogout: () => void }) {
  const [now, setNow] = useState(new Date()); const [page, setPage] = useState("Dashboard");
  const [toast, setToast] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  const [offlineState, setOfflineState] = useState({ pending: 0, syncing: false, error: "" });
  useEffect(() => {
    const refresh = () => { setOnline(navigator.onLine); void getOfflineStatus().then(setOfflineState); };
    window.addEventListener("online", refresh); window.addEventListener("offline", refresh); window.addEventListener("kp:offline-status", refresh);
    refresh(); return () => { window.removeEventListener("online", refresh); window.removeEventListener("offline", refresh); window.removeEventListener("kp:offline-status", refresh); };
  }, []);
  const toastTimer = useRef<number | undefined>(undefined);
  const notify = (m: string, kind: "focus" | "tasks" = "focus") => {
    if (kind === "focus" ? !prefs.notifyFocus : !prefs.notifyTasks) return;
    setToast(m); clearTimeout(toastTimer.current); toastTimer.current = window.setTimeout(() => setToast(""), 4000);
  };
  useEffect(() => {
    if (!prefs.notifyTasks) return;
    api("/tasks").then((d) => {
      const end = new Date(); end.setHours(23, 59, 59, 999);
      const n = d.tasks.filter((t: any) => t.status !== "COMPLETED" && t.dueDate && new Date(t.dueDate) <= end).length;
      if (n) notify(`${n} task${n > 1 ? "s" : ""} due today or overdue`, "tasks");
    }).catch(() => {});
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(t); }, []);
  const h = now.getHours(); const greet = h < 12 ? "GOOD MORNING" : h < 18 ? "GOOD AFTERNOON" : "GOOD EVENING";
  useEffect(() => {
    const shouldSpeak = prefs.voiceGreeting && "speechSynthesis" in window && !sessionStorage.getItem("kp_voice_greeted");
    const shouldOpenPages = prefs.openBriefingPages && !sessionStorage.getItem("kp_briefing_pages_opened");
    if (!shouldSpeak && !shouldOpenPages) return;
    const timer = window.setTimeout(() => {
      if (shouldOpenPages) sessionStorage.setItem("kp_briefing_pages_opened", "1");
      Promise.allSettled([
        shouldSpeak ? api("/tasks") : Promise.resolve(null),
        shouldSpeak ? api("/news") : Promise.resolve(null),
        shouldOpenPages ? api("/ai/briefing/open", {}) : Promise.resolve(null),
      ]).then(([taskResult, newsResult, pagesResult]) => {
        if (!shouldSpeak) return;
        const tasks = taskResult.status === "fulfilled" ? taskResult.value.tasks : [];
        const open = tasks.filter((task: any) => task.status !== "COMPLETED");
        const dayEnd = new Date(); dayEnd.setHours(23, 59, 59, 999);
        const due = open.filter((task: any) => task.dueDate && new Date(task.dueDate) <= dayEnd);
        const next = open.filter((task: any) => task.dueDate).sort((a: any, b: any) => +new Date(a.dueDate) - +new Date(b.dueDate))[0];
        const headlines = newsResult.status === "fulfilled" ? newsResult.value.headlines ?? [] : [];
        const taskBrief = due.length
          ? `You have ${due.length} task${due.length === 1 ? "" : "s"} due today or overdue${next ? `. First up: ${next.title.slice(0, 75)}` : ""}.`
          : open.length ? `You have ${open.length} open task${open.length === 1 ? "" : "s"}.` : "Your task board is clear.";
        const headlineBrief = headlines[0]?.title
          ? `I found a few things online that may interest you. The top story is ${headlines[0].title.slice(0, 130)}.`
          : "I could not load the latest headlines yet.";
        const openedBrief = shouldOpenPages && pagesResult.status === "fulfilled"
          ? " I have opened the Kenya, world, and technology news pages in your browser."
          : shouldOpenPages ? " News pages could not be opened, but the dashboard is ready." : "";
        const message = `Kingpin online, ${user.username}. ${headlineBrief} ${taskBrief}${openedBrief} Your command center is ready.`;
        const utterance = new SpeechSynthesisUtterance(message);
        utterance.rate = 1.02; utterance.volume = 0.72;
        window.speechSynthesis.speak(utterance);
        sessionStorage.setItem("kp_voice_greeted", "1");
      }).catch(() => {
        if (!shouldSpeak) return;
        const utterance = new SpeechSynthesisUtterance(`Kingpin online, ${user.username}. Your command center is ready.`);
        utterance.rate = 1.02; utterance.volume = 0.72; window.speechSynthesis.speak(utterance);
        sessionStorage.setItem("kp_voice_greeted", "1");
      });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [prefs.voiceGreeting, prefs.openBriefingPages, user.username]);
  function view() {
    switch (page) {
      case "Dashboard": return <Dashboard api={api} go={setPage} userId={user.id} username={user.username} />;
      case "Tasks": return <Tasks api={api} />;
      case "Projects": return <Projects api={api} />;
      case "Notes": return <Notes api={api} />;
      case "Focus": return <Focus api={api} notify={notify} />;
      case "Analytics": return <Analytics api={api} />;
      case "Calendar": return <Calendar api={api} />;
      case "System": return <System api={api} />;
      case "Network": return <Network api={api} />;
      case "Devices": return <Devices api={api} />;
      case "Security": return <Security api={api} />;
      case "Companion": return <Assistant api={api} userId={user.id} />;
      case "Settings": return <SettingsPage api={api} user={user} prefs={prefs} setPrefs={setPrefs} />;
      default: return (
        <section className="rounded-xl border border-line bg-panel p-6">
          <h2 className="font-medium">{page}</h2>
          <p className="mt-1 text-sm text-muted">Coming in a later phase.</p>
        </section>
      );
    }
  }
  return (
    <div className="min-h-dvh md:flex">
      <CommandPalette api={api} go={setPage} onLogout={onLogout} />
      <nav aria-label="Main" className="fixed bottom-0 inset-x-0 z-10 flex overflow-x-auto justify-around border-t border-line bg-panel p-2 md:static md:w-56 md:flex-col md:justify-start md:gap-1 md:border-t-0 md:border-r md:p-4">
        <div className="mb-4 hidden items-center gap-2 font-semibold text-kp md:flex"><img src="/icons/icon-192.png" alt="" className="h-8 w-8 rounded-md border border-white/10" /><span>KINGPIN OS</span></div>
        {NAV.map(([name, Icon]) => (
          <button key={name} onClick={() => setPage(name)} aria-current={page === name}
            className={`kp-nav-item flex items-center gap-2 rounded-md px-3 py-2 text-sm ${page === name ? "kp-nav-active text-white" : "text-muted hover:text-white"}`}>
            <Icon size={18} /><span className="hidden sm:inline">{name}</span></button>))}
        <button onClick={onLogout} className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted hover:text-white md:mt-auto">
          <LogOut size={18} /><span className="hidden sm:inline">Sign out</span></button>
      </nav>
      <main className="kp-main flex-1 p-4 pb-20 md:p-8">
        <div className="flex items-center justify-between"><p className={`text-xs ${online ? page === "Dashboard" ? "text-cyan-300" : "text-kp" : "text-amber-300"}`}>{online ? "SYSTEM ONLINE" : "OFFLINE MODE"}</p><button onClick={() => window.dispatchEvent(new Event("kp:palette"))} className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-1.5 text-xs text-muted hover:text-white" aria-label="Open command palette"><Search size={14} /> Search <kbd className="rounded border border-line px-1">Ctrl K</kbd></button></div>
        {(!online || offlineState.pending > 0 || offlineState.syncing || offlineState.error) && <div role="status" aria-live="polite" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/25 bg-amber-400/5 px-3 py-2 text-xs text-amber-100">
          <span>{!online ? "Offline mode · saved pages and data stay available; your edits will sync when you reconnect." : offlineState.syncing ? "Syncing saved changes…" : offlineState.error ? `Sync paused · ${offlineState.error}` : `${offlineState.pending} saved change${offlineState.pending === 1 ? "" : "s"} waiting to sync.`}</span>
          {online && offlineState.pending > 0 && <button className="underline underline-offset-2" onClick={retryOfflineSync}>Sync now</button>}
        </div>}
        <div className="mt-5 flex flex-wrap items-end justify-between gap-3"><div><p className={`text-[10px] font-semibold uppercase tracking-[.28em] ${page === "Dashboard" ? "text-cyan-300" : "text-kp"}`}>{page === "Dashboard" ? "Command Center" : "Kingpin OS / " + page}</p><h1 className="mt-1 text-2xl font-semibold tracking-tight md:text-3xl">{page === "Dashboard" ? `${greet}, ${user.username.toUpperCase()}` : page}</h1></div><span className="hidden rounded-full border border-line bg-panel/70 px-3 py-1 text-[10px] font-medium uppercase tracking-[.18em] text-muted sm:inline-flex">{page === "Dashboard" ? "Live overview" : "Workspace"}</span></div>
        {page !== "Dashboard" && <p className="text-sm text-muted">{now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })} · {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>}
        <div key={page} className={`${page === "Dashboard" ? "" : "kp-page-enter"} kp-page-${page.toLowerCase().replace(/\s+/g, "-")} mt-6`}>{view()}</div>
      </main>
      {toast && <div role="status" className="fixed bottom-20 right-4 z-20 rounded-lg border border-line bg-panel px-4 py-3 text-sm md:bottom-4">{toast}</div>}
    </div>
  );
}

export default function App() {
  const [prefs, setPrefs] = usePrefs();
  const [user, setUser] = useState<User | null>(null); const [ready, setReady] = useState(false); const [bootMinimum, setBootMinimum] = useState(false);
  useEffect(() => { api("/auth/me").then((d) => setUser(d.user)).catch(() => {}).finally(() => setReady(true)); }, []);
  useEffect(() => { const t = window.setTimeout(() => setBootMinimum(true), 1550); return () => window.clearTimeout(t); }, []);
  if (!ready || !bootMinimum) return <BootScreen ready={ready} />;
  return user ? <Shell user={user} prefs={prefs} setPrefs={setPrefs} onLogout={async () => { await api("/auth/logout", {}); setUser(null); }} /> : <AuthScreen onAuth={setUser} />;
}









