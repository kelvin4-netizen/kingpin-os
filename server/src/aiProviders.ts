export type Msg = { role: "user" | "assistant"; content: string };
export interface AIProvider {
  name: "anthropic" | "ollama" | "nvidia";
  ping(): Promise<boolean>;
  chat(system: string, messages: Msg[]): Promise<string>;
}

const anthropicHeaders = (key: string) => ({ "x-api-key": key, "anthropic-version": "2023-06-01" });
const anthropic = (key: string): AIProvider => ({
  name: "anthropic",
  async ping() {
    try {
      const response = await fetch("https://api.anthropic.com/v1/models", { headers: anthropicHeaders(key), signal: AbortSignal.timeout(3000) });
      return response.ok;
    } catch { return false; }
  },
  async chat(system, messages) {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { ...anthropicHeaders(key), "content-type": "application/json" },
      body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || "claude-haiku-4-5-20251001", max_tokens: 1024, system, messages }),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`Provider error ${response.status}`);
    const data: any = await response.json();
    return data.content?.find((block: any) => block.type === "text")?.text ?? "";
  },
});

const ollama = (base: string): AIProvider => ({
  name: "ollama",
  async ping() {
    try {
      const response = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(2500) });
      if (!response.ok) return false;
      const data = await response.json() as { models?: Array<{ name?: string; model?: string }> };
      const configured = process.env.OLLAMA_MODEL || "llama3.2";
      return (data.models ?? []).some((item) => [item.name, item.model].some((name) => name === configured || name?.startsWith(`${configured}:`)));
    } catch { return false; }
  },
  async chat(system, messages) {
    const latest = messages.at(-1)?.content ?? "";
    const spreadsheetRequest = /\b(spreadsheet|table|excel|csv)\b/i.test(latest);
    const actionRequest = /\b(create|add|open|launch|start|set a reminder|schedule|remind)\b/i.test(latest);
    const response = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: process.env.OLLAMA_MODEL || "llama3.2", stream: false, format: "json", keep_alive: "10m", options: { temperature: 0.2, num_ctx: 4096, num_predict: spreadsheetRequest ? 1536 : actionRequest ? 512 : 192 }, messages: [{ role: "system", content: system }, ...messages] }),
      signal: AbortSignal.timeout(120000),
    });
    if (!response.ok) {
      if (response.status === 404) throw new Error("The selected Ollama model is not installed yet. Keep Ollama open while KINGPIN finishes setting it up, then retry.");
      throw new Error(`Ollama couldn't answer right now (HTTP ${response.status}). Check that the model is ready and retry.`);
    }
    const data: any = await response.json();
    return data.message?.content ?? "";
  },
});

const nvidia = (key: string): AIProvider => ({
  name: "nvidia",
  async ping() {
    try {
      const response = await fetch("https://integrate.api.nvidia.com/v1/models", {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(5000),
      });
      return response.ok;
    } catch { return false; }
  },
  async chat(system, messages) {
    const latest = messages.at(-1)?.content ?? "";
    const spreadsheetRequest = /\b(spreadsheet|table|excel|csv)\b/i.test(latest);
    const response = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        model: process.env.NVIDIA_MODEL || "nvidia/nemotron-3-ultra-550b-a55b",
        messages: [{ role: "system", content: system }, ...messages],
        temperature: 0.2,
        max_tokens: spreadsheetRequest ? 1800 : 1200,
        reasoning_effort: "medium",
        stream: false,
      }),
      signal: AbortSignal.timeout(120000),
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new Error("NVIDIA rejected the API key. Check NVIDIA_API_KEY in KINGPIN's local .env file.");
      if (response.status === 429) throw new Error("NVIDIA API rate limit reached. Wait a little, then try again.");
      throw new Error(`NVIDIA Nemotron couldn't answer right now (HTTP ${response.status}).`);
    }
    const data: any = await response.json();
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) throw new Error("NVIDIA returned an empty reply. Please try again.");
    return content;
  },
});

export function getProvider(): AIProvider | null {
  const which = (process.env.AI_PROVIDER ?? "none").toLowerCase();
  if (which === "anthropic" && process.env.ANTHROPIC_API_KEY) return anthropic(process.env.ANTHROPIC_API_KEY);
  if (which === "nvidia" && process.env.NVIDIA_API_KEY) return nvidia(process.env.NVIDIA_API_KEY);
  if (which === "ollama") return ollama(process.env.OLLAMA_URL || "http://127.0.0.1:11434");
  return null;
}
