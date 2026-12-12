import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";

type Task = { id: string; title: string; status: string; priority: string; dueDate: string | null };
type Api = (path: string, body?: unknown, method?: string) => Promise<any>;

const STATUSES = ["BACKLOG", "TODO", "IN_PROGRESS", "BLOCKED", "COMPLETED"];
const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
const label = (s: string) => s.replace("_", " ").toLowerCase();
const tone: Record<string, string> = { LOW: "text-muted", MEDIUM: "text-sky-400", HIGH: "text-amber-400", CRITICAL: "text-kp" };
const field = "rounded-md bg-ink border border-line px-3 py-2 text-sm";

export default function Tasks({ api }: { api: Api }) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState("open");
  const [q, setQ] = useState("");

  const load = () => api("/tasks").then((d) => setTasks(d.tasks)).catch((e) => setErr(e.message));
  useEffect(() => { load(); api("/projects").then((d) => setProjects(d.projects)).catch(() => {}); }, []);

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = new FormData(form);
    const f = { title: String(values.get("title") ?? ""), priority: String(values.get("priority") ?? "MEDIUM"), dueDate: String(values.get("dueDate") ?? ""), projectId: String(values.get("projectId") ?? "") };
    try {
      await api("/tasks", { title: f.title, priority: f.priority, projectId: f.projectId || null, dueDate: f.dueDate ? new Date(f.dueDate).toISOString() : null });
      form.reset(); setErr(""); load();
    } catch (x) { setErr((x as Error).message); }
  }
  const update = (id: string, patch: object) => api(`/tasks/${id}`, patch, "PATCH").then(load).catch((e) => setErr(e.message));
  const remove = (id: string) => api(`/tasks/${id}`, undefined, "DELETE").then(load).catch((e) => setErr(e.message));

  const visible = useMemo(() => {
    const today = new Date().toDateString();
    return (tasks ?? []).filter((t) => {
      const done = t.status === "COMPLETED";
      if (filter === "open" && done) return false;
      if (filter === "completed" && !done) return false;
      if (filter === "today" && (done || !t.dueDate || new Date(t.dueDate).toDateString() !== today)) return false;
      return t.title.toLowerCase().includes(q.toLowerCase());
    });
  }, [tasks, filter, q]);

  return (
    <div className="space-y-4">
      <form onSubmit={add} className="flex flex-wrap gap-2">
        <input name="title" required maxLength={200} placeholder="New task" aria-label="Task title" className={`${field} flex-1 min-w-48`} />
        <select name="priority" defaultValue="MEDIUM" aria-label="Priority" className={field}>
          {PRIORITIES.map((p) => <option key={p} value={p}>{label(p)}</option>)}
        </select>
        <select name="projectId" defaultValue="" aria-label="Project" className={field}>
          <option value="">No project</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <input name="dueDate" type="date" aria-label="Due date" className={field} />
        <button className="rounded-md bg-kp px-4 py-2 text-sm font-medium">Add task</button>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        {["open", "today", "completed", "all"].map((f) => (
          <button key={f} onClick={() => setFilter(f)}
            className={`rounded-md px-3 py-1 text-sm ${filter === f ? "bg-panel text-white" : "text-muted"}`}>{f}</button>
        ))}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks" aria-label="Search tasks" className={`${field} ml-auto w-40`} />
      </div>

      {err && <p role="alert" className="text-sm text-kp">{err}</p>}
      {tasks === null && !err && <p className="text-sm text-muted">Loading tasks.</p>}
      {tasks && visible.length === 0 && <p className="text-sm text-muted">No tasks here. Add one above.</p>}

      <ul className="space-y-2">
        {visible.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-panel p-3">
            <input type="checkbox" checked={t.status === "COMPLETED"} aria-label={`Complete ${t.title}`}
              onChange={(e) => update(t.id, { status: e.target.checked ? "COMPLETED" : "TODO" })} />
            <span className={`flex-1 ${t.status === "COMPLETED" ? "line-through text-muted" : ""}`}>{t.title}</span>
            <span className={`text-xs ${tone[t.priority]}`}>{label(t.priority)}</span>
            {t.dueDate && <span className="text-xs text-muted">{new Date(t.dueDate).toLocaleDateString()}</span>}
            <select value={t.status} onChange={(e) => update(t.id, { status: e.target.value })} aria-label="Status" className={`${field} py-1`}>
              {STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
            </select>
            <button onClick={() => remove(t.id)} aria-label={`Delete ${t.title}`} className="text-muted hover:text-kp"><Trash2 size={16} /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

