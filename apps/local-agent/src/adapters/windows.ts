import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Adapter } from "./types.js";

const run = promisify(execFile);
const SCRIPT = '$b = Get-CimInstance Win32_Battery | Select-Object -First 1; if ($b) { "$($b.EstimatedChargeRemaining),$($b.BatteryStatus)" }';
export const windows: Adapter = {
  storageRoot: () => `${process.env.SystemDrive ?? "C:"}\\`,
  async battery() {
    try {
      const { stdout } = await run("powershell", ["-NoProfile", "-NonInteractive", "-Command", SCRIPT], { timeout: 5000 });
      const out = stdout.trim();
      if (!out) return null;
      const [percent, status] = out.split(",");
      return { percent: Number(percent), charging: status === "2" || status === "6" };
    } catch { return null; }
  },
  async gateway() {
    try {
      const { stdout } = await run("powershell", ["-NoProfile", "-NonInteractive", "-Command", "(Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric | Select-Object -First 1).NextHop"], { timeout: 5000 });
      return stdout.trim() || null;
    } catch { return null; }
  },
};
