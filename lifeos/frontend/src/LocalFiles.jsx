import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  addLocalFolder,
  deleteLocalFolder,
  getLocalFolders,
  getLocalStats,
  getLocalVideos,
  playLocalVideo,
  revealLocalVideo,
  scanAllLocal,
  scanLocalFolder,
  updateLocalFolder,
  updateLocalVideo,
  watchLocalVideo,
} from "./api";
import {
  Banner,
  Button,
  Card,
  Empty,
  Field,
  Input,
  Panel,
  Pill,
  ProgressBar,
  Skeleton,
  Spinner,
  Stat,
  StatGrid,
  Toast,
  Toolbar,
  useToast,
} from "./ui";
import "./library.css";

const fmtBytes = (n) => {
  if (!n) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), u.length - 1);
  const v = n / Math.pow(1024, i);
  return `${v >= 10 || i === 0 ? v.toFixed(0) : v.toFixed(1)} ${u[i]}`;
};
const fmtDur = (s) => {
  s = s || 0;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};
const fmtDate = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
};
const fmtTotal = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  const totalMin = Math.floor(s / 60);
  const d = Math.floor(totalMin / (60 * 24));
  const h = Math.floor((totalMin % (60 * 24)) / 60);
  const m = totalMin % 60;
  const parts = [];
  const months = Math.floor(d / 30);
  const days = d % 30;
  if (months) parts.push(`${months} month${months > 1 ? "s" : ""}`);
  if (days) parts.push(`${days} day${days > 1 ? "s" : ""}`);
  if (h && parts.length < 3) parts.push(`${h} hour${h > 1 ? "s" : ""}`);
  if (m && parts.length < 2) parts.push(`${m} min`);
  return parts.length ? parts.join(" ") : "0 min";
};

const VideoCard = memo(function VideoCard({ v, onPlay, onWatch, onReveal, onUpdate, busy, watchedMode }) {
  const [ed, setEd] = useState(false);
  const [note, setNote] = useState(v.note || "");
  const [tags, setTags] = useState(v.tags || "");
  return (
    <Card className="lib-card">
      <button className="lib-thumb" onClick={() => onPlay(v)} aria-label={`Play ${v.name} in VLC`} disabled={busy}>
        {v.thumb ? <img src={v.thumb} alt="" loading="lazy" /> : <span className="lib-thumb-ph" aria-hidden="true">🎬</span>}
        {v.duration > 0 && <Pill className="lib-dur">{fmtDur(v.duration)}</Pill>}
        <span className="lib-overlay" aria-hidden="true">▶ Play in VLC</span>
      </button>
      <div className="lib-card-body">
        <h3 className="lib-title" title={v.name}>{v.pinned ? "📌 " : ""}{v.name}</h3>
        <p className="lib-meta">
          {fmtBytes(v.size)}
          {v.width ? <> <span aria-hidden="true">·</span> {v.width}×{v.height}</> : null}
          {v.mtime ? <> <span aria-hidden="true">·</span> {fmtDate(v.mtime)}</> : null}
        </p>
        <p className="lib-why">From <strong>{v.folder}</strong></p>
        <p className="lib-path" title={v.path}>{v.path}</p>
        {v.tags && !ed && <p className="lib-meta">Tags: {v.tags}</p>}
        {v.note && !ed && <p className="lib-meta" title={v.note}>Note: {v.note}</p>}
        {ed && (
          <div className="lib-edit">
            <Field label="Tags">
              <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Tags (comma separated)" aria-label="Tags" />
            </Field>
            <Field label="Note">
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note" aria-label="Note" />
            </Field>
            <div className="ui-row">
              <Button size="sm" variant="primary" onClick={() => { onUpdate(v.id, { note, tags }); setEd(false); }}>Save</Button>
              <Button size="sm" variant="ghost" onClick={() => setEd(false)}>Cancel</Button>
            </div>
          </div>
        )}
        <div className="lib-foot">
          <Pill title={v.folder}>{v.folder}</Pill>
          <div className="lib-actions">
            <Button size="sm" variant="quiet" onClick={() => onUpdate(v.id, { pinned: !v.pinned })} aria-pressed={!!v.pinned}>{v.pinned ? "Unpin" : "Pin"}</Button>
            <Button size="sm" variant="ghost" onClick={() => setEd((e) => !e)}>Edit</Button>
            <Button size="sm" variant="ghost" onClick={() => onReveal(v)} disabled={busy}>Folder</Button>
            <Button size="sm" variant="ghost" onClick={() => onWatch(v, !watchedMode)} disabled={busy}>{watchedMode ? "Unwatch" : "Watched"}</Button>
            <Button size="sm" variant="primary" onClick={() => onPlay(v)} disabled={busy}>▶ VLC</Button>
          </div>
        </div>
      </div>
    </Card>
  );
});

const Filters = memo(function Filters({ q, folderId, folders, onFilter }) {
  const [ftext, setFtext] = useState("");
  useEffect(() => {
    const f = folders.find((x) => String(x.id) === String(folderId));
    setFtext(f ? (f.label || f.path) : "");
  }, [folderId, folders]);
  const pick = (val) => {
    const f = folders.find((x) => (x.label || x.path) === val);
    onFilter(q, f ? String(f.id) : "");
  };
  const clearFolder = () => { setFtext(""); onFilter(q, ""); };
  return (
    <>
      <Input placeholder="Filter by name…" value={q} onChange={(e) => onFilter(e.target.value, folderId)} aria-label="Filter local videos" />
      <div className="ui-row" style={{ gap: 4 }}>
        <Input
          list="local-folder-list"
          placeholder="All folders (type to search)…"
          value={ftext}
          onChange={(e) => { setFtext(e.target.value); if (!e.target.value) onFilter(q, ""); }}
          onBlur={(e) => pick(e.target.value)}
          aria-label="Filter by folder"
          style={{ flex: 1 }}
        />
        {folderId && <Button size="sm" variant="ghost" onClick={clearFolder} aria-label="Clear folder filter">✕</Button>}
      </div>
      <datalist id="local-folder-list">{folders.map((f) => <option key={f.id} value={f.label || f.path} />)}</datalist>
    </>
  );
});

function BulkBar({ label, children }) {
  return (
    <div className="lib-bulk">
      {label}
      <div className="ui-row lib-row-actions">{children}</div>
    </div>
  );
}

function FolderRow({ f, selected, busy, onToggleSel, onScan, onToggle, onDelete }) {
  return (
    <div className={`lib-row${f.enabled ? "" : " is-off"}${selected ? " is-selected" : ""}`}>
      <label className="lib-check">
        <input type="checkbox" checked={selected} onChange={() => onToggleSel(f.id)} aria-label={`Select ${f.label}`} />
      </label>
      <div className="lib-row-main">
        <strong>{f.label}</strong>
        <p className="lib-path" title={f.path}>{f.path}</p>
        <p className="ui-dim">{f.videos} videos · {f.recursive ? "recursive" : "top-level"} · {f.last_scanned ? `scanned ${fmtDate(f.last_scanned)}` : "never scanned"}</p>
      </div>
      <div className="ui-row lib-row-actions">
        <Button size="sm" variant="ghost" onClick={() => onScan(f.id)} disabled={busy}>Rescan</Button>
        <Button size="sm" variant="ghost" onClick={() => onToggle(f)}>{f.enabled ? "Disable" : "Enable"}</Button>
        <Button size="sm" variant="danger" onClick={() => onDelete(f)}>Remove</Button>
      </div>
    </div>
  );
}

function StatsBlock({ stats }) {
  return (
    <div className="lib-stats">
      <StatGrid>
        <Stat label="Total time" value={fmtTotal(stats.total_duration)} />
        <Stat label="Watched" value={fmtTotal(stats.watched_duration)} />
        <Stat label="Remaining" value={fmtTotal(stats.remaining_duration)} />
        <Stat label="Progress" value={`${Math.round(stats.time_progress * 100)}%`} tone="accent" />
      </StatGrid>
      <div className="progress-row lib-progress-row">
        <ProgressBar value={stats.time_progress * 100} label="Local video progress" />
        <span className="ui-dim lib-count">{stats.watched_videos}/{stats.total_videos} videos watched</span>
      </div>
    </div>
  );
}

export default function LocalFiles({ watched = false }) {
  const [folders, setFolders] = useState([]);
  const [videos, setVideos] = useState([]);
  const [total, setTotal] = useState(0);
  const [next, setNext] = useState(0);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useToast();
  const [stats, setStats] = useState(null);
  const [path, setPath] = useState("");
  const [q, setQ] = useState("");
  const [folderId, setFolderId] = useState("");
  const [showFolders, setShowFolders] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const sentinel = useRef(null);
  const loadingRef = useRef(false);
  const reqRef = useRef(0);
  const nextRef = useRef(0);
  const qRef = useRef("");
  const folderRef = useRef("");

  const loadFolders = useCallback(async () => {
    try { const d = await getLocalFolders(); setFolders(d.folders || []); }
    catch (e) { setError(e.message); }
  }, []);

  const loadStats = useCallback(async (folder = "") => {
    try { setStats(await getLocalStats(folder)); }
    catch { /* stats are non-critical */ }
  }, []);

  const loadVideos = useCallback(async (reset = false) => {
    if (!reset && loadingRef.current) return;
    const req = ++reqRef.current;
    loadingRef.current = true;
    setLoading(true);
    try {
      const off = reset ? 0 : nextRef.current;
      const d = await getLocalVideos(24, off, folderRef.current, qRef.current, watched, "");
      if (req !== reqRef.current) return;
      nextRef.current = d.next;
      setNext(d.next);
      setTotal(d.total);
      const incoming = watched ? d.videos : d.videos.filter((v) => !v.watched_at);
      setVideos((prev) => reset ? incoming : [...prev, ...incoming]);
      setDone(d.next >= d.total);
      setError("");
    } catch (e) {
      if (req === reqRef.current) setError(e.message);
    } finally {
      if (req === reqRef.current) { loadingRef.current = false; setLoading(false); }
    }
  }, [watched]);

  useEffect(() => { loadFolders(); loadStats(); loadVideos(true); }, [loadFolders, loadStats, loadVideos, watched]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !loadingRef.current && !done) loadVideos(false);
    }, { rootMargin: "900px" });
    io.observe(el);
    return () => io.disconnect();
  }, [done, loadVideos]);

  const onAdd = async (e) => {
    e.preventDefault();
    if (!path.trim()) return;
    setBusy(true);
    try {
      const r = await addLocalFolder(path.trim(), true);
      setPath("");
      setShowFolders(true);
      setToast(`Added folder · ${r.scan?.created || 0} videos found`);
      await loadFolders(); await loadStats(folderRef.current); await loadVideos(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const onScan = async (id) => {
    setBusy(true);
    try {
      const r = await scanLocalFolder(id);
      setToast(`Scanned · +${r.scan.created} new, ${r.scan.updated} updated`);
      await loadFolders(); await loadStats(folderRef.current); await loadVideos(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const onRescanAll = async () => {
    setBusy(true);
    try {
      const r = await scanAllLocal();
      setToast(`Rescanned ${r.folders} folders · +${r.created} new, ${r.missing} missing`);
      await loadFolders(); await loadStats(folderRef.current); await loadVideos(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const toggleSel = (id) => setSelected((prev) => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const toggleAll = () => setSelected((prev) => prev.size === folders.length ? new Set() : new Set(folders.map((f) => f.id)));
  const selectedFolders = folders.filter((f) => selected.has(f.id));
  const bulkRun = async (fn, msg) => {
    setBusy(true);
    try {
      await fn(); setToast(msg); setSelected(new Set());
      await loadFolders(); await loadStats(folderRef.current); await loadVideos(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const bulkEnable = (on) => bulkRun(() => Promise.all(selectedFolders.map((f) => updateLocalFolder(f.id, { enabled: on }))), `${on ? "Enabled" : "Disabled"} ${selectedFolders.length} folders`);
  const bulkDelete = () => { if (!window.confirm(`Remove ${selectedFolders.length} selected folders?`)) return; bulkRun(() => Promise.all(selectedFolders.map((f) => deleteLocalFolder(f.id))), `Removed ${selectedFolders.length} folders`); };
  const bulkScan = () => bulkRun(() => Promise.all(selectedFolders.map((f) => scanLocalFolder(f.id))), `Rescanned ${selectedFolders.length} folders`);

  const onToggle = async (f) => {
    const hasChildren = folders.some((x) => x.id !== f.id && x.path.startsWith(f.path.replace(/\/$/, "") + "/"));
    try {
      await updateLocalFolder(f.id, { enabled: !f.enabled });
      setToast(`${!f.enabled ? "Enabled" : "Disabled"} “${f.label}”${hasChildren ? " and child folders" : ""}`);
      await loadFolders(); await loadStats(folderRef.current); await loadVideos(true);
    } catch (e) { setError(e.message); }
  };

  const onDelete = async (f) => {
    const hasChildren = folders.some((x) => x.id !== f.id && x.path.startsWith(f.path.replace(/\/$/, "") + "/"));
    if (!window.confirm(`Remove folder "${f.label}"${hasChildren ? " and its child folders" : ""}? Indexed videos will be removed from this list.`)) return;
    try {
      await deleteLocalFolder(f.id);
      setToast(`Removed “${f.label}”${hasChildren ? " and child folders" : ""}`);
      await loadFolders(); await loadStats(folderRef.current); await loadVideos(true);
    } catch (e) { setError(e.message); }
  };

  const onPlay = async (v) => {
    setBusy(true);
    try {
      await playLocalVideo(v.id);
      setToast(`Opening in VLC: ${v.name}`);
      localStorage.setItem("ytrec-resume", JSON.stringify({ type: "local", id: v.id, name: v.name, ts: Date.now() }));
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const onReveal = async (v) => {
    try { await revealLocalVideo(v.id); setToast("Opened file location"); }
    catch (e) { setError(e.message); }
  };

  const onUpdate = async (id, patch) => {
    try {
      const u = await updateLocalVideo(id, patch);
      setVideos((prev) => prev.map((x) => x.id === id ? { ...x, ...u } : x));
      setToast("Saved");
    } catch (e) { setError(e.message); }
  };

  const onWatch = async (v, markWatched) => {
    setBusy(true);
    try {
      await watchLocalVideo(v.id, markWatched);
      setVideos((prev) => prev.filter((x) => x.id !== v.id));
      setTotal((t) => Math.max(0, t - 1));
      loadStats();
      setToast(markWatched ? "Moved to Watched" : "Moved back to Local Videos");
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const applyFilter = useCallback((nextQ, nextFolder) => {
    qRef.current = nextQ; folderRef.current = nextFolder;
    setQ(nextQ); setFolderId(nextFolder);
    nextRef.current = 0; setDone(false);
    loadVideos(true); loadStats(nextFolder);
  }, [loadVideos, loadStats]);

  return (
    <section className="lib-page">
      {error && <Banner tone="error" onDismiss={() => setError("")}>{error}</Banner>}

      <Panel
        title={watched ? "Watched Local Videos" : "Local Videos"}
        subtitle={watched ? `${total} watched videos` : `${folders.length} folders · ${total} videos`}
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={onRescanAll} disabled={busy}>Rescan</Button>
            {!watched && (
              <Button size="sm" variant="ghost" onClick={() => setShowFolders((s) => !s)} aria-expanded={showFolders}>
                {showFolders ? "Hide folders" : "Manage folders"}
              </Button>
            )}
          </>
        }
      >
        {!watched && (
          <form className="lib-form" onSubmit={onAdd}>
            <Field label="Folder path">
              <Input placeholder="Add folder path, e.g. /home/saksham/Videos" value={path} onChange={(e) => setPath(e.target.value)} aria-label="Folder path" />
            </Field>
            <Button type="submit" variant="primary" disabled={busy || !path.trim()}>Add folder</Button>
          </form>
        )}

        {!watched && showFolders && (
          <div className="lib-manager">
            {folders.length > 0 && (
              <BulkBar
                label={
                  <label className="lib-check">
                    <input type="checkbox" checked={selected.size === folders.length && folders.length > 0} onChange={toggleAll} />
                    <span>{selected.size ? `${selected.size} selected` : "Select all"}</span>
                  </label>
                }
              >
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => bulkEnable(true)}>Enable</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => bulkEnable(false)}>Disable</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={bulkScan}>Rescan</Button>
                <Button size="sm" variant="danger" disabled={busy} onClick={bulkDelete}>Remove</Button>
              </BulkBar>
            )}
            {folders.length === 0 ? (
              <p className="ui-muted">No folders yet. Add a folder path to scan videos.</p>
            ) : (
              <div className="lib-folders">
                {folders.map((f) => (
                  <FolderRow
                    key={f.id}
                    f={f}
                    selected={selected.has(f.id)}
                    busy={busy}
                    onToggleSel={toggleSel}
                    onScan={onScan}
                    onToggle={onToggle}
                    onDelete={onDelete}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {stats && <StatsBlock stats={stats} />}

        <Toolbar>
          <Filters q={q} folderId={folderId} folders={folders} onFilter={applyFilter} />
          <span className="ui-dim lib-count">{videos.length} / {total}</span>
        </Toolbar>
      </Panel>

      <div className="lib-grid">
        {loading && videos.length === 0
          ? <Skeleton count={8} />
          : videos.map((v) => (
            <VideoCard
              key={v.id}
              v={v}
              onPlay={onPlay}
              onWatch={onWatch}
              onReveal={onReveal}
              onUpdate={onUpdate}
              busy={busy}
              watchedMode={watched}
            />
          ))}
      </div>

      <div ref={sentinel} className="sentinel" aria-live="polite">
        {loading && <Spinner />}
        {!loading && done && videos.length > 0 && <p>That's all the local files.</p>}
        {!loading && done && videos.length === 0 && (
          <Empty title={watched ? "No watched local videos yet." : "No local videos found. Add a folder and scan."} />
        )}
      </div>
      <Toast>{toast}</Toast>
    </section>
  );
}
