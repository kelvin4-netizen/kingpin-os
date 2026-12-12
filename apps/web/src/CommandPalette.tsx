import { useEffect, useMemo, useRef, useState } from "react";

type Api = (path: string, body?: unknown, method?: string) => Promise<any>;
type Cmd = { id: string; label: string; hint?: string; run: () => void };
const PAGES = ["Dashboard", "Tasks", "Projects", "Notes", "Focus", "Analytics", "Calendar", "System", "Network", "Devices", "Security", "Companion", "Settings"];

export default function CommandPalette({ api, go, onLogout }: { api: Api; go: (p: string) => void; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const [items, setItems] = useState<{ kind: string; title: string; page: string }[]>([]);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
      else if (e.key === "Escape") setOpen(false);
    };
    const show = () => setOpen(true);
    window.addEventListener("keydown", key);
    window.addEventListener("kp:palette", show);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener("kp:palette", show); };
  }, []);

  useEffect(() => {
    if (!open) return;
    setQ(""); setIdx(0);
    const timer = window.setTimeout(() => input.current?.focus(), 0);
    Promise.all([api("/tasks"), api("/notes?q="), api("/projects")]).then(([t, n, p]) => setItems([
      ...t.tasks.map((x: any) => ({ kind: "Task", title: x.title, page: "Tasks" })),
      ...n.notes.map((x: any) => ({ kind: "Note", title: x.title || "Untitled", page: "Notes" })),
      ...p.projects.map((x: any) => ({ kind: "Project", title: x.name, page: "Projects" })),
    ])).catch(() => {});
    return () => window.clearTimeout(timer);
  }, [open]);

  const commands: Cmd[] = useMemo(() => [
    ...PAGES.map((p) => ({ id: p, label: `Go to ${p}`, run: () => go(p) })),
    { id: "nt", label: "New task", run: () => go("Tasks") },
    { id: "nn", label: "New note", run: () => go("Notes") },
    { id: "np", label: "New project", run: () => go("Projects") },
    { id: "fs", label: "Start focus session", run: () => go("Focus") },
    { id: "out", label: "Sign out", run: onLogout },
  ], [go, onLogout]);

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    const cmds = commands.filter((c) => c.label.toLowerCase().includes(s));
    const found = s ? items.filter((i) => i.title.toLowerCase().includes(s)).slice(0, 6)
      .map((i, n) => ({ id: `${i.kind}${n}`, label: i.title, hint: i.kind, run: () => go(i.page) })) : [];
    return [...cmds, ...found].slice(0, 10);
  }, [q, items, commands, go]);

  const pick = (c?: Cmd) => { if (!c) return; setOpen(false); c.run(); };
  if (!open) return null;

  return (
    <div role="dialog" aria-modal="true" aria-label="Command palette" onClick={() => setOpen(false)}
      className="fixed inset-0 z-30 bg-black/60 p-4 pt-[15vh] backdrop-blur-sm">
      <div onClick={(e) => e.stopPropagation()} className="mx-auto w-full max-w-lg overflow-hidden rounded-xl border border-line bg-panel shadow-2xl shadow-black/50">
        <input ref={input} value={q} aria-label="Command" placeholder="Type a command or search…"
          onChange={(e) => { setQ(e.target.value); setIdx(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(i + 1, Math.max(0, results.length - 1))); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
            else if (e.key === "Enter") pick(results[idx]);
          }}
          className="w-full border-b border-line bg-transparent px-4 py-3 text-sm outline-none" />
        <ul className="max-h-72 overflow-auto p-1">
          {results.length === 0 && <li className="px-3 py-2 text-sm text-muted">No matches.</li>}
          {results.map((c, i) => (
            <li key={c.id}>
              <button onMouseEnter={() => setIdx(i)} onClick={() => pick(c)} className={`flex w-full justify-between gap-2 rounded-md px-3 py-2 text-left text-sm ${i === idx ? "bg-ink text-white" : "text-muted"}`}>
                <span className="truncate">{c.label}</span>{c.hint && <span className="text-xs">{c.hint}</span>}
              </button>
            </li>
          ))}
        </ul>
        <div className="flex justify-between border-t border-line px-4 py-2 text-[10px] uppercase tracking-wider text-muted"><span>↑ ↓ Navigate · Enter Open</span><span>Esc Close</span></div>
      </div>
    </div>
  );
}



