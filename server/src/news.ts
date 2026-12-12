import { Router } from "express";

type Headline = { category: "Kenya" | "World" | "Technology"; title: string; source: string; url: string; publishedAt: string };
let cached: { at: number; headlines: Headline[] } = { at: 0, headlines: [] };
const TTL = 10 * 60_000;

function value(xml: string, tag: string) {
  const match = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));
  if (!match) return "";
  return match[1].replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, " ").trim();
}

async function feed(category: Headline["category"], query: string, locale: string) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${locale}`;
  const response = await fetch(url, { headers: { "User-Agent": "KINGPIN-OS/1.0 news-reader" }, signal: AbortSignal.timeout(6500) });
  if (!response.ok) throw new Error("News feed unavailable");
  const xml = await response.text();
  return [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].slice(0, 4).flatMap(([, item]): Headline[] => {
    const title = value(item, "title"), link = value(item, "link"), source = value(item, "source"), publishedAt = value(item, "pubDate");
    if (!title || !link || !/^https:\/\//i.test(link)) return [];
    return [{ category, title, source: source || "News source", url: link, publishedAt }];
  });
}

export function newsRouter() {
  const router = Router();
  router.get("/", async (_req, res) => {
    if (cached.headlines.length && Date.now() - cached.at < TTL) return res.json({ headlines: cached.headlines, updatedAt: new Date(cached.at).toISOString(), cached: true });
    const results = await Promise.allSettled([
      feed("Kenya", "Kenya news", "hl=en-KE&gl=KE&ceid=KE:en"),
      feed("World", "world news", "hl=en&gl=US&ceid=US:en"),
      feed("Technology", "technology news", "hl=en&gl=US&ceid=US:en"),
    ]);
    const fresh = results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
    if (fresh.length) cached = { at: Date.now(), headlines: fresh };
    if (!cached.headlines.length) return res.json({ headlines: [], updatedAt: null, cached: false, unavailable: true });
    res.json({ headlines: cached.headlines, updatedAt: new Date(cached.at).toISOString(), cached: fresh.length === 0 });
  });
  return router;
}
