import { memo, useCallback, useEffect, useRef, useState } from "react";
import { addPdfFolder, deletePdfFolder, getPdfDocuments, getPdfFolders, getPdfStats, openPdfDocument, reorderPdfFolders, revealPdfDocument, scanAllPdfs, scanPdfFolder, updatePdfDocument, updatePdfFolder, watchPdfDocument } from "./api";

const fmtBytes = (n) => { if(!n) return "0 B"; const u=["B","KB","MB","GB","TB"]; const i=Math.min(Math.floor(Math.log(n)/Math.log(1024)),u.length-1); const v=n/Math.pow(1024,i); return `${v>=10||i===0?v.toFixed(0):v.toFixed(1)} ${u[i]}`; };
const fmtDate = (iso) => { if(!iso) return ""; return new Date(iso).toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"}); };

const Card = memo(function Card({ v, onOpen, onWatch, onReveal, onUpdate, busy, watchedMode }) {
  const [ed, setEd] = useState(false);
  const [note, setNote] = useState(v.note || "");
  const [tags, setTags] = useState(v.tags || "");
  return (
    <article className="card local-card">
      <button className="thumb thumb-btn" onClick={() => onOpen(v)} aria-label={`Open ${v.name}`} disabled={busy}>
        {v.thumb ? <img src={v.thumb} alt="" loading="lazy" /> : <div className="thumb-placeholder"><span>📄</span></div>}
        {v.pages > 0 && <span className="dur">{v.pages} pages</span>}
        <span className="play-overlay">Open</span>
      </button>
      <div className="body">
        <h3 title={v.name}>{v.pinned ? "📌 " : ""}{v.name}</h3>
        <p className="meta">{fmtBytes(v.size)}{v.pages ? <> <span className="dot">·</span> {v.pages} pages</> : null}{v.mtime ? <> <span className="dot">·</span> {fmtDate(v.mtime)}</> : null}</p>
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
            <button className="ghost" onClick={() => onWatch(v, !watchedMode)} disabled={busy}>{watchedMode ? "Unwatch" : "Read"}</button>
            <button className="primary play-btn" onClick={() => onOpen(v)} disabled={busy}>Open</button>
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
      <input placeholder="Filter by name…" value={q} onChange={(e) => onFilter(e.target.value, folderId)} aria-label="Filter documents" />
      <input list="pdf-folder-list" placeholder="All folders (type to search)…" value={ftext} onChange={(e) => { setFtext(e.target.value); if (!e.target.value) onFilter(q, ""); }} onBlur={(e) => pick(e.target.value)} aria-label="Filter by folder" />
      <datalist id="pdf-folder-list">{folders.map((f) => <option key={f.id} value={f.label || f.path} />)}</datalist>
    </>
  );
});

export default function PdfFiles({ watched = false }) {
  const [folders, setFolders] = useState([]);
  const [docs, setDocs] = useState([]);
  const [total, setTotal] = useState(0);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [path, setPath] = useState("");
  const [q, setQ] = useState("");
  const [folderId, setFolderId] = useState("");
  const [showFolders, setShowFolders] = useState(false);
  const [enabledOpen, setEnabledOpen] = useState(true);
  const [disabledOpen, setDisabledOpen] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const [stats, setStats] = useState(null);
  const [dragId, setDragId] = useState(null);
  const sentinel = useRef(null);
  const loadingRef = useRef(false);
  const reqRef = useRef(0);
  const nextRef = useRef(0);
  const qRef = useRef(""); const folderRef = useRef("");

  useEffect(() => { if (!toast) return; const t=setTimeout(()=>setToast(""),2200); return ()=>clearTimeout(t); }, [toast]);

  const loadFolders = useCallback(async () => { try { const d=await getPdfFolders(); setFolders(d.folders||[]); } catch(e){ setError(e.message); } }, []);
  const loadStats = useCallback(async () => { try { setStats(await getPdfStats("")); } catch {} }, []);
  const loadDocs = useCallback(async (reset=false) => {
    if (!reset && loadingRef.current) return;
    const req = ++reqRef.current;
    loadingRef.current = true; setLoading(true);
    try {
      const off = reset ? 0 : nextRef.current;
      const d = await getPdfDocuments(24, off, folderRef.current, qRef.current, watched, "");
      if (req !== reqRef.current) return;
      nextRef.current=d.next; setTotal(d.total);
      setDocs(prev => reset ? d.documents : [...prev, ...d.documents]);
      setDone(d.next >= d.total); setError("");
    } catch(e){ if (req === reqRef.current) setError(e.message); }
    finally { if (req === reqRef.current) { loadingRef.current=false; setLoading(false); } }
  }, [watched]);

  useEffect(() => { loadFolders(); loadStats(); loadDocs(true); }, [loadFolders, loadStats, loadDocs, watched]);
  useEffect(() => {
    const el=sentinel.current; if(!el) return;
    const io=new IntersectionObserver(entries=>{ if(entries[0].isIntersecting && !loadingRef.current && !done) loadDocs(false); }, {rootMargin:"900px"});
    io.observe(el); return ()=>io.disconnect();
  }, [done, loadDocs]);

  useEffect(() => {
    if (!folderId) return;
    const f = folders.find((x) => String(x.id) === String(folderId));
    if (f && !f.enabled) { folderRef.current = ""; setFolderId(""); nextRef.current = 0; setDone(false); loadDocs(true); loadStats(); }
  }, [folders, folderId, loadDocs, loadStats]);

  const onAdd = async (e) => { e.preventDefault(); if(!path.trim()) return; setBusy(true); try { const r=await addPdfFolder(path.trim(),true); setPath(""); setShowFolders(true); setToast(`Added folder · ${r.scan?.created||0} documents`); await loadFolders(); await loadStats(); await loadDocs(true);} catch(e){ setError(e.message);} finally{ setBusy(false);} };
  const onScan = async (id) => { setBusy(true); try { const r=await scanPdfFolder(id); setToast(`Scanned · +${r.scan.created} new`); await loadFolders(); await loadStats(); await loadDocs(true);} catch(e){ setError(e.message);} finally{ setBusy(false);} };
  const onRescanAll = async () => { setBusy(true); try { const r=await scanAllPdfs(); setToast(`Rescanned ${r.folders} folders · +${r.created} new, ${r.missing} missing`); await loadFolders(); await loadStats(); await loadDocs(true);} catch(e){ setError(e.message);} finally{ setBusy(false);} };
  const toggleSel = (id) => setSelected((prev) => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  const toggleSection = (list) => setSelected((prev) => { const ids = list.map((f) => f.id); const all = ids.every((id) => prev.has(id)); const next = new Set(prev); ids.forEach((id) => all ? next.delete(id) : next.add(id)); return next; });
  const selectedFolders = folders.filter((f) => selected.has(f.id));
  const sortedFolders = [...folders].sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: "base" }));
  const depthIn = (f, list) => { const p = f.path.replace(/\/$/, ""); let d = 0; for (const o of list) { const op = o.path.replace(/\/$/, ""); if (op !== p && p.startsWith(op + "/")) d++; } return d; };
  const enabledFolders = sortedFolders.filter((f) => f.enabled);
  const disabledFolders = sortedFolders.filter((f) => !f.enabled);
  const onDropFolder = async (targetId, sectionEnabled) => {
    const src = dragId; setDragId(null);
    if (!src || src === targetId) return;
    const sectionList = sectionEnabled ? enabledFolders : disabledFolders;
    const ids = sectionList.map((f) => f.id);
    const from = ids.indexOf(src), to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1); ids.splice(to, 0, src);
    const allIds = [...(sectionEnabled ? ids : enabledFolders.map((f) => f.id)), ...(sectionEnabled ? disabledFolders.map((f) => f.id) : ids)];
    setFolders((prev) => { const pos = new Map(allIds.map((id, i) => [id, i])); return prev.map((f) => pos.has(f.id) ? { ...f, position: pos.get(f.id) } : f); });
    try { await reorderPdfFolders(allIds); } catch (e) { setError(e.message); loadFolders(); }
  };
  const bulkRun = async (fn, msg) => { setBusy(true); try { await fn(); setToast(msg); setSelected(new Set()); await loadFolders(); await loadStats(); await loadDocs(true); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const bulkEnable = (on) => bulkRun(() => Promise.all(selectedFolders.map((f) => updatePdfFolder(f.id, { enabled: on }))), `${on ? "Enabled" : "Disabled"} ${selectedFolders.length} folders`);
  const bulkDelete = () => { if (!window.confirm(`Remove ${selectedFolders.length} selected folders?`)) return; bulkRun(() => Promise.all(selectedFolders.map((f) => deletePdfFolder(f.id))), `Removed ${selectedFolders.length} folders`); };
  const bulkScan = () => bulkRun(() => Promise.all(selectedFolders.map((f) => scanPdfFolder(f.id))), `Rescanned ${selectedFolders.length} folders`);
  const onToggle = async (f) => { const hasChildren = folders.some((x) => x.id !== f.id && x.path.startsWith(f.path.replace(/\/$/, "") + "/")); try { await updatePdfFolder(f.id,{enabled:!f.enabled}); setToast(`${!f.enabled ? "Enabled" : "Disabled"} “${f.label}”${hasChildren ? " and child folders" : ""}`); await loadFolders(); await loadStats(); await loadDocs(true);} catch(e){ setError(e.message);} };
  const onDelete = async (f) => { const hasChildren = folders.some((x) => x.id !== f.id && x.path.startsWith(f.path.replace(/\/$/, "") + "/")); if(!window.confirm(`Remove folder "${f.label}"${hasChildren ? " and its child folders" : ""}?`)) return; try { await deletePdfFolder(f.id); setToast(`Removed “${f.label}”${hasChildren ? " and child folders" : ""}`); await loadFolders(); await loadStats(); await loadDocs(true);} catch(e){ setError(e.message);} };
  const onOpen = async (v) => { setBusy(true); try { await openPdfDocument(v.id); setToast(`Opened: ${v.name}`); localStorage.setItem("ytrec-resume", JSON.stringify({type:"pdf", id:v.id, name:v.name, ts:Date.now()})); } catch(e){ setError(e.message);} finally{ setBusy(false);} };
  const onReveal = async (v) => { try { await revealPdfDocument(v.id); setToast("Opened file location"); } catch(e){ setError(e.message);} };
  const onUpdate = async (id, patch) => { try { const u = await updatePdfDocument(id, patch); setDocs(prev => prev.map(x => x.id===id ? {...x, ...u} : x)); setToast("Saved"); } catch(e){ setError(e.message);} };
  const onWatch = async (v, mark) => { setBusy(true); try { await watchPdfDocument(v.id,mark); setDocs(prev=>prev.filter(x=>x.id!==v.id)); setTotal(t=>Math.max(0,t-1)); loadStats(); setToast(mark?"Moved to Read":"Moved back to Documents"); } catch(e){ setError(e.message);} finally{ setBusy(false);} };
  const applyFilter = useCallback((nq, nf) => { qRef.current = nq; folderRef.current = nf; setQ(nq); setFolderId(nf); nextRef.current = 0; setDone(false); loadDocs(true); loadStats(); }, [loadDocs, loadStats]);

  return (
    <section className="local-files">
      {error && <div className="error" role="alert"><span>{error}</span><button className="ghost" onClick={()=>setError("")}>dismiss</button></div>}
      <div className="panel">
        <header>
          <div>
            <h2>{watched ? "Read Documents" : "Documents"}</h2>
            <p className="meta">{watched ? `${total} read documents` : `${folders.length} folders · ${total} documents`}</p>
          </div>
          <div className="row-actions"><button className="ghost" onClick={onRescanAll} disabled={busy}>Rescan</button>{!watched && <button className="ghost" onClick={()=>setShowFolders(s=>!s)}>{showFolders?"Hide folders":"Manage folders"}</button>}</div>
        </header>

        {!watched && <form className="add-form" onSubmit={onAdd}><input placeholder="Add folder path..." value={path} onChange={e=>setPath(e.target.value)} aria-label="Folder path" /><button className="primary" disabled={busy||!path.trim()}>Add folder</button></form>}
        {!watched && showFolders && <div className="folder-sections">
          {selected.size > 0 && <div className="bulk-bar">
            <span className="meta">{selected.size} selected</span>
            <div className="row-actions">
              <button className="ghost" disabled={busy} onClick={()=>bulkEnable(true)}>Enable</button>
              <button className="ghost" disabled={busy} onClick={()=>bulkEnable(false)}>Disable</button>
              <button className="ghost" disabled={busy} onClick={bulkScan}>Rescan</button>
              <button className="ghost danger" disabled={busy} onClick={bulkDelete}>Remove</button>
            </div>
          </div>}
          {[{title:`Enabled folders (${enabledFolders.length})`, list:enabledFolders, open:enabledOpen, setOpen:setEnabledOpen, off:false},
            {title:`Disabled folders (${disabledFolders.length})`, list:disabledFolders, open:disabledOpen, setOpen:setDisabledOpen, off:true}].map((sec) => (
            <div key={sec.title} className={`folder-section${sec.off ? " off" : ""}`}>
              <button className="folder-section-head" onClick={() => sec.setOpen((o) => !o)} aria-expanded={sec.open}>
                <span className="folder-section-title">{sec.open ? "▾" : "▸"} {sec.title}</span>
                <span className="meta">{sec.list.length}</span>
              </button>
              {sec.open && <div className="folder-list">
                {sec.list.length > 0 && <div className="bulk-bar section-bulk">
                  <label className="check"><input type="checkbox" checked={sec.list.every((f) => selected.has(f.id))} onChange={() => toggleSection(sec.list)} /> <span>Select all</span></label>
                </div>}
                {sec.list.length === 0 ? <p className="meta">No folders.</p> : sec.list.map((f) => {
                  const depth = depthIn(f, sec.list);
                  return (
                    <div key={f.id} className={`folder-row${f.enabled ? "" : " off"}${selected.has(f.id) ? " selected" : ""}${dragId === f.id ? " dragging" : ""}`} style={{ marginLeft: Math.min(depth, 8) * 18 }} draggable onDragStart={(e) => { if (e.target.closest("button,input,label,a")) { e.preventDefault(); return; } e.dataTransfer.effectAllowed = "move"; setDragId(f.id); }} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; }} onDrop={() => onDropFolder(f.id, !sec.off)} onDragEnd={() => setDragId(null)}>
                      <span className="drag-handle" aria-hidden="true">⋮⋮</span>
                      <label className="check folder-check"><input type="checkbox" checked={selected.has(f.id)} onChange={() => toggleSel(f.id)} aria-label={`Select ${f.label}`} /></label>
                      <div className="folder-main">
                        <strong>{depth > 0 && <span className="tree-mark">└ </span>}{f.label}</strong>
                        <span className="meta" title={f.path}>{f.path}</span>
                        <span className="meta">{f.documents} documents · {f.recursive ? "recursive" : "top-level"}</span>
                      </div>
                      <div className="row-actions">
                        <button className="ghost" onClick={() => onScan(f.id)} disabled={busy}>Rescan</button>
                        <button className="ghost" onClick={() => onToggle(f)}>{f.enabled ? "Disable" : "Enable"}</button>
                        <button className="ghost danger" onClick={() => onDelete(f)}>Remove</button>
                      </div>
                    </div>
                  );
                })}
              </div>}
            </div>
          ))}
        </div>}

        {stats && <div className="local-stats"><div className="local-stats-grid">
          <div className="tile"><span>Total documents</span><strong>{stats.total_documents}</strong></div>
          <div className="tile"><span>Read</span><strong>{stats.watched_documents}</strong></div>
          <div className="tile"><span>Remaining</span><strong>{stats.unwatched_documents}</strong></div>
          <div className="tile accent"><span>Progress</span><strong>{Math.round(stats.progress*100)}%</strong></div>
        </div><div className="progress-row"><div className="progress-bar" role="progressbar" aria-valuenow={Math.round(stats.progress*100)} aria-valuemin="0" aria-valuemax="100"><span style={{width:`${Math.min(stats.progress*100,100)}%`}} /></div><span className="meta">{stats.watched_pages}/{stats.total_pages} pages read</span></div></div>}

        <div className="toolbar">
          <Filters q={q} folderId={folderId} folders={enabledFolders} onFilter={applyFilter} />
          <span className="meta">{docs.length} / {total}</span>
        </div>
      </div>
      <div className="grid">{loading && docs.length === 0 ? Array.from({length:8},(_,i)=><article key={i} className="card skeleton" aria-hidden="true"><div className="sk-thumb" /><div className="body"><div className="sk-line w90" /><div className="sk-line w60" /><div className="sk-line w40" /></div></article>) : docs.map(v=><Card key={v.id} v={v} onOpen={onOpen} onWatch={onWatch} onReveal={onReveal} onUpdate={onUpdate} busy={busy} watchedMode={watched} />)}</div>
      <div ref={sentinel} className="sentinel" aria-live="polite">{loading && <span className="spinner" />}{!loading && done && docs.length>0 && <p>That's all the documents.</p>}{!loading && done && docs.length===0 && <p>{watched?"No read documents yet.":"No documents found. Add a folder and scan."}</p>}</div>
      <div className="toast" aria-live="polite" aria-atomic="true">{toast}</div>
    </section>
  );
}
