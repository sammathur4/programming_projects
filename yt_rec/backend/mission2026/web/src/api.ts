const KEY = "mission_api_base";
const QKEY = "mission_offline_queue_v1";

export type QueuedOp = {
  id: string;
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  body?: any;
  label?: string;
  ts: number;
};

function trimSlash(s: string) { return s.replace(/\/+$/, ""); }

export function getBase(): string {
  const saved = localStorage.getItem(KEY);
  if (saved) return trimSlash(saved);
  if (typeof window !== "undefined") {
    const o = window.location.origin;
    if (o && o.startsWith("http")) return trimSlash(o);
  }
  return "http://localhost:8000";
}

export function setBase(url: string) {
  const v = trimSlash(url.trim());
  if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY);
}
export function clearBase() { localStorage.removeItem(KEY); }

export function loadQueue(): QueuedOp[] {
  try { return JSON.parse(localStorage.getItem(QKEY) || "[]"); } catch { return []; }
}
function saveQueue(q: QueuedOp[]) { localStorage.setItem(QKEY, JSON.stringify(q)); }
export function queueSize() { return loadQueue().length; }
export function clearQueue() { saveQueue([]); }

function uid() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }

export class ApiError extends Error {
  status: number; body: any;
  constructor(status: number, body: any, message?: string) {
    super(message || `HTTP ${status}`);
    this.status = status; this.body = body;
  }
}

async function raw(method: string, path: string, body?: any) {
  const base = getBase();
  const url = path.startsWith("http") ? path : `${base}${path.startsWith("/") ? "" : "/"}${path}`;
  const headers: any = { "Accept": "application/json" };
  const init: RequestInit = { method, headers };
  if (body !== undefined) { headers["Content-Type"] = "application/json"; init.body = JSON.stringify(body); }
  const res = await fetch(url, init);
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw new ApiError(res.status, data, data?.detail || data?.error || `HTTP ${res.status}`);
  return data;
}

export async function get<T = any>(path: string): Promise<T> { return raw("GET", path); }

export async function send<T = any>(method: "POST"|"PUT"|"PATCH"|"DELETE", path: string, body?: any, opts?: {offline?: boolean; label?: string; dedupe?: string}): Promise<T> {
  try {
    return await raw(method, path, body);
  } catch (e: any) {
    const transport = e instanceof TypeError || e?.name === "TypeError" || /NetworkError|Failed to fetch/i.test(String(e?.message));
    if (opts?.offline && transport) {
      const q = loadQueue();
      const op: QueuedOp = { id: opts.dedupe || uid(), method, path, body, label: opts.label, ts: Date.now() };
      const idx = q.findIndex(x => x.id === op.id);
      if (idx >= 0) q[idx] = op; else q.push(op);
      saveQueue(q);
      return { queued: true, op } as any;
    }
    throw e;
  }
}

export const post = <T=any>(p: string, b?: any, o?: any) => send<T>("POST", p, b, o);
export const put  = <T=any>(p: string, b?: any, o?: any) => send<T>("PUT", p, b, o);
export const patch= <T=any>(p: string, b?: any, o?: any) => send<T>("PATCH", p, b, o);
export const del  = <T=any>(p: string, b?: any, o?: any) => send<T>("DELETE", p, b, o);

export async function syncQueue(): Promise<{ok: number; failed: number; remaining: number}> {
  const q = loadQueue();
  let ok = 0, failed = 0;
  const remaining: QueuedOp[] = [];
  for (const op of q) {
    try { await raw(op.method, op.path, op.body); ok++; }
    catch (e: any) {
      const transport = e instanceof TypeError || /Failed to fetch|NetworkError/i.test(String(e?.message));
      if (transport) { remaining.push(op, ...q.slice(q.indexOf(op)+1)); break; }
      failed++; // drop bad requests
    }
  }
  saveQueue(remaining);
  return { ok, failed, remaining: remaining.length };
}
