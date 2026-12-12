import { useEffect, useState, type FormEvent } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Cast, Check, CornerDownLeft, FastForward, Home, RefreshCw, Rewind, RotateCw, Router, Settings, SkipBack, SkipForward, Smartphone, Tv, Volume2, VolumeX, Wifi } from "lucide-react";

type Api = (path: string, body?: unknown, method?: string) => Promise<any>;
type Device = { ip: string; hostname: string | null; mac: string | null; state: string; services: string[] };
type TvStatus = { paired?: boolean; ip?: string | null; state?: string; awaitingCode?: boolean; error?: string | null };
type PhoneStatus = { paired?: boolean; connected?: boolean; ip?: string; connectPort?: number | null; adbAvailable?: boolean; message?: string };
const card = "rounded-xl border border-line bg-panel p-4";

export default function Devices({ api }: { api: Api }) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [scannedAt, setScannedAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [available, setAvailable] = useState(true);
  const [tv, setTv] = useState<TvStatus>({ state: "unpaired" });
  const [pin, setPin] = useState("");
  const [tvMessage, setTvMessage] = useState("");
  const [tvBusy, setTvBusy] = useState(false);
  const [phone, setPhone] = useState<PhoneStatus>({ adbAvailable: false });
  const [phoneIp, setPhoneIp] = useState("");
  const [pairPort, setPairPort] = useState("");
  const [connectPort, setConnectPort] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [phoneApp, setPhoneApp] = useState("");
  const [phoneSong, setPhoneSong] = useState("");
  const [phoneMessage, setPhoneMessage] = useState("");
  const [phoneBusy, setPhoneBusy] = useState(false);

  async function scan() {
    setBusy(true); setError("");
    try {
      const result = await api("/network/devices");
      setAvailable(result.available !== false);
      if (result.available === false) throw new Error("KINGPIN's local network agent isn't connected.");
      setDevices(result.data?.devices ?? []);
      setScannedAt(result.data?.scannedAt ?? new Date().toISOString());
      const status = await api("/network/devices/tv/status");
      if (status.available && status.data) setTv(status.data);
      const phoneStatus = await api("/network/devices/phone/status");
      if (phoneStatus.available && phoneStatus.data) { setPhone(phoneStatus.data); if (phoneStatus.data.ip) setPhoneIp(phoneStatus.data.ip); if (phoneStatus.data.connectPort) setConnectPort(String(phoneStatus.data.connectPort)); if (phoneStatus.data.message) setPhoneMessage(phoneStatus.data.message); }
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  useEffect(() => { void scan(); }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      api("/network/devices/phone/status").then((result) => {
        if (!result.available || !result.data) return;
        setPhone(result.data);
        if (result.data.ip) setPhoneIp(result.data.ip);
        if (result.data.connectPort) setConnectPort(String(result.data.connectPort));
        if (result.data.message) setPhoneMessage(result.data.message);
      }).catch(() => {});
    }, 10000);
    return () => window.clearInterval(timer);
  }, [api]);

  useEffect(() => {
    if (tv.state !== "pairing") return;
    const timer = window.setInterval(() => {
      api("/network/devices/tv/status").then((result) => { if (result.available && result.data) setTv(result.data); }).catch(() => {});
    }, 1200);
    return () => window.clearInterval(timer);
  }, [tv.state]);

  async function pairTv(ip: string) {
    setTvBusy(true); setTvMessage(""); setPin("");
    try {
      const result = await api("/network/devices/tv/pair", { ip });
      if (result.error) throw new Error(result.error);
      setTv({ ...(result.data ?? {}), state: "pairing", ip });
      setTvMessage("A six-character code should appear on your TV. Enter it here to approve KINGPIN.");
    } catch (e) { setTvMessage((e as Error).message); }
    finally { setTvBusy(false); }
  }

  async function submitPin(event: FormEvent) {
    event.preventDefault(); setTvBusy(true); setTvMessage("");
    try {
      const result = await api("/network/devices/tv/pair-code", { code: pin });
      if (result.error) throw new Error(result.error);
      setTvMessage(result.data?.message ?? "Waiting for the TV to connect…"); setPin("");
    } catch (e) { setTvMessage((e as Error).message); }
    finally { setTvBusy(false); }
  }

  async function sendTvKey(key: string) {
    setTvBusy(true); setTvMessage("");
    try {
      const result = await api("/network/devices/tv/key", { key });
      if (result.error) throw new Error(result.error);
      setTvMessage(result.data?.message ?? "Sent to the TV.");
    } catch (e) { setTvMessage((e as Error).message); }
    finally { setTvBusy(false); }
  }

  async function tvAction(action: string, extra: Record<string, string> = {}) {
    setTvBusy(true); setTvMessage("");
    try {
      const result = await api("/network/devices/tv/action", { action, ...extra });
      if (result.error) throw new Error(result.error);
      setTvMessage(result.data?.message ?? "Sent to your TV.");
    } catch (e) { setTvMessage((e as Error).message); }
    finally { setTvBusy(false); }
  }

  async function reconnectTv() {
    setTvBusy(true); setTvMessage("");
    try {
      const result = await api("/network/devices/tv/status");
      if (result.available === false) throw new Error("KINGPIN's local agent isn't connected.");
      setTv(result.data ?? { state: "unpaired" });
      if (result.data?.error) setTvMessage(result.data.error);
    } catch (e) { setTvMessage((e as Error).message); }
    finally { setTvBusy(false); }
  }

  async function pairPhone(event: FormEvent) {
    event.preventDefault(); setPhoneBusy(true); setPhoneMessage("");
    try {
      const result = await api("/network/devices/phone/pair", { ip: phoneIp.trim(), port: Number(pairPort), code: phoneCode });
      if (result.error) throw new Error(result.error);
      setPhoneMessage(result.data?.message ?? "Phone paired."); setPhoneCode("");
      if (result.data?.connectPort) {
        setConnectPort(String(result.data.connectPort));
        const connected = await api("/network/devices/phone/connect", { ip: phoneIp.trim(), port: result.data.connectPort });
        if (connected.error) throw new Error(connected.error);
        setPhone(connected.data ?? { paired: true, connected: true, ip: phoneIp.trim(), adbAvailable: true });
        setPhoneMessage(connected.data?.message ?? "Phone connected.");
      } else setPhone({ ...phone, paired: true, connected: false, ip: phoneIp.trim(), adbAvailable: true });
    } catch (e) { setPhoneMessage((e as Error).message); }
    finally { setPhoneBusy(false); }
  }

  async function connectPhone(event: FormEvent) {
    event.preventDefault(); setPhoneBusy(true); setPhoneMessage("");
    try {
      const result = await api("/network/devices/phone/connect", { ip: phoneIp.trim(), port: Number(connectPort) });
      if (result.error) throw new Error(result.error);
      setPhone(result.data ?? { paired: true, connected: true, ip: phoneIp.trim(), adbAvailable: true });
      setPhoneMessage(result.data?.message ?? "Phone connected.");
    } catch (e) { setPhoneMessage((e as Error).message); }
    finally { setPhoneBusy(false); }
  }

  async function phoneAction(action: string, extra: Record<string, string> = {}) {
    setPhoneBusy(true); setPhoneMessage("");
    try {
      const result = await api("/network/devices/phone/action", { action, ...extra });
      if (result.error) throw new Error(result.error);
      setPhoneMessage(result.data?.message ?? "Sent to your phone.");
    } catch (e) { setPhoneMessage((e as Error).message); }
    finally { setPhoneBusy(false); }
  }

  return <div className="space-y-4">
    <section className={`${card} relative overflow-hidden`}>
      <div className="pointer-events-none absolute -right-8 -top-12 h-40 w-40 rounded-full bg-kp/10 blur-3xl" />
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl border border-kp/30 bg-kp/10 text-kp"><Router size={20} /></span><div><h2 className="font-semibold">Your local devices</h2><p className="mt-1 text-sm text-muted">Read-only scan of devices already visible on your home network.</p></div></div>
        <button onClick={() => void scan()} disabled={busy} className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm hover:border-kp/50 disabled:opacity-50"><RefreshCw size={14} className={busy ? "animate-spin" : ""} />{busy ? "Scanning…" : "Scan again"}</button>
      </div>
      {scannedAt && <p className="relative mt-3 text-[11px] text-muted">Last scan: {new Date(scannedAt).toLocaleTimeString()}</p>}
    </section>

    {error && <p role="alert" className="text-sm text-kp">{error}</p>}
    {!available && <p className="text-xs text-muted">Start the KINGPIN local agent to discover devices.</p>}

    <section className={`${card} space-y-3`}>
      <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-lg border border-kp/20 bg-kp/5 text-kp"><Smartphone size={18} /></span><div><h2 className="font-medium">Infinix Hot 50i</h2><p className="mt-1 text-xs text-muted">Android phone · connect over your private Wi-Fi</p></div><span className={`ml-auto rounded-full border px-2 py-1 text-[10px] ${phone.connected ? "border-emerald-400/20 text-emerald-300" : "border-line text-muted"}`}>{phone.connected ? "Connected" : phone.paired ? "Paired · reconnect" : "Not paired"}</span></div>
      {!phone.connected && !phone.adbAvailable && <p className="text-xs text-muted">Android Platform Tools (ADB) isn't available in the installed Android SDK.</p>}
      {!phone.connected && phone.adbAvailable && <>
        <details className="rounded-lg border border-line/70 bg-ink/40 p-3"><summary className="cursor-pointer text-xs font-medium">One-time phone setup (Android)</summary><ol className="mt-2 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-muted"><li>On the phone, open Settings → About phone and tap Build number seven times to enable Developer options.</li><li>Open Developer options → Wireless debugging and turn it on. Keep the phone and PC on the same Wi-Fi.</li><li>Tap Pair device with pairing code. Enter the phone's displayed IP, pairing port, and six-digit code below.</li><li>If KINGPIN can't find the connection port automatically, enter the separate IP:port shown on the main Wireless debugging screen.</li></ol><p className="mt-2 text-[10px] text-muted">Pairing is approved on the phone and can be revoked later by turning Wireless debugging off or revoking debugging authorizations.</p></details>
        {!phone.paired ? <form onSubmit={(event) => void pairPhone(event)} className="grid gap-2 sm:grid-cols-4"><input required value={phoneIp} onChange={(event) => setPhoneIp(event.target.value)} placeholder="Phone IP (192.168.x.x)" aria-label="Phone IP" list="device-ips" className={`${card} font-mono text-xs`} /><datalist id="device-ips">{devices.map((device) => <option key={device.ip} value={device.ip}>{device.hostname ?? "Local device"}</option>)}</datalist><input required type="number" min={1} max={65535} value={pairPort} onChange={(event) => setPairPort(event.target.value)} placeholder="Pairing port" aria-label="Wireless debugging pairing port" className={`${card} text-xs`} /><input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={phoneCode} onChange={(event) => setPhoneCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit code" aria-label="Phone pairing code" className={`${card} font-mono text-xs`} /><button disabled={phoneBusy || phoneCode.length !== 6} className="rounded-md bg-kp px-3 py-2 text-xs font-medium disabled:opacity-50">{phoneBusy ? "Pairing…" : "Pair phone"}</button></form>
          : <form onSubmit={(event) => void connectPhone(event)} className="flex flex-wrap items-end gap-2"><label className="text-xs text-muted">Connection port from Wireless debugging<input required type="number" min={1} max={65535} value={connectPort} onChange={(event) => setConnectPort(event.target.value)} className={`${card} mt-1 block w-40 text-xs`} /></label><button disabled={phoneBusy} className="rounded-md bg-kp px-3 py-2 text-xs font-medium disabled:opacity-50">Connect phone</button></form>}
      </>}
      {phone.connected && <div className="space-y-3"><div className="flex flex-wrap gap-1.5">{[["home", "Home"], ["back", "Back"], ["volume_down", "Volume −"], ["mute", "Mute"], ["volume_up", "Volume +"], ["play_pause", "Play / pause"], ["media_previous", "Previous"], ["media_next", "Next"], ["settings", "Settings"]].map(([action, label]) => <button key={action} disabled={phoneBusy} onClick={() => void phoneAction(action)} className="rounded-md border border-line px-2.5 py-1.5 text-xs hover:border-kp disabled:opacity-50">{label}</button>)}</div><div><p className="mb-1.5 text-[10px] uppercase tracking-wider text-muted">Quick launch</p><div className="flex flex-wrap gap-1.5">{["WhatsApp", "YouTube", "Spotify", "Chrome", "Maps", "Camera"].map((app) => <button key={app} disabled={phoneBusy} onClick={() => void phoneAction("open_app", { app })} className="rounded-md border border-kp/20 bg-kp/5 px-2.5 py-1.5 text-xs hover:border-kp disabled:opacity-50">{app}</button>)}</div></div><div className="flex flex-wrap gap-2"><form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); if (phoneApp.trim()) void phoneAction("open_app", { app: phoneApp.trim() }); }}><input value={phoneApp} onChange={(event) => setPhoneApp(event.target.value)} placeholder="App name or package" className={`${card} min-w-40 py-2 text-xs`} /><button disabled={phoneBusy} className="rounded-md border border-kp/35 px-3 text-xs text-kp disabled:opacity-50">Open app</button></form><button disabled={phoneBusy} onClick={() => void phoneAction("close_app")} className="rounded-md border border-line px-3 py-2 text-xs disabled:opacity-50">Close current app</button></div><form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); if (phoneSong.trim()) void phoneAction("play_song", { query: phoneSong.trim() }); }}><input value={phoneSong} onChange={(event) => setPhoneSong(event.target.value)} placeholder="Song or artist for YouTube" className={`${card} min-w-40 flex-1 py-2 text-xs`} /><button disabled={phoneBusy || !phoneSong.trim()} className="rounded-md border border-kp/35 px-3 text-xs text-kp disabled:opacity-50">Play on phone</button></form></div>}
      {phoneMessage && <p role="status" className="text-xs text-muted">{phoneMessage}</p>}
    </section>

    {devices.length > 0 ? <section className="grid gap-3 md:grid-cols-2">
      {devices.map((device) => {
        const isTv = device.services.some((service) => service.includes("Google Cast") || service.includes("Android TV"));
        const Icon = isTv ? Tv : device.hostname?.toLowerCase().includes("android") ? Smartphone : Wifi;
        return <article key={device.ip} className={`${card} kp-card-hover`}>
          <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-kp/20 bg-kp/5 text-kp"><Icon size={18} /></span><div className="min-w-0"><h3 className="truncate font-medium">{device.hostname || (isTv ? "TV / Cast device" : "Network device")}</h3><p className="mt-1 font-mono text-xs text-muted">{device.ip}</p></div></div><span className="rounded-full border border-emerald-400/20 bg-emerald-400/5 px-2 py-1 text-[10px] text-emerald-300">{device.state}</span></div>
          {device.mac && <p className="mt-3 text-[11px] text-muted">MAC · {device.mac}</p>}
          {device.services.length > 0 ? <div className="mt-3 flex flex-wrap gap-1.5">{device.services.map((service) => <span key={service} className="inline-flex items-center gap-1 rounded-md border border-cyan-300/15 bg-cyan-300/5 px-2 py-1 text-[10px] text-cyan-100/75"><Cast size={11} />{service}</span>)}</div> : <p className="mt-3 text-[11px] text-muted">Device is visible; no supported TV control service answered yet.</p>}
          {device.services.includes("Android TV pairing") && <div className="mt-4 border-t border-line/70 pt-3">
            {tv.paired && tv.ip === device.ip && tv.state === "connected" ? <>
              <p className="mb-3 flex items-center gap-1.5 text-xs text-emerald-300"><Check size={13} /> KINGPIN paired with your Google TV</p>
              <div className="grid max-w-64 grid-cols-3 gap-1.5">
                <span /><button disabled={tvBusy} onClick={() => void sendTvKey("up")} aria-label="TV up" className="rounded-md border border-line p-2 hover:border-kp disabled:opacity-50"><ArrowUp size={16} className="mx-auto" /></button><span />
                <button disabled={tvBusy} onClick={() => void sendTvKey("left")} aria-label="TV left" className="rounded-md border border-line p-2 hover:border-kp disabled:opacity-50"><ArrowLeft size={16} className="mx-auto" /></button><button disabled={tvBusy} onClick={() => void sendTvKey("select")} aria-label="TV select" className="rounded-md bg-kp/15 p-2 text-kp hover:bg-kp/25 disabled:opacity-50"><CornerDownLeft size={16} className="mx-auto" /></button><button disabled={tvBusy} onClick={() => void sendTvKey("right")} aria-label="TV right" className="rounded-md border border-line p-2 hover:border-kp disabled:opacity-50"><ArrowRight size={16} className="mx-auto" /></button>
                <span /><button disabled={tvBusy} onClick={() => void sendTvKey("down")} aria-label="TV down" className="rounded-md border border-line p-2 hover:border-kp disabled:opacity-50"><ArrowDown size={16} className="mx-auto" /></button><span />
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">{[["home", "Home", Home], ["back", "Back", RotateCw], ["play_pause", "Play / pause", Check], ["media_previous", "Previous", SkipBack], ["rewind", "Rewind", Rewind], ["stop", "Stop", Check], ["fast_forward", "Fast forward", FastForward], ["media_next", "Next", SkipForward], ["volume_down", "Volume down", Volume2], ["mute", "Mute", VolumeX], ["volume_up", "Volume up", Volume2], ["settings", "Settings", Settings]].map(([key, label, Icon]: any) => <button key={key} disabled={tvBusy} onClick={() => void tvAction(key)} title={label} aria-label={label} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1.5 text-[10px] hover:border-kp disabled:opacity-50"><Icon size={13} />{label}</button>)}<button disabled={tvBusy} onClick={() => void sendTvKey("power")} className="rounded-md border border-kp/35 px-2 py-1.5 text-[10px] text-kp hover:bg-kp/10 disabled:opacity-50">Power</button></div>
              <div className="mt-3 border-t border-line/70 pt-3"><p className="mb-1.5 text-[10px] uppercase tracking-wider text-muted">TV apps</p><div className="flex flex-wrap gap-1.5">{["YouTube", "Netflix", "Spotify"].map((app) => <button key={app} disabled={tvBusy} onClick={() => void tvAction("open_app", { app })} className="rounded-md border border-kp/20 bg-kp/5 px-2.5 py-1.5 text-xs hover:border-kp disabled:opacity-50">{app}</button>)}</div><form className="mt-2 flex gap-2" onSubmit={(event) => { event.preventDefault(); if (phoneSong.trim()) void tvAction("play_song", { query: phoneSong.trim() }); }}><input value={phoneSong} onChange={(event) => setPhoneSong(event.target.value)} placeholder="Song or artist for YouTube" className={`${card} min-w-40 flex-1 py-2 text-xs`} /><button disabled={tvBusy || !phoneSong.trim()} className="rounded-md border border-kp/35 px-3 text-xs text-kp disabled:opacity-50">Play on TV</button></form></div>
            </> : tv.ip === device.ip && tv.awaitingCode ? <form onSubmit={(event) => void submitPin(event)} className="mt-3 flex flex-wrap items-end gap-2"><label className="text-xs text-muted">Enter the six-character code shown on the TV (numbers and A–F)<input autoComplete="one-time-code" inputMode="text" autoCapitalize="characters" pattern="[0-9A-Fa-f]{6}" maxLength={6} required value={pin} onChange={(event) => setPin(event.target.value.replace(/[^0-9a-f]/gi, "").slice(0, 6).toUpperCase())} className={`${card} mt-1 block w-36 font-mono tracking-[.4em]`} /></label><button disabled={tvBusy || pin.length !== 6} className="rounded-md bg-kp px-3 py-2 text-xs font-medium disabled:opacity-50">Pair TV</button></form>
              : <button disabled={tvBusy || tv.state === "pairing" && tv.ip === device.ip} onClick={() => void (tv.paired && tv.ip === device.ip ? reconnectTv() : pairTv(device.ip))} className="mt-3 rounded-md border border-kp/35 px-3 py-2 text-xs text-kp hover:bg-kp/10 disabled:opacity-50">{tv.state === "pairing" && tv.ip === device.ip ? "Waiting for TV code…" : tv.paired && tv.ip === device.ip ? "Reconnect remote" : "Pair KINGPIN with TV"}</button>}
            {tv.ip === device.ip && (tvMessage || tv.error) && <p role="status" className="mt-2 text-xs text-muted">{tvMessage || tv.error}</p>}
          </div>}
        </article>;
      })}
    </section> : !busy && !error && <section className={card}><div className="flex items-start gap-3"><Wifi size={18} className="mt-0.5 text-muted" /><div><h2 className="text-sm font-medium">No other devices appeared yet</h2><p className="mt-1 text-xs leading-relaxed text-muted">Make sure the Infinix and K-Elec Google TV are awake and on the same Wi-Fi as this PC, then scan again. Guest Wi-Fi or router client isolation can hide devices from each other.</p></div></div></section>}

    <section className="rounded-xl border border-line/70 bg-panel/50 p-4"><h2 className="flex items-center gap-2 text-sm font-medium"><Smartphone size={15} className="text-kp" />Next connection step</h2><p className="mt-1 text-xs leading-relaxed text-muted">Your TV can expose Google Cast or Android TV remote controls on the local network. The phone needs its own paired connection before KINGPIN can send commands to it. This scan only detects devices and checks a few standard TV service ports; it does not pair or control anything.</p></section>
  </div>;
}
