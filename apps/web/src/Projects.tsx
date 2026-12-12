import { useEffect, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";

type Project = { id: string; name: string; status: string; techStack: string[]; repoUrl: string | null; deadline: string | null; total: number; done: number };
type Api = (path: string, body?: unknown, method?: string) => Promise<any>;
const STATUSES = ["PLANNING", "ACTIVE", "PAUSED", "COMPLETED", "ARCHIVED"];
const field = "rounded-md bg-ink border border-line px-3 py-2 text-sm";

export default function Projects({ api }: { api: Api }) {
  const [items, setItems] = useState<Project[] | null>(null);
  const [err, setErr] = useState("");
  const load = () => api("/projects").then((d) => setItems(d.projects)).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = new FormData(form);
    const f = {
      name: String(values.get("name") ?? ""),
      status: String(values.get("status") ?? "ACTIVE"),
      repoUrl: String(values.get("repoUrl") ?? ""),
      techStack: String(values.get("techStack") ?? ""),
      deadline: String(values.get("deadline") ?? ""),
    };
    try {
      await api("/projects", {
        name: f.name, status: f.status, repoUrl: f.repoUrl || null,
        techStack: f.techStack.split(",").map((s) => s.trim()).filter(Boolean),
        deadline: f.deadline ? new Date(f.deadline).toISOString() : null,
      });
      form.reset(); setErr(""); load();
    } catch (x) { setErr((x as Error).message); }
  }
  const setStatus = (id: string, status: string) => api(`/projects/${id}`, { status }, "PATCH").then(load).catch((e) => setErr(e.message));
  const remove = (id: string) => api(`/projects/${id}`, undefined, "DELETE").then(load).catch((e) => setErr(e.message));

  return (
    <div className="space-y-4">
      <form onSubmit={add} className="flex flex-wrap gap-2">
        <input name="name" required maxLength={100} placeholder="Project name" aria-label="Project name" className={`${field} flex-1 min-w-48`} />
        <select name="status" defaultValue="ACTIVE" aria-label="Status" className={field}>
          {STATUSES.map((s) => <option key={s} value={s}>{s.toLowerCase()}</option>)}
        </select>
        <input name="techStack" placeholder="Stack (React, Node)" aria-label="Tech stack" className={field} />
        <input name="repoUrl" type="url" placeholder="Repo URL" aria-label="Repository URL" className={field} />
        <input name="deadline" type="date" aria-label="Deadline" className={field} />
        <button className="rounded-md bg-kp px-4 py-2 text-sm font-medium">Add project</button>
      </form>
      {err && <p role="alert" className="text-sm text-kp">{err}</p>}
      {items === null && !err && <p className="text-sm text-muted">Loading projects.</p>}
      {items && items.length === 0 && <p className="text-sm text-muted">No projects yet. Add your first one above.</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {items?.map((p) => {
          const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
          return (
            <article key={p.id} className="rounded-xl border border-line bg-panel p-4 space-y-2">
              <div className="flex items-center gap-2">
                <h3 className="flex-1 font-medium">{p.name}</h3>
                <select value={p.status} onChange={(e) => setStatus(p.id, e.target.value)} aria-label="Status" className={`${field} py-1`}>
                  {STATUSES.map((s) => <option key={s} value={s}>{s.toLowerCase()}</option>)}
                </select>
                <button onClick={() => remove(p.id)} aria-label={`Delete ${p.name}`} className="text-muted hover:text-kp"><Trash2 size={16} /></button>
              </div>
              <div className="h-1.5 rounded bg-ink" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded bg-kp" style={{ width: `${pct}%` }} />
              </div>
              <p className="text-xs text-muted">{p.done}/{p.total} tasks done{p.deadline && ` · due ${new Date(p.deadline).toLocaleDateString()}`}</p>
              {p.techStack.length > 0 && <p className="text-xs text-muted">{p.techStack.join(", ")}</p>}
              {p.repoUrl && <a href={p.repoUrl} target="_blank" rel="noreferrer" className="text-xs text-kp">Repository</a>}
            </article>
          );
        })}
      </div>
    </div>
  );
}
