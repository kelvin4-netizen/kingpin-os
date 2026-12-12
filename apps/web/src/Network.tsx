import { useEffect, useState, type FormEvent } from "react";

type Api = (path: string, body?: unknown, method?: string) => Promise<any>;
const card = "rounded-xl border border-line bg-panel p-4";
const field = "rounded-md bg-ink border border-line px-3 py-2 text-sm";

export default function Network({ api }: { api: Api }) {
  const [info, setInfo] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [dns, setDns] = useState<any>(null);
  const load = () => { setBusy(true); setErr(""); api("/network").then(setInfo).catch((e) => setErr(e.message)).finally(() => setBusy(false)); };
  useEffect(() => { load(); }, []);

  async function lookup(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") ?? "");
    const type = String(form.get("type") ?? "A");
    setDns({ loading: true });
    try { setDns(await api(`/network/dns?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`)); }
    catch (x) { setDns({ error: (x as Error).message }); }
  }

  if (err) return <p role="alert" className="text-sm text-kp">{err}</p>;
  if (!info) return <p className="text-sm text-muted">Loading network info.</p>;
  if (!info.available) return <section className={card}>
    <h2 className="font-medium">Network</h2><p className="mt-1 text-sm text-muted">Local agent unavailable.</p>
    <p className="mt-1 text-sm text-muted">{info.reason === "not-configured" ? "Add AGENT_TOKEN to your .env file, then restart the server." : "Start the agent to see network details:"}</p>
    {info.reason !== "not-configured" && <code className="mt-2 block rounded bg-ink p-2 text-xs">npm run dev -w apps/local-agent</code>}
  </section>;

  const n = info.data;
  return <div className="space-y-4">
    <div className="grid gap-3 md:grid-cols-2">
      <section className={card}><div className="flex items-center justify-between"><h2 className="font-medium">Connection</h2><button onClick={load} disabled={busy} className="text-sm text-muted hover:text-white">{busy ? "Testing…" : "Refresh"}</button></div>
        <ul className="mt-2 space-y-1 text-sm"><li>{n.interfaces.length ? "Online" : "No active network interface"}</li><li>Latency: {n.latency.ms !== null ? `${n.latency.ms} ms` : "No response"} <span className="text-xs text-muted">(TCP to {n.latency.target})</span></li><li>Gateway: {n.gateway ?? "Not found"}</li></ul>
      </section>
      <section className={card}><h2 className="font-medium">DNS servers</h2><ul className="mt-2 space-y-1 text-sm">{n.dnsServers.length ? n.dnsServers.map((d: string) => <li key={d}>{d}</li>) : <li className="text-muted">None found</li>}</ul></section>
    </div>
    <section className={card}><h2 className="font-medium">Interfaces</h2><ul className="mt-2 space-y-1 text-sm">{n.interfaces.map((i: any) => <li key={i.name + i.address}>{i.name}: {i.address} <span className="text-xs text-muted">{i.mac}</span></li>)}</ul></section>
    <section className={card}><h2 className="mb-2 font-medium">DNS lookup</h2>
      <form onSubmit={lookup} className="flex flex-wrap gap-2"><input name="name" required placeholder="example.com" aria-label="Domain name" className={`${field} min-w-40 flex-1`} /><select name="type" aria-label="Record type" className={field}>{["A", "AAAA", "MX", "TXT", "NS", "CNAME"].map((t) => <option key={t}>{t}</option>)}</select><button className="rounded-md bg-kp px-4 py-2 text-sm font-medium">Look up</button></form>
      <p className="mt-2 text-xs text-muted">The domain is looked up through this machine’s configured DNS servers.</p>
      {dns?.loading && <p className="mt-2 text-sm text-muted">Looking up…</p>}{dns?.error && <p role="alert" className="mt-2 text-sm text-kp">{dns.error}</p>}{dns?.available === false && <p className="mt-2 text-sm text-muted">Local agent unavailable.</p>}
      {dns?.data && (dns.data.error ? <p className="mt-2 text-sm text-muted">No {dns.data.type} records found ({dns.data.error}).</p> : <ul className="mt-2 space-y-1 break-all text-sm">{dns.data.records.map((record: string, i: number) => <li key={i}>{record}</li>)}</ul>)}
    </section>
  </div>;
}
