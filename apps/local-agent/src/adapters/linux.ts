import { readdir, readFile } from "node:fs/promises";
import type { Adapter } from "./types.js";

const BASE = "/sys/class/power_supply";
export const linux: Adapter = {
  storageRoot: () => "/",
  async battery() {
    try {
      const bat = (await readdir(BASE)).find((d) => d.startsWith("BAT"));
      if (!bat) return null;
      const read = (f: string) => readFile(`${BASE}/${bat}/${f}`, "utf8").then((s) => s.trim());
      const [capacity, status] = await Promise.all([read("capacity"), read("status")]);
      return { percent: Number(capacity), charging: status === "Charging" };
    } catch { return null; }
  },
  async gateway() {
    try {
      const rows = (await readFile("/proc/net/route", "utf8")).split("\n").slice(1).map((line) => line.trim().split(/\s+/));
      const def = rows.find((columns) => columns[1] === "00000000");
      if (!def) return null;
      return [6, 4, 2, 0].map((i) => parseInt(def[2].slice(i, i + 2), 16)).join(".");
    } catch { return null; }
  },
};
