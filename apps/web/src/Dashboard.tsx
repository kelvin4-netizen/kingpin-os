import { useEffect, useState } from "react";
import { Activity, ArrowDownRight, ArrowUpRight, Bot, CalendarDays, Check, Clock3, Cpu, FileText, FolderKanban, ListChecks, Plus, Radio, Timer, Zap } from "lucide-react";
import Assistant from "./Assistant";
import HoloGlobe from "./HoloGlobe";

type Api = (path: string, body?: unknown, method?: string) => Promise<any>;
type Task = { id: string; title: string; createdAt: string; status: string; dueDate: string | null; completedAt: string | null };
type Project = { id: string; name: string; status: string; total: number; done: number; deadline: string | null; createdAt: string };
type Note = { id: string; title: string; category: string; pinned: boolean; updatedAt: string };
type FocusSession = { id: string; label: string; seconds: number; endedAt: string };
type DashboardData = { tasks: Task[]; projects: Project[]; notes: Note[]; sessions: FocusSession[] };
type Metrics = { cpu: { usage: number; cores: number }; memory: { used: number; total: number }; storage: { used: number; total: number } | null; hostname: string; network: { online: boolean } };
type NewsItem = { category: "Kenya" | "World" | "Technology"; title: string; source: string; url: string; publishedAt: string };

const panel = "kp-hud-panel rounded-xl border border-cyan-400/25 bg-[#12090de8] shadow-[0_12px_38px_#0008,inset_0_1px_0_#ffffff0b]";
const shortDate = (value: string) => new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const gb = (n: number) => `${(n / 1024 ** 3).toFixed(1)} GB`;
const news = [
  ["Kenya", "https://news.google.com/search?q=latest%20news%20Kenya&hl=en-KE&gl=KE&ceid=KE%3Aen"],
  ["World", "https://news.google.com/search?q=latest%20world%20news&hl=en&gl=US&ceid=US%3Aen"],
  ["Tech", "https://news.google.com/search?q=latest%20technology%20news&hl=en&gl=US&ceid=US%3Aen"],
] as const;

function Ring({ label, pct, color }: { label: string; pct: number; color: string }) {
  const safe = Math.max(0, Math.min(100, pct));
  return <div className="flex flex-col items-center gap-1.5"><div className="kp-hud-ring grid h-[4.25rem] w-[4.25rem] place-items-center rounded-full p-[3px]" style={{ background: `conic-gradient(${color} ${safe}%, #123148 ${safe}% 100%)` }}><div className="grid h-full w-full place-items-center rounded-full bg-[#06111b] text-center"><span className="text-sm font-semibold tabular-nums text-white">{safe}%</span></div></div><span className="text-[9px] font-semibold uppercase tracking-[.17em] text-cyan-100/65">{label}</span></div>;
}

function SystemCard({ api, go }: { api: Api; go: (page: string) => void }) {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    const update = () => { if (document.hidden) return; api("/system").then((r) => { if (alive) { setAvailable(!!r.available); setMetrics(r.available ? r.metrics : null); } }).catch(() => { if (alive) { setAvailable(false); setMetrics(null); } }); };
    update(); const timer = window.setInterval(update, 5000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);
  const ram = metrics ? Math.round(metrics.memory.used / metrics.memory.total * 100) : 0;
  const disk = metrics?.storage ? Math.round(metrics.storage.used / metrics.storage.total * 100) : 0;
  return <section className={`${panel} p-4`}>
    <div className="mb-4 flex items-center justify-between"><div className="flex items-center gap-2"><Cpu size={15} className="text-cyan-300"/><h2 className="text-xs font-bold uppercase tracking-[.19em] text-cyan-100">System telemetry</h2></div><span className={`flex items-center gap-1.5 text-[9px] uppercase tracking-widest ${available ? "text-emerald-300" : "text-amber-300"}`}><span className={`h-1.5 w-1.5 rounded-full ${available ? "bg-emerald-300" : "bg-amber-300"}`} />{available === null ? "SYNC" : available ? "LIVE" : "LINK OFF"}</span></div>
    {metrics ? <>
      <div className="flex items-center justify-around gap-2"><Ring label="CPU" pct={metrics.cpu.usage} color="#e5383b"/><Ring label="RAM" pct={ram} color="#ff8797"/><Ring label="Disk" pct={disk} color="#ff594f"/></div>
      <div className="mt-4 space-y-2 border-t border-cyan-100/10 pt-3 text-[11px]"><div className="flex justify-between"><span className="text-cyan-100/55">Processor</span><span className="text-white">{metrics.cpu.cores} cores</span></div><div className="flex justify-between"><span className="text-cyan-100/55">Memory</span><span className="text-white">{gb(metrics.memory.used)} / {gb(metrics.memory.total)}</span></div><div className="flex justify-between"><span className="text-cyan-100/55">Storage</span><span className="text-white">{metrics.storage ? `${gb(metrics.storage.used)} / ${gb(metrics.storage.total)}` : "Unavailable"}</span></div><div className="flex justify-between"><span className="text-cyan-100/55">Network</span><span className="text-white">{metrics.network.online ? "Connected" : "Offline"}</span></div></div>
    </> : <div className="grid min-h-40 place-items-center text-center"><div><Activity size={22} className="mx-auto text-cyan-300/60"/><p className="mt-2 text-xs text-white/80">{available === null ? "Reading local telemetry…" : "Local system agent unavailable"}</p><p className="mt-1 text-[10px] text-cyan-100/50">{available ? "" : "Workspace data remains available"}</p></div></div>}
    <button onClick={() => go("System")} className="mt-4 flex w-full items-center justify-between border-t border-cyan-100/10 pt-3 text-[10px] font-medium uppercase tracking-[.15em] text-cyan-200/80 hover:text-white"><span>{metrics?.hostname ?? "Open system monitor"}</span><ArrowUpRight size={13}/></button>
  </section>;
}

export default function Dashboard({ api, go, userId, username }: { api: Api; go: (page: string) => void; userId: string; username: string }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [headlines, setHeadlines] = useState<NewsItem[]>([]);
  const [newsUpdatedAt, setNewsUpdatedAt] = useState<string | null>(null);
  const [newsUnavailable, setNewsUnavailable] = useState(false);
  const [err, setErr] = useState("");
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    Promise.all([api("/tasks"), api("/projects"), api("/notes?q="), api("/focus")])
      .then(([t, p, n, f]) => setData({ tasks: t.tasks, projects: p.projects, notes: n.notes, sessions: f.sessions }))
      .catch((e) => setErr(e.message));
    const timer = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    let alive = true;
    const update = () => api("/news").then((result) => {
      if (alive) { setHeadlines(result.headlines ?? []); setNewsUpdatedAt(result.updatedAt ?? null); setNewsUnavailable(!!result.unavailable); }
    }).catch(() => { if (alive) setNewsUnavailable(true); });
    void update(); const timer = window.setInterval(update, 10 * 60_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);
  if (err) return <p role="alert" className="rounded-xl border border-kp/30 bg-kp/10 p-4 text-sm text-kp">{err}</p>;
  if (!data) return <div className={`${panel} animate-pulse p-6 text-sm text-cyan-100/70`}>Loading your command center…</div>;

  const open = data.tasks.filter((task) => task.status !== "COMPLETED");
  const today = new Date().toDateString();
  const doneToday = data.tasks.filter((task) => task.completedAt && new Date(task.completedAt).toDateString() === today).length;
  const weekAhead = Date.now() + 7 * 864e5;
  const upcoming = open.filter((task) => task.dueDate && new Date(task.dueDate).getTime() <= weekAhead).sort((a, b) => +new Date(a.dueDate!) - +new Date(b.dueDate!)).slice(0, 5);
  const activeProjects = data.projects.filter((project) => project.status === "ACTIVE");
  const activity = [
    ...data.tasks.map((t) => ({ at: t.createdAt, text: `Task added · ${t.title}`, kind: "TASK" })),
    ...data.tasks.filter((t) => t.completedAt).map((t) => ({ at: t.completedAt!, text: `Task cleared · ${t.title}`, kind: "WIN" })),
    ...data.notes.map((n) => ({ at: n.updatedAt, text: `Note updated · ${n.title || "Untitled"}`, kind: "NOTE" })),
    ...data.projects.map((p) => ({ at: p.createdAt, text: `Project started · ${p.name}`, kind: "PROJECT" })),
    ...data.sessions.map((s) => ({ at: s.endedAt, text: `Focus session · ${Math.round(s.seconds / 60)} min · ${s.label}`, kind: "FOCUS" })),
  ].sort((a, b) => +new Date(b.at) - +new Date(a.at)).slice(0, 5);
  const time = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  const todayLabel = now.toLocaleDateString(undefined, { weekday: "short", day: "2-digit", month: "short", year: "numeric" });

  return <div className="kp-hud space-y-4 rounded-2xl p-1 sm:p-2">
    <section className="mx-auto grid w-full max-w-7xl gap-4 xl:grid-cols-2">
      <div className="space-y-4">
        <SystemCard api={api} go={go}/>
        <section className={`${panel} overflow-hidden`}>
          <div className="flex items-center justify-between border-b border-cyan-100/10 px-4 py-3"><div className="flex items-center gap-2"><Radio size={15} className="text-cyan-300"/><h2 className="text-xs font-bold uppercase tracking-[.19em] text-cyan-100">News &amp; tech</h2></div><span className="text-[9px] uppercase tracking-[.16em] text-cyan-100/45">{headlines.length ? newsUpdatedAt ? `Updated ${new Date(newsUpdatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Live" : newsUnavailable ? "Offline" : "Syncing"}</span></div>
          {headlines.length ? <ul className="divide-y divide-cyan-100/10">{headlines.slice(0, 5).map((item, i) => <li key={`${item.url}-${i}`}><a href={item.url} target="_blank" rel="noreferrer" className="group block px-4 py-3 transition hover:bg-cyan-900/25"><div className="flex items-center justify-between gap-2"><span className="text-[9px] font-bold uppercase tracking-[.15em] text-cyan-300">{item.category}</span><span className="truncate text-[9px] text-cyan-100/45">{item.source}</span></div><span className="mt-1.5 block text-[11px] leading-snug text-white/85 group-hover:text-white">{item.title}</span></a></li>)}</ul> : <div className="px-4 py-4"><p className="text-[11px] text-cyan-50/60">{newsUnavailable ? "Live headlines are unavailable right now." : "Loading current headlines…"}</p><div className="mt-3 flex gap-2">{news.map(([label, href]) => <a key={label} href={href} target="_blank" rel="noreferrer" className="rounded-md border border-cyan-100/10 px-2.5 py-1.5 text-[10px] text-cyan-100/75 hover:border-cyan-300/40">{label}</a>)}</div></div>}
        </section>
      </div>

      <section className="kp-hud-core relative order-first col-span-full grid min-h-[500px] content-center overflow-hidden rounded-2xl border border-cyan-300/25 bg-[radial-gradient(ellipse_at_50%_45%,#3b111b_0%,#180a0e_48%,#090608_100%)] px-4 py-5 text-center shadow-[0_15px_55px_#000a,inset_0_0_70px_#ff244013] sm:min-h-[650px]">
        <div aria-hidden="true" className="kp-hud-grid pointer-events-none absolute inset-0 opacity-45"/><div aria-hidden="true" className="kp-hud-scan pointer-events-none absolute inset-0"/>
        <div className="relative z-10"><div className="mb-1 flex items-center justify-center gap-2 text-[10px] font-semibold uppercase tracking-[.28em] text-cyan-200"><span className="h-1 w-1 rounded-full bg-cyan-300 shadow-[0_0_9px_#ff4058]"/>Global network · simulated routes<span className="h-1 w-1 rounded-full bg-cyan-300 shadow-[0_0_9px_#ff4058]"/></div><div className="kp-holo-stage relative mx-auto grid h-72 w-72 place-items-center sm:h-[min(48vw,560px)] sm:w-[min(48vw,560px)]"><div aria-hidden="true" className="kp-holo-halo absolute inset-[5%] rounded-full"/><div aria-hidden="true" className="kp-holo-orbit kp-holo-orbit-a absolute inset-[3%] rounded-full border border-cyan-300/35"/><div aria-hidden="true" className="kp-holo-orbit kp-holo-orbit-b absolute inset-[12%] rounded-full border border-sky-300/25"/><HoloGlobe/><span aria-hidden="true" className="kp-holo-base absolute bottom-[2%] h-3 w-[70%] rounded-[50%] border border-cyan-300/75 bg-cyan-400/20 shadow-[0_0_30px_#ff334b88]"/></div><div className="kp-hud-pedestal mx-auto -mt-1 max-w-xs rounded-xl border border-cyan-300/40 bg-[#190b10]/95 px-5 py-3 shadow-[0_0_32px_#ff244035]"><p className="font-mono text-lg font-bold tracking-[.28em] text-cyan-200">K I N G P I N</p><p className="mt-1 text-[9px] uppercase tracking-[.18em] text-cyan-100/55">Personal operating system</p></div><p className="mt-4 text-sm text-cyan-50/70">Your next move, <span className="font-medium text-white">{username}</span>?</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2"><button onClick={() => go("Tasks")} className="kp-hud-chip"><ListChecks size={13}/>Tasks <span className="text-cyan-200">{open.length}</span></button><button onClick={() => go("Projects")} className="kp-hud-chip"><FolderKanban size={13}/>Projects <span className="text-cyan-200">{activeProjects.length}</span></button><button onClick={() => go("Focus")} className="kp-hud-chip"><Timer size={13}/>Focus</button></div>
        </div>
        <div className="absolute left-4 top-4 rounded-lg border border-cyan-200/15 bg-[#17090dbf] px-3 py-2 text-left"><p className="font-mono text-2xl font-light tabular-nums text-cyan-200 sm:text-3xl">{time}</p><p className="text-[9px] uppercase tracking-widest text-cyan-100/55">{todayLabel}</p></div>
        <div className="absolute right-4 top-4 hidden rounded-lg border border-cyan-200/15 bg-[#17090dbf] px-3 py-2 text-right sm:block"><p className="flex items-center justify-end gap-1.5 text-[9px] font-semibold uppercase tracking-[.18em] text-emerald-200"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300"/>Session secure</p><p className="mt-1 text-[9px] text-cyan-100/50">Personal command environment</p></div>
      </section>

      <div className="space-y-4">
        <section className={`${panel} overflow-hidden p-4`}>
          <div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2"><CalendarDays size={15} className="text-cyan-300"/><h2 className="text-xs font-bold uppercase tracking-[.19em] text-cyan-100">Today's agenda</h2></div><button onClick={() => go("Tasks")} aria-label="Open tasks" className="text-cyan-200/70 hover:text-white"><ArrowUpRight size={14}/></button></div>
          {upcoming.length ? <ul className="divide-y divide-cyan-100/10">{upcoming.map((task) => <li key={task.id} className="flex items-center gap-2.5 py-2.5"><span className="h-5 w-1 rounded-full bg-cyan-400 shadow-[0_0_8px_#00d9ff66]"/><span className="min-w-0 flex-1 truncate text-xs text-white/90">{task.title}</span><span className="whitespace-nowrap text-[10px] text-cyan-100/55">{shortDate(task.dueDate!)}</span></li>)}</ul> : <div className="py-5 text-center"><Check size={18} className="mx-auto text-emerald-300"/><p className="mt-2 text-xs text-white/80">No tasks due this week</p><button onClick={() => go("Tasks")} className="mt-2 text-[10px] text-cyan-200 hover:text-white">Add to the agenda <Plus size={11} className="ml-1 inline"/></button></div>}
          <div className="mt-3 flex items-center justify-between border-t border-cyan-100/10 pt-3 text-[10px]"><span className="text-cyan-100/50">Completed today</span><span className="font-semibold tabular-nums text-cyan-200">{doneToday}</span></div>
        </section>
        <section className="kp-agent-dock relative overflow-hidden rounded-xl border border-kp/30 bg-gradient-to-br from-[#190b10] via-[#08131d] to-[#071521] p-4 shadow-[0_14px_40px_#0008,inset_0_1px_0_#ffffff0b]">
          <div className="mb-3 flex items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-2"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-kp/45 bg-kp/10 text-kp shadow-[0_0_20px_#e5383b33]"><Bot size={16}/></span><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-kp">KINGPIN companion</p><p className="text-[10px] text-cyan-100/50">Here with you · voice &amp; chat</p></div></div><button onClick={() => go("Companion")} className="inline-flex shrink-0 items-center gap-1 rounded-md border border-kp/25 px-2 py-1.5 text-[9px] font-semibold uppercase tracking-wider text-cyan-100/65 transition hover:border-kp/60 hover:text-white">Full view <ArrowUpRight size={11}/></button></div>
          <Assistant api={api} userId={userId} compact />
        </section>
      </div>
    </section>

    <section className="kp-hud-dock rounded-xl border border-cyan-300/25 bg-[#06111beF] p-4 shadow-[0_14px_40px_#0008]">
      <div className="mb-3 flex items-center justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[.22em] text-cyan-200">Quick shortcuts</p><p className="mt-0.5 text-[10px] text-cyan-100/45">Jump back into your workspace</p></div><Zap size={15} className="text-cyan-300"/></div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Tasks", ListChecks, `${open.length} open`], ["Projects", FolderKanban, `${activeProjects.length} active`], ["Notes", FileText, `${data.notes.length} saved`], ["Focus", Timer, "Start a session"]].map(([label, Icon, detail]) => {const I = Icon as typeof ListChecks; return <button key={label as string} onClick={() => go(label as string)} className="kp-hud-shortcut flex items-center gap-3 rounded-lg border border-cyan-100/15 bg-[#04101a] px-3 py-3 text-left hover:border-cyan-300/45"><span className="grid h-9 w-9 place-items-center rounded-lg bg-cyan-400/10 text-cyan-300"><I size={18}/></span><span><span className="block text-xs font-semibold text-white">{label as string}</span><span className="mt-0.5 block text-[10px] text-cyan-100/50">{detail as string}</span></span><ArrowUpRight size={12} className="ml-auto text-cyan-200/60"/></button>;})}</div>
    </section>

    <section className="grid gap-4 lg:grid-cols-[1.15fr_.85fr]">
      <section className={`${panel} overflow-hidden`}><div className="flex items-center justify-between border-b border-cyan-100/10 px-4 py-3"><div className="flex items-center gap-2"><Clock3 size={14} className="text-cyan-300"/><h2 className="text-xs font-bold uppercase tracking-[.16em] text-cyan-100">Recent activity</h2></div><span className="text-[9px] uppercase tracking-widest text-cyan-100/45">Workspace feed</span></div>{activity.length ? <ul className="divide-y divide-cyan-100/10">{activity.map((item, index) => <li key={`${item.at}-${index}`} className="flex items-center gap-3 px-4 py-2.5"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-cyan-200/15 bg-cyan-300/5 text-cyan-200">{item.kind === "WIN" ? <Check size={13}/> : item.kind === "FOCUS" ? <Timer size={13}/> : item.kind === "NOTE" ? <FileText size={13}/> : <ArrowDownRight size={13}/>}</span><span className="min-w-0 flex-1 truncate text-[11px] text-white/80">{item.text}</span><span className="shrink-0 text-[9px] text-cyan-100/45">{new Date(item.at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span></li>)}</ul> : <p className="px-4 py-5 text-xs text-cyan-100/55">Your workspace updates will appear here.</p>}</section>
      <section className={`${panel} overflow-hidden`}><div className="flex items-center justify-between border-b border-cyan-100/10 px-4 py-3"><div className="flex items-center gap-2"><FolderKanban size={14} className="text-cyan-300"/><h2 className="text-xs font-bold uppercase tracking-[.16em] text-cyan-100">Project signal</h2></div><button onClick={() => go("Projects")} className="text-[10px] text-cyan-200 hover:text-white">All projects <ArrowUpRight size={12} className="inline"/></button></div>{activeProjects.length ? <ul className="divide-y divide-cyan-100/10">{activeProjects.slice(0, 4).map((project) => {const pct = project.total ? Math.round(project.done / project.total * 100) : 0; return <li key={project.id} className="px-4 py-3"><div className="mb-2 flex items-center justify-between gap-3"><span className="truncate text-xs font-medium text-white">{project.name}</span><span className="text-[10px] tabular-nums text-cyan-100/55">{project.done}/{project.total}</span></div><div className="h-1 overflow-hidden rounded bg-cyan-100/10"><div className="h-full rounded bg-gradient-to-r from-cyan-500 to-sky-300 shadow-[0_0_9px_#00ccff77]" style={{ width: `${pct}%` }}/></div></li>;})}</ul> : <div className="px-4 py-5 text-xs text-cyan-100/55">No active projects yet. <button onClick={() => go("Projects")} className="text-cyan-200 hover:text-white">Start one <ArrowUpRight size={11} className="inline"/></button></div>}</section>
    </section>
    {data.notes.length > 0 && <section className={`${panel} overflow-hidden`}><div className="flex items-center justify-between border-b border-cyan-100/10 px-4 py-3"><div className="flex items-center gap-2"><FileText size={14} className="text-cyan-300"/><h2 className="text-xs font-bold uppercase tracking-[.16em] text-cyan-100">Recent notes</h2></div><button onClick={() => go("Notes")} className="text-[10px] text-cyan-200 hover:text-white">Open vault <ArrowUpRight size={12} className="inline"/></button></div><div className="grid gap-px bg-cyan-100/10 sm:grid-cols-2 lg:grid-cols-3">{data.notes.slice(0,3).map((note) => <button key={note.id} onClick={() => go("Notes")} className="bg-[#07111b] p-3 text-left hover:bg-cyan-950/50"><span className="text-[9px] font-semibold uppercase tracking-[.16em] text-cyan-300">{note.category}</span><span className="mt-1 block truncate text-xs font-medium text-white">{note.title || "Untitled"}</span><span className="mt-1 block text-[9px] text-cyan-100/45">Updated {shortDate(note.updatedAt)}</span></button>)}</div></section>}
    <footer className="flex flex-wrap items-center justify-center gap-2 border-t border-cyan-100/10 py-3 text-[9px] font-medium uppercase tracking-[.18em] text-cyan-100/55"><Activity size={12} className="text-cyan-300"/>Connected <span>·</span> Private <span>·</span> {open.length} tasks in play <span className="mx-1 text-cyan-300/50">/</span> {now.getFullYear()} KINGPIN OS</footer>
  </div>;
}
