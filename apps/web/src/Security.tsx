import { useEffect, useState } from "react";

type Api = (path: string, body?: unknown, method?: string) => Promise<any>;
const card = "space-y-3 rounded-xl border border-line bg-panel p-4";
const field = "rounded-md bg-ink border border-line px-3 py-2 text-sm";
const CHECKLIST = ["Operating system and browser are up to date", "Disk encryption is on (BitLocker or LUKS)", "Firewall is enabled", "Unused services and open ports are closed", "Passwords are unique and kept in a password manager", "Two-factor is on for email, GitHub and cloud accounts", "Backups run and a restore has been tested", ".env files are never committed to Git"];
const TOOLS = [["nmap", "Maps hosts and open services on networks you own"], ["Wireshark", "Captures and inspects network traffic"], ["Burp Suite", "Tests web apps you build or are authorized to test"], ["Nikto", "Scans web servers for known misconfigurations"], ["Gobuster", "Finds hidden paths on your own web apps"], ["John the Ripper", "Audits password strength from hashes you own"], ["hashcat", "Fast password-hash auditing for your own data"], ["sqlmap", "Checks your own apps for SQL injection"]];
const COMMON = ["password", "123456", "qwerty", "letmein", "admin", "welcome", "iloveyou", "abc123"];
function rate(pw: string) {
  const pool = (/[a-z]/.test(pw) ? 26 : 0) + (/[A-Z]/.test(pw) ? 26 : 0) + (/\d/.test(pw) ? 10 : 0) + (/[^A-Za-z0-9]/.test(pw) ? 32 : 0);
  let bits = Math.round(pw.length * Math.log2(pool || 1)); const tips: string[] = [];
  if (pw.length < 12) tips.push("Use 12 or more characters");
  if (COMMON.some((c) => pw.toLowerCase().includes(c))) { bits = Math.min(bits, 20); tips.push("Avoid common words"); }
  if (/(.)\1{2,}/.test(pw)) { bits = Math.max(0, bits - 10); tips.push("Avoid repeated characters"); }
  const label = bits < 28 ? "Very weak" : bits < 40 ? "Weak" : bits < 60 ? "Fair" : bits < 80 ? "Strong" : "Very strong";
  return { bits, label, tips };
}

export default function Security({ api }: { api: Api }) {
  const [ports, setPorts] = useState<any>(null); const [scanning, setScanning] = useState(false);
  const [pw, setPw] = useState(""); const [algo, setAlgo] = useState("SHA-256"); const [hash, setHash] = useState(""); const [hashErr, setHashErr] = useState("");
  const [done, setDone] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("kp_checklist") ?? "[]"); } catch { return []; } });
  useEffect(() => { try { localStorage.setItem("kp_checklist", JSON.stringify(done)); } catch {} }, [done]);
  async function checkPorts() { setScanning(true); try { setPorts(await api("/network/ports")); } catch (x) { setPorts({ error: (x as Error).message }); } finally { setScanning(false); } }
  async function hashFile(file?: File) {
    setHash(""); setHashErr(""); if (!file) return;
    if (file.size > 200 * 1024 * 1024) { setHashErr("Files over 200 MB aren’t supported here."); return; }
    try { const buffer = await crypto.subtle.digest(algo, await file.arrayBuffer()); setHash([...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("")); }
    catch { setHashErr("This browser couldn’t hash the selected file."); }
  }
  const r = rate(pw);
  return <div className="grid max-w-3xl gap-4">
    <p className="rounded-md border border-line p-3 text-sm text-muted">Use security tools only on systems and networks you own or have written permission to test.</p>
    <section className={card}><h2 className="font-medium">Exposure check</h2><p className="text-sm text-muted">Checks 24 common ports on this machine’s own addresses to see what is listening and who can reach it.</p><button onClick={checkPorts} disabled={scanning} className="rounded-md bg-kp px-4 py-2 text-sm font-medium disabled:opacity-60">{scanning ? "Checking…" : "Check this machine"}</button>
      {ports?.error && <p role="alert" className="text-sm text-kp">{ports.error}</p>}{ports?.available === false && <p className="text-sm text-muted">Local agent unavailable. Start it with <code>npm run dev -w apps/local-agent</code>.</p>}
      {ports?.data && (ports.data.open.length === 0 ? <p className="text-sm text-muted">No common ports are listening.</p> : <ul className="space-y-1 text-sm">{ports.data.open.map((p: any) => <li key={p.port} className="flex justify-between gap-2"><span>{p.port} · {p.service}</span><span className={p.lan ? "text-amber-400" : "text-muted"}>{p.lan ? "Reachable from your network" : "This machine only"}</span></li>)}</ul>)}
      {ports?.data?.open.some((p: any) => p.lan) && <p className="text-xs text-amber-400">Ports reachable from your network can be seen by other devices on it. Close or firewall any you don’t need.</p>}
    </section>
    <section className={card}><h2 className="font-medium">Password strength</h2><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Type a password to test" aria-label="Password to test" autoComplete="off" className={`${field} w-full`} />
      {pw && <><div className="h-1.5 rounded bg-ink"><div className="h-full rounded bg-kp transition-all" style={{ width: `${Math.min(100, r.bits)}%` }} /></div><p className="text-sm">{r.label} <span className="text-xs text-muted">(about {r.bits} bits, an estimate)</span></p>{r.tips.map((tip) => <p key={tip} className="text-xs text-muted">{tip}</p>)}</>}
      <p className="text-xs text-muted">Checked in your browser only. Nothing is sent or saved.</p>
    </section>
    <section className={card}><h2 className="font-medium">File hash</h2><div className="flex flex-wrap items-center gap-2"><select value={algo} onChange={(e) => setAlgo(e.target.value)} aria-label="Algorithm" className={field}>{["SHA-256", "SHA-384", "SHA-512", "SHA-1"].map((a) => <option key={a}>{a}</option>)}</select><input type="file" aria-label="File to hash" onChange={(e) => hashFile(e.target.files?.[0])} className="text-sm" /></div>
      {hashErr && <p role="alert" className="text-sm text-kp">{hashErr}</p>}{hash && <p className="break-all rounded bg-ink p-2 font-mono text-xs">{hash}</p>}<p className="text-xs text-muted">Hashed in your browser. The file never leaves this device.</p>
    </section>
    <section className={card}><h2 className="font-medium">Security checklist</h2>{CHECKLIST.map((item) => <label key={item} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={done.includes(item)} className="mt-1 accent-[var(--color-kp)]" onChange={(e) => setDone(e.target.checked ? [...done, item] : done.filter((x) => x !== item))} /><span className={done.includes(item) ? "text-muted line-through" : ""}>{item}</span></label>)}<p className="text-xs text-muted">{done.length} of {CHECKLIST.length} done</p></section>
    <section className={card}><h2 className="font-medium">Kali tool reference</h2><ul className="space-y-1 text-sm">{TOOLS.map(([name, desc]) => <li key={name}><span className="font-medium">{name}</span> <span className="text-muted">{desc}</span></li>)}</ul></section>
  </div>;
}
