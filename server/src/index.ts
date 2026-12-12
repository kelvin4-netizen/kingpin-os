import express, { type Request, type Response, type NextFunction } from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { PrismaClient } from "@prisma/client";
import { tasksRouter } from "./tasks.js";
import { projectsRouter } from "./projects.js";
import { notesRouter } from "./notes.js";
import { focusRouter } from "./focus.js";
import { systemRouter } from "./system.js";
import { networkRouter } from "./network.js";
import { aiRouter } from "./ai.js";
import { newsRouter } from "./news.js";

const prisma = new PrismaClient();
const app = express();
const isProd = process.env.NODE_ENV === "production";
const COOKIE = "kp_session";
const TTL_MS = 1000 * 60 * 60 * 24 * 7;
const hash = (t: string) => createHash("sha256").update(t).digest("hex");

app.use(helmet());
if (process.env.WEB_ORIGIN) app.use(cors({ origin: process.env.WEB_ORIGIN, credentials: true }));
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true });
const creds = z.object({ email: z.string().email(), password: z.string().min(8).max(128) });
const registerSchema = creds.extend({ username: z.string().min(3).max(24).regex(/^[a-zA-Z0-9_]+$/) });

async function startSession(res: Response, userId: string) {
  const token = randomBytes(32).toString("hex");
  await prisma.session.create({ data: { tokenHash: hash(token), userId, expiresAt: new Date(Date.now() + TTL_MS) } });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: isProd, maxAge: TTL_MS });
}

async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  const s = token && (await prisma.session.findUnique({ where: { tokenHash: hash(token) }, include: { user: true } }));
  if (!s || s.expiresAt < new Date()) return res.status(401).json({ error: "Not signed in" });
  (req as any).user = { id: s.user.id, email: s.user.email, username: s.user.username };
  next();
}

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.post("/api/auth/register", authLimiter, async (req, res) => {
  const p = registerSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Check your details: valid email, 8+ char password, 3-24 char username" });
  const exists = await prisma.user.findFirst({ where: { OR: [{ email: p.data.email }, { username: p.data.username }] } });
  if (exists) return res.status(409).json({ error: "Email or username already in use" });
  const user = await prisma.user.create({
    data: { email: p.data.email, username: p.data.username, password: await bcrypt.hash(p.data.password, 12) } });
  await startSession(res, user.id);
  res.status(201).json({ user: { id: user.id, email: user.email, username: user.username } });
});

app.post("/api/auth/login", authLimiter, async (req, res) => {
  const p = creds.safeParse(req.body);
  const user = p.success ? await prisma.user.findUnique({ where: { email: p.data.email } }) : null;
  if (!p.success || !user || !(await bcrypt.compare(p.data.password, user.password)))
    return res.status(401).json({ error: "Wrong email or password" });
  await startSession(res, user.id);
  res.json({ user: { id: user.id, email: user.email, username: user.username } });
});

app.post("/api/auth/logout", async (req, res) => {
  const token = req.cookies?.[COOKIE];
  if (token) await prisma.session.deleteMany({ where: { tokenHash: hash(token) } });
  res.clearCookie(COOKIE).json({ ok: true });
});

app.get("/api/auth/me", requireAuth, (req, res) => res.json({ user: (req as any).user }));
const pwSchema = z.object({ current: z.string().min(1).max(128), next: z.string().min(8).max(128) });
app.post("/api/auth/password", requireAuth, authLimiter, async (req, res) => {
  const p = pwSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "New password must be 8+ characters" });
  const user = await prisma.user.findUnique({ where: { id: (req as any).user.id } });
  if (!user || !(await bcrypt.compare(p.data.current, user.password)))
    return res.status(401).json({ error: "Current password is wrong" });
  await prisma.user.update({ where: { id: user.id }, data: { password: await bcrypt.hash(p.data.next, 12) } });
  await prisma.session.deleteMany({ where: { userId: user.id } });
  await startSession(res, user.id);
  res.json({ ok: true });
});

app.use("/api/tasks", requireAuth, tasksRouter(prisma));
app.use("/api/projects", requireAuth, projectsRouter(prisma));
app.use("/api/notes", requireAuth, notesRouter(prisma));
app.use("/api/focus", requireAuth, focusRouter(prisma));
app.use("/api/system", requireAuth, systemRouter());
app.use("/api/network", requireAuth, networkRouter());
app.use("/api/ai", requireAuth, aiRouter(prisma));
app.use("/api/news", requireAuth, newsRouter());

if (isProd) {
  const webRoot = fileURLToPath(new URL("../../apps/web/dist/", import.meta.url));
  app.use(express.static(webRoot, { index: false }));
  app.get("*", (req, res, next) => {
    if (req.path === "/api" || req.path.startsWith("/api/")) return next();
    res.sendFile(path.join(webRoot, "index.html"), (err) => { if (err) next(err); });
  });
}

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server" });
});

const port = Number(process.env.PORT) || 4000;
app.listen(port, "127.0.0.1", () => console.log(`KINGPIN OS ready at http://localhost:${port}`));







