import { useEffect, useState } from "react";

type Api = (path: string, body?: unknown, method?: string) => Promise<any>;
const DAYS = 14;
const card = "rounded-xl border border-line bg-panel p-4";

function Bars({ title, values, days, unit }: { title: string; values: number[]; days: Date[]; unit: string }) {
  const max = Math.max(1, ...values);
  return (
    <section className={card}>
      <h2 className="mb-3 font-medium">{title}</h2>
      <div className="flex h-28 items-end gap-1" role="img" aria-label={`${title}: ${values.join(", ")}`}>
        {values.map((v, i) => (
          <div key={i} className="flex h-full flex-1 flex-col justify-end" title={`${days[i].toLocaleDateString()}: ${v} ${unit}`}>
            <div className="rounded-sm bg-kp" style={{ height: `${(v / max) * 100}%`, minHeight: v ? 3 : 0 }} />
          </div>
        ))}
      </div>
      <p className="mt-2 flex justify-between text-xs text-muted">
        <span>{days[0].toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span><span>Today</span>
      </p>
    </section>
  );
}

export default function Analytics({ api }: { api: Api }) {
  const [data, setData] = useState<{ tasks: any[]; sessions: any[] } | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    Promise.all([api("/tasks"), api("/focus")]).then(([t, f]) => setData({ tasks: t.tasks, sessions: f.sessions })).catch((e) => setErr(e.message));
  }, []);
  if (err) return <p role="alert" className="text-sm text-kp">{err}</p>;
  if (!data) return <p className="text-sm text-muted">Loading analytics.</p>;

  const days = Array.from({ length: DAYS }, (_, i) => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (DAYS - 1 - i)); return d;
  });
  const same = (a: string, d: Date) => new Date(a).toDateString() === d.toDateString();
  const created = days.map((d) => data.tasks.filter((t) => same(t.createdAt, d)).length);
  const completed = days.map((d) => data.tasks.filter((t) => t.completedAt && same(t.completedAt, d)).length);
  const focusMin = days.map((d) => Math.round(data.sessions.filter((s) => same(s.endedAt, d)).reduce((a, s) => a + s.seconds, 0) / 60));
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const done = data.tasks.filter((t) => t.status === "COMPLETED").length;
  const stats: [string, string][] = [
    ["Tasks created (14 days)", String(sum(created))],
    ["Tasks completed (14 days)", String(sum(completed))],
    ["Focus time (14 days)", `${(sum(focusMin) / 60).toFixed(1)} h`],
    ["Completed, all time", data.tasks.length ? `${done} of ${data.tasks.length}` : "0"],
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map(([l, v]) => <div key={l} className={card}><p className="text-2xl font-semibold">{v}</p><p className="text-xs text-muted">{l}</p></div>)}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Bars title="Tasks completed per day" values={completed} days={days} unit="tasks" />
        <Bars title="Focus minutes per day" values={focusMin} days={days} unit="min" />
        <Bars title="Tasks created per day" values={created} days={days} unit="tasks" />
      </div>
      <p className="text-xs text-muted">All figures are counted from your own task and focus records. Nothing here is estimated.</p>
    </div>
  );
}
