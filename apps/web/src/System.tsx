import { useEffect, useMemo, useState } from "react";
import { Activity, ArrowUpRight, Cpu, HardDrive } from "lucide-react";

type Api = (path: string, body?: unknown, method?: string) => Promise<any>;
const gb = (n: number) => `${(n / 1073741824).toFixed(1)} GB`;
const uptime = (s: number) => {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};
const card = "rounded-xl border border-line bg-panel p-4";
function CoreHeartbeat({ usage }: { usage: number }) {
  const cpu = Math.max(0, Math.min(100, Math.round(usage)));
  const bpm = 58 + Math.round(cpu * 0.72);
  const cycle = `${60 / bpm}s`;
  const [elapsed, setElapsed] = useState(0);
  const [motionEnabled, setMotionEnabled] = useState(true);

  useEffect(() => {
    const root = document.documentElement;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setMotionEnabled(root.dataset.motion !== "off" && !reduceMotion.matches);
    const observer = new MutationObserver(update);
    update();
    observer.observe(root, { attributes: true, attributeFilter: ["data-motion"] });
    reduceMotion.addEventListener("change", update);
    return () => { observer.disconnect(); reduceMotion.removeEventListener("change", update); };
  }, []);

  useEffect(() => {
    if (!motionEnabled) return;
    let frame = 0;
    let last = 0;
    const start = performance.now();
    const tick = (now: number) => {
      if (now - last >= 40) { setElapsed((now - start) / 1000); last = now; }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [motionEnabled]);

  const trace = useMemo(() => {
    const width = 240;
    const samples = 280;
    const beatsAcross = 2.8;
    const phase = (elapsed * bpm / 60) % 1;
    const strength = 0.72 + cpu / 100 * 0.55;
    const gaussian = (x: number, center: number, spread: number) => Math.exp(-0.5 * ((x - center) / spread) ** 2);
    const points = Array.from({ length: samples + 1 }, (_, i) => {
      const x = width * i / samples;
      const beat = (x / width * beatsAcross + phase) % 1;
      const qrs = 2.4 * gaussian(beat, 0.18, 0.032) - 3.2 * gaussian(beat, 0.29, 0.012)
        + 15 * gaussian(beat, 0.32, 0.014) - 4.8 * gaussian(beat, 0.355, 0.018)
        + 4.2 * gaussian(beat, 0.59, 0.075);
      const texture = (Math.sin(x * 0.15 + elapsed * 2.8) * 0.24 + Math.sin(x * 0.31 - elapsed * 1.7) * 0.12) * (0.25 + cpu / 100);
      const y = Math.max(4, Math.min(44, 24 - qrs * strength - texture));
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return { path: `M${points.join(" L")}`, sweep: (elapsed * 32) % width };
  }, [elapsed, bpm, cpu]);

  return (
    <section className="kp-core-heartbeat relative overflow-hidden rounded-xl border border-kp/20 bg-gradient-to-r from-[#1c1114] via-panel to-[#111114] px-4 py-3" aria-label={`CPU-linked core pulse, visually estimated at ${bpm} beats per minute from ${cpu} percent CPU usage`}>
      <div className="kp-heartbeat-aura pointer-events-none absolute -right-10 -top-16 h-36 w-36 rounded-full bg-kp/15 blur-3xl" aria-hidden="true" />
      <div className="relative flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-3"><span className="kp-heartbeat-icon grid h-10 w-10 place-items-center rounded-xl border border-kp/25 bg-kp/10 text-kp" style={{ animationDuration: cycle }}><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true"><path d="M3 12h4l2.2-6 4.1 12 2.2-6H21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></span><div><p className="text-[9px] font-semibold uppercase tracking-[.22em] text-muted">Core pulse / CPU sync</p><p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-white"><span>{bpm}</span><span className="ml-1 text-[10px] font-medium uppercase text-kp">bpm</span></p></div></div>
        <svg viewBox="0 0 240 48" preserveAspectRatio="none" className="kp-heartbeat-wave h-10 min-w-32 flex-1 text-kp" role="img" aria-label="Continuously scrolling CPU-linked ECG-style waveform"><path d={trace.path} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" opacity=".18" /><path d={trace.path} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /><line className="kp-heartbeat-sweep" x1={trace.sweep} x2={trace.sweep} y1="3" y2="45" stroke="currentColor" strokeWidth="1" /></svg>
        <div className="flex min-w-24 items-center gap-2"><div className="flex h-8 items-end gap-0.5" aria-hidden="true">{[18, 28, 40, 55, 70, 86, 100].map((step) => <i key={step} className={`kp-cpu-bar ${cpu >= step ? "is-lit" : ""}`} />)}</div><span className="font-mono text-xs tabular-nums text-white">{cpu}%</span><span className="text-[9px] uppercase tracking-wider text-muted">CPU</span></div>
      </div>
      <p className="relative mt-1 flex items-center gap-2 text-[8px] uppercase tracking-[.18em] text-white/35"><i className="kp-live-dot h-1 w-1 rounded-full bg-emerald-400" />CPU-SYNCHRONIZED TELEMETRY <span className="ml-auto font-mono tracking-wider text-white/25">LIVE SIGNAL</span></p>
    </section>
  );
}
export function SystemPulse({ api, go }: { api: Api; go: (page: string) => void }) {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    let alive = true;
    const tick = () => {
      if (document.hidden) return;
      api("/system").then((d) => { if (alive) setData(d); }).catch(() => { if (alive) setData({ available: false, reason: "unreachable" }); });
    };
    tick(); const timer = window.setInterval(tick, 3000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);

  const shell = "relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#19191d] via-[#141417] to-[#101012] p-4 shadow-lg md:p-5";
  if (!data) return <section aria-label="System status" className={`${shell} kp-enter`}><div className="h-5 w-36 rounded bg-white/5 kp-skeleton" /><div className="mt-4 h-20 rounded-xl bg-white/[0.03] kp-skeleton" /></section>;
  if (!data.available) return <section aria-label="System status" className={`${shell} kp-enter`}>
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-muted">Operations pulse</p><h3 className="mt-1 font-semibold text-white">System link is quiet</h3><p className="mt-1 text-xs text-muted">Your workspace is running. Local machine stats will return when the agent is online.</p></div><button onClick={() => go("System")} className="rounded-lg border border-line px-3 py-2 text-xs text-white/75 transition hover:border-kp/50 hover:text-white">System details <ArrowUpRight size={13} className="ml-1 inline" /></button></div>
  </section>;

  const m = data.metrics;
  const values = [
    { label: "CPU", pct: m.cpu.usage, detail: `${m.cpu.cores} cores`, icon: Cpu },
    { label: "Memory", pct: Math.round((m.memory.used / m.memory.total) * 100), detail: `${gb(m.memory.used)} of ${gb(m.memory.total)}`, icon: Activity },
    { label: "Storage", pct: m.storage ? Math.round((m.storage.used / m.storage.total) * 100) : null, detail: m.storage ? `${gb(m.storage.used)} of ${gb(m.storage.total)}` : "Unavailable", icon: HardDrive },
  ];
  return <section aria-label="System status" className={`${shell} kp-enter`}>
    <div aria-hidden="true" className="kp-dashboard-glow pointer-events-none absolute -right-16 -top-24 h-56 w-56 rounded-full bg-kp/10 blur-3xl" />
    <div className="relative flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl border border-emerald-400/20 bg-emerald-400/10 text-emerald-300"><Activity size={17} /></span><div><div className="flex items-center gap-2"><p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-muted">Operations pulse</p><span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/5 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-300"><i className="kp-live-dot h-1.5 w-1.5 rounded-full bg-emerald-400" />{data.offlineSnapshot ? "Cached" : "Live"}</span></div><h3 className="mt-0.5 font-semibold text-white">Machine systems</h3></div></div>
      <div className="flex items-center gap-3"><span className="hidden text-xs text-muted sm:inline">{m.hostname} · {m.network.online ? "Network online" : "Network offline"}</span><button onClick={() => go("System")} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-2 text-xs text-white/75 transition hover:border-kp/50 hover:text-white">System details <ArrowUpRight size={13} /></button></div>
    </div>
    <div className="relative mt-4"><CoreHeartbeat usage={m.cpu.usage} /></div>
    <div className="relative mt-4 grid gap-2 sm:grid-cols-3">
      {values.map(({ label, pct, detail, icon: Icon }, i) => <article key={label} className="kp-metric-card rounded-xl border border-white/[0.06] bg-black/20 p-3" style={{ animationDelay: `${i * 90}ms` }}>
        <div className="flex items-center justify-between"><span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">{label}</span><Icon size={14} className="text-kp" /></div>
        {pct === null ? <p className="mt-3 text-sm text-muted">Not available</p> : <><div className="mt-2 flex items-baseline justify-between gap-2"><span className="text-2xl font-semibold tabular-nums text-white">{pct}<span className="ml-0.5 text-xs text-muted">%</span></span><span className="truncate text-[10px] text-muted">{detail}</span></div><div className="mt-2 h-1 overflow-hidden rounded-full bg-white/5"><div className="kp-meter-fill h-full rounded-full bg-gradient-to-r from-kp via-[#ff765e] to-amber-300" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div></>}
      </article>)}
    </div>
    <div className="relative mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted"><span>{m.os}</span><span>Up {uptime(m.uptime)}</span><span>{m.battery ? `Battery ${m.battery.percent}%${m.battery.charging ? " · charging" : ""}` : "No battery detected"}</span></div>
  </section>;
}

function Meter({ label, pct, detail }: { label: string; pct: number; detail: string }) {
  return <div className={card}>
    <div className="flex justify-between text-sm"><span>{label}</span><span className="font-medium">{pct}%</span></div>
    <div className="mt-2 h-1.5 rounded bg-ink" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded bg-kp" style={{ width: `${Math.min(100, pct)}%` }} />
    </div>
    <p className="mt-2 text-xs text-muted">{detail}</p>
  </div>;
}

export default function System({ api }: { api: Api }) {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let alive = true;
    const tick = () => { if (document.hidden) return; api("/system").then((d) => { if (alive) { setData(d); setErr(""); } }).catch((e) => alive && setErr(e.message)); };
    tick(); const t = setInterval(tick, 3000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  if (err) return <p role="alert" className="text-sm text-kp">{err}</p>;
  if (!data) return <p className="text-sm text-muted">Checking local agent.</p>;
  if (!data.available) return <section className={card}>
    <h2 className="font-medium">System monitor</h2><p className="mt-1 text-sm text-muted">Local system monitoring unavailable.</p>
    <p className="mt-1 text-sm text-muted">{data.reason === "not-configured" ? "Add AGENT_TOKEN to your .env file, then restart the server." : "Start the KINGPIN OS system service to enable hardware monitoring:"}</p>
    {data.reason !== "not-configured" && <code className="mt-2 block rounded bg-ink p-2 text-xs">npm run dev -w apps/local-agent</code>}
  </section>;
  const m = data.metrics;
  const memPct = Math.round((m.memory.used / m.memory.total) * 100);
  const diskPct = m.storage ? Math.round((m.storage.used / m.storage.total) * 100) : 0;
  return <div className="space-y-4">
    <CoreHeartbeat usage={m.cpu.usage} />
    <div className="grid gap-3 md:grid-cols-3">
      <Meter label="CPU" pct={m.cpu.usage} detail={`${m.cpu.cores} cores · ${m.cpu.model}`} />
      <Meter label="Memory" pct={memPct} detail={`${gb(m.memory.used)} of ${gb(m.memory.total)}`} />
      {m.storage ? <Meter label="Storage" pct={diskPct} detail={`${gb(m.storage.used)} of ${gb(m.storage.total)}`} /> : <div className={card}><p className="text-sm">Storage</p><p className="mt-1 text-xs text-muted">Not available on this system.</p></div>}
    </div>
    <div className="grid gap-3 md:grid-cols-2">
      <section className={card}><h2 className="mb-2 font-medium">Network</h2><p className="text-sm">{m.network.online ? "Online" : "Offline"}</p><ul className="mt-1 space-y-0.5 text-xs text-muted">{m.network.interfaces.map((i: any) => <li key={i.name + i.address}>{i.name}: {i.address}</li>)}</ul></section>
      <section className={card}><h2 className="mb-2 font-medium">Machine</h2><ul className="space-y-0.5 text-sm"><li>{m.hostname}</li><li>{m.os}</li><li>Up {uptime(m.uptime)}</li><li>{m.battery ? `Battery ${m.battery.percent}%${m.battery.charging ? " (charging)" : ""}` : "No battery detected"}</li></ul></section>
    </div>
  </div>;
}

