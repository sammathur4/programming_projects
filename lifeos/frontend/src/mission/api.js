const KEY = "mission_api_base";
const QKEY = "mission_offline_queue_v1";
function trimSlash(s) { return s.replace(/\/+$/, ""); }
export function getBase() {
    // Vite dev must always talk to the yt_rec backend, even if an old saved URL exists.
    if (typeof window !== "undefined" && window.location.port === "5173") return "http://127.0.0.1:8000";
    const saved = localStorage.getItem(KEY);
    if (saved)
        return trimSlash(saved);
    return typeof window !== "undefined" ? trimSlash(window.location.origin) : "http://127.0.0.1:8000";
}
export function setBase(url) {
    const v = trimSlash(url.trim());
    if (v)
        localStorage.setItem(KEY, v);
    else
        localStorage.removeItem(KEY);
}
export function clearBase() { localStorage.removeItem(KEY); }
export function loadQueue() {
    try {
        return JSON.parse(localStorage.getItem(QKEY) || "[]");
    }
    catch {
        return [];
    }
}
function saveQueue(q) { localStorage.setItem(QKEY, JSON.stringify(q)); }
export function queueSize() { return loadQueue().length; }
export function clearQueue() { saveQueue([]); }
function uid() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
export class ApiError extends Error {
    constructor(status, body, message) {
        super(message || `HTTP ${status}`);
        this.status = status;
        this.body = body;
    }
}
async function raw(method, path, body) {
    const base = getBase();
    const url = path.startsWith("http") ? path : `${base}${path.startsWith("/") ? "" : "/"}${path}`;
    const headers = { "Accept": "application/json" };
    const init = { method, headers };
    if (body !== undefined) {
        headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(body);
    }
    const res = await fetch(url, init);
    const text = await res.text();
    let data = null;
    try {
        data = text ? JSON.parse(text) : null;
    }
    catch {
        data = text;
    }
    if (!res.ok)
        throw new ApiError(res.status, data, data?.detail || data?.error || `HTTP ${res.status}`);
    return data;
}
export async function get(path) { return raw("GET", path); }
export async function send(method, path, body, opts) {
    try {
        return await raw(method, path, body);
    }
    catch (e) {
        const transport = e instanceof TypeError || e?.name === "TypeError" || /NetworkError|Failed to fetch/i.test(String(e?.message));
        if (opts?.offline && transport) {
            const q = loadQueue();
            const op = { id: opts.dedupe || uid(), method, path, body, label: opts.label, ts: Date.now() };
            const idx = q.findIndex(x => x.id === op.id);
            if (idx >= 0)
                q[idx] = op;
            else
                q.push(op);
            saveQueue(q);
            return { queued: true, op };
        }
        throw e;
    }
}
export const post = (p, b, o) => send("POST", p, b, o);
export const put = (p, b, o) => send("PUT", p, b, o);
export const patch = (p, b, o) => send("PATCH", p, b, o);
export const del = (p, b, o) => send("DELETE", p, b, o);
export async function syncQueue() {
    const q = loadQueue();
    let ok = 0, failed = 0;
    const remaining = [];
    for (const op of q) {
        try {
            await raw(op.method, op.path, op.body);
            ok++;
        }
        catch (e) {
            const transport = e instanceof TypeError || /Failed to fetch|NetworkError/i.test(String(e?.message));
            if (transport) {
                remaining.push(op, ...q.slice(q.indexOf(op) + 1));
                break;
            }
            failed++; // drop bad requests
        }
    }
    saveQueue(remaining);
    return { ok, failed, remaining: remaining.length };
}
