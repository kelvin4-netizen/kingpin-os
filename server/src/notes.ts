import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";

const schema = z.object({
  title: z.string().max(200),
  content: z.string().max(100000),
  category: z.string().max(30),
  tags: z.array(z.string().max(30)).max(10),
  pinned: z.boolean(),
}).partial();

export function notesRouter(prisma: PrismaClient) {
  const r = Router();
  const uid = (req: any): string => req.user.id;

  r.get("/", async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const notes = await prisma.note.findMany({
      where: {
        userId: uid(req),
        ...(q && { OR: [
          { title: { contains: q, mode: "insensitive" } },
          { content: { contains: q, mode: "insensitive" } },
        ] }),
      },
      orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
    });
    res.json({ notes });
  });

  r.post("/", async (req, res) => {
    const p = schema.safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: "Invalid note" });
    res.status(201).json({ note: await prisma.note.create({ data: { ...p.data, userId: uid(req) } }) });
  });

  r.patch("/:id", async (req, res) => {
    const p = schema.safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: "Invalid note update" });
    const out = await prisma.note.updateMany({ where: { id: req.params.id, userId: uid(req) }, data: p.data });
    if (!out.count) return res.status(404).json({ error: "Note not found" });
    res.json({ ok: true });
  });

  r.delete("/:id", async (req, res) => {
    const out = await prisma.note.deleteMany({ where: { id: req.params.id, userId: uid(req) } });
    if (!out.count) return res.status(404).json({ error: "Note not found" });
    res.json({ ok: true });
  });

  return r;
}
