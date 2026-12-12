import { useState, type FormEvent } from "react";
import type { Prefs } from "./prefs";

type Api = (path: string, body?: unknown, method?: string) => Promise<any>;
const ACCENTS = [["Red", "#e5383b"], ["Orange", "#f97316"], ["Emerald", "#10b981"], ["Sky", "#38bdf8"], ["Violet", "#8b5cf6"]];
const card = "space-y-3 rounded-xl border border-line bg-panel p-4";
const field = "w-full rounded-md bg-ink border border-line px-3 py-2 text-sm";

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="flex items-center justify-between gap-3 text-sm"><span>{label}</span><input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[var(--color-kp)]" /></label>;
}

export default function SettingsPage({ api, user, prefs, setPrefs }: {
  api: Api; user: { username: string; email: string }; prefs: Prefs; setPrefs: (p: Prefs) => void;
}) {
  const set = (p: Partial<Prefs>) => setPrefs({ ...prefs, ...p });
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  async function changePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget;
    const fd = new FormData(form); const f = { current: String(fd.get("current") ?? ""), next: String(fd.get("next") ?? "") };
    setErr(""); setMsg("");
    try { await api("/auth/password", { current: f.current, next: f.next }); form.reset(); setMsg("Password changed. Your other devices were signed out."); }
    catch (x) { setErr((x as Error).message); }
  }
  return <div className="grid max-w-2xl gap-4">
    <section className={card}><h2 className="font-medium">Account</h2><p className="text-sm text-muted">{user.username} · {user.email}</p></section>
    <section className={card}>
      <h2 className="font-medium">Appearance</h2>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Accent color">{ACCENTS.map(([name, hex]) => <button key={hex} onClick={() => set({ accent: hex })} role="radio" aria-checked={prefs.accent === hex} aria-label={name} style={{ background: hex }} className={`h-8 w-8 rounded-full ${prefs.accent === hex ? "ring-2 ring-white ring-offset-2 ring-offset-panel" : ""}`} />)}</div>
      <label className="flex items-center justify-between gap-3 text-sm"><span>Interface density</span><select value={prefs.density} onChange={(e) => set({ density: e.target.value as Prefs["density"] })} className="rounded-md bg-ink border border-line px-3 py-1"><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label>
      <Toggle label="Animations" checked={prefs.animations} onChange={(v) => set({ animations: v })} />
    </section>
    <section className={card}><h2 className="font-medium">Notifications & voice</h2><Toggle label="Focus session alerts" checked={prefs.notifyFocus} onChange={(v) => set({ notifyFocus: v })} /><Toggle label="Tasks due today or overdue (on sign-in)" checked={prefs.notifyTasks} onChange={(v) => set({ notifyTasks: v })} /><Toggle label="Speak KINGPIN's welcome and briefing" checked={prefs.voiceGreeting} onChange={(v) => set({ voiceGreeting: v })} /><Toggle label="Open news pages when KINGPIN starts" checked={prefs.openBriefingPages} onChange={(v) => set({ openBriefingPages: v })} /><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-muted">Uses your device's built-in speech voice; speech stays on this PC.</p><button onClick={() => { const voice = new SpeechSynthesisUtterance("Kingpin online. I found a few things online that may interest you. Your command center is ready."); voice.volume = 0.72; window.speechSynthesis?.speak(voice); }} className="rounded-md border border-line px-3 py-1.5 text-xs text-muted hover:text-white">Hear a test greeting</button></div><p className="text-xs text-muted">KINGPIN only speaks during startup. The microphone stays off until you press its button.</p></section>
    <form onSubmit={changePassword} className={card}><h2 className="font-medium">Change password</h2><input name="current" type="password" required placeholder="Current password" aria-label="Current password" className={field} /><input name="next" type="password" required minLength={8} placeholder="New password (8+ characters)" aria-label="New password" className={field} />{err && <p role="alert" className="text-sm text-kp">{err}</p>}{msg && <p role="status" className="text-sm text-emerald-400">{msg}</p>}<button className="rounded-md bg-kp px-4 py-2 text-sm font-medium">Update password</button></form>
  </div>;
}

