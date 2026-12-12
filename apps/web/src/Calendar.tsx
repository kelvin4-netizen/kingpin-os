import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

type Api = (path: string, body?: unknown, method?: string) => Promise<any>;
type Item = { date: Date; kind: "task" | "deadline" | "focus"; title: string };
const DOT = { task: "bg-sky-400", deadline: "bg-kp", focus: "bg-emerald-400" };
const NAME = { task: "Task due", deadline: "Deadline", focus: "Focus" };

export default function Calendar({ api }: { api: Api }) {
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d; });
  const [sel, setSel] = useState(new Date());
  const [items, setItems] = useState<Item[] | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    Promise.all([api("/tasks"), api("/projects"), api("/focus")]).then(([t, p, f]) => {
      const out: Item[] = [];
      t.tasks.forEach((x: any) => x.dueDate && x.status !== "COMPLETED" && out.push({ date: new Date(x.dueDate), kind: "task", title: x.title }));
      p.projects.forEach((x: any) => x.deadline && out.push({ date: new Date(x.deadline), kind: "deadline", title: x.name }));
      f.sessions.forEach((x: any) => out.push({ date: new Date(x.endedAt), kind: "focus", title: `${x.label} (${Math.round(x.seconds / 60)} min)` }));
      setItems(out);
    }).catch((e) => setErr(e.message));
  }, []);

  const on = (d: Date) => (items ?? []).filter((i) => i.date.toDateString() === d.toDateString());
  const y = month.getFullYear(), m = month.getMonth();
  const offset = month.getDay(), dim = new Date(y, m + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((offset + dim) / 7) * 7 }, (_, i) => {
    const n = i - offset + 1; return n < 1 || n > dim ? null : new Date(y, m, n);
  });
  const shift = (n: number) => setMonth(new Date(y, m + n, 1));

  if (err) return <p role="alert" className="text-sm text-kp">{err}</p>;
  if (!items) return <p className="text-sm text-muted">Loading calendar.</p>;
  const today = new Date().toDateString();
  const day = on(sel);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button onClick={() => shift(-1)} aria-label="Previous month" className="rounded-md border border-line p-2"><ChevronLeft size={16} /></button>
        <h2 className="flex-1 text-center font-medium">{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2>
        <button onClick={() => shift(1)} aria-label="Next month" className="rounded-md border border-line p-2"><ChevronRight size={16} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i}>{d}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((d, i) => d ? (
          <button key={i} onClick={() => setSel(d)} aria-label={d.toDateString()}
            className={`flex h-14 flex-col items-center rounded-md border p-1 text-sm ${d.toDateString() === sel.toDateString() ? "border-kp bg-panel" : "border-line"} ${d.toDateString() === today ? "font-semibold text-kp" : ""}`}>
            {d.getDate()}
            <span className="mt-1 flex gap-0.5">
              {(["task", "deadline", "focus"] as const).filter((k) => on(d).some((x) => x.kind === k)).map((k) => <i key={k} className={`h-1.5 w-1.5 rounded-full ${DOT[k]}`} />)}
            </span>
          </button>
        ) : <span key={i} />)}
      </div>
      <section className="rounded-xl border border-line bg-panel p-4">
        <h3 className="mb-2 font-medium">{sel.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</h3>
        {day.length === 0 && <p className="text-sm text-muted">Nothing scheduled.</p>}
        <ul className="space-y-1 text-sm">
          {day.map((x, i) => (
            <li key={i} className="flex items-center gap-2"><i className={`h-2 w-2 rounded-full ${DOT[x.kind]}`} />
              <span className="flex-1 truncate">{x.title}</span><span className="text-xs text-muted">{NAME[x.kind]}</span></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
