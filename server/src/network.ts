import { Router } from "express";

async function ask(path: string, method = "GET", body?: unknown) {
  const token = process.env.AGENT_TOKEN;
  if (!token) return { available: false, reason: "not-configured" };
  try {
    const url = process.env.AGENT_URL ?? "http://127.0.0.1:4100";
    const out = await fetch(`${url}${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(12_000) });
    if (out.status === 400 && path.startsWith("/dns")) return { available: true, error: "That lookup isn't valid. Check the domain name." };
    const data = await out.json().catch(() => ({}));
    if (!out.ok) return { available: true, error: data.error || `The device request failed (${out.status}).` };
    return { available: true, data };
  } catch { return { available: false, reason: "unreachable" }; }
}

export function networkRouter() {
  const router = Router();
  router.get("/", async (_req, res) => res.json(await ask("/network")));
  router.get("/ports", async (_req, res) => res.json(await ask("/ports")));
  router.get("/devices", async (_req, res) => res.json(await ask("/devices")));
  router.get("/devices/phone/status", async (_req, res) => res.json(await ask("/phone/status")));
  router.post("/devices/phone/pair", async (req, res) => res.json(await ask("/phone/pair", "POST", { ip: req.body?.ip, port: req.body?.port, code: req.body?.code })));
  router.post("/devices/phone/connect", async (req, res) => res.json(await ask("/phone/connect", "POST", { ip: req.body?.ip, port: req.body?.port })));
  router.post("/devices/phone/action", async (req, res) => res.json(await ask("/phone/action", "POST", { action: req.body?.action, app: req.body?.app, query: req.body?.query })));
  router.get("/devices/tv/status", async (_req, res) => res.json(await ask("/tv/status")));
  router.post("/devices/tv/pair", async (req, res) => res.json(await ask("/tv/pair", "POST", { ip: req.body?.ip })));
  router.post("/devices/tv/pair-code", async (req, res) => res.json(await ask("/tv/pair-code", "POST", { code: req.body?.code })));
  router.post("/devices/tv/key", async (req, res) => res.json(await ask("/tv/key", "POST", { key: req.body?.key })));
  router.post("/devices/tv/action", async (req, res) => res.json(await ask("/tv/action", "POST", { action: req.body?.action, app: req.body?.app, query: req.body?.query })));
  router.get("/dns", async (req, res) => {
    const name = typeof req.query.name === "string" ? req.query.name.trim() : "";
    const type = typeof req.query.type === "string" ? req.query.type : "A";
    if (!name || name.length > 253) return res.status(400).json({ error: "Enter a domain name" });
    res.json(await ask(`/dns?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`));
  });
  return router;
}
