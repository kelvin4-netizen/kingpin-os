import { useEffect, useState } from "react";

export type Prefs = {
  accent: string;
  density: "comfortable" | "compact";
  animations: boolean;
  notifyFocus: boolean;
  notifyTasks: boolean;
  voiceGreeting: boolean;
  openBriefingPages: boolean;
};

const KEY = "kp_prefs";
const DEFAULTS: Prefs = { accent: "#e5383b", density: "comfortable", animations: true, notifyFocus: true, notifyTasks: true, voiceGreeting: true, openBriefingPages: true };

export function loadPrefs(): Prefs {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; }
  catch { return DEFAULTS; }
}

export function applyPrefs(p: Prefs) {
  const root = document.documentElement;
  root.style.setProperty("--color-kp", p.accent);
  root.dataset.density = p.density;
  root.dataset.motion = p.animations ? "on" : "off";
}

export function usePrefs() {
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  useEffect(() => {
    applyPrefs(prefs);
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch {}
  }, [prefs]);
  return [prefs, setPrefs] as const;
}
