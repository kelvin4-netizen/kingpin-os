import { Router } from "express";

export function systemRouter() {
  const r = Router();
  r.get("/", async (_req, res) => {
    const token = process.env.AGENT_TOKEN;
    if (!token) return res.json({ available: false, reason: "not-configured" });
    try {
      const url = process.env.AGENT_URL ?? "http://127.0.0.1:4100";
      const out = await fetch(`${url}/metrics`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(2000) });
      if (!out.ok) throw new Error(String(out.status));
      res.json({ available: true, metrics: await out.json() });
    } catch { res.json({ available: false, reason: "unreachable" }); }
  });
  return r;
}
