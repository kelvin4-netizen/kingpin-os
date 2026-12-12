import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";

const status = z.enum(["BACKLOG", "TODO", "IN_PROGRESS", "BLOCKED", "COMPLETED"]);
const priority = z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
const base = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(5000).nullable(),
  status,
  priority,
  dueDate: z.string().datetime().nullable(),
  projectId: z.string().nullable(),
  tags: z.array(z.string().max(30)).max(10),
});
const createSchema = base.partial().required({ title: true });
const updateSchema = base.partial();

const owns = (prisma: PrismaClient, userId: string, pid?: string | null) =>
  !pid ? Promise.resolve(true) : prisma.project.count({ where: { id: pid, userId } }).then((n) => n > 0);

export function tasksRouter(prisma: PrismaClient) {
  const r = Router();
  const uid = (req: any): string => req.user.id;
  const dateOf = (v?: string | null) => (v === undefined ? undefined : v ? new Date(v) : null);

  r.get("/", async (req, res) => {
    const tasks = await prisma.task.findMany({
      where: { userId: uid(req) },
      orderBy: { createdAt: "desc" },
    });
    res.json({ tasks });
  });

  r.post("/", async (req, res) => {
    const p = createSchema.safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: "A task needs a title (max 200 characters)" });
    const { dueDate, ...rest } = p.data;
    if (!(await owns(prisma, uid(req), rest.projectId))) return res.status(400).json({ error: "Project not found" });
    const task = await prisma.task.create({
      data: {
        ...rest,
        dueDate: dateOf(dueDate) ?? null,
        userId: uid(req),
        completedAt: rest.status === "COMPLETED" ? new Date() : null,
      },
    });
    res.status(201).json({ task });
  });

  r.patch("/:id", async (req, res) => {
    const p = updateSchema.safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: "Invalid task update" });
    const { dueDate, ...rest } = p.data;
    if (!(await owns(prisma, uid(req), rest.projectId))) return res.status(400).json({ error: "Project not found" });
    const completedAt = rest.status === undefined ? undefined : rest.status === "COMPLETED" ? new Date() : null;
    const out = await prisma.task.updateMany({
      where: { id: req.params.id, userId: uid(req) },
      data: { ...rest, dueDate: dateOf(dueDate), completedAt },
    });
    if (!out.count) return res.status(404).json({ error: "Task not found" });
    res.json({ ok: true });
  });

  r.delete("/:id", async (req, res) => {
    const out = await prisma.task.deleteMany({ where: { id: req.params.id, userId: uid(req) } });
    if (!out.count) return res.status(404).json({ error: "Task not found" });
    res.json({ ok: true });
  });

  return r;
}

