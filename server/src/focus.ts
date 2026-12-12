import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";

const schema = z.object({
  label: z.string().trim().max(100).default("Focus"),
  seconds: z.number().int().min(60).max(28800),
  startedAt: z.string().datetime(),
});

export function focusRouter(prisma: PrismaClient) {
  const r = Router();
  const uid = (req: any): string => req.user.id;

  r.get("/", async (req, res) => {
    const sessions = await prisma.focusSession.findMany({
      where: { userId: uid(req) }, orderBy: { endedAt: "desc" }, take: 200,
    });
    res.json({ sessions });
  });

  r.post("/", async (req, res) => {
    const p = schema.safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: "Focus sessions must be between 1 minute and 8 hours" });
    const session = await prisma.focusSession.create({
      data: {
        label: p.data.label || "Focus",
        seconds: p.data.seconds,
        startedAt: new Date(p.data.startedAt),
        userId: uid(req),
      },
    });
    res.status(201).json({ session });
  });

  return r;
}
