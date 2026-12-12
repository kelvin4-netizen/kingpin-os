import { useEffect, useRef, useState } from "react";
import { Pin, Plus, Trash2 } from "lucide-react";

type Note = { id: string; title: string; content: string; category: string; pinned: boolean };
type Api = (path: string, body?: unknown, method?: string) => Promise<any>;
const CATS = ["Programming", "School", "Projects", "Ideas", "Cybersecurity", "Personal", "Research"];
const field = "rounded-md bg-ink border border-line px-3 py-2 text-sm";

export default function Notes({ api }: { api: Api }) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(true);
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<Note | null>(null);

  const load = (query: string) => api(`/notes?q=${encodeURIComponent(query)}`).then((d) => setNotes(d.notes)).catch((e) => setErr(e.message));
  useEffect(() => { const t = setTimeout(() => load(q), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const note = notes.find((n) => n.id === sel);

  async function create() {
    try { const d = await api("/notes", { title: "Untitled" }); await load(q); setSel(d.note.id); setErr(""); }
    catch (x) { setErr((x as Error).message); }
  }
  function edit(patch: Partial<Note>) {
    if (!note) return;
    const next = { ...note, ...patch };
    pending.current = next;
    setNotes((ns) => ns.map((n) => (n.id === note.id ? next : n)));
    setSaved(false);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const current = pending.current;
      if (!current) return;
      const { id, title, content, category, pinned } = current;
      api(`/notes/${id}`, { title, content, category, pinned }, "PATCH")
        .then(() => setSaved(true))
        .catch((e) => setErr(e.message));
    }, 800);
  }
  async function remove() {
    if (!note) return;
    clearTimeout(timer.current);
    pending.current = null;
    try {
      await api(`/notes/${note.id}`, undefined, "DELETE");
      setSel(null); setErr(""); await load(q);
    } catch (x) { setErr((x as Error).message); }
  }

  return (
    <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
      <aside className="space-y-2">
        <div className="flex gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes" aria-label="Search notes" className={`${field} flex-1 min-w-0`} />
          <button onClick={create} aria-label="New note" className="rounded-md bg-kp px-3"><Plus size={18} /></button>
        </div>
        {notes.length === 0 && <p className="text-sm text-muted">{q ? "No notes match." : "No notes yet. Tap + to write one."}</p>}
        <ul className="space-y-1">
          {notes.map((n) => (
            <li key={n.id}>
              <button onClick={() => setSel(n.id)} className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm ${sel === n.id ? "bg-panel" : "text-muted hover:text-white"}`}>
                {n.pinned && <Pin size={12} className="text-kp" />}<span className="truncate">{n.title || "Untitled"}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <section className="space-y-2">
        {err && <p role="alert" className="text-sm text-kp">{err}</p>}
        {!note ? <p className="text-sm text-muted">Select a note or create a new one.</p> : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <input value={note.title} onChange={(e) => edit({ title: e.target.value })} aria-label="Title" className={`${field} flex-1 min-w-40`} />
              <select value={note.category} onChange={(e) => edit({ category: e.target.value })} aria-label="Category" className={field}>
                {CATS.map((c) => <option key={c}>{c}</option>)}
              </select>
              <button onClick={() => edit({ pinned: !note.pinned })} aria-label="Pin note" aria-pressed={note.pinned} className={note.pinned ? "text-kp" : "text-muted"}><Pin size={18} /></button>
              <button onClick={remove} aria-label="Delete note" className="text-muted hover:text-kp"><Trash2 size={18} /></button>
            </div>
            <textarea value={note.content} onChange={(e) => edit({ content: e.target.value })} aria-label="Note content"
              placeholder="Write in Markdown." className={`${field} min-h-[50vh] w-full font-mono`} />
            <p className="text-xs text-muted">{saved ? "Saved" : "Saving."}</p>
          </>
        )}
      </section>
    </div>
  );
}
