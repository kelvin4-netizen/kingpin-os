import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";

const schema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().max(5000).nullable(),
  status: z.enum(["PLANNING", "ACTIVE", "PAUSED", "COMPLETED", "ARCHIVED"]),
  techStack: z.array(z.string().max(30)).max(20),
  repoUrl: z.string().url().max(300).nullable(),
  deadline: z.string().datetime().nullable(),
});

export function projectsRouter(prisma: PrismaClient) {
  const r = Router();
  const uid = (req: any): string => req.user.id;
  const dateOf = (v?: string | null) => (v === undefined ? undefined : v ? new Date(v) : null);

  r.get("/", async (req, res) => {
    const rows = await prisma.project.findMany({
      where: { userId: uid(req) }, orderBy: { createdAt: "desc" },
      include: { tasks: { select: { status: true } } },
    });
    const projects = rows.map(({ tasks, ...p }) => ({
      ...p, total: tasks.length, done: tasks.filter((t) => t.status === "COMPLETED").length,
    }));
    res.json({ projects });
  });

  r.post("/", async (req, res) => {
    const p = schema.partial().required({ name: true }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: "Check the project name and repository URL" });
    const { deadline, ...rest } = p.data;
    const project = await prisma.project.create({
      data: { ...rest, deadline: dateOf(deadline) ?? null, userId: uid(req) },
    });
    res.status(201).json({ project });
  });

  r.patch("/:id", async (req, res) => {
    const p = schema.partial().safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: "Invalid project update" });
    const { deadline, ...rest } = p.data;
    const out = await prisma.project.updateMany({
      where: { id: req.params.id, userId: uid(req) },
      data: { ...rest, deadline: dateOf(deadline) },
    });
    if (!out.count) return res.status(404).json({ error: "Project not found" });
    res.json({ ok: true });
  });

  r.delete("/:id", async (req, res) => {
    const out = await prisma.project.deleteMany({ where: { id: req.params.id, userId: uid(req) } });
    if (!out.count) return res.status(404).json({ error: "Project not found" });
    res.json({ ok: true });
  });

  return r;
}
