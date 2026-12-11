import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  addPdfFolder,
  deletePdfFolder,
  getPdfDocuments,
  getPdfFolders,
  getPdfStats,
  openPdfDocument,
  reorderPdfFolders,
  revealPdfDocument,
  scanAllPdfs,
  scanPdfFolder,
  updatePdfDocument,
  updatePdfFolder,
  watchPdfDocument,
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
const fmtDate = (iso) => {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
};

const PdfCard = memo(function PdfCard({ v, onOpen, onWatch, onReveal, onUpdate, busy, watchedMode }) {
  const [ed, setEd] = useState(false);
  const [note, setNote] = useState(v.note || "");
  const [tags, setTags] = useState(v.tags || "");
  return (
    <Card className="lib-card">
      <button className="lib-thumb" onClick={() => onOpen(v)} aria-label={`Open ${v.name}`} disabled={busy}>
        {v.thumb ? <img src={v.thumb} alt="" loading="lazy" /> : <span className="lib-thumb-ph" aria-hidden="true">📄</span>}
        {v.pages > 0 && <Pill className="lib-dur">{v.pages} pages</Pill>}
        <span className="lib-overlay" aria-hidden="true">Open</span>
      </button>
      <div className="lib-card-body">
        <h3 className="lib-title" title={v.name}>{v.pinned ? "📌 " : ""}{v.name}</h3>
        <p className="lib-meta">
          {fmtBytes(v.size)}
          {v.pages ? <> <span aria-hidden="true">·</span> {v.pages} pages</> : null}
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
            <Button size="sm" variant="ghost" onClick={() => onWatch(v, !watchedMode)} disabled={busy}>{watchedMode ? "Unwatch" : "Read"}</Button>
            <Button size="sm" variant="primary" onClick={() => onOpen(v)} disabled={busy}>Open</Button>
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
  return (
    <>
      <Input placeholder="Filter by name…" value={q} onChange={(e) => onFilter(e.target.value, folderId)} aria-label="Filter documents" />
      <Input
        list="pdf-folder-list"
        placeholder="All folders (type to search)…"
        value={ftext}
        onChange={(e) => { setFtext(e.target.value); if (!e.target.value) onFilter(q, ""); }}
        onBlur={(e) => pick(e.target.value)}
        aria-label="Filter by folder"
      />
      <datalist id="pdf-folder-list">{folders.map((f) => <option key={f.id} value={f.label || f.path} />)}</datalist>
    </>
  );
});

function BulkBar({ label, children }) {
  return (
    <div className="lib-bulk">
      {label}
      {children && <div className="ui-row lib-row-actions">{children}</div>}
    </div>
  );
}

function FolderRow({ f, depth, selected, busy, dragging, onToggleSel, onScan, onToggle, onDelete, onDragStartId, onDropFolder, onDragEnd }) {
  return (
    <div
      className={`lib-row lib-folder-row${f.enabled ? "" : " is-off"}${selected ? " is-selected" : ""}${dragging ? " is-dragging" : ""}`}
      style={{ "--lib-depth": Math.min(depth, 8) }}
      draggable
      onDragStart={(e) => {
        if (e.target.closest("button,input,label,a")) { e.preventDefault(); return; }
        e.dataTransfer.effectAllowed = "move";
        onDragStartId(f.id);
      }}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; }}
      onDrop={() => onDropFolder(f.id)}
      onDragEnd={onDragEnd}
    >
      <span className="lib-drag" aria-hidden="true">⋮⋮</span>
      <label className="lib-check">
        <input type="checkbox" checked={selected} onChange={() => onToggleSel(f.id)} aria-label={`Select ${f.label}`} />
      </label>
      <div className="lib-row-main">
        <strong>{depth > 0 && <span className="lib-tree-mark" aria-hidden="true">└ </span>}{f.label}</strong>
        <p className="lib-path" title={f.path}>{f.path}</p>
        <p className="ui-dim">{f.documents} documents · {f.recursive ? "recursive" : "top-level"}</p>
      </div>
      <div className="ui-row lib-row-actions">
        <Button size="sm" variant="ghost" onClick={() => onScan(f.id)} disabled={busy}>Rescan</Button>
        <Button size="sm" variant="ghost" onClick={() => onToggle(f)}>{f.enabled ? "Disable" : "Enable"}</Button>
        <Button size="sm" variant="danger" onClick={() => onDelete(f)}>Remove</Button>
      </div>
    </div>
  );
}

function FolderSection({ title, list, open, setOpen, off, selected, busy, dragId, toggleSection, onToggleSel, onScan, onToggle, onDelete, onDragStartId, onDropFolder, onDragEnd, depthIn }) {
  return (
    <div className={`lib-section${off ? " is-off" : ""}`}>
      <Button size="sm" variant="quiet" className="lib-section-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span>{open ? "▾" : "▸"} {title}</span>
        <Pill tone={off ? "neutral" : "ok"}>{list.length}</Pill>
      </Button>
      {open && (
        <div className="lib-section-body">
          {list.length > 0 && (
            <BulkBar
              label={
                <label className="lib-check">
                  <input type="checkbox" checked={list.every((f) => selected.has(f.id))} onChange={() => toggleSection(list)} />
                  <span>Select all</span>
                </label>
              }
            />
          )}
          {list.length === 0 ? (
            <p className="ui-muted">No folders.</p>
          ) : (
            <div className="lib-folders">
              {list.map((f) => (
                <FolderRow
                  key={f.id}
                  f={f}
                  depth={depthIn(f, list)}
                  selected={selected.has(f.id)}
                  busy={busy}
                  dragging={dragId === f.id}
                  onToggleSel={onToggleSel}
                  onScan={onScan}
                  onToggle={onToggle}
                  onDelete={onDelete}
                  onDragStartId={onDragStartId}
                  onDropFolder={(id) => onDropFolder(id, !off)}
                  onDragEnd={onDragEnd}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function StatsBlock({ stats }) {
  return (
    <div className="lib-stats">
      <StatGrid>
        <Stat label="Total documents" value={stats.total_documents} />
        <Stat label="Read" value={stats.watched_documents} />
        <Stat label="Remaining" value={stats.unwatched_documents} />
        <Stat label="Progress" value={`${Math.round(stats.progress * 100)}%`} tone="accent" />
      </StatGrid>
      <div className="progress-row lib-progress-row">
        <ProgressBar value={stats.progress * 100} label="Document progress" />
        <span className="ui-dim lib-count">{stats.watched_pages}/{stats.total_pages} pages read</span>
      </div>
    </div>
  );
}

export default function PdfFiles({ watched = false }) {
  const [folders, setFolders] = useState([]);
  const [docs, setDocs] = useState([]);
  const [total, setTotal] = useState(0);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useToast();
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
  const qRef = useRef("");
  const folderRef = useRef("");

  const loadFolders = useCallback(async () => { try { const d = await getPdfFolders(); setFolders(d.folders || []); } catch (e) { setError(e.message); } }, []);
  const loadStats = useCallback(async () => { try { setStats(await getPdfStats("")); } catch { /* stats are non-critical */ } }, []);
  const loadDocs = useCallback(async (reset = false) => {
    if (!reset && loadingRef.current) return;
    const req = ++reqRef.current;
    loadingRef.current = true;
    setLoading(true);
    try {
      const off = reset ? 0 : nextRef.current;
      const d = await getPdfDocuments(24, off, folderRef.current, qRef.current, watched, "");
      if (req !== reqRef.current) return;
      nextRef.current = d.next;
      setTotal(d.total);
      setDocs((prev) => reset ? d.documents : [...prev, ...d.documents]);
      setDone(d.next >= d.total);
      setError("");
    } catch (e) {
      if (req === reqRef.current) setError(e.message);
    } finally {
      if (req === reqRef.current) { loadingRef.current = false; setLoading(false); }
    }
  }, [watched]);

  useEffect(() => { loadFolders(); loadStats(); loadDocs(true); }, [loadFolders, loadStats, loadDocs, watched]);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !loadingRef.current && !done) loadDocs(false);
    }, { rootMargin: "900px" });
    io.observe(el);
    return () => io.disconnect();
  }, [done, loadDocs]);
  useEffect(() => {
    if (!folderId) return;
    const f = folders.find((x) => String(x.id) === String(folderId));
    if (f && !f.enabled) {
      folderRef.current = "";
      setFolderId("");
      nextRef.current = 0;
      setDone(false);
      loadDocs(true);
      loadStats();
    }
  }, [folders, folderId, loadDocs, loadStats]);

  const onAdd = async (e) => {
    e.preventDefault();
    if (!path.trim()) return;
    setBusy(true);
    try {
      const r = await addPdfFolder(path.trim(), true);
      setPath("");
      setShowFolders(true);
      setToast(`Added folder · ${r.scan?.created || 0} documents`);
      await loadFolders(); await loadStats(); await loadDocs(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const onScan = async (id) => {
    setBusy(true);
    try {
      const r = await scanPdfFolder(id);
      setToast(`Scanned · +${r.scan.created} new`);
      await loadFolders(); await loadStats(); await loadDocs(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const onRescanAll = async () => {
    setBusy(true);
    try {
      const r = await scanAllPdfs();
      setToast(`Rescanned ${r.folders} folders · +${r.created} new, ${r.missing} missing`);
      await loadFolders(); await loadStats(); await loadDocs(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const toggleSel = (id) => setSelected((prev) => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const toggleSection = (list) => setSelected((prev) => {
    const ids = list.map((f) => f.id);
    const all = ids.every((id) => prev.has(id));
    const next = new Set(prev);
    ids.forEach((id) => all ? next.delete(id) : next.add(id));
    return next;
  });
  const selectedFolders = folders.filter((f) => selected.has(f.id));
  const sortedFolders = [...folders].sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: "base" }));
  const depthIn = (f, list) => {
    const p = f.path.replace(/\/$/, "");
    let d = 0;
    for (const o of list) {
      const op = o.path.replace(/\/$/, "");
      if (op !== p && p.startsWith(op + "/")) d++;
    }
    return d;
  };
  const enabledFolders = sortedFolders.filter((f) => f.enabled);
  const disabledFolders = sortedFolders.filter((f) => !f.enabled);
  const onDropFolder = async (targetId, sectionEnabled) => {
    const src = dragId;
    setDragId(null);
    if (!src || src === targetId) return;
    const sectionList = sectionEnabled ? enabledFolders : disabledFolders;
    const ids = sectionList.map((f) => f.id);
    const from = ids.indexOf(src), to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, src);
    const allIds = [...(sectionEnabled ? ids : enabledFolders.map((f) => f.id)), ...(sectionEnabled ? disabledFolders.map((f) => f.id) : ids)];
    setFolders((prev) => {
      const pos = new Map(allIds.map((id, i) => [id, i]));
      return prev.map((f) => pos.has(f.id) ? { ...f, position: pos.get(f.id) } : f);
    });
    try { await reorderPdfFolders(allIds); } catch (e) { setError(e.message); loadFolders(); }
  };

  const bulkRun = async (fn, msg) => {
    setBusy(true);
    try {
      await fn(); setToast(msg); setSelected(new Set());
      await loadFolders(); await loadStats(); await loadDocs(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const bulkEnable = (on) => bulkRun(() => Promise.all(selectedFolders.map((f) => updatePdfFolder(f.id, { enabled: on }))), `${on ? "Enabled" : "Disabled"} ${selectedFolders.length} folders`);
  const bulkDelete = () => { if (!window.confirm(`Remove ${selectedFolders.length} selected folders?`)) return; bulkRun(() => Promise.all(selectedFolders.map((f) => deletePdfFolder(f.id))), `Removed ${selectedFolders.length} folders`); };
  const bulkScan = () => bulkRun(() => Promise.all(selectedFolders.map((f) => scanPdfFolder(f.id))), `Rescanned ${selectedFolders.length} folders`);

  const onToggle = async (f) => {
    const hasChildren = folders.some((x) => x.id !== f.id && x.path.startsWith(f.path.replace(/\/$/, "") + "/"));
    try {
      await updatePdfFolder(f.id, { enabled: !f.enabled });
      setToast(`${!f.enabled ? "Enabled" : "Disabled"} “${f.label}”${hasChildren ? " and child folders" : ""}`);
      await loadFolders(); await loadStats(); await loadDocs(true);
    } catch (e) { setError(e.message); }
  };
  const onDelete = async (f) => {
    const hasChildren = folders.some((x) => x.id !== f.id && x.path.startsWith(f.path.replace(/\/$/, "") + "/"));
    if (!window.confirm(`Remove folder "${f.label}"${hasChildren ? " and its child folders" : ""}?`)) return;
    try {
      await deletePdfFolder(f.id);
      setToast(`Removed “${f.label}”${hasChildren ? " and child folders" : ""}`);
      await loadFolders(); await loadStats(); await loadDocs(true);
    } catch (e) { setError(e.message); }
  };
  const onOpen = async (v) => {
    setBusy(true);
    try {
      await openPdfDocument(v.id);
      setToast(`Opened: ${v.name}`);
      localStorage.setItem("ytrec-resume", JSON.stringify({ type: "pdf", id: v.id, name: v.name, ts: Date.now() }));
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const onReveal = async (v) => {
    try { await revealPdfDocument(v.id); setToast("Opened file location"); }
    catch (e) { setError(e.message); }
  };
  const onUpdate = async (id, patch) => {
    try {
      const u = await updatePdfDocument(id, patch);
      setDocs((prev) => prev.map((x) => x.id === id ? { ...x, ...u } : x));
      setToast("Saved");
    } catch (e) { setError(e.message); }
  };
  const onWatch = async (v, mark) => {
    setBusy(true);
    try {
      await watchPdfDocument(v.id, mark);
      setDocs((prev) => prev.filter((x) => x.id !== v.id));
      setTotal((t) => Math.max(0, t - 1));
      loadStats();
      setToast(mark ? "Moved to Read" : "Moved back to Documents");
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const applyFilter = useCallback((nq, nf) => {
    qRef.current = nq; folderRef.current = nf;
    setQ(nq); setFolderId(nf);
    nextRef.current = 0; setDone(false);
    loadDocs(true); loadStats();
  }, [loadDocs, loadStats]);

  return (
    <section className="lib-page">
      {error && <Banner tone="error" onDismiss={() => setError("")}>{error}</Banner>}

      <Panel
        title={watched ? "Read Documents" : "Documents"}
        subtitle={watched ? `${total} read documents` : `${folders.length} folders · ${total} documents`}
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
              <Input placeholder="Add folder path..." value={path} onChange={(e) => setPath(e.target.value)} aria-label="Folder path" />
            </Field>
            <Button type="submit" variant="primary" disabled={busy || !path.trim()}>Add folder</Button>
          </form>
        )}

        {!watched && showFolders && (
          <div className="lib-manager">
            {selected.size > 0 && (
              <BulkBar label={<span className="ui-muted">{selected.size} selected</span>}>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => bulkEnable(true)}>Enable</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => bulkEnable(false)}>Disable</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={bulkScan}>Rescan</Button>
                <Button size="sm" variant="danger" disabled={busy} onClick={bulkDelete}>Remove</Button>
              </BulkBar>
            )}
            <FolderSection
              title={`Enabled folders (${enabledFolders.length})`}
              list={enabledFolders}
              open={enabledOpen}
              setOpen={setEnabledOpen}
              off={false}
              selected={selected}
              busy={busy}
              dragId={dragId}
              toggleSection={toggleSection}
              onToggleSel={toggleSel}
              onScan={onScan}
              onToggle={onToggle}
              onDelete={onDelete}
              onDragStartId={setDragId}
              onDropFolder={onDropFolder}
              onDragEnd={() => setDragId(null)}
              depthIn={depthIn}
            />
            <FolderSection
              title={`Disabled folders (${disabledFolders.length})`}
              list={disabledFolders}
              open={disabledOpen}
              setOpen={setDisabledOpen}
              off
              selected={selected}
              busy={busy}
              dragId={dragId}
              toggleSection={toggleSection}
              onToggleSel={toggleSel}
              onScan={onScan}
              onToggle={onToggle}
              onDelete={onDelete}
              onDragStartId={setDragId}
              onDropFolder={onDropFolder}
              onDragEnd={() => setDragId(null)}
              depthIn={depthIn}
            />
          </div>
        )}

        {stats && <StatsBlock stats={stats} />}

        <Toolbar>
          <Filters q={q} folderId={folderId} folders={enabledFolders} onFilter={applyFilter} />
          <span className="ui-dim lib-count">{docs.length} / {total}</span>
        </Toolbar>
      </Panel>

      <div className="lib-grid">
        {loading && docs.length === 0
          ? <Skeleton count={8} />
          : docs.map((v) => (
            <PdfCard
              key={v.id}
              v={v}
              onOpen={onOpen}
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
        {!loading && done && docs.length > 0 && <p>That's all the documents.</p>}
        {!loading && done && docs.length === 0 && (
          <Empty title={watched ? "No read documents yet." : "No documents found. Add a folder and scan."} />
        )}
      </div>
      <Toast>{toast}</Toast>
    </section>
  );
}
