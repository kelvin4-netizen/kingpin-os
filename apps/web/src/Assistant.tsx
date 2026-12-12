import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Brain, Mic, MicOff, RotateCcw } from "lucide-react";

type Api = (path: string, body?: unknown, method?: string) => Promise<any>;
type Action =
  | { type: "create_task"; title: string; priority?: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"; dueDate?: string | null }
  | { type: "create_note"; title: string; content?: string }
  | { type: "create_project"; name: string; description?: string | null }
  | { type: "open_news_tabs"; channels: ("kenya" | "world" | "technology")[] }
  | { type: "open_app"; app: string }
  | { type: "close_app"; app: string }
  | { type: "youtube_search"; query: string }
  | { type: "device_action"; device: "phone" | "tv"; command: "home" | "back" | "play_pause" | "power" | "volume_up" | "volume_down" | "mute" | "media_next" | "media_previous" | "rewind" | "fast_forward" | "stop" | "settings" | "close_app" | "open_app" | "play_song"; app?: string; query?: string }
  | { type: "create_webpage"; title: string; html: string }
  | { type: "create_spreadsheet"; title: string; headers: string[]; rows: string[][] };
type Msg = { role: "user" | "assistant"; content: string; action?: Action; note?: string };
type SpeechRecognitionLike = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((event: { resultIndex?: number; results: ArrayLike<ArrayLike<{ transcript: string; isFinal?: boolean }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void;
};
type SpeechRecognitionFactory = new () => SpeechRecognitionLike;

const LABEL: Record<string, string> = { online: "AI ONLINE", offline: "AI OFFLINE", model_missing: "MODEL INSTALLING", not_configured: "AI NOT CONFIGURED" };
const TONE: Record<string, string> = { online: "text-emerald-400", offline: "text-amber-400", model_missing: "text-amber-300", not_configured: "text-muted" };
const SUGGEST = ["What should I focus on today?", "Open WhatsApp", "Create a spreadsheet from my open tasks"];
const card = "rounded-xl border border-line bg-panel p-4";
const chatKey = (userId: string) => `kp_agent_chat_v1_${userId}`;
const memoryKey = (userId: string) => `kp_agent_memory_v1_${userId}`;

function loadChat(userId: string): Msg[] {
  try {
    const value = JSON.parse(localStorage.getItem(chatKey(userId)) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is Msg => item && (item.role === "user" || item.role === "assistant") && typeof item.content === "string" && !(item.role === "assistant" && (item.content.trimStart().startsWith("{") || /I had trouble formatting that reply|You are currently not connected to the internet/i.test(item.content)))).slice(-30);
  } catch { return []; }
}

function actionLabel(action: Action) {
  if (action.type === "create_task") return `Create task: ${action.title}${action.priority ? ` · ${action.priority.toLowerCase()} priority` : ""}${action.dueDate ? ` · due ${action.dueDate}` : ""}`;
  if (action.type === "create_note") return `Create note: ${action.title}`;
  if (action.type === "open_news_tabs") return `Open latest news: ${action.channels.join(", ")}`;
  if (action.type === "open_app") return `Open ${action.app}`;
  if (action.type === "close_app") return `Close ${action.app}`;
  if (action.type === "youtube_search") return `Find on YouTube: ${action.query}`;
  if (action.type === "device_action") return `${action.command.replaceAll("_", " ")} · ${action.device}${action.app ? ` · ${action.app}` : ""}${action.query ? ` · ${action.query}` : ""}`;
  if (action.type === "create_webpage") return `Create webpage: ${action.title}`;
  if (action.type === "create_spreadsheet") return `Create spreadsheet: ${action.title} · ${action.rows.length} rows`;
  return `Create project: ${action.name}`;
}

export default function Assistant({ api, userId, compact = false }: { api: Api; userId: string; compact?: boolean }) {
  const [status, setStatus] = useState<any>(null);
  const [msgs, setMsgs] = useState<Msg[]>(() => loadChat(userId));
  const [text, setText] = useState("");
  const [memory, setMemory] = useState(() => { try { return localStorage.getItem(memoryKey(userId)) ?? ""; } catch { return ""; } });
  const [memorySaved, setMemorySaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const chatViewport = useRef<HTMLDivElement>(null);
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const restartTimer = useRef<number | undefined>(undefined);
  const restartDelay = useRef(350);
  const busyRef = useRef(false);
  const voiceEnabledRef = useRef(true);
  const speakingRef = useRef(false);
  const voiceReply = useRef(false);

  useEffect(() => {
    let alive = true;
    const refresh = () => api("/ai/status").then((value) => { if (alive) setStatus(value); }).catch(() => { if (alive) setStatus({ status: "offline" }); });
    void refresh(); const timer = window.setInterval(refresh, 8000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    if (compact && chatViewport.current) chatViewport.current.scrollTop = chatViewport.current.scrollHeight;
    else end.current?.scrollIntoView({ block: "end" });
  }, [msgs, busy, compact]);
  useEffect(() => () => recognition.current?.stop(), []);
  useEffect(() => {
    try {
      if (msgs.length) localStorage.setItem(chatKey(userId), JSON.stringify(msgs.slice(-30)));
      else localStorage.removeItem(chatKey(userId));
    } catch {}
  }, [msgs, userId]);
  useEffect(() => { busyRef.current = busy; }, [busy]);
  useEffect(() => { voiceEnabledRef.current = voiceEnabled; }, [voiceEnabled]);
  useEffect(() => { speakingRef.current = speaking; }, [speaking]);

  function saveMemory() {
    try {
      const value = memory.trim();
      if (value) localStorage.setItem(memoryKey(userId), value);
      else localStorage.removeItem(memoryKey(userId));
      setMemory(value); setMemorySaved(true); setErr("");
    } catch { setErr("Couldn't save agent memory in this browser."); }
  }

  function clearConversation() {
    if (!window.confirm("Clear the conversation saved on this device?")) return;
    setMsgs([]); setErr("");
  }

  async function send(raw: string) {
    const message = raw.trim();
    if (!message || busyRef.current) return;
    const next = [...msgs, { role: "user" as const, content: message }].slice(-30);
    busyRef.current = true; setMsgs(next); setText(""); setBusy(true); setErr("");
    let history = next.slice(-8).map(({ role, content }) => ({ role, content }));
    const chars = () => history.reduce((total, item) => total + item.content.length, 0);
    while (history.length > 1 && (history[0]?.role === "assistant" || chars() > 6000)) history = history.slice(1);
    try {
      const data = await api("/ai/chat", { messages: history, memory: memory.trim() });
      let reply = data.reply as string;
      let action = data.action as Action | undefined;
      if (action && ["open_app", "close_app", "youtube_search", "device_action", "create_webpage"].includes(action.type)) {
        const opened = await api("/ai/action", { action });
        reply = opened.message;
        action = undefined;
      }
      const answer: Msg = { role: "assistant", content: reply, action };
      setMsgs([...next, answer].slice(-30));
      if (voiceReply.current && "speechSynthesis" in window) {
        const utterance = new SpeechSynthesisUtterance(reply);
        utterance.rate = 0.96; utterance.pitch = 0.95; utterance.volume = 0.58;
        speakingRef.current = true; setSpeaking(true);
        utterance.onend = () => { speakingRef.current = false; setSpeaking(false); };
        utterance.onerror = () => { speakingRef.current = false; setSpeaking(false); };
        window.speechSynthesis.speak(utterance);
        voiceReply.current = false;
      }
    } catch (error) { voiceReply.current = false; setErr((error as Error).message); }
    finally { busyRef.current = false; setBusy(false); }
  }

  async function confirmAction(index: number) {
    const action = msgs[index]?.action;
    if (!action || actionBusy !== null) return;
    // Pre-open empty tabs inside the user's click gesture so browsers allow the later, server-approved URLs.
    const tabs = action.type === "open_news_tabs" ? action.channels.map(() => window.open("about:blank", "_blank")) : [];
    setActionBusy(index); setErr("");
    try {
      const data = await api("/ai/action", { action });
      if (action.type === "open_news_tabs" && data.urls) {
        data.urls.forEach((url: string, i: number) => { if (tabs[i]) tabs[i]!.location.href = url; });
        if (!tabs.some(Boolean)) data.message = "Your browser blocked the new tabs. Allow pop-ups for KINGPIN OS and try again.";
      }
      setMsgs((current) => current.map((message, i) => i === index ? { ...message, action: undefined, note: data.message } : message));
    } catch (error) { tabs.forEach((tab) => tab?.close()); setErr((error as Error).message); }
    finally { setActionBusy(null); }
  }

  const submit = (event: FormEvent) => { event.preventDefault(); void send(text); };
  function beginVoice() {
    if (!voiceEnabledRef.current || busyRef.current || speakingRef.current || current !== "online" || listening) return;
    const speechWindow = window as Window & { SpeechRecognition?: SpeechRecognitionFactory; webkitSpeechRecognition?: SpeechRecognitionFactory };
    const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) { voiceEnabledRef.current = false; setVoiceEnabled(false); setErr("Voice input isn't available in this browser. You can type here or use Windows voice typing (Win + H)."); return; }
    try {
      const currentRecognition = new SpeechRecognition();
      currentRecognition.lang = navigator.language || "en-US"; currentRecognition.interimResults = false; currentRecognition.continuous = true;
      currentRecognition.onresult = (event) => {
        const start = event.resultIndex ?? 0;
        const transcript = Array.from({ length: Math.max(0, event.results.length - start) }, (_, offset) => event.results[start + offset])
          .filter((result) => result?.[0]?.isFinal !== false)
          .map((result) => result?.[0]?.transcript ?? "").join(" ").trim();
        if (transcript && !busyRef.current) { voiceReply.current = true; void send(transcript); }
      };
      currentRecognition.onerror = (event) => {
        if (event.error === "no-speech" || event.error === "aborted") return;
        setListening(false);
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          voiceEnabledRef.current = false; setVoiceEnabled(false);
          setErr("Allow microphone access for KINGPIN in your browser, then turn hands-free voice back on.");
        } else if (event.error === "network") {
          restartDelay.current = Math.min(Math.max(restartDelay.current * 2, 5000), 30000);
          setErr("The browser's speech service is reconnecting. Hands-free voice will retry automatically; typing still works.");
        } else setErr(`Voice input stopped (${event.error}). You can still type a message.`);
      };
      currentRecognition.onend = () => {
        setListening(false);
        if (voiceEnabledRef.current && !busyRef.current && !speakingRef.current) {
          window.clearTimeout(restartTimer.current);
          restartTimer.current = window.setTimeout(() => beginVoice(), restartDelay.current);
        }
      };
      recognition.current = currentRecognition; voiceReply.current = true; setErr(""); setListening(true); currentRecognition.start();
    } catch { setListening(false); setErr("Couldn't start the microphone. Check browser microphone permission and try again."); }
  }
  function toggleVoice() {
    if (voiceEnabled) {
      voiceEnabledRef.current = false; setVoiceEnabled(false); setListening(false);
      window.clearTimeout(restartTimer.current); recognition.current?.stop(); voiceReply.current = false; setErr("");
    } else {
      voiceEnabledRef.current = true; setVoiceEnabled(true); setErr(""); beginVoice();
    }
  }
  const current = status?.status as string | undefined;

  useEffect(() => {
    if (voiceEnabled && current === "online" && !busy && !speaking) beginVoice();
    return () => { window.clearTimeout(restartTimer.current); recognition.current?.stop(); };
  }, [voiceEnabled, current, busy, speaking]);

  return <div className={`${compact ? "max-w-none space-y-3" : "max-w-2xl space-y-3"}`}>
    <div className="flex flex-wrap items-center justify-between gap-2"><p className={`text-xs font-medium ${current ? TONE[current] ?? "text-muted" : "text-muted"}`}>{current ? LABEL[current] ?? "AI UNAVAILABLE" : "Checking AI status…"}</p>{msgs.length > 0 && <button onClick={clearConversation} className="inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-xs text-muted hover:text-white"><RotateCcw size={13} /> Clear chat</button>}</div>
    {current === "not_configured" && <section className={card}><p className="text-sm">The Kingpin Agent uses the configured AI provider. Set <code>AI_PROVIDER</code> to <code>ollama</code> for local inference or <code>anthropic</code> for cloud inference, then restart the server.</p></section>}
    {current === "offline" && <p className="text-sm text-muted">The AI provider isn’t responding. Check that Ollama is running or that your server-side API key is valid.</p>}
    {current === "model_missing" && <section className={card}><p className="text-sm">Ollama is running, but its model <code>{status?.model}</code> isn’t ready yet. KINGPIN will check again automatically. Keep Ollama open; chat and voice will turn on when the download finishes.</p></section>}
    {status?.cloud && <p className="text-xs text-muted">Cloud mode sends your chat, saved agent memory, open task details, active project names, and recent note titles to Anthropic. Use Ollama to keep prompts on this machine.</p>}

    {!compact && <details className="rounded-xl border border-line bg-panel/70 p-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium"><Brain size={15} className="text-kp" /> Agent memory <span className="text-xs font-normal text-muted">saved on this device</span></summary>
      <p className="mt-2 text-xs text-muted">Add preferences or context you want KINGPIN to remember. This stays in this browser and is sent with your chat to the configured AI provider.</p>
      <textarea value={memory} onChange={(event) => { setMemory(event.target.value.slice(0, 1200)); setMemorySaved(false); }} maxLength={1200} rows={3} placeholder="For example: I prefer short study plans and have exams on Fridays." aria-label="Agent memory" className="mt-2 w-full resize-y rounded-md border border-line bg-ink px-3 py-2 text-sm" />
      <div className="mt-2 flex items-center justify-between gap-2"><span className="text-[10px] text-muted">{memory.length}/1200 characters{memorySaved ? " · saved" : ""}</span><button onClick={saveMemory} className="rounded-md border border-line px-3 py-1.5 text-xs hover:border-kp/60">Save memory</button></div>
    </details>}

{msgs.length === 0 && current === "online" && <div className="flex flex-wrap gap-2">{SUGGEST.map((suggestion) => <button key={suggestion} onClick={() => void send(suggestion)} className="rounded-md border border-line px-3 py-2 text-left text-sm hover:border-kp">{suggestion}</button>)}</div>}
    <div ref={chatViewport} className={`space-y-2 ${compact ? "max-h-52 overflow-y-auto overscroll-contain pr-1" : ""}`} aria-live="polite">{msgs.map((message, index) => ({ message, index })).slice(compact ? -6 : 0).map(({ message, index }) => <div key={index} className={`max-w-[90%] rounded-lg ${compact ? "px-2.5 py-1.5 text-xs" : "px-3 py-2 text-sm"} ${message.role === "user" ? "ml-auto bg-kp" : "border border-line bg-panel"}`}><p className="whitespace-pre-wrap">{message.content}</p>{message.action && <div className="mt-3 rounded-md border border-kp/25 bg-kp/5 p-3"><p className="text-xs font-medium text-white">Proposed action</p><p className="mt-1 text-xs text-muted">{actionLabel(message.action)}</p><button disabled={actionBusy !== null} onClick={() => void confirmAction(index)} className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-kp px-3 py-1.5 text-xs font-medium disabled:opacity-50"><Check size={13} />{actionBusy === index ? "Applying…" : "Confirm action"}</button></div>}{message.note && <p className="mt-1 text-xs text-emerald-400">{message.note}</p>}</div>)}{busy && <p className="flex items-center gap-2 text-xs text-muted"><span className="flex gap-1"><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-kp [animation-delay:-.2s]"/><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-kp [animation-delay:-.1s]"/><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-kp"/></span>KINGPIN is thinking</p>}<div ref={end} /></div>
    {err && <p role="alert" className="text-sm text-kp">{err}</p>}
    <form onSubmit={submit} className="flex gap-2"><input value={text} onChange={(event) => setText(event.target.value)} maxLength={2000} disabled={current !== "online" || busy} placeholder={listening ? "Hands-free is on · speak or type" : current === "online" ? "Ask KINGPIN or say what you need" : current === "model_missing" ? "Waiting for Ollama model…" : "AI is unavailable"} aria-label="Message" className="min-w-0 flex-1 rounded-md border border-line bg-ink px-3 py-2 text-sm disabled:opacity-50" /><button type="button" onClick={toggleVoice} disabled={current !== "online"} aria-label={voiceEnabled ? "Turn hands-free voice off" : "Turn hands-free voice on"} title={voiceEnabled ? "Hands-free voice is on · click to turn off" : "Click to turn hands-free voice on"} className={`grid w-10 shrink-0 place-items-center rounded-md border ${voiceEnabled ? "border-kp bg-kp/15 text-kp" : "border-line text-muted hover:text-white"} disabled:opacity-40`}>{voiceEnabled ? <Mic size={16}/> : <MicOff size={16}/>}</button><button type="submit" onPointerDown={(event) => { event.preventDefault(); void send(text); }} onClick={() => void send(text)} disabled={busy || current !== "online"} className="rounded-md bg-kp px-4 py-2 text-sm font-medium disabled:opacity-50">{busy ? "…" : "Send"}</button></form>
    <p className="text-[10px] text-muted">{voiceEnabled ? listening ? "Hands-free is listening · speak or type." : "Hands-free is on · microphone permission may be needed." : "Voice is off · turn on the microphone to talk hands-free."}{!compact && " Browser speech recognition may use an online service; your recognized text is sent to the configured KINGPIN AI provider."}</p>
    {!compact && <p className="text-xs text-muted">KINGPIN can launch apps listed in Windows Start, ask open app windows to close normally, open YouTube searches, create webpages in your KINGPIN Projects folder, and create spreadsheets. Unsaved work prompts are left to each app. Chat and memory stay in this browser.</p>}
  </div>;
}
