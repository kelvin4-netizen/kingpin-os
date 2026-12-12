import os from "node:os";
import net from "node:net";
import dns from "node:dns/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { adapter } from "./adapters/index.js";

function tcpTime(host: string, port: number, timeout = 2000): Promise<number | null> {
  return new Promise((resolve) => {
    const start = performance.now();
    const socket = net.connect({ host, port });
    const done = (value: number | null) => { socket.destroy(); resolve(value); };
    socket.setTimeout(timeout, () => done(null));
    socket.once("connect", () => done(Math.round(performance.now() - start)));
    socket.once("error", () => done(null));
  });
}

const lanAddresses = () => Object.values(os.networkInterfaces()).flat()
  .filter((i): i is os.NetworkInterfaceInfo => !!i && !i.internal && i.family === "IPv4").map((i) => i.address);

const localAndBroadcastAddresses = () => {
  const ignored = new Set<string>();
  const toNumber = (ip: string) => ip.split(".").reduce((value, octet) => (value << 8) | Number(octet), 0) >>> 0;
  const fromNumber = (value: number) => [24, 16, 8, 0].map((shift) => (value >>> shift) & 255).join(".");
  for (const info of Object.values(os.networkInterfaces()).flat()) {
    if (!info || info.internal || info.family !== "IPv4") continue;
    const mask = toNumber(info.netmask);
    ignored.add(info.address);
    ignored.add(fromNumber((toNumber(info.address) & mask) | (~mask >>> 0)));
  }
  return ignored;
};

export async function networkInfo() {
  const interfaces = Object.entries(os.networkInterfaces()).flatMap(([name, list]) =>
    (list ?? []).filter((i) => !i.internal).map((i) => ({ name, address: i.address, mac: i.mac })));
  const samples = (await Promise.all([0, 1, 2].map(() => tcpTime("1.1.1.1", 443))))
    .filter((v): v is number => v !== null).sort((a, b) => a - b);
  return {
    interfaces,
    gateway: await adapter.gateway().catch(() => null),
    dnsServers: dns.getServers(),
    latency: { target: "1.1.1.1:443", ms: samples.length ? samples[Math.floor(samples.length / 2)] : null },
  };
}

const PRIVATE_V4 = (address: string) => {
  const parts = address.split(".").map(Number);
  return parts.length === 4 && parts.every((part) => Number.isInteger(part) && part >= 0 && part <= 255) &&
    (parts[0] === 10 || parts[0] === 192 && parts[1] === 168 || parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31);
};

async function neighborTable(): Promise<Array<{ address: string; mac: string | null; state: string }>> {
  try {
    if (os.platform() === "win32") {
      const script = "Get-NetNeighbor -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '127.*' -and $_.LinkLayerAddress -and $_.State -notin @('Unreachable','Incomplete') } | Select-Object IPAddress,LinkLayerAddress,State | ConvertTo-Json -Compress";
      const { stdout } = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { timeout: 5000, maxBuffer: 256_000 });
      const parsed: any = JSON.parse(stdout || "[]");
      return (Array.isArray(parsed) ? parsed : parsed ? [parsed] : []).filter((item) => typeof item.IPAddress === "string" && PRIVATE_V4(item.IPAddress))
        .map((item) => ({ address: item.IPAddress, mac: typeof item.LinkLayerAddress === "string" ? item.LinkLayerAddress : null, state: String(item.State ?? "Unknown") }));
    }
    const { stdout } = await run("ip", ["-j", "neigh"], { timeout: 3000, maxBuffer: 256_000 });
    const parsed = JSON.parse(stdout || "[]");
    return parsed.filter((item: any) => typeof item.dst === "string" && PRIVATE_V4(item.dst) && !["FAILED", "INCOMPLETE"].includes(item.state))
      .map((item: any) => ({ address: item.dst, mac: item.lladdr ?? null, state: item.state ?? "Unknown" }));
  } catch { return []; }
}

const DEVICE_PORTS: Array<[number, string]> = [
  [6466, "Android TV remote"], [6467, "Android TV pairing"], [8008, "Google Cast / DIAL"], [8009, "Google Cast"]
];

export async function discoverDevices() {
  const startedAt = Date.now();
  const ignoredAddresses = localAndBroadcastAddresses();
  const neighbors = await neighborTable();
  const unique = [...new Map(neighbors.filter((item) => !ignoredAddresses.has(item.address)).map((item) => [item.address, item])).values()].slice(0, 128);
  const devices = await Promise.all(unique.map(async (item) => {
    const checks = await Promise.all(DEVICE_PORTS.map(async ([port, service]) => (await tcpTime(item.address, port, 300)) === null ? null : service));
    const hostname = await Promise.race([
      dns.reverse(item.address).then((names) => names[0] ?? null).catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 600)),
    ]);
    return { ip: item.address, hostname, mac: item.mac, state: item.state, services: checks.filter((value): value is string => value !== null) };
  }));
  return { scannedAt: new Date().toISOString(), durationMs: Date.now() - startedAt, devices: devices.sort((a, b) => Number(b.services.length > 0) - Number(a.services.length > 0)) };
}

const TYPES = ["A", "AAAA", "MX", "TXT", "NS", "CNAME"];
const run = promisify(execFile);
const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const text = (record: any): string => typeof record === "string" ? record : Array.isArray(record) ? record.join("") : record?.exchange ? `${record.priority} ${record.exchange}` : JSON.stringify(record);

export async function dnsLookup(name: string, type: string) {
  if (!HOST.test(name) || !TYPES.includes(type)) return null;
  try {
    if (type === "A" || type === "AAAA") {
      const records = await dns.lookup(name, { all: true, family: type === "A" ? 4 : 6, verbatim: true });
      return { name, type, records: records.map((record) => record.address) };
    }
    if (os.platform() === "win32") {
      const script = `$ErrorActionPreference = 'Stop'; $t = '${type}'; $rows = Resolve-DnsName -Name '${name}' -Type $t -ErrorAction Stop | Where-Object { $_.Type -eq $t }; $values = foreach ($r in $rows) { switch ($t) { 'MX' { "$($r.Preference) $($r.NameExchange)" } 'TXT' { $r.Strings -join '' } 'NS' { $r.NameHost } 'CNAME' { $r.NameHost } } }; ConvertTo-Json -InputObject @($values) -Compress`;
      const { stdout } = await run("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { timeout: 5000 });
      const parsed = JSON.parse(stdout.trim() || "[]");
      return { name, type, records: (Array.isArray(parsed) ? parsed : [parsed]).map(String) };
    }
    const records = await dns.resolve(name, type as any);
    return { name, type, records: (records as any[]).map(text) };
  } catch (error: any) {
    return { name, type, records: [] as string[], error: error.code ?? "LOOKUP_FAILED" };
  }
}
const PORTS: [number, string][] = [
  [21, "FTP"], [22, "SSH"], [23, "Telnet"], [25, "SMTP"], [53, "DNS"], [80, "HTTP"], [110, "POP3"], [135, "RPC"],
  [139, "NetBIOS"], [143, "IMAP"], [443, "HTTPS"], [445, "SMB"], [1433, "SQL Server"], [3306, "MySQL"], [3389, "RDP"],
  [5432, "PostgreSQL"], [55432, "KINGPIN PostgreSQL"], [5900, "VNC"], [6379, "Redis"], [8080, "HTTP alt"], [27017, "MongoDB"],
  [4000, "KINGPIN server"], [4100, "KINGPIN agent"], [5173, "KINGPIN web"],
];

export async function portCheck() {
  const lan = lanAddresses();
  const results = await Promise.all(PORTS.map(async ([port, service]) => {
    const loopback = (await tcpTime("127.0.0.1", port, 800)) !== null;
    const onLan = (await Promise.all(lan.map((host) => tcpTime(host, port, 800)))).some((value) => value !== null);
    return { port, service, loopback, lan: onLan };
  }));
  return { checkedAddresses: ["127.0.0.1", ...lan], open: results.filter((result) => result.loopback || result.lan) };
}



