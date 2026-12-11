import { useEffect, useState } from "react";
import { getSubject, updateSubject } from "./api";
import { SubjectForm } from "./StudySubjects";
import { Banner, Button, Field, IconButton, Input, Panel, Pill, Spinner } from "./ui";
import { getPageCache, setPageCache } from "./pageCache";

const fmtDate = (v) => v ? new Date(v + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";
const statusTone = (s) => s === "completed" ? "ok" : s === "pending" ? "warn" : s === "skipped" ? "neutral" : "accent";

function SyllabusBlock({ title, text }) {
  if (!text) return null;
  return <Panel title={title}><pre className="study-syllabus">{text}</pre></Panel>;
}

function ChecklistEditor({ items = [], onChange }) {
  const [draft, setDraft] = useState("");
  const [draftDate, setDraftDate] = useState("");
  const add = () => {
    if (!draft.trim()) return;
    onChange([...items, { id: String(Date.now()), text: draft.trim(), done: false, status: "pending", date: draftDate }]);
    setDraft(""); setDraftDate("");
  };
  return (
    <div className="study-checklist-editor">
      {items.map((it, i) => (
        <div className="study-check-row" key={it.id || i}>
          <input type="checkbox" checked={!!it.done}
            onChange={(e) => onChange(items.map((x, j) => j === i ? { ...x, done: e.target.checked, status: e.target.checked ? "done" : "pending" } : x))}
            aria-label={`Done: ${it.text}`} />
          <Input value={it.text} onChange={(e) => onChange(items.map((x, j) => j === i ? { ...x, text: e.target.value } : x))} aria-label={`SubTask ${i + 1}`} />
          <Input type="date" value={it.date || ""} onChange={(e) => onChange(items.map((x, j) => j === i ? { ...x, date: e.target.value } : x))} aria-label={`Date for ${it.text}`} />
          <IconButton label={`Remove ${it.text}`} variant="ghost" size="sm" onClick={() => onChange(items.filter((_, j) => j !== i))}>✕</IconButton>
        </div>
      ))}
      <div className="study-check-row study-check-row--draft">
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} placeholder="Add SubTask…" aria-label="New SubTask" />
        <Input type="date" value={draftDate} onChange={(e) => setDraftDate(e.target.value)} aria-label="Date for new SubTask" />
        <Button variant="ghost" size="sm" type="button" onClick={add}>Add</Button>
      </div>
    </div>
  );
}

export default function SubjectDetail({ id, onBack }) {
  const [s, setS] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [checklist, setChecklist] = useState([]);
  const [tab, setTab] = useState("overview");
  const [editing, setEditing] = useState(null);

  useEffect(() => {
    const key = `subject-detail-${id}`;
    const c = getPageCache(key);
    if (c) { setS(c.s); setChecklist(c.checklist || []); setLoading(false); setError(""); return; }
    let on = true;
    setLoading(true);
    getSubject(id).then((d) => {
      if (!on) return;
      setS(d); setChecklist(d.checklist || []); setPageCache(key, { s: d, checklist: d.checklist || [] }); setError("");
    }).catch((e) => on && setError(e.message)).finally(() => on && setLoading(false));
    return () => { on = false; };
  }, [id]);

  const saveTasks = async () => {
    setSaving(true);
    try {
      const u = await updateSubject(id, { checklist });
      setS(u); setChecklist(u.checklist || []); setError("");
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  };

  if (loading) return <div className="sentinel"><Spinner /><p>Loading subject…</p></div>;
  if (error && !s) return <Banner tone="error">{error}</Banner>;
  if (!s) return <Banner tone="error">Subject not found.</Banner>;

  const prelims = s.syllabus_prelims || s.extra?.syllabus_prelims || "";
  const mains = s.syllabus_mains || s.extra?.syllabus_mains || "";
  const icon = s.icon || s.extra?.icon || "◉";
  const cover = s.cover_url || s.extra?.cover || "";
  return (
    <section className="study-subjects study-stack">
      {error && <Banner tone="error" onDismiss={() => setError("")}>{error}</Banner>}
      {cover && <div style={{ height: 140, borderRadius: 14, background: `url(${cover}) center/cover no-repeat`, marginBottom: 12 }} />}
      <Panel title={`${icon} ${s.subject || "Untitled subject"}`} subtitle={[s.exam, s.paper, s.priority].filter(Boolean).join(" · ")}
        actions={<div className="ui-row" style={{ gap: 6 }}><Button variant="ghost" size="sm" onClick={() => setEditing({ ...s, tags: (s.tags || []).join(", "), checklist: s.checklist || [], extra: { ...(s.extra || {}), icon: s.icon || s.extra?.icon || "", cover: s.cover_url || s.extra?.cover || "" } })}>Edit</Button><Button variant="ghost" onClick={onBack}>Back</Button></div>}>
        <div className="ui-row ui-row--tight" style={{ marginBottom: 12 }}>
          <Pill tone={statusTone(s.status)}>{s.status}</Pill>
          {s.time_info && <Pill>{s.time_info}</Pill>}
          {(s.tags || []).map((t) => <Pill key={t}>{t}</Pill>)}
        </div>
        <div className="ui-row" style={{ gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
          {["overview", "syllabus", "tasks", "notes"].map((t) => (
            <Button key={t} size="sm" variant={tab === t ? "primary" : "ghost"} onClick={() => setTab(t)}>{t.charAt(0).toUpperCase() + t.slice(1)}</Button>
          ))}
        </div>
        {tab === "overview" && (
          <div className="study-form-grid">
            <div className="ui-field"><span className="ui-field__label">Start date</span><div>{fmtDate(s.start_date)}</div></div>
            <div className="ui-field"><span className="ui-field__label">End date</span><div>{fmtDate(s.end_date)}</div></div>
            <div className="ui-field"><span className="ui-field__label">Resource</span><div className="ui-dim">{s.playlist_name || "—"} {s.playlist_url ? <a href={s.playlist_url} target="_blank" rel="noreferrer">Open</a> : ""}</div></div>
            <div className="ui-field"><span className="ui-field__label">Paper</span><div className="ui-dim">{s.paper || "—"}</div></div>
          </div>
        )}
        {tab === "syllabus" && (
          <>
            <SyllabusBlock title="Prelims Syllabus" text={prelims} />
            <SyllabusBlock title="Mains Syllabus" text={mains} />
            {!prelims && !mains && <p className="ui-muted">No syllabus added yet.</p>}
            <Panel title="Syllabus topics" subtitle={`${(s.topics || []).length} nodes`}>
              {(s.topics || []).length ? (
                <div className="m-list">
                  {(s.topics || []).map((t) => (
                    <div className="m-item" key={t.id}>
                      <div className="m-item__main">
                        <strong className="m-item__title">{t.title}</strong>
                        <span className="ui-dim">{t.node_type} · {t.status}{t.planned_date ? ` · ${t.planned_date}` : ''}{t.est_minutes ? ` · ${t.est_minutes}m` : ''}</span>
                      </div>
                      <Pill tone={t.status === 'completed' ? 'ok' : t.status === 'in_progress' ? 'accent' : 'neutral'}>{t.status}</Pill>
                    </div>
                  ))}
                </div>
              ) : <p className="ui-muted">No topics yet. Add one below.</p>}
              <div className="m-actions" style={{ marginTop: 8 }}>
                <Input placeholder="New topic title" id="new-topic" className="m-inline-input" />
                <Button size="sm" variant="primary" onClick={async () => {
                  const inp = document.getElementById('new-topic');
                  const title = inp?.value?.trim();
                  if (!title) return;
                  await fetch(`/api/subjects/${s.id}/topics`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, node_type: 'topic' }) });
                  inp.value = '';
                  const r = await fetch(`/api/subjects/${s.id}`); const d = await r.json(); setS(d);
                }}>Add topic</Button>
              </div>
            </Panel>
          </>
        )}
        {tab === "tasks" && (
          <Panel title="Tasks" subtitle="SubTasks for this subject" actions={<Button variant="primary" size="sm" onClick={saveTasks} disabled={saving}>{saving ? "Saving…" : "Save tasks"}</Button>}>
            <ChecklistEditor items={checklist} onChange={setChecklist} />
          </Panel>
        )}
        {tab === "notes" && (s.notes ? <p className="ui-muted" style={{ whiteSpace: "pre-wrap" }}>{s.notes}</p> : <p className="ui-muted">No notes.</p>)}
      </Panel>
      {editing && (
        <Panel title="Edit subject">
          <SubjectForm value={editing} onChange={setEditing} submitLabel="Save" showChecklist={true}
            onSubmit={async () => {
              const body = { ...editing, tags: (typeof editing.tags === 'string' ? editing.tags.split(',').map((t) => t.trim()).filter(Boolean) : editing.tags),
                icon: editing.extra?.icon || editing.icon || "",
                cover_url: editing.extra?.cover || editing.cover_url || "",
                syllabus_prelims: editing.extra?.syllabus_prelims || editing.syllabus_prelims || "",
                syllabus_mains: editing.extra?.syllabus_mains || editing.syllabus_mains || "",
              };
              const u = await updateSubject(editing.id, body);
              setS(u); setChecklist(u.checklist || []); setEditing(null);
            }}
            onCancel={() => setEditing(null)} />
        </Panel>
      )}
    </section>
  );
}
