import http from "node:http";
import os from "node:os";
import { statfs } from "node:fs/promises";
import { timingSafeEqual } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { adapter } from "./adapters/index.js";
import { networkInfo, dnsLookup, portCheck, discoverDevices } from "./network.js";
import { createAndroidRemote, RemoteKeyCode, type AndroidRemote, type Certificate } from "@kud/androidtv-remote";

const PORT = Number(process.env.AGENT_PORT) || 4100;
const TOKEN = process.env.AGENT_TOKEN;
const execFileAsync = promisify(execFile);
const tvCredentialsFile = path.join(process.env.APPDATA || path.join(os.homedir(), ".config"), "KINGPIN OS", "tv-remote.json");
const phoneConnectionFile = path.join(process.env.APPDATA || path.join(os.homedir(), ".config"), "KINGPIN OS", "android-phone.json");
type TvCredentials = { ip: string; cert: Certificate };
type TvSession = { ip: string; remote: AndroidRemote; state: "pairing" | "connected" | "error"; awaitingCode: boolean; error?: string };
let tvSession: TvSession | null = null;
if (!TOKEN || TOKEN.length < 16) {
  console.error("Set AGENT_TOKEN (16+ characters) in your .env file.");
  process.exit(1);
}

const snapshot = () => os.cpus().reduce((a, c) => {
  const t = c.times;
  return { idle: a.idle + t.idle, total: a.total + t.user + t.nice + t.sys + t.idle + t.irq };
}, { idle: 0, total: 0 });
let prev = snapshot();
let cpu = 0;
setInterval(() => {
  const cur = snapshot();
  const dt = cur.total - prev.total;
  if (dt > 0) cpu = Math.round((1 - (cur.idle - prev.idle) / dt) * 100);
  prev = cur;
}, 2000).unref();

let battery: { at: number; value: Awaited<ReturnType<typeof adapter.battery>> } = { at: 0, value: null };
async function getBattery() {
  if (Date.now() - battery.at > 30000) battery = { at: Date.now(), value: await adapter.battery().catch(() => null) };
  return battery.value;
}

async function metrics() {
  const total = os.totalmem();
  let storage: { total: number; used: number } | null = null;
  try {
    const s = await statfs(adapter.storageRoot());
    const size = s.blocks * s.bsize;
    storage = { total: size, used: size - s.bavail * s.bsize };
  } catch {}
  const interfaces = Object.entries(os.networkInterfaces()).flatMap(([name, list]) =>
    (list ?? []).filter((i) => !i.internal && i.family === "IPv4").map((i) => ({ name, address: i.address })));
  return {
    hostname: os.hostname(), os: `${os.type()} ${os.release()}`, platform: os.platform(), uptime: os.uptime(),
    cpu: { usage: cpu, cores: os.cpus().length, model: os.cpus()[0]?.model ?? "Unknown" },
    memory: { total, used: total - os.freemem() }, storage, battery: await getBattery(),
    network: { online: interfaces.length > 0, interfaces },
  };
}

function firstVideoFromSearch(html: string) {
  const marker = html.indexOf("ytInitialData");
  if (marker < 0) return null;
  const start = html.indexOf("=", marker) + 1;
  let depth = 0, inString = false, escaped = false, end = -1;
  for (let i = start; i < html.length; i++) {
    const char = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"' && depth > 0) { inString = true; continue; }
    if (char === "{") depth++;
    else if (char === "}" && --depth === 0) { end = i + 1; break; }
  }
  if (end < 0) return null;
  try {
    const data: any = JSON.parse(html.slice(start, end));
    const videos: any[] = [];
    const visit = (value: any) => {
      if (!value || typeof value !== "object") return;
      if (!Array.isArray(value) && value.videoId && value.title && /^[\w-]{11}$/.test(value.videoId)) videos.push(value);
      if (Array.isArray(value)) value.forEach(visit);
      else Object.values(value).forEach(visit);
    };
    visit(data);
    const video = videos.find((item) => item.lengthText?.simpleText) ?? videos[0];
    if (!video) return null;
    const title = typeof video.title.simpleText === "string" ? video.title.simpleText
      : Array.isArray(video.title.runs) ? video.title.runs.map((part: any) => part.text ?? "").join("") : "YouTube result";
    return { id: video.videoId as string, title: title.slice(0, 180) };
  } catch { return null; }
}

async function findYoutubeVideo(query: string) {
  try {
    const response = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36", "Accept-Language": "en-US,en;q=0.9" },
      signal: AbortSignal.timeout(9000),
    });
    return response.ok ? firstVideoFromSearch(await response.text()) : null;
  } catch { return null; }
}

function validPrivateIp(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value)) return false;
  const p = value.split(".").map(Number);
  return p.every((n) => n >= 0 && n <= 255) && (p[0] === 10 || p[0] === 192 && p[1] === 168 || p[0] === 172 && p[1] >= 16 && p[1] <= 31);
}

async function savedTv(): Promise<TvCredentials | null> {
  try {
    const value = JSON.parse(await (await import("node:fs/promises")).readFile(tvCredentialsFile, "utf8")) as TvCredentials;
    return validPrivateIp(value.ip) && typeof value.cert?.key === "string" && typeof value.cert?.cert === "string" ? value : null;
  } catch { return null; }
}

function watchTv(remote: AndroidRemote, session: TvSession) {
  remote.on("secret", () => { if (tvSession === session) session.awaitingCode = true; });
  remote.on("ready", async () => {
    if (tvSession !== session) return;
    session.state = "connected"; session.awaitingCode = false; session.error = undefined;
    if (!session.remote.getCertificate().key) return;
    try {
      const { mkdir, writeFile } = await import("node:fs/promises");
      await mkdir(path.dirname(tvCredentialsFile), { recursive: true });
      await writeFile(tvCredentialsFile, JSON.stringify({ ip: session.ip, cert: remote.getCertificate() }), { encoding: "utf8", mode: 0o600 });
    } catch (error) { console.error("Couldn't save the TV pairing certificate:", error); }
  });
  remote.on("unpaired", () => { if (tvSession === session) { session.state = "error"; session.error = "The TV removed KINGPIN's pairing. Pair it again from the TV page."; } });
  remote.on("error", (error) => { if (tvSession === session && session.state !== "connected") { session.state = "error"; session.error = error.message.slice(0, 180); } });
}

async function startTvPairing(ip: string) {
  if (!validPrivateIp(ip)) throw new Error("Choose a Google TV from the private home-network device list.");
  const discovery = await discoverDevices();
  const device = discovery.devices.find((item) => item.ip === ip && item.services.includes("Android TV pairing"));
  if (!device) throw new Error("That device didn't advertise Android TV pairing. Make sure the TV is awake and scan again.");
  tvSession?.remote.stop();
  const remote = createAndroidRemote(ip, { service_name: "KINGPIN OS", manufacturer: "KINGPIN", model: "KINGPIN OS" });
  const session: TvSession = { ip, remote, state: "pairing", awaitingCode: false };
  tvSession = session;
  watchTv(remote, session);
  void remote.start().then((ok) => {
    if (tvSession === session && !ok && session.state !== "connected") { session.state = "error"; session.error = "The TV pairing was declined or timed out. Start pairing again."; }
  }).catch((error: unknown) => {
    if (tvSession === session) { session.state = "error"; session.error = error instanceof Error ? error.message.slice(0, 180) : "TV pairing failed."; }
  });
  return { status: "pairing", ip, message: "Look at your TV for a six-digit pairing code, then enter it here." };
}

async function ensureTvConnected() {
  if (tvSession?.state === "connected") return tvSession;
  const saved = await savedTv();
  if (!saved) return null;
  if (!tvSession || tvSession.ip !== saved.ip || tvSession.state === "error") {
    tvSession?.remote.stop();
    const remote = createAndroidRemote(saved.ip, { cert: saved.cert, service_name: "KINGPIN OS", manufacturer: "KINGPIN", model: "KINGPIN OS" });
    const session: TvSession = { ip: saved.ip, remote, state: "pairing", awaitingCode: false };
    tvSession = session; watchTv(remote, session);
    void remote.start().then((ok) => { if (tvSession === session && !ok && session.state !== "connected") { session.state = "error"; session.error = "Couldn't reconnect to the TV."; } }).catch((error: unknown) => { if (tvSession === session) { session.state = "error"; session.error = error instanceof Error ? error.message.slice(0, 180) : "Couldn't reconnect to the TV."; } });
  }
  return tvSession;
}

async function findAdb() {
  const candidates = [process.env.ADB_PATH, process.env.ANDROID_HOME && path.join(process.env.ANDROID_HOME, "platform-tools", "adb.exe"), process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Android", "Sdk", "platform-tools", "adb.exe")].filter((item): item is string => !!item);
  for (const candidate of candidates) { try { await access(candidate); return candidate; } catch {} }
  try { const { stdout } = await execFileAsync("where.exe", ["adb.exe"], { windowsHide: true, timeout: 3000 }); return stdout.trim().split(/\r?\n/)[0] || null; } catch { return null; }
}

async function phoneConnection(): Promise<{ ip: string; port: number | null; serial: string | null } | null> {
  try {
    const value = JSON.parse(await (await import("node:fs/promises")).readFile(phoneConnectionFile, "utf8"));
    if (validPrivateIp(value.ip) && (value.port === null || Number.isInteger(value.port) && value.port > 0 && value.port <= 65535)) return { ip: value.ip, port: value.port, serial: value.port ? `${value.ip}:${value.port}` : null };
  } catch {}
  return null;
}

async function wirelessPhoneEndpoints(adb: string): Promise<Array<{ ip: string; port: number }>> {
  try {
    const { stdout } = await execFileAsync(adb, ["mdns", "services"], { windowsHide: true, timeout: 5000, maxBuffer: 16_000 });
    const found = stdout.split(/\r?\n/).filter((line) => line.includes("_adb-tls-connect._tcp"))
      .map((line) => line.match(/(\d{1,3}(?:\.\d{1,3}){3}):([0-9]{1,5})\s*$/))
      .filter((match): match is RegExpMatchArray => !!match && validPrivateIp(match[1]) && Number(match[2]) > 0 && Number(match[2]) <= 65535)
      .map((match) => ({ ip: match[1], port: Number(match[2]) }));
    return [...new Map(found.map((endpoint) => [`${endpoint.ip}:${endpoint.port}`, endpoint])).values()];
  } catch { return []; }
}

async function savePhoneEndpoint(ip: string, port: number | null) {
  const { mkdir, writeFile } = await import("node:fs/promises");
  await mkdir(path.dirname(phoneConnectionFile), { recursive: true });
  await writeFile(phoneConnectionFile, JSON.stringify({ ip, port }), { encoding: "utf8", mode: 0o600 });
}

http.createServer(async (req, res) => {
  const given = Buffer.from(req.headers.authorization ?? "");
  const want = Buffer.from(`Bearer ${TOKEN}`);
  if (given.length !== want.length || !timingSafeEqual(given, want)) { res.writeHead(401).end(); return; }
  const url = new URL(req.url ?? "/", "http://localhost");
  const json = (code: number, body: unknown) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
  try {
    if (req.method === "POST" && ["/phone/pair", "/phone/connect", "/phone/action"].includes(url.pathname)) {
      let raw = "";
      for await (const chunk of req) { raw += chunk; if (raw.length > 2048) return json(413, { error: "Request too large." }); }
      let payload: any;
      try { payload = JSON.parse(raw); } catch { return json(400, { error: "Invalid request." }); }
      const adb = await findAdb();
      if (!adb) return json(503, { error: "Android Platform Tools (ADB) wasn't found on this PC." });
      if (url.pathname === "/phone/pair") {
        const { ip, port, code } = payload ?? {};
        if (!validPrivateIp(ip) || !Number.isInteger(port) || port < 1 || port > 65535 || !/^\d{6}$/.test(code ?? "")) return json(400, { error: "Enter your phone's local IP, pairing port, and six-digit wireless-debugging code." });
        try {
          const { stdout } = await execFileAsync(adb, ["pair", `${ip}:${port}`, code], { windowsHide: true, timeout: 20_000, maxBuffer: 16_000 });
          if (!/successfully paired/i.test(stdout)) return json(409, { error: stdout.trim().slice(0, 240) || "The phone didn't accept pairing. Check the code and port." });
          let connectPort: number | null = null;
          try {
            const { stdout: services } = await execFileAsync(adb, ["mdns", "services"], { windowsHide: true, timeout: 5000, maxBuffer: 16_000 });
            const line = services.split(/\r?\n/).find((item) => item.includes("_adb-tls-connect._tcp") && item.includes(ip));
            const match = line?.match(/:([0-9]{1,5})\s*$/);
            if (match) connectPort = Number(match[1]);
          } catch {}
          await savePhoneEndpoint(ip, connectPort);
          return json(200, { paired: true, ip, connectPort, message: connectPort ? "Phone paired. Connecting…" : "Phone paired. Enter the connection port shown on the Wireless debugging screen." });
        } catch (error: any) { return json(409, { error: String(error?.stderr || error?.stdout || error?.message || "Phone pairing failed.").trim().slice(0, 240) }); }
      }
      if (url.pathname === "/phone/connect") {
        const { ip, port } = payload ?? {};
        if (!validPrivateIp(ip) || !Number.isInteger(port) || port < 1 || port > 65535) return json(400, { error: "Enter the phone's local IP and Wireless debugging connection port." });
        try {
          const { stdout } = await execFileAsync(adb, ["connect", `${ip}:${port}`], { windowsHide: true, timeout: 12_000, maxBuffer: 16_000 });
          if (!/connected to|already connected to/i.test(stdout)) return json(409, { error: stdout.trim().slice(0, 240) || "ADB couldn't connect to the phone." });
          await savePhoneEndpoint(ip, port);
          return json(200, { connected: true, message: "Phone connected over your local Wi-Fi." });
        } catch (error: any) { return json(409, { error: String(error?.stderr || error?.stdout || error?.message || "ADB couldn't connect to the phone.").trim().slice(0, 240) }); }
      }
      const saved = await phoneConnection();
      if (!saved?.serial) return json(409, { error: "Pair and connect your phone first." });
      const serial = saved.serial;
      const actions = new Set(["home", "back", "power", "volume_up", "volume_down", "mute", "play_pause", "media_next", "media_previous", "rewind", "fast_forward", "stop", "settings", "open_youtube", "play_song", "open_app", "close_app"]);
      if (!actions.has(payload?.action)) return json(400, { error: "That phone command isn't supported." });
      const devices = await execFileAsync(adb, ["devices"], { windowsHide: true, timeout: 5000, maxBuffer: 16_000 });
      if (!devices.stdout.split(/\r?\n/).some((line) => line.startsWith(`${serial}\tdevice`))) return json(409, { error: "The phone is offline. Reconnect it on the Devices page." });
      const shell = async (args: string[]) => execFileAsync(adb, ["-s", serial, "shell", ...args], { windowsHide: true, timeout: 8000, maxBuffer: 32_000 });
      switch (payload.action) {
        case "home": await shell(["input", "keyevent", "KEYCODE_HOME"]); break;
        case "back": await shell(["input", "keyevent", "KEYCODE_BACK"]); break;
        case "power": await shell(["input", "keyevent", "KEYCODE_POWER"]); break;
        case "volume_up": await shell(["input", "keyevent", "KEYCODE_VOLUME_UP"]); break;
        case "volume_down": await shell(["input", "keyevent", "KEYCODE_VOLUME_DOWN"]); break;
        case "mute": await shell(["input", "keyevent", "KEYCODE_VOLUME_MUTE"]); break;
        case "play_pause": await shell(["input", "keyevent", "KEYCODE_MEDIA_PLAY_PAUSE"]); break;
        case "media_next": await shell(["input", "keyevent", "KEYCODE_MEDIA_NEXT"]); break;
        case "media_previous": await shell(["input", "keyevent", "KEYCODE_MEDIA_PREVIOUS"]); break;
        case "rewind": await shell(["input", "keyevent", "KEYCODE_MEDIA_REWIND"]); break;
        case "fast_forward": await shell(["input", "keyevent", "KEYCODE_MEDIA_FAST_FORWARD"]); break;
        case "stop": await shell(["input", "keyevent", "KEYCODE_MEDIA_STOP"]); break;
        case "settings": await shell(["am", "start", "-a", "android.settings.SETTINGS"]); break;
        case "open_youtube": case "play_song": {
          const query = typeof payload.query === "string" ? payload.query.trim().slice(0, 160) : "";
          if (payload.action === "play_song" && !query) return json(400, { error: "Tell me which song to play." });
          const video = payload.action === "play_song" ? await findYoutubeVideo(query) : null;
          const target = video ? `https://www.youtube.com/watch?v=${video.id}` : query ? `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}` : "https://www.youtube.com";
          await shell(["am", "start", "-a", "android.intent.action.VIEW", "-d", target]);
          if (video) return json(200, { message: `Opening “${video.title}” in YouTube on your phone.` });
          if (payload.action === "play_song") return json(200, { message: `Opened YouTube results for “${query}” on your phone. Choose a result if playback doesn't start automatically.` });
          break;
        }
        case "open_app": {
          if (typeof payload.app !== "string" || payload.app.length > 100) return json(400, { error: "Enter an app name." });
          const aliases: Record<string, string> = { youtube: "com.google.android.youtube", whatsapp: "com.whatsapp", chrome: "com.android.chrome", spotify: "com.spotify.music", settings: "com.android.settings", camera: "com.android.camera2", instagram: "com.instagram.android", tiktok: "com.zhiliaoapp.musically", facebook: "com.facebook.katana", gmail: "com.google.android.gm", maps: "com.google.android.apps.maps", "youtube music": "com.google.android.apps.youtube.music", messages: "com.google.android.apps.messaging", phone: "com.google.android.dialer" };
          const packageName = aliases[payload.app.trim().toLowerCase()] ?? payload.app.trim();
          if (!/^[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+$/.test(packageName)) return json(400, { error: "Use an app name such as YouTube, WhatsApp, Chrome, Spotify, Camera, or Settings." });
          await shell(["monkey", "-p", packageName, "-c", "android.intent.category.LAUNCHER", "1"]); break;
        }
        case "close_app": {
          const { stdout } = await shell(["dumpsys", "activity", "activities"]);
          const match = stdout.match(/(?:mResumedActivity|topResumedActivity)=?.*?\s([a-zA-Z][\w.]+)\//);
          const packageName = match?.[1];
          if (!packageName || packageName === "com.android.systemui") return json(409, { error: "I couldn't identify a foreground app to close." });
          if (typeof payload.app === "string") {
            const aliases: Record<string, string> = { youtube: "com.google.android.youtube", whatsapp: "com.whatsapp", chrome: "com.android.chrome", spotify: "com.spotify.music", settings: "com.android.settings", camera: "com.android.camera2", instagram: "com.instagram.android", tiktok: "com.zhiliaoapp.musically", facebook: "com.facebook.katana", gmail: "com.google.android.gm", maps: "com.google.android.apps.maps", "youtube music": "com.google.android.apps.youtube.music", messages: "com.google.android.apps.messaging", phone: "com.google.android.dialer" };
            const wanted = aliases[payload.app.toLowerCase()] ?? payload.app;
            if (wanted !== packageName) return json(409, { error: `${payload.app} isn't the app currently open on your phone.` });
          }
          await shell(["am", "force-stop", packageName]); break;
        }
      }
      return json(200, { message: `Sent ${String(payload.action).replaceAll("_", " ")} to your phone.` });
    }
    if (req.method === "POST" && ["/tv/pair", "/tv/pair-code", "/tv/key", "/tv/action"].includes(url.pathname)) {
      let raw = "";
      for await (const chunk of req) { raw += chunk; if (raw.length > 2048) return json(413, { error: "Request too large." }); }
      let payload: any;
      try { payload = JSON.parse(raw); } catch { return json(400, { error: "Invalid request." }); }
      if (url.pathname === "/tv/pair") {
        try { return json(200, await startTvPairing(payload?.ip)); }
        catch (error) { return json(400, { error: error instanceof Error ? error.message : "Couldn't start TV pairing." }); }
      }
      if (url.pathname === "/tv/pair-code") {
        if (!/^[0-9a-f]{6}$/i.test(payload?.code ?? "")) return json(400, { error: "Enter the six-character hexadecimal code shown on your TV (numbers and A–F)." });
        if (!tvSession || !tvSession.awaitingCode || tvSession.state !== "pairing") return json(409, { error: "Start TV pairing first and wait for the code prompt." });
        if (!tvSession.remote.sendCode(payload.code)) return json(400, { error: "The TV rejected that code. Check it and pair again." });
        tvSession.awaitingCode = false;
        return json(200, { message: "Code sent to the TV. Waiting for the secure connection…" });
      }
      if (url.pathname === "/tv/action") {
        const actions = new Set(["home", "back", "play_pause", "power", "volume_up", "volume_down", "mute", "media_next", "media_previous", "rewind", "fast_forward", "stop", "settings", "close_app", "open_app", "play_song"]);
        if (!actions.has(payload?.action)) return json(400, { error: "That TV command isn't supported." });
        const session = await ensureTvConnected();
        if (!session) return json(409, { error: "Pair KINGPIN with the TV first." });
        const deadline = Date.now() + 7000;
        while (session.state === "pairing" && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 150));
        if (session.state !== "connected") return json(409, { error: session.error || "The TV isn't connected. Check that it's on and on the same Wi-Fi." });
        const command = payload.action as string;
        const commands: Record<string, number> = {
          home: RemoteKeyCode.KEYCODE_HOME, back: RemoteKeyCode.KEYCODE_BACK,
          play_pause: RemoteKeyCode.KEYCODE_MEDIA_PLAY_PAUSE, volume_up: RemoteKeyCode.KEYCODE_VOLUME_UP,
          volume_down: RemoteKeyCode.KEYCODE_VOLUME_DOWN, mute: RemoteKeyCode.KEYCODE_VOLUME_MUTE,
          media_next: RemoteKeyCode.KEYCODE_MEDIA_NEXT, media_previous: RemoteKeyCode.KEYCODE_MEDIA_PREVIOUS,
          rewind: RemoteKeyCode.KEYCODE_MEDIA_REWIND, fast_forward: RemoteKeyCode.KEYCODE_MEDIA_FAST_FORWARD,
          stop: RemoteKeyCode.KEYCODE_MEDIA_STOP, settings: RemoteKeyCode.KEYCODE_SETTINGS,
        };
        if (command === "power") session.remote.sendPower();
        else if (command === "home" || command === "close_app") session.remote.sendKey(RemoteKeyCode.KEYCODE_HOME);
        else if (command === "open_app") {
          const links: Record<string, string> = { youtube: "https://www.youtube.com", netflix: "https://www.netflix.com", spotify: "https://open.spotify.com" };
          const app = typeof payload.app === "string" ? payload.app.toLowerCase().trim() : "";
          if (!links[app]) return json(400, { error: "TV app shortcuts currently support YouTube, Netflix, and Spotify." });
          session.remote.sendAppLink(links[app]);
        } else if (command === "play_song") {
          const query = typeof payload.query === "string" ? payload.query.trim().slice(0, 160) : "";
          if (!query) return json(400, { error: "Tell me which song to play." });
          const video = await findYoutubeVideo(query);
          const target = video ? `https://www.youtube.com/watch?v=${video.id}` : `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
          session.remote.sendAppLink(target);
          return json(200, { message: video ? `Opening “${video.title}” on YouTube on your TV.` : `Opened YouTube results for “${query}” on your TV.` });
        } else session.remote.sendKey(commands[command]);
        return json(200, { message: `Sent ${command.replaceAll("_", " ")} to your TV.` });
      }
      const keyCodes: Record<string, number> = {
        up: RemoteKeyCode.KEYCODE_DPAD_UP, down: RemoteKeyCode.KEYCODE_DPAD_DOWN,
        left: RemoteKeyCode.KEYCODE_DPAD_LEFT, right: RemoteKeyCode.KEYCODE_DPAD_RIGHT,
        select: RemoteKeyCode.KEYCODE_DPAD_CENTER, home: RemoteKeyCode.KEYCODE_HOME,
        back: RemoteKeyCode.KEYCODE_BACK, play_pause: RemoteKeyCode.KEYCODE_MEDIA_PLAY_PAUSE,
        next: RemoteKeyCode.KEYCODE_MEDIA_NEXT, previous: RemoteKeyCode.KEYCODE_MEDIA_PREVIOUS,
        volume_up: RemoteKeyCode.KEYCODE_VOLUME_UP, volume_down: RemoteKeyCode.KEYCODE_VOLUME_DOWN,
        mute: RemoteKeyCode.KEYCODE_VOLUME_MUTE,
      };
      if (payload?.key !== "power" && !Object.prototype.hasOwnProperty.call(keyCodes, payload?.key)) return json(400, { error: "That TV remote button isn't supported." });
      const session = await ensureTvConnected();
      if (!session) return json(409, { error: "Pair KINGPIN with the TV first." });
      const deadline = Date.now() + 7000;
      while (session.state === "pairing" && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 150));
      if (session.state !== "connected") return json(409, { error: session.error || "The TV isn't connected. Check that it's on and on the same Wi-Fi." });
      if (payload.key === "power") session.remote.sendPower();
      else session.remote.sendKey(keyCodes[payload.key]);
      return json(200, { message: `Sent ${payload.key.replaceAll("_", " ")} to your TV.` });
    }
    if (req.method === "POST" && url.pathname === "/open-briefing") {
      if (os.platform() !== "win32") return json(501, { error: "Automatic news page opening is currently supported on Windows only." });
      const urls = [
        "https://news.google.com/search?q=latest%20news%20Kenya&hl=en-KE&gl=KE&ceid=KE%3Aen",
        "https://news.google.com/search?q=latest%20world%20news&hl=en&gl=US&ceid=US%3Aen",
        "https://news.google.com/search?q=latest%20technology%20news&hl=en&gl=US&ceid=US%3Aen",
      ];
      const commands = urls.map((target) => `Start-Process -FilePath '${target}'`).join("; ");
      await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", commands], { windowsHide: true, timeout: 8000, maxBuffer: 32_000 });
      return json(200, { message: "Opened Kenya, world, and technology news pages." });
    }
    if (req.method === "POST" && (url.pathname === "/open-app" || url.pathname === "/create-spreadsheet")) {
      if (os.platform() !== "win32") return json(501, { error: "App launching is currently supported on Windows only." });
      let raw = "";
      const maxBody = url.pathname === "/create-spreadsheet" ? 160_000 : 2048;
      for await (const chunk of req) { raw += chunk; if (raw.length > maxBody) return json(413, { error: "Request too large." }); }
      let payload: any;
      try { payload = JSON.parse(raw); } catch { return json(400, { error: "Invalid request." }); }
      if (url.pathname === "/create-spreadsheet") {
        const headers: unknown = payload?.headers, rows: unknown = payload?.rows, title: unknown = payload?.title;
        if (typeof title !== "string" || !Array.isArray(headers) || headers.length < 1 || headers.length > 12 || !headers.every((x: unknown) => typeof x === "string" && x.length <= 80) || !Array.isArray(rows) || rows.length > 40 || !rows.every((r: unknown) => Array.isArray(r) && r.length === headers.length && r.every((x: unknown) => typeof x === "string" && x.length <= 240))) return json(400, { error: "The table is too large or has uneven rows. Keep it under 40 rows and 12 columns." });
        const quote = (value: string) => {
          const safe = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value;
          return `"${safe.replaceAll('"', '""')}"`;
        };
        const csv = `\uFEFF${[headers, ...rows].map((row: string[]) => row.map(quote).join(",")).join("\r\n")}`;
        const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "table";
        const directory = path.join(os.homedir(), "Documents", "KINGPIN OS", "Exports");
        await mkdir(directory, { recursive: true });
        const file = path.join(directory, `kingpin-${new Date().toISOString().replace(/[:.]/g, "-")}-${slug}.csv`);
        await writeFile(file, csv, { flag: "wx" });
        const opener = spawn("explorer.exe", [file], { detached: true, stdio: "ignore", windowsHide: true });
        await new Promise<void>((resolve, reject) => { opener.once("spawn", resolve); opener.once("error", reject); });
        opener.unref();
        return json(200, { message: `Created ${path.basename(file)} and opened it in your default spreadsheet app.`, file });
      }
      const app: unknown = payload?.app;
      if (typeof app !== "string" || !app.trim() || app.length > 80) return json(400, { error: "Enter the name of an installed app." });
      if (app.trim().toLowerCase() === "youtube") {
        await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Start-Process -FilePath 'https://www.youtube.com'"], { windowsHide: true, timeout: 8000, maxBuffer: 32_000 });
        return json(200, { message: "Opened YouTube in your browser." });
      }
      const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress"], { windowsHide: true, timeout: 8000, maxBuffer: 512_000 });
      const parsed: unknown = JSON.parse(stdout || "[]");
      const apps = Array.isArray(parsed) ? parsed : [parsed];
      const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
      const aliases: Record<string, string[]> = {
        vscode: ["visualstudiocode", "vscode"], "visualstudiocode": ["visualstudiocode"],
        chrome: ["googlechrome", "chrome"], edge: ["microsoftedge", "edge"],
        browser: ["microsoftedge", "googlechrome", "firefox", "brave"],
        explorer: ["fileexplorer", "explorer"], "fileexplorer": ["fileexplorer", "explorer"],
        notepad: ["notepad"], calculator: ["calculator"],
      };
      const target = normalize(app.trim());
      const candidates = aliases[target] ?? [target];
      const catalog = apps.filter((item: any) => item && typeof item.Name === "string" && typeof item.AppID === "string");
      const entry = catalog.find((item: any) => candidates.includes(normalize(item.Name)))
        ?? catalog.find((item: any) => candidates.some((candidate) => normalize(item.Name).startsWith(candidate) || candidate.startsWith(normalize(item.Name))));
      if (!entry) return json(404, { error: `I couldn't find “${app}” in the Windows Start menu. Check the app name or pin it there, then try again.` });
      // AppID is read from Windows' installed Start menu catalog and single-quote escaped.
      const appId = entry.AppID.replaceAll("'", "''");
      const launchScript = `if (Test-Path -LiteralPath '${appId}') { Start-Process -FilePath '${appId}' } else { Start-Process -FilePath explorer.exe -ArgumentList 'shell:AppsFolder\\${appId}' }`;
      await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", launchScript], { windowsHide: true, timeout: 8000, maxBuffer: 32_000 });
      return json(200, { message: `Opened ${entry.Name}.` });
    }
    if (req.method === "POST" && (url.pathname === "/close-app" || url.pathname === "/create-webpage" || url.pathname === "/youtube-search")) {
      if (os.platform() !== "win32") return json(501, { error: "Desktop actions are currently supported on Windows only." });
      let raw = "";
      for await (const chunk of req) { raw += chunk; if (raw.length > 60_000) return json(413, { error: "Request too large." }); }
      let payload: any;
      try { payload = JSON.parse(raw); } catch { return json(400, { error: "Invalid request." }); }
      if (url.pathname === "/close-app") {
        const app: unknown = payload?.app;
        if (typeof app !== "string" || !app.trim() || app.length > 80) return json(400, { error: "Enter the name of the app to close." });
        // Ask matching app windows to close normally so their own unsaved-work prompts remain available.
        const lowerApp = app.trim().toLowerCase();
        const processAliases: Record<string, string[]> = {
          edge: ["msedge"], chrome: ["chrome"], firefox: ["firefox"], brave: ["brave"],
          vscode: ["code"], "vs code": ["code"], "visual studio code": ["code"],
          whatsapp: ["whatsapp"], outlook: ["outlook"], excel: ["excel"],
          word: ["winword"], "microsoft word": ["winword"], powerpoint: ["powerpnt"],
          teams: ["msteams", "teams"], "microsoft teams": ["msteams", "teams"],
          steam: ["steam"], discord: ["discord"], spotify: ["spotify"], zoom: ["zoom"],
          slack: ["slack"], vlc: ["vlc"], obs: ["obs"],
          notepad: ["notepad"], calculator: ["calculator"],
        };
        const terms = [app.trim(), ...(processAliases[lowerApp] ?? [])].map((term) => `'${term.replaceAll("'", "''")}'`).join(",");
        const script = `$terms=@(${terms}); $matches=Get-Process | Where-Object { if ($_.MainWindowHandle -eq 0) { return $false }; foreach ($term in $terms) { if ($_.ProcessName.IndexOf($term,[StringComparison]::OrdinalIgnoreCase) -ge 0 -or $_.MainWindowTitle.IndexOf($term,[StringComparison]::OrdinalIgnoreCase) -ge 0) { return $true } }; return $false }; $out=@($matches | ForEach-Object { [pscustomobject]@{Id=$_.Id; Name=$_.ProcessName; Title=$_.MainWindowTitle} }); $out | ConvertTo-Json -Compress`;
        const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, timeout: 8000, maxBuffer: 32_000 });
        let found: any;
        try { found = JSON.parse(stdout || "[]"); } catch { found = []; }
        const processes = Array.isArray(found) ? found : found ? [found] : [];
        const protectedNames = new Set(["winlogon", "csrss", "services", "lsass", "smss", "system", "registry", "dwm"]);
        const closable = processes.filter((item: any) => item && Number.isInteger(item.Id) && !protectedNames.has(String(item.Name).toLowerCase()));
        if (!closable.length) return json(404, { error: `I couldn't find an open app window named “${app}”.` });
        const ids = closable.map((item: any) => item.Id).join(",");
        const closeScript = `@(${ids}) | ForEach-Object { $p=Get-Process -Id $_ -ErrorAction SilentlyContinue; if ($p) { [pscustomobject]@{Name=$p.ProcessName; Closed=$p.CloseMainWindow()} } } | ConvertTo-Json -Compress`;
        const { stdout: closedOutput } = await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", closeScript], { windowsHide: true, timeout: 8000, maxBuffer: 32_000 });
        let closed: any;
        try { closed = JSON.parse(closedOutput || "[]"); } catch { closed = null; }
        const outcomes = Array.isArray(closed) ? closed : closed ? [closed] : [];
        const count = outcomes.filter((item: any) => item?.Closed).length;
        if (!count) return json(409, { error: `${closable[0].Name} did not accept a normal close request. It may have unsaved work or a dialog open.` });
        return json(200, { message: `Sent a normal close request to ${count} ${count === 1 ? "window" : "windows"} for ${app}. Save any unsaved work if Windows asks.` });
      }
      if (url.pathname === "/youtube-search") {
        const query: unknown = payload?.query;
        if (typeof query !== "string" || !query.trim() || query.length > 200) return json(400, { error: "Say what you want to find on YouTube." });
        let video: ReturnType<typeof firstVideoFromSearch> = null;
        try {
          const response = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(query.trim())}`, {
            headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36", "Accept-Language": "en-US,en;q=0.9" },
            signal: AbortSignal.timeout(9000),
          });
          if (response.ok) video = firstVideoFromSearch(await response.text());
        } catch {}
        const target = video
          ? `https://www.youtube.com/watch?v=${video.id}&autoplay=1`
          : `https://www.youtube.com/results?search_query=${encodeURIComponent(query.trim())}`;
        await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `Start-Process -FilePath '${target.replaceAll("'", "''")}'`], { windowsHide: true, timeout: 8000, maxBuffer: 32_000 });
        return json(200, { message: video
          ? `I found “${video.title}” and opened it with autoplay requested. If YouTube blocks autoplay, press Play in the browser.`
          : `I couldn't identify a track automatically, so I opened YouTube results for “${query.trim()}”.` });
      }
      const title: unknown = payload?.title, html: unknown = payload?.html;
      if (typeof title !== "string" || !title.trim() || title.length > 100 || typeof html !== "string" || !html.trim() || html.length > 50_000 || !/<html[\s>]/i.test(html)) return json(400, { error: "The webpage needs a title and valid HTML document under 50 KB." });
      const directory = path.join(os.homedir(), "Documents", "KINGPIN OS", "Projects");
      await mkdir(directory, { recursive: true });
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "webpage";
      const file = path.join(directory, `${slug}-${new Date().toISOString().replace(/[:.]/g, "-")}.html`);
      await writeFile(file, html, { flag: "wx" });
      try {
        await execFileAsync("code", ["--new-window", file], { windowsHide: true, timeout: 8000, maxBuffer: 32_000 });
        return json(200, { message: `Created ${path.basename(file)} and opened it in Visual Studio Code.`, file });
      } catch {
        const codePaths = [
          path.join(os.homedir(), "AppData", "Local", "Programs", "Microsoft VS Code", "Code.exe"),
          "C:\\Program Files\\Microsoft VS Code\\Code.exe",
        ];
        for (const executable of codePaths) {
          try {
            await access(executable);
            const editor = spawn(executable, ["--new-window", file], { detached: true, stdio: "ignore", windowsHide: true });
            await new Promise<void>((resolve, reject) => { editor.once("spawn", resolve); editor.once("error", reject); });
            editor.unref();
            return json(200, { message: `Created ${path.basename(file)} and opened it in Visual Studio Code.`, file });
          } catch {}
        }
        const openTarget = file.replaceAll("'", "''");
        await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `Start-Process -FilePath '${openTarget}'`], { windowsHide: true, timeout: 8000, maxBuffer: 32_000 });
        return json(200, { message: `Created ${path.basename(file)}. VS Code wasn't found in its usual install locations, so Windows opened the file with its default app.`, file });
      }
    }
    if (req.method !== "GET") { res.writeHead(405).end(); return; }
    switch (url.pathname) {
      case "/metrics": return json(200, await metrics());
      case "/network": return json(200, await networkInfo());
      case "/phone/status": {
        const saved = await phoneConnection();
        const adb = await findAdb();
        if (!saved) return json(200, { paired: false, connected: false, adbAvailable: !!adb });
        if (!adb) return json(200, { paired: true, connected: false, ip: saved.ip, adbAvailable: false });
        const list = await execFileAsync(adb, ["devices"], { windowsHide: true, timeout: 5000, maxBuffer: 16_000 }).catch(() => ({ stdout: "" }));
        let ip = saved.ip, port = saved.port;
        let connected = !!saved.serial && list.stdout.split(/\r?\n/).some((line) => line.startsWith(`${saved.serial}\tdevice`));
        let message: string | undefined;
        if (!connected) {
          const endpoints = await wirelessPhoneEndpoints(adb);
          const sameIp = endpoints.filter((endpoint) => endpoint.ip === saved.ip);
          const endpoint = sameIp.length === 1 ? sameIp[0] : sameIp.length === 0 && endpoints.length === 1 ? endpoints[0] : null;
          if (endpoint) {
            try {
              const result = await execFileAsync(adb, ["connect", `${endpoint.ip}:${endpoint.port}`], { windowsHide: true, timeout: 12_000, maxBuffer: 16_000 });
              connected = /connected to|already connected to/i.test(result.stdout);
              if (connected) {
                ip = endpoint.ip; port = endpoint.port;
                await savePhoneEndpoint(ip, port);
                message = `Phone reconnected at ${ip}.`;
              }
            } catch {}
          }
          if (!connected) message = endpoints.length > 1
            ? "Wireless debugging found multiple devices. Check the phone’s current IP and connection port, then reconnect."
            : "The phone’s Wi-Fi address or connection port may have changed. Keep Wireless debugging on and scan again.";
        }
        return json(200, { paired: true, connected, ip, connectPort: port, adbAvailable: true, ...(message ? { message } : {}) });
      }
      case "/tv/status": {
        const saved = await savedTv();
        const session = saved ? await ensureTvConnected() : tvSession;
        return json(200, { paired: !!saved, ip: session?.ip ?? null, state: session?.state ?? "unpaired", awaitingCode: session?.awaitingCode ?? false, error: session?.error ?? null });
      }
      case "/devices": return json(200, await discoverDevices());
      case "/ports": return json(200, await portCheck());
      case "/dns": {
        const out = await dnsLookup(url.searchParams.get("name") ?? "", url.searchParams.get("type") ?? "A");
        return out ? json(200, out) : json(400, { error: "Invalid lookup" });
      }
      default: res.writeHead(404).end();
    }
  } catch (error) {
    console.error("Local agent request failed:", error);
    if (url.pathname === "/open-app") return json(500, { error: "Windows couldn't start that app. Open it once from the Start menu, then try again." });
    if (url.pathname === "/open-briefing") return json(500, { error: "Windows couldn't open the briefing pages. You can still use the dashboard headlines." });
    res.writeHead(500).end();
  }
}).listen(PORT, "127.0.0.1", () => console.log(`KINGPIN OS agent on 127.0.0.1:${PORT} (${os.platform()})`));
