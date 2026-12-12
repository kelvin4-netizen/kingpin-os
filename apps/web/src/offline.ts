type Profile = { id: string; email: string; username: string };
type Cached = { key: string; userId: string; path: string; data: any; updatedAt: number };
type Pending = { id: string; userId: string; path: string; method: string; body?: any; tempId?: string; createdAt: number };
type OfflineState = { pending: number; syncing: boolean; error: string };

const DB_NAME = "kingpin-offline-v1";
const PROFILE_KEY = "kp_offline_profile";
let activeProfile: Profile | null = readProfile();
let syncing = false;
let syncError = "";
let dbPromise: Promise<IDBDatabase> | null = null;

function readProfile(): Profile | null {
  try { return JSON.parse(localStorage.getItem(PROFILE_KEY) ?? "null") as Profile | null; } catch { return null; }
}
function signal() { window.dispatchEvent(new Event("kp:offline-status")); }
function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("cache")) db.createObjectStore("cache", { keyPath: "key" });
      if (!db.objectStoreNames.contains("queue")) db.createObjectStore("queue", { keyPath: "id" });
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { dbPromise = null; reject(request.error ?? new Error("Offline storage is unavailable")); };
  });
  return dbPromise;
}
function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Offline storage request failed"));
  });
}
async function getRecord<T>(store: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDb();
  return requestValue(db.transaction(store, "readonly").objectStore(store).get(key));
}
async function getAll<T>(store: string): Promise<T[]> {
  const db = await openDb();
  return requestValue(db.transaction(store, "readonly").objectStore(store).getAll());
}
async function putRecord(store: string, value: any): Promise<void> {
  const db = await openDb();
  await requestValue(db.transaction(store, "readwrite").objectStore(store).put(value));
}
async function deleteRecord(store: string, key: IDBValidKey): Promise<void> {
  const db = await openDb();
  await requestValue(db.transaction(store, "readwrite").objectStore(store).delete(key));
}
function cacheId(userId: string, path: string) { return `${userId}|${path}`; }
function noteQuery(path: string) { return new URL(path, location.origin).searchParams.get("q")?.trim().toLowerCase() ?? ""; }
async function cacheGet(userId: string, path: string): Promise<Cached | undefined> {
  return getRecord<Cached>("cache", cacheId(userId, path));
}
async function cachePut(userId: string, path: string, data: any): Promise<void> {
  await putRecord("cache", { key: cacheId(userId, path), userId, path, data, updatedAt: Date.now() } satisfies Cached);
}

export function rememberApiSuccess(path: string, method: string, data: any) {
  if (path === "/auth/me" || path === "/auth/login" || path === "/auth/register") {
    const user = data?.user as Profile | undefined;
    if (user?.id) {
      activeProfile = { id: user.id, email: user.email, username: user.username };
      try { localStorage.setItem(PROFILE_KEY, JSON.stringify(activeProfile)); } catch {}
      void flushOfflineQueue();
    }
    return;
  }
  if (path === "/auth/logout") {
    activeProfile = null;
    try { localStorage.removeItem(PROFILE_KEY); } catch {}
    return;
  }
  if (method !== "GET" || !activeProfile) return;
  const userId = activeProfile.id;
  if (path.startsWith("/notes")) {
    void (async () => {
      const notes = Array.isArray(data?.notes) ? data.notes : [];
      await cachePut(userId, path, data);
      const canonical = await cacheGet(userId, "/notes");
      const merged = new Map<string, any>((canonical?.data?.notes ?? []).map((n: any) => [n.id, n]));
      for (const note of notes) merged.set(note.id, note);
      const all = [...merged.values()].sort((a, b) => Number(b.pinned) - Number(a.pinned) || +new Date(b.updatedAt) - +new Date(a.updatedAt));
      if (!new URL(path, location.origin).searchParams.get("q")) await cachePut(userId, "/notes", { notes: all });
      signal();
    })().catch(() => {});
    return;
  }
  void cachePut(userId, path, data).then(signal).catch(() => {});
}

export async function offlineApiFallback(path: string, body: any, method: string): Promise<any> {
  if (path === "/auth/me") {
    const user = activeProfile ?? readProfile();
    if (user) return { user, offlineSnapshot: true };
    throw new Error("Sign in once while online before using KINGPIN OS offline.");
  }
  const userId = activeProfile?.id ?? readProfile()?.id;
  if (!userId) throw new Error("Reconnect and sign in to access your saved workspace.");
  const verb = method.toUpperCase();
  if (verb === "GET") return offlineRead(path, userId);
  if (["POST", "PATCH", "DELETE"].includes(verb)) return offlineWrite(path, body, verb, userId);
  throw new Error("This action needs an internet connection.");
}

async function offlineRead(path: string, userId: string) {
  let record: Cached | undefined;
  if (path.startsWith("/notes")) {
    record = await cacheGet(userId, "/notes");
    if (!record) record = await cacheGet(userId, path);
    if (record?.data?.notes) {
      const query = noteQuery(path);
      const notes = record.data.notes.filter((n: any) => !query || `${n.title} ${n.content}`.toLowerCase().includes(query));
      return { notes, offlineSnapshot: true, offlineCachedAt: record.updatedAt };
    }
  } else {
    record = await cacheGet(userId, path);
    if (record) return { ...record.data, offlineSnapshot: true, offlineCachedAt: record.updatedAt };
  }
  throw new Error("This page has no offline copy yet. Reconnect once to save it for offline use.");
}

function localId() { return `local_${crypto.randomUUID()}`; }
async function localCollection(userId: string, path: string, field: string) {
  const record = await cacheGet(userId, path);
  return { record, items: Array.isArray(record?.data?.[field]) ? record!.data[field] : [] };
}
async function queueWrite(operation: Pending) {
  await putRecord("queue", operation);
  syncError = "";
  signal();
}
async function offlineWrite(path: string, body: any, method: string, userId: string) {
  const match = path.match(/^\/(tasks|projects|notes|focus)(?:\/([^/?]+))?$/);
  if (!match || (match[1] === "focus" && method !== "POST")) {
    throw new Error("This action is unavailable offline. Your cached workspace is still safe.");
  }
  const [_, entity, id] = match;
  const collectionPath = `/${entity}`;
  const field = entity === "focus" ? "sessions" : entity;
  const { record, items } = await localCollection(userId, collectionPath, field);
  if (!record && entity !== "focus") throw new Error("Open this page once while online to save its current items for offline editing.");
  const now = new Date().toISOString();
  let result: any = { ok: true };
  let tempId: string | undefined;
  let nextItems = items;

  if (method === "POST") {
    tempId = localId();
    if (entity === "tasks") {
      const task = { id: tempId, title: body.title, description: body.description ?? null, status: body.status ?? "TODO", priority: body.priority ?? "MEDIUM", dueDate: body.dueDate ?? null, tags: body.tags ?? [], completedAt: body.status === "COMPLETED" ? now : null, projectId: body.projectId ?? null, userId, createdAt: now, updatedAt: now };
      nextItems = [task, ...items]; result = { task };
    } else if (entity === "projects") {
      const project = { id: tempId, name: body.name, description: body.description ?? null, status: body.status ?? "ACTIVE", techStack: body.techStack ?? [], repoUrl: body.repoUrl ?? null, startDate: body.startDate ?? null, deadline: body.deadline ?? null, userId, createdAt: now, updatedAt: now, total: 0, done: 0 };
      nextItems = [project, ...items]; result = { project };
    } else if (entity === "notes") {
      const note = { id: tempId, title: body.title ?? "Untitled", content: body.content ?? "", category: body.category ?? "Ideas", tags: body.tags ?? [], pinned: body.pinned ?? false, userId, createdAt: now, updatedAt: now };
      nextItems = [note, ...items]; result = { note };
    } else {
      const session = { id: tempId, label: body.label?.trim() || "Focus", seconds: body.seconds, startedAt: body.startedAt, endedAt: now, userId };
      nextItems = [session, ...items].slice(0, 200); result = { session };
    }
  } else {
    const exists = items.some((item: any) => item.id === id);
    if (!exists) throw new Error("This item is not in your offline copy yet. Reconnect before changing it.");
    if (method === "PATCH") {
      nextItems = items.map((item: any) => {
        if (item.id !== id) return item;
        const updated = { ...item, ...body, updatedAt: now };
        if (entity === "tasks" && body.status !== undefined) updated.completedAt = body.status === "COMPLETED" ? now : null;
        return updated;
      });
    } else if (method === "DELETE") {
      nextItems = items.filter((item: any) => item.id !== id);
    }
  }

  await cachePut(userId, collectionPath, { [field]: nextItems });
  if (entity === "notes") await refreshNoteQueries(userId, nextItems);
  if (entity === "tasks" || entity === "projects") await refreshProjectCounts(userId);
  await queueWrite({ id: crypto.randomUUID(), userId, path, method, body, tempId, createdAt: Date.now() });
  return result;
}

async function refreshNoteQueries(userId: string, notes: any[]) {
  const rows = await getAll<Cached>("cache");
  const ordered = [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || +new Date(b.updatedAt) - +new Date(a.updatedAt));
  for (const row of rows) {
    if (row.userId !== userId || !row.path.startsWith("/notes")) continue;
    const query = noteQuery(row.path);
    const filtered = ordered.filter((n) => !query || `${n.title} ${n.content}`.toLowerCase().includes(query));
    await cachePut(userId, row.path, { notes: filtered });
  }
  await cachePut(userId, "/notes", { notes: ordered });
}

async function refreshProjectCounts(userId: string) {
  const taskCache = await cacheGet(userId, "/tasks");
  const projectCache = await cacheGet(userId, "/projects");
  if (!taskCache || !projectCache) return;
  const tasks = taskCache.data.tasks ?? [];
  const projects = (projectCache.data.projects ?? []).map((project: any) => {
    const related = tasks.filter((task: any) => task.projectId === project.id);
    return { ...project, total: related.length, done: related.filter((task: any) => task.status === "COMPLETED").length };
  });
  await cachePut(userId, "/projects", { projects });
}

export async function getOfflineStatus(): Promise<OfflineState> {
  const userId = activeProfile?.id ?? readProfile()?.id;
  if (!userId) return { pending: 0, syncing, error: syncError };
  try {
    const queue = await getAll<Pending>("queue");
    return { pending: queue.filter((op) => op.userId === userId).length, syncing, error: syncError };
  } catch { return { pending: 0, syncing, error: syncError }; }
}

async function tempMappings(userId: string) {
  const rows = await getAll<any>("meta");
  return new Map<string, string>(rows.filter((row) => row.userId === userId).map((row) => [row.tempId, row.realId]));
}
function remapPath(path: string, mappings: Map<string, string>) {
  return path.replace(/\/(local_[^/]+)(?=\/|$)/g, (match, id) => `/${mappings.get(id) ?? id}`);
}
function remapBody(body: any, mappings: Map<string, string>) {
  if (!body || typeof body !== "object") return body;
  const out = { ...body };
  if (typeof out.projectId === "string") out.projectId = mappings.get(out.projectId) ?? out.projectId;
  return out;
}
async function refreshAfterSync(userId: string) {
  for (const path of ["/tasks", "/projects", "/notes", "/focus"]) {
    const existing = await cacheGet(userId, path);
    if (!existing) continue;
    try {
      const response = await fetch(`/api${path}`, { credentials: "include" });
      if (!response.ok) continue;
      await rememberData(userId, path, await response.json());
    } catch { break; }
  }
}
async function rememberData(userId: string, path: string, data: any) {
  if (path === "/notes") {
    await cachePut(userId, "/notes", data);
    for (const row of await getAll<Cached>("cache")) {
      if (row.userId !== userId || !row.path.startsWith("/notes?") || row.path === "/notes") continue;
      const query = noteQuery(row.path);
      const notes = (data.notes ?? []).filter((n: any) => !query || `${n.title} ${n.content}`.toLowerCase().includes(query));
      await cachePut(userId, row.path, { notes });
    }
  } else await cachePut(userId, path, data);
}

export async function flushOfflineQueue() {
  if (syncing || !navigator.onLine) return;
  const user = activeProfile ?? readProfile();
  if (!user) return;
  syncing = true; syncError = ""; signal();
  let changed = false;
  try {
    const queue = (await getAll<Pending>("queue")).filter((op) => op.userId === user.id).sort((a, b) => a.createdAt - b.createdAt);
    const mappings = await tempMappings(user.id);
    for (const op of queue) {
      const mappedPath = remapPath(op.path, mappings);
      const response = await fetch(`/api${mappedPath}`, {
        method: op.method,
        credentials: "include",
        headers: op.body ? { "Content-Type": "application/json" } : undefined,
        body: op.body ? JSON.stringify(remapBody(op.body, mappings)) : undefined,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "A saved offline change could not be synced.");
      if (op.method === "POST" && op.tempId) {
        const field = op.path.split("/")[1].replace(/s$/, "");
        const realId = data?.[field]?.id;
        if (realId) {
          mappings.set(op.tempId, realId);
          await putRecord("meta", { key: `${user.id}|${op.tempId}`, userId: user.id, tempId: op.tempId, realId });
        }
      }
      await deleteRecord("queue", op.id);
      changed = true;
    }
    if (changed) await refreshAfterSync(user.id);
  } catch (error) {
    syncError = error instanceof Error ? error.message : "Sync paused. Reconnect and retry.";
  } finally {
    syncing = false;
    signal();
  }
}

export function retryOfflineSync() { void flushOfflineQueue(); }

if (typeof window !== "undefined") {
  window.addEventListener("online", () => { void flushOfflineQueue(); });
}