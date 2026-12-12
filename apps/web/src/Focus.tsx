import { useEffect, useRef, useState } from "react";
import { Play, Pause, RotateCcw, Maximize, Save } from "lucide-react";

type Api = (path: string, body?: unknown, method?: string) => Promise<any>;
type Session = { id: string; label: string; seconds: number; endedAt: string };
const PRESETS = [
  { name: "Focus 25", min: 25, focus: true },
  { name: "Short break 5", min: 5, focus: false },
  { name: "Long break 15", min: 15, focus: false },
];
const field = "rounded-md bg-ink border border-line px-3 py-2 text-sm";
const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

export default function Focus({ api, notify }: { api: Api; notify: (m: string) => void }) {
  const [minutes, setMinutes] = useState(25);
  const [isFocus, setIsFocus] = useState(true);
  const [left, setLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [label, setLabel] = useState("");
  const [history, setHistory] = useState<Session[]>([]);
  const [err, setErr] = useState("");
  const endAt = useRef(0);
  const startedAt = useRef<Date | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const total = minutes * 60;

  const loadHistory = () => api("/focus").then((d) => setHistory(d.sessions)).catch((e) => setErr(e.message));
  useEffect(() => { loadHistory(); }, []);
  useEffect(() => { if (!running) setLeft(total); }, [total]);
  useEffect(() => {
    document.title = running ? `${fmt(left)} · KINGPIN OS` : "KINGPIN OS";
    return () => { document.title = "KINGPIN OS"; };
  }, [running, left]);

  async function save(seconds: number) {
    if (!startedAt.current) return;
    try {
      await api("/focus", { label: label.trim() || "Focus", seconds, startedAt: startedAt.current.toISOString() });
      loadHistory();
    } catch (x) { setErr((x as Error).message); }
  }

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      const rem = Math.max(0, Math.round((endAt.current - Date.now()) / 1000));
      setLeft(rem);
      if (rem === 0) {
        setRunning(false); setLeft(total);
        if (isFocus) save(total);
        startedAt.current = null;
        notify(isFocus ? "Focus session complete. Take a break." : "Break over. Ready to focus?");
      }
    }, 250);
    return () => clearInterval(t);
  }, [running, total, isFocus, label]);

  const start = () => { endAt.current = Date.now() + left * 1000; startedAt.current ??= new Date(); setRunning(true); };
  const pause = () => { setLeft(Math.max(0, Math.round((endAt.current - Date.now()) / 1000))); setRunning(false); };
  const reset = () => { setRunning(false); setLeft(total); startedAt.current = null; };
  function stopAndSave() {
    const rem = running ? Math.max(0, Math.round((endAt.current - Date.now()) / 1000)) : left;
    const elapsed = Math.min(total, Math.max(0, total - rem));
    if (isFocus && elapsed >= 60) { save(elapsed); notify(`Saved ${Math.round(elapsed / 60)} min of focus`); }
    reset();
  }
  function pick(min: number, focus: boolean) { if (running) return; setMinutes(min); setIsFocus(focus); startedAt.current = null; }

  return (
    <div ref={wrap} className="space-y-4 bg-ink">
      <div className="rounded-xl border border-line bg-panel p-6 text-center space-y-4">
        <div className="flex flex-wrap justify-center gap-2">
          {PRESETS.map((p) => (
            <button key={p.name} onClick={() => pick(p.min, p.focus)} disabled={running}
              className={`rounded-md px-3 py-1 text-sm ${minutes === p.min && isFocus === p.focus ? "bg-ink text-white" : "text-muted"}`}>{p.name}</button>
          ))}
          <input type="number" min={1} max={480} value={minutes} disabled={running} aria-label="Custom minutes"
            onChange={(e) => { setMinutes(Math.min(480, Math.max(1, Number(e.target.value) || 1))); setIsFocus(true); }}
            className={`${field} w-20 py-1`} />
        </div>
        <p className="text-6xl font-semibold tabular-nums" aria-live="off">{fmt(left)}</p>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="What are you working on?" aria-label="Current focus"
          className={`${field} w-full max-w-sm text-center`} />
        <div className="flex justify-center gap-3">
          {running
            ? <button onClick={pause} className="flex items-center gap-2 rounded-md bg-kp px-4 py-2 text-sm font-medium"><Pause size={16} />Pause</button>
            : <button onClick={start} className="flex items-center gap-2 rounded-md bg-kp px-4 py-2 text-sm font-medium"><Play size={16} />{left < total ? "Resume" : "Start"}</button>}
          <button onClick={reset} aria-label="Reset" className="rounded-md border border-line px-3 text-muted hover:text-white"><RotateCcw size={16} /></button>
          <button onClick={stopAndSave} aria-label="Stop and save" className="rounded-md border border-line px-3 text-muted hover:text-white"><Save size={16} /></button>
          <button onClick={() => wrap.current?.requestFullscreen?.()} aria-label="Full screen" className="rounded-md border border-line px-3 text-muted hover:text-white"><Maximize size={16} /></button>
        </div>
      </div>
      {err && <p role="alert" className="text-sm text-kp">{err}</p>}
      <section className="rounded-xl border border-line bg-panel p-4">
        <h2 className="mb-2 font-medium">Recent sessions</h2>
        {history.length === 0 && <p className="text-sm text-muted">No sessions yet. Finish a focus run and it shows up here.</p>}
        <ul className="space-y-1 text-sm">
          {history.slice(0, 8).map((s) => (
            <li key={s.id} className="flex justify-between gap-2"><span className="truncate">{s.label}</span>
              <span className="text-muted">{Math.round(s.seconds / 60)} min · {new Date(s.endedAt).toLocaleDateString()}</span></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
