import { memo, useCallback, useEffect, useRef, useState } from "react";
import { addLocalFolder, deleteLocalFolder, getLocalFolders, getLocalStats, getLocalSubfolders, getLocalVideos, playLocalVideo, revealLocalVideo, scanAllLocal, scanLocalFolder, updateLocalFolder, updateLocalVideo, watchLocalVideo } from "./api";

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

const Card = memo(function Card({ v, onPlay, onWatch, onReveal, onUpdate, busy, watchedMode }) {
  const [ed, setEd] = useState(false);
  const [note, setNote] = useState(v.note || "");
  const [tags, setTags] = useState(v.tags || "");
  return (
    <article className="card local-card">
      <button className="thumb thumb-btn" onClick={() => onPlay(v)} aria-label={`Play ${v.name} in VLC`} disabled={busy}>
        {v.thumb ? <img src={v.thumb} alt="" loading="lazy" /> : <div className="thumb-placeholder"><span>🎬</span></div>}
        {v.duration > 0 && <span className="dur">{fmtDur(v.duration)}</span>}
        <span className="play-overlay">▶ Play in VLC</span>
      </button>
      <div className="body">
        <h3 title={v.name}>{v.pinned ? "📌 " : ""}{v.name}</h3>
        <p className="meta">{fmtBytes(v.size)}{v.width ? <> <span className="dot">·</span> {v.width}×{v.height}</> : null}{v.mtime ? <> <span className="dot">·</span> {fmtDate(v.mtime)}</> : null}</p>
        <p className="why">From <strong>{v.folder}</strong></p>
        <p className="path-line" title={v.path}>{v.path}</p>
        {v.tags && !ed && <p className="meta">Tags: {v.tags}</p>}
        {v.note && !ed && <p className="meta" title={v.note}>Note: {v.note}</p>}
        {ed && <div style={{display:"grid",gap:6}}><input value={tags} onChange={e=>setTags(e.target.value)} placeholder="Tags (comma separated)" aria-label="Tags" /><input value={note} onChange={e=>setNote(e.target.value)} placeholder="Note" aria-label="Note" /><div className="row-actions"><button className="ghost" onClick={()=>{ onUpdate(v.id,{note,tags}); setEd(false); }}>Save</button><button className="ghost" onClick={()=>setEd(false)}>Cancel</button></div></div>}
        <div className="foot">
          <span className="chip" title={v.folder}>{v.folder}</span>
          <div className="votes">
            <button className="ghost" onClick={()=>onUpdate(v.id,{pinned:!v.pinned})}>{v.pinned?"Unpin":"Pin"}</button>
            <button className="ghost" onClick={()=>setEd(e=>!e)}>Edit</button>
            <button className="ghost" onClick={() => onReveal(v)} disabled={busy}>Folder</button>
            <button className="ghost" onClick={() => onWatch(v, !watchedMode)} disabled={busy}>{watchedMode ? "Unwatch" : "Watched"}</button>
            <button className="primary play-btn" onClick={() => onPlay(v)} disabled={busy}>▶ VLC</button>
          </div>
        </div>
      </div>
    </article>
  );
});

const Filters = memo(function Filters({ q, folderId, folders, onFilter }) {
  const [ftext, setFtext] = useState("");
  useEffect(() => { const f = folders.find((x) => String(x.id) === String(folderId)); setFtext(f ? (f.label || f.path) : ""); }, [folderId, folders]);
  const pick = (val) => { const f = folders.find((x) => (x.label || x.path) === val); onFilter(q, f ? String(f.id) : ""); };
  return (
    <>
      <input placeholder="Filter by name…" value={q} onChange={(e) => onFilter(e.target.value, folderId)} aria-label="Filter local videos" />
      <input list="local-folder-list" placeholder="All folders (type to search)…" value={ftext} onChange={(e) => { setFtext(e.target.value); if (!e.target.value) onFilter(q, ""); }} onBlur={(e) => pick(e.target.value)} aria-label="Filter by folder" />
      <datalist id="local-folder-list">{folders.map((f) => <option key={f.id} value={f.label || f.path} />)}</datalist>
    </>
  );
});

export default function LocalFiles({ watched = false }) {
  const [folders, setFolders] = useState([]);
  const [videos, setVideos] = useState([]);
  const [total, setTotal] = useState(0);
  const [next, setNext] = useState(0);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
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

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 2200); return () => clearTimeout(t); }, [toast]);

  const loadFolders = useCallback(async () => {
    try { const d = await getLocalFolders(); setFolders(d.folders || []); }
    catch (e) { setError(e.message); }
  }, []);

  const loadStats = useCallback(async () => {
    try { setStats(await getLocalStats("")); }
    catch { /* stats are non-critical */ }
  }, []);

  const loadVideos = useCallback(async (reset = false) => {
    if (!reset && loadingRef.current) return;
    const req = ++reqRef.current;
    loadingRef.current = true; setLoading(true);
    try {
      const off = reset ? 0 : nextRef.current;
      const d = await getLocalVideos(24, off, folderRef.current, qRef.current, watched, "");
      if (req !== reqRef.current) return;
      nextRef.current = d.next;
      setNext(d.next);
      setTotal(d.total);
      setVideos((prev) => reset ? d.videos : [...prev, ...d.videos]);
      setDone(d.next >= d.total);
      setError("");
    } catch (e) { if (req === reqRef.current) setError(e.message); }
    finally { if (req === reqRef.current) { loadingRef.current = false; setLoading(false); } }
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
      setPath(""); setShowFolders(true);
      setToast(`Added folder · ${r.scan?.created || 0} videos found`);
      await loadFolders(); await loadStats(); await loadVideos(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const onScan = async (id) => {
    setBusy(true);
    try {
      const r = await scanLocalFolder(id);
      setToast(`Scanned · +${r.scan.created} new, ${r.scan.updated} updated`);
      await loadFolders(); await loadStats(); await loadVideos(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const onRescanAll = async () => {
    setBusy(true);
    try {
      const r = await scanAllLocal();
      setToast(`Rescanned ${r.folders} folders · +${r.created} new, ${r.missing} missing`);
      await loadFolders(); await loadStats(); await loadVideos(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const toggleSel = (id) => setSelected((prev) => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  const toggleAll = () => setSelected((prev) => prev.size === folders.length ? new Set() : new Set(folders.map((f) => f.id)));
  const selectedFolders = folders.filter((f) => selected.has(f.id));
  const bulkRun = async (fn, msg) => { setBusy(true); try { await fn(); setToast(msg); setSelected(new Set()); await loadFolders(); await loadStats(); await loadVideos(true); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const bulkEnable = (on) => bulkRun(() => Promise.all(selectedFolders.map((f) => updateLocalFolder(f.id, { enabled: on }))), `${on ? "Enabled" : "Disabled"} ${selectedFolders.length} folders`);
  const bulkDelete = () => { if (!window.confirm(`Remove ${selectedFolders.length} selected folders?`)) return; bulkRun(() => Promise.all(selectedFolders.map((f) => deleteLocalFolder(f.id))), `Removed ${selectedFolders.length} folders`); };
  const bulkScan = () => bulkRun(() => Promise.all(selectedFolders.map((f) => scanLocalFolder(f.id))), `Rescanned ${selectedFolders.length} folders`);

  const onToggle = async (f) => {
    const hasChildren = folders.some((x) => x.id !== f.id && x.path.startsWith(f.path.replace(/\/$/, "") + "/"));
    try {
      await updateLocalFolder(f.id, { enabled: !f.enabled });
      setToast(`${!f.enabled ? "Enabled" : "Disabled"} “${f.label}”${hasChildren ? " and child folders" : ""}`);
      await loadFolders(); await loadStats(); await loadVideos(true);
    } catch (e) { setError(e.message); }
  };

  const onDelete = async (f) => {
    const hasChildren = folders.some((x) => x.id !== f.id && x.path.startsWith(f.path.replace(/\/$/, "") + "/"));
    if (!window.confirm(`Remove folder "${f.label}"${hasChildren ? " and its child folders" : ""}? Indexed videos will be removed from this list.`)) return;
    try {
      await deleteLocalFolder(f.id);
      setToast(`Removed “${f.label}”${hasChildren ? " and child folders" : ""}`);
      await loadFolders(); await loadStats(); await loadVideos(true);
    } catch (e) { setError(e.message); }
  };

  const onPlay = async (v) => {
    setBusy(true);
    try { await playLocalVideo(v.id); setToast(`Opening in VLC: ${v.name}`); localStorage.setItem("ytrec-resume", JSON.stringify({type:"local", id:v.id, name:v.name, ts:Date.now()})); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const onReveal = async (v) => {
    try { await revealLocalVideo(v.id); setToast("Opened file location"); }
    catch (e) { setError(e.message); }
  };

  const onUpdate = async (id, patch) => {
    try { const u = await updateLocalVideo(id, patch); setVideos(prev => prev.map(x => x.id===id ? {...x, ...u} : x)); setToast("Saved"); }
    catch (e) { setError(e.message); }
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
    loadVideos(true); loadStats();
  }, [loadVideos, loadStats]);

  return (
    <section className="local-files">
      {error && <div className="error" role="alert"><span>{error}</span><button className="ghost" onClick={() => setError("")}>dismiss</button></div>}

      <div className="panel">
        <header>
          <div>
            <h2>{watched ? "Watched Local Videos" : "Local Videos"}</h2>
            <p className="meta">{watched ? `${total} watched videos` : `${folders.length} folders · ${total} videos`}</p>
          </div>
          <div className="row-actions">
            <button className="ghost" onClick={onRescanAll} disabled={busy}>Rescan</button>
            {!watched && <button className="ghost" onClick={() => setShowFolders((s) => !s)}>{showFolders ? "Hide folders" : "Manage folders"}</button>}
          </div>
        </header>

        {!watched && (
        <form className="add-form" onSubmit={onAdd}>
          <input placeholder="Add folder path, e.g. /home/saksham/Videos" value={path} onChange={(e) => setPath(e.target.value)} aria-label="Folder path" />
          <button className="primary" disabled={busy || !path.trim()}>Add folder</button>
        </form>
        )}

        {!watched && showFolders && (
          <div className="folder-list">
            {folders.length > 0 && (
              <div className="bulk-bar">
                <label className="check"><input type="checkbox" checked={selected.size === folders.length && folders.length > 0} onChange={toggleAll} /> <span>{selected.size ? `${selected.size} selected` : "Select all"}</span></label>
                {selected.size > 0 && <div className="row-actions">
                  <button className="ghost" disabled={busy} onClick={() => bulkEnable(true)}>Enable</button>
                  <button className="ghost" disabled={busy} onClick={() => bulkEnable(false)}>Disable</button>
                  <button className="ghost" disabled={busy} onClick={bulkScan}>Rescan</button>
                  <button className="ghost danger" disabled={busy} onClick={bulkDelete}>Remove</button>
                </div>}
              </div>
            )}
            {folders.length === 0 ? <p className="meta">No folders yet. Add a folder path to scan videos.</p> :
              folders.map((f) => (
                <div key={f.id} className={`folder-row${f.enabled ? "" : " off"}${selected.has(f.id) ? " selected" : ""}`}>
                  <label className="check folder-check"><input type="checkbox" checked={selected.has(f.id)} onChange={() => toggleSel(f.id)} aria-label={`Select ${f.label}`} /></label>
                  <div className="folder-main">
                    <strong>{f.label}</strong>
                    <span className="meta" title={f.path}>{f.path}</span>
                    <span className="meta">{f.videos} videos · {f.recursive ? "recursive" : "top-level"} · {f.last_scanned ? `scanned ${fmtDate(f.last_scanned)}` : "never scanned"}</span>
                  </div>
                  <div className="row-actions">
                    <button className="ghost" onClick={() => onScan(f.id)} disabled={busy}>Rescan</button>
                    <button className="ghost" onClick={() => onToggle(f)}>{f.enabled ? "Disable" : "Enable"}</button>
                    <button className="ghost danger" onClick={() => onDelete(f)}>Remove</button>
                  </div>
                </div>
              ))}
          </div>
        )}


        {stats && (
          <div className="local-stats" aria-label="Local video progress">
            <div className="local-stats-grid">
              <div className="tile"><span>Total time</span><strong>{fmtTotal(stats.total_duration)}</strong></div>
              <div className="tile"><span>Watched</span><strong>{fmtTotal(stats.watched_duration)}</strong></div>
              <div className="tile"><span>Remaining</span><strong>{fmtTotal(stats.remaining_duration)}</strong></div>
              <div className="tile accent"><span>Progress</span><strong>{Math.round(stats.time_progress * 100)}%</strong></div>
            </div>
            <div className="progress-row">
              <div className="progress-bar" role="progressbar" aria-valuenow={Math.round(stats.time_progress * 100)} aria-valuemin="0" aria-valuemax="100">
                <span style={{ width: `${Math.min(stats.time_progress * 100, 100)}%` }} />
              </div>
              <span className="meta">{stats.watched_videos}/{stats.total_videos} videos watched</span>
            </div>
          </div>
        )}
        <div className="toolbar">
          <Filters q={q} folderId={folderId} folders={folders} onFilter={applyFilter} />
          <span className="meta">{videos.length} / {total}</span>
        </div>
      </div>

      <div className="grid">
        {loading && videos.length === 0
          ? Array.from({ length: 8 }, (_, i) => <article key={i} className="card skeleton" aria-hidden="true"><div className="sk-thumb" /><div className="body"><div className="sk-line w90" /><div className="sk-line w60" /><div className="sk-line w40" /></div></article>)
          : videos.map((v) => <Card key={v.id} v={v} onPlay={onPlay} onWatch={onWatch} onReveal={onReveal} onUpdate={onUpdate} busy={busy} watchedMode={watched} />)}
      </div>

      <div ref={sentinel} className="sentinel" aria-live="polite">
        {loading && <span className="spinner" />}
        {!loading && done && videos.length > 0 && <p>That's all the local files.</p>}
        {!loading && done && videos.length === 0 && <p>{watched ? "No watched local videos yet." : "No local videos found. Add a folder and scan."}</p>}
      </div>
      <div className="toast" aria-live="polite" aria-atomic="true">{toast}</div>
    </section>
  );
}
