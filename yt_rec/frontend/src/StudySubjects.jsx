import { useCallback, useEffect, useMemo, useState } from "react";
import { bulkUpdateSubjects, createSubject, deleteSubject, getSubjects, updateSubject } from "./api";

const STATUSES = [
  ["current", "Current"],
  ["pending", "Pending"],
  ["completed", "Completed"],
];
const PRIORITIES = ["P1", "P2", "P3"];
const PAPERS = ["Prelims", "GS 1", "GS 2", "GS 3", "GS 4", "Essay", "Interview", "Optional", "Qualifying"];
const EMPTY = { subject: "", exam: "UPSC", paper: "Prelims", priority: "P1", months: "", start_date: "", end_date: "", playlist_name: "", playlist_url: "", notes: "", tags: "", checklist: [] };
const DDAY_KEY = "upsc-dday";
const QUICKS = [["", "All"], ["overdue", "Overdue"], ["due", "Due soon"], ["p1", "P1 pending"], ["week", "This week"]];

const uniq = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b));
const parseTags = (v) => (v || "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000);
const fmtDate = (v) => v ? new Date(v + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (s, n) => { const d = new Date(s + "T00:00:00"); d.setDate(d.getDate() + n); return isoDate(d); };
const mondayOf = (s) => addDays(s, -((new Date(s + "T00:00:00").getDay() + 6) % 7));

function deadline(s, today) {
  if (!s.start_date || !s.end_date) return null;
  const total = daysBetween(s.start_date, s.end_date);
  if (total <= 0) return null;
  const elapsed = Math.max(0, Math.min(total, daysBetween(s.start_date, today)));
  const remaining = Math.max(0, total - elapsed);
  const done = s.status === "completed";
  const doneAt = (s.updated_at || "").slice(0, 10);
  const late = done ? !!doneAt && doneAt > s.end_date : today > s.end_date;
  const state = done ? (late ? "Completed late" : "Completed on time") : late ? "Overdue" : remaining <= 7 ? "Due soon" : "On track";
  const tone = done ? (late ? "bad" : "ok") : late ? "bad" : remaining <= 7 ? "warn" : "ok";
  return { total, elapsed, remaining, pct: Math.round((elapsed / total) * 100), done, late, state, tone };
}

function TagChips({ tags, active, onPick }) {
  if (!tags?.length) return null;
  return (
    <div className="subject-tags">
      {tags.map((t) => (
        <button key={t} type="button" className={`tag-chip${active === t ? " active" : ""}`} onClick={() => onPick?.(t)}>
          #{t}
        </button>
      ))}
    </div>
  );
}

function ProgressBar({ subject }) {
  const start = subject?.start_date || "";
  const end = subject?.end_date || "";
  if (!start || !end) return null;
  const today = isoDate(new Date());
  const d = deadline(subject, today);
  if (!d) return <p className="meta">{subject.subject || "Subject"}: invalid date range</p>;
  const { elapsed, remaining, pct, done, late, state, tone } = d;
  return (
    <div className={`date-progress ${tone}`} aria-label={`${subject.subject || "Subject"} progress`}>
      <div className="date-progress-head">
        <span>{fmtDate(start)} → {fmtDate(end)}</span>
        <span className={`date-state ${tone}`}>{state}</span>
      </div>
      <div className="progress-bar" role="progressbar" aria-valuenow={pct} aria-valuemin="0" aria-valuemax="100"><span style={{ width: `${pct}%` }} /></div>
      <div className="date-progress-meta"><span>{elapsed}d elapsed</span><span>{done ? (late ? "past deadline" : "within timeline") : `${remaining}d remaining`}</span></div>
    </div>
  );
}

function DdayBanner() {
  const [date, setDate] = useState(() => localStorage.getItem(DDAY_KEY) || "");
  const [edit, setEdit] = useState(!date);
  const today = isoDate(new Date());
  const save = (v) => { setDate(v); localStorage.setItem(DDAY_KEY, v); if (v) setEdit(false); };
  const days = date ? daysBetween(today, date) : null;
  const start = date ? addDays(date, -365) : "";
  return (
    <div className="panel dday-panel">
      <header>
        <div>
          <h2>UPSC D-Day</h2>
          <p className="meta">{date ? `${fmtDate(date)} · ${days >= 0 ? `${days} days remaining` : `${Math.abs(days)} days past`}` : "Set your target exam date."}</p>
        </div>
        <div className="row-actions">
          {date && !edit && <button className="ghost" onClick={() => setEdit(true)}>Change date</button>}
        </div>
      </header>
      {(!date || edit) && (
        <div className="dday-set">
          <input type="date" value={date} onChange={(e) => save(e.target.value)} aria-label="UPSC D-day date" />
          {date && <button className="ghost" onClick={() => setEdit(false)}>Done</button>}
        </div>
      )}
      {date && <ProgressBar subject={{ subject: "D-Day", start_date: start, end_date: date, status: "current", updated_at: "" }} />}
    </div>
  );
}

function ChecklistEditor({ items = [], onChange }) {
  const [draft, setDraft] = useState("");
  const [draftDate, setDraftDate] = useState("");
  const add = () => {
    if (!draft.trim()) return;
    onChange([...items, { id: String(Date.now()), text: draft.trim(), done: false, date: draftDate }]);
    setDraft("");
  };
  return (
    <div className="checklist-editor">
      {items.map((it, i) => (
        <div className="checklist-row" key={it.id || i}>
          <input type="checkbox" checked={!!it.done} onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)))} aria-label={`Done: ${it.text}`} />
          <input value={it.text} onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} aria-label={`Subtopic ${i + 1}`} />
          <input type="date" value={it.date || ""} onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))} aria-label={`Date for ${it.text}`} />
          <button type="button" className="ghost danger" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={`Remove ${it.text}`}>✕</button>
        </div>
      ))}
      <div className="checklist-row">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} placeholder="Add subtopic…" aria-label="New subtopic" />
        <input type="date" value={draftDate} onChange={(e) => setDraftDate(e.target.value)} aria-label="Date for new subtopic" />
        <button type="button" className="ghost" onClick={add}>Add</button>
      </div>
    </div>
  );
}

function Checklist({ items, onToggle }) {
  if (!items?.length) return null;
  const done = items.filter((x) => x.done).length;
  const pct = Math.round((done / items.length) * 100);
  return (
    <div className="checklist-mini">
      <div className="date-progress-head"><span>{done}/{items.length} subtopics</span><span>{pct}%</span></div>
      <div className="progress-bar" role="progressbar" aria-valuenow={pct} aria-valuemin="0" aria-valuemax="100"><span style={{ width: `${pct}%` }} /></div>
      <ul>
        {items.slice(0, 6).map((it, i) => (
          <li key={it.id || i} className={it.done ? "done" : ""}>
            <label className="check"><input type="checkbox" checked={!!it.done} onChange={() => onToggle(i)} />{it.text}</label>
            {it.date && <span className="meta">{fmtDate(it.date)}</span>}
          </li>
        ))}
        {items.length > 6 && <li className="meta">+{items.length - 6} more</li>}
      </ul>
    </div>
  );
}

function SubjectForm({ value, onChange, onSubmit, onCancel, submitLabel }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  return (
    <form className="subject-form" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
      <label><span>Subject</span><input value={value.subject} onChange={set("subject")} placeholder="e.g. Polity" required /></label>
      <label><span>Exam</span><input value={value.exam} onChange={set("exam")} placeholder="UPSC / RAS" /></label>
      <label><span>Paper</span>
        <select value={value.paper} onChange={set("paper")}>
          {!PAPERS.includes(value.paper) && value.paper && <option value={value.paper}>{value.paper}</option>}
          <option value="">Select paper</option>
          {PAPERS.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>
      <label><span>Priority</span>
        <select value={value.priority} onChange={set("priority")}>
          {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>
      <label><span>Start date</span><input type="date" value={value.start_date || ""} onChange={set("start_date")} /></label>
      <label><span>End date</span><input type="date" value={value.end_date || ""} onChange={set("end_date")} /></label>
      <label><span>Tags</span><input value={value.tags} onChange={set("tags")} placeholder="comma, separated, tags" /></label>
      <label className="wide"><span>Resource / Playlist</span><input value={value.playlist_name} onChange={set("playlist_name")} placeholder="Book, playlist, or resource name" /></label>
      <label className="wide"><span>Resource URL</span><input value={value.playlist_url} onChange={set("playlist_url")} placeholder="https://..." /></label>
      <label className="wide"><span>Notes</span><textarea value={value.notes} onChange={set("notes")} rows={3} placeholder="What to cover, what's done, next step" /></label>
      <div className="wide checklist-field">
        <span>Subtopics</span>
        <ChecklistEditor items={value.checklist || []} onChange={(checklist) => onChange({ ...value, checklist })} />
      </div>
      <div className="row-actions wide">
        <button className="primary" type="submit">{submitLabel}</button>
        <button className="ghost" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export default function StudySubjects({ status }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("position");
  const [exam, setExam] = useState("");
  const [priority, setPriority] = useState("");
  const [tag, setTag] = useState("");
  const [quick, setQuick] = useState("");
  const [view, setView] = useState("cards");
  const [weekOffset, setWeekOffset] = useState(0);
  const [monthOffset, setMonthOffset] = useState(0);
  const [sel, setSel] = useState({});
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY);

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 2200); return () => clearTimeout(t); }, [toast]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await getSubjects(status);
      setItems(d.subjects || []);
      setError("");
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [status]);

  useEffect(() => { load(); setSel({}); setEditing(null); setAdding(false); setQ(""); setExam(""); setPriority(""); setTag(""); setQuick(""); }, [load]);

  const today = isoDate(new Date());
  const dday = localStorage.getItem(DDAY_KEY) || "";
  const weekStart = addDays(mondayOf(today), weekOffset * 7);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const now = new Date(today + "T00:00:00");
  const monthFirst = isoDate(new Date(now.getFullYear(), now.getMonth() + monthOffset, 1));
  const monthDays = Array.from({ length: 42 }, (_, i) => addDays(mondayOf(monthFirst), i));
  const exams = useMemo(() => uniq(items.map((s) => s.exam)), [items]);
  const priorities = useMemo(() => uniq(items.map((s) => s.priority)), [items]);
  const tags = useMemo(() => uniq(items.flatMap((s) => s.tags || [])), [items]);

  const filtered = useMemo(() => items.filter((s) => {
    if (q) {
      const h = `${s.subject} ${s.exam} ${s.paper} ${s.priority} ${s.months} ${s.playlist_name} ${s.notes} ${(s.tags || []).join(" ")}`.toLowerCase();
      if (!h.includes(q.toLowerCase())) return false;
    }
    if (exam && s.exam !== exam) return false;
    if (priority && s.priority !== priority) return false;
    if (tag && !(s.tags || []).includes(tag)) return false;
    if (quick) {
      const d = deadline(s, today);
      if (quick === "overdue" && !(d && d.late && s.status !== "completed")) return false;
      if (quick === "due" && !(d && !d.late && d.remaining <= 7 && s.status !== "completed")) return false;
      if (quick === "p1" && !(s.priority === "P1" && s.status === "pending")) return false;
      if (quick === "week" && !(s.end_date >= weekStart && s.start_date <= weekDays[6])) return false;
    }
    return true;
  }).sort((a, b) => {
    if (sort === "subject") return (a.subject || "").localeCompare(b.subject || "");
    if (sort === "priority") return (a.priority || "").localeCompare(b.priority || "") || (a.position || 0) - (b.position || 0);
    if (sort === "exam") return (a.exam || "").localeCompare(b.exam || "") || (a.subject || "").localeCompare(b.subject || "");
    if (sort === "recent") return (b.updated_at || "").localeCompare(a.updated_at || "");
    const ai = STATUSES.findIndex(([k]) => k === a.status), bi = STATUSES.findIndex(([k]) => k === b.status);
    return (ai - bi) || (a.position || 0) - (b.position || 0) || a.id - b.id;
  }), [items, q, exam, priority, tag, sort, status, quick, today, weekStart, weekDays[6]]);
  const taskEntries = filtered.flatMap((s) => (s.checklist || []).map((t, i) => ({ ...t, subject: s, index: i })));
  const tableTasks = [...taskEntries].sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || (a.subject.subject || "").localeCompare(b.subject.subject || ""));
  const tasksOn = (day) => taskEntries.filter((t) => t.date === day);

  const selectedIds = Object.keys(sel).filter((k) => sel[k]).map(Number);
  const statusLabel = STATUSES.find(([k]) => k === status)?.[1] || "All";
  const moves = STATUSES.filter(([k]) => k !== status);

  const patch = async (id, body, msg) => {
    try {
      const u = await updateSubject(id, body);
      setItems((p) => p.map((x) => (x.id === u.id ? u : x)));
      if (msg) setToast(msg);
      return u;
    } catch (e) { setError(e.message); }
  };

  const move = async (id, next) => {
    try {
      const u = await updateSubject(id, { status: next });
      setItems((p) => (status ? p.filter((x) => x.id !== id) : p.map((x) => (x.id === u.id ? u : x))));
      setSel((p) => { const n = { ...p }; delete n[id]; return n; });
      setToast(`Moved to ${next}`);
    } catch (e) { setError(e.message); }
  };
  const bulkMove = async (next) => {
    if (!selectedIds.length) return;
    try {
      await bulkUpdateSubjects(selectedIds, next);
      setItems((p) => (status ? p.filter((x) => !sel[x.id]) : p.map((x) => (sel[x.id] ? { ...x, status: next } : x))));
      setSel({});
      setToast(`Moved ${selectedIds.length} to ${next}`);
    } catch (e) { setError(e.message); }
  };
  const remove = async (id) => { if (!window.confirm("Delete this subject?")) return; try { await deleteSubject(id); setItems((p) => p.filter((x) => x.id !== id)); } catch (e) { setError(e.message); } };
  const bulkDelete = async () => { if (!selectedIds.length || !window.confirm(`Delete ${selectedIds.length} selected subjects?`)) return; try { await Promise.all(selectedIds.map((id) => deleteSubject(id))); setItems((p) => p.filter((x) => !sel[x.id])); setSel({}); setToast("Deleted"); } catch (e) { setError(e.message); load(); } };

  const openEdit = (s) => { setAdding(false); setEditing({ ...s, tags: (s.tags || []).join(", "), checklist: s.checklist || [] }); };
  const saveEdit = async () => {
    const body = { ...editing, tags: parseTags(editing.tags) };
    const u = await patch(editing.id, body, "Saved");
    if (u) setEditing(null);
  };
  const onAdd = async () => {
    if (!form.subject.trim()) return;
    try {
      const s = await createSubject({ ...form, status, tags: parseTags(form.tags) });
      setItems((p) => [s, ...p]);
      setForm(EMPTY);
      setAdding(false);
      setToast("Added");
    } catch (e) { setError(e.message); }
  };

  const toggleTag = (t) => setTag((v) => (v === t ? "" : t));
  const clearFilters = () => { setQ(""); setExam(""); setPriority(""); setTag(""); setQuick(""); setSort("position"); };
  const toggleStep = async (s, i) => {
    const checklist = (s.checklist || []).map((x, j) => (j === i ? { ...x, done: !x.done } : x));
    await patch(s.id, { checklist }, "");
  };

  return (
    <section className="local-files study-subjects">
      {error && <div className="error" role="alert"><span>{error}</span><button className="ghost" onClick={() => setError("")}>dismiss</button></div>}

      <DdayBanner />

      <div className="panel">
        <header>
          <div>
            <h2>{statusLabel} Subjects</h2>
            <p className="meta">{filtered.length} shown · {items.length} total · {selectedIds.length} selected</p>
          </div>
          <div className="row-actions">
            <button className={`ghost${view === "cards" ? " on" : ""}`} onClick={() => setView("cards")}>Cards</button>
            <button className={`ghost${view === "week" ? " on" : ""}`} onClick={() => setView("week")}>Week</button>
            <button className={`ghost${view === "month" ? " on" : ""}`} onClick={() => setView("month")}>Month</button>
            <button className={`ghost${view === "table" ? " on" : ""}`} onClick={() => setView("table")}>Table</button>
            <button className="ghost" onClick={load} disabled={loading}>{loading ? "Loading…" : "Refresh"}</button>
            <button className="primary" onClick={() => { setAdding((a) => !a); setEditing(null); }}>{adding ? "Close" : "Add subject"}</button>
          </div>
        </header>

        <div className="subject-quick" aria-label="Quick views">
          {QUICKS.map(([id, label]) => (
            <button key={id} type="button" className={`interest-btn${quick === id ? " active" : ""}`} onClick={() => setQuick(id)}>{label}</button>
          ))}
        </div>

        <div className="subject-filters">
          <input placeholder="Search subject, resource, notes, tag…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search subjects" />
          <select value={exam} onChange={(e) => setExam(e.target.value)} aria-label="Filter exam"><option value="">All exams</option>{exams.map((v) => <option key={v} value={v}>{v}</option>)}</select>
          <select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Filter priority"><option value="">All priorities</option>{priorities.map((v) => <option key={v} value={v}>{v}</option>)}</select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort subjects">
            <option value="position">Default order</option><option value="subject">Subject</option><option value="priority">Priority</option><option value="exam">Exam</option><option value="recent">Recent</option>
          </select>
          {(q || exam || priority || tag || quick || sort !== "position") && <button className="ghost" onClick={clearFilters}>Clear filters</button>}
        </div>

        {tags.length > 0 && (
          <div className="subject-tag-bar" aria-label="Filter by tag">
            {tags.map((t) => <button key={t} type="button" className={`tag-chip${tag === t ? " active" : ""}`} onClick={() => toggleTag(t)}>#{t}</button>)}
          </div>
        )}

        {selectedIds.length > 0 && (
          <div className="bulk-bar">
            <span className="meta">{selectedIds.length} selected</span>
            <div className="row-actions">
              {moves.map(([next, label]) => <button key={next} className="ghost" onClick={() => bulkMove(next)}>Move to {label}</button>)}
              <button className="ghost danger" onClick={bulkDelete}>Delete selected</button>
            </div>
          </div>
        )}

        {adding && <SubjectForm value={form} onChange={setForm} onSubmit={onAdd} onCancel={() => setAdding(false)} submitLabel="Add subject" />}
      </div>

      {view === "week" && (
        <div className="panel week-panel">
          <header>
            <div>
              <h2>Week of {fmtDate(weekStart)}</h2>
              <p className="meta">Subjects active each day between their start and end dates.</p>
            </div>
            <div className="row-actions">
              <button className="ghost" onClick={() => setWeekOffset((n) => n - 1)} aria-label="Previous week">‹</button>
              <button className="ghost" onClick={() => setWeekOffset(0)}>Today</button>
              <button className="ghost" onClick={() => setWeekOffset((n) => n + 1)} aria-label="Next week">›</button>
            </div>
          </header>
          <div className="week-grid">
            {weekDays.map((day) => {
              const active = filtered.filter((s) => s.start_date && s.end_date && s.start_date <= day && day <= s.end_date);
              return (
                <div key={day} className={`week-day${day === today ? " today" : ""}`}>
                  <div className="week-day-head">{new Date(day + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</div>
                  {tasksOn(day).map((t, i) => (
                    <button key={`${t.subject.id}-${i}`} className={`task-item${t.done ? " done" : ""}`} onClick={() => { setView("cards"); openEdit(t.subject); }} title={`${t.subject.subject}: ${t.text}`}>
                      <span>{t.subject.subject || "Untitled"}: {t.text}</span>
                    </button>
                  ))}
                  {active.map((s) => (
                    <button key={s.id} className={`week-item status-${s.status}`} onClick={() => { setView("cards"); openEdit(s); }} title={s.subject}>
                      <span>{s.subject || "Untitled"}</span>
                      <span className={`chip priority-${(s.priority || 'P3').toLowerCase()}`}>{s.priority || "P3"}</span>
                    </button>
                  ))}
                  {active.length === 0 && tasksOn(day).length === 0 && <p className="meta">—</p>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {view === "month" && (
        <div className="panel month-panel">
          <header>
            <div>
              <h2>{new Date(monthFirst + "T00:00:00").toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2>
              <p className="meta">Scheduled subtopics. Click a day to open its week.</p>
            </div>
            <div className="row-actions">
              <button className="ghost" onClick={() => setMonthOffset((n) => n - 1)} aria-label="Previous month">‹</button>
              <button className="ghost" onClick={() => setMonthOffset(0)}>Today</button>
              <button className="ghost" onClick={() => setMonthOffset((n) => n + 1)} aria-label="Next month">›</button>
            </div>
          </header>
          <div className="month-weekdays">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d}>{d}</span>)}</div>
          <div className="month-grid">
            {monthDays.map((day) => {
              const tasks = tasksOn(day);
              const outside = day.slice(0, 7) !== monthFirst.slice(0, 7);
              return (
                <button key={day} className={`month-day${outside ? " outside" : ""}${day === today ? " today" : ""}${day === dday ? " dday" : ""}`} onClick={() => { setWeekOffset(Math.round(daysBetween(mondayOf(today), mondayOf(day)) / 7)); setView("week"); }}>
                  <span className="month-day-num">{Number(day.slice(8))}</span>
                  {tasks.slice(0, 3).map((t, i) => (
                    <span key={i} className={`month-task${t.done ? " done" : ""}`} title={`${t.subject.subject}: ${t.text}`}>{t.subject.subject || "Untitled"}: {t.text}</span>
                  ))}
                  {tasks.length > 3 && <span className="meta">+{tasks.length - 3} more</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {view === "table" && (
        <div className="panel table-panel">
          <header>
            <div>
              <h2>Subtopic plan</h2>
              <p className="meta">{taskEntries.length} tasks · sorted by date, then subject.</p>
            </div>
          </header>
          {tableTasks.length === 0 ? (
            <p className="meta">No subtopics yet. Add them in a subject's Subtopics section.</p>
          ) : (
            <div className="table-scroll">
              <table className="task-table">
                <thead><tr><th>Done</th><th>Subject</th><th>Subtask</th><th>Date</th><th>Priority</th><th>Status</th></tr></thead>
                <tbody>
                  {tableTasks.map((t) => (
                    <tr key={`${t.subject.id}-${t.index}`} className={t.done ? "done" : ""}>
                      <td><input type="checkbox" checked={!!t.done} onChange={() => toggleStep(t.subject, t.index)} aria-label={`Done: ${t.text}`} /></td>
                      <td><button type="button" className="link-btn" onClick={() => { setView("cards"); openEdit(t.subject); }}>{t.subject.subject || "Untitled"}</button></td>
                      <td>{t.text}</td>
                      <td>{t.date ? fmtDate(t.date) : "—"}</td>
                      <td><span className={`chip priority-${(t.subject.priority || "P3").toLowerCase()}`}>{t.subject.priority || "P3"}</span></td>
                      <td><span className={`chip status-${t.subject.status}`}>{STATUSES.find(([k]) => k === t.subject.status)?.[1] || t.subject.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {view === "cards" && (loading && items.length === 0 ? (
        <div className="sentinel"><p>Loading subjects…</p></div>
      ) : (
        <div className="grid subject-grid">
          {filtered.map((s) => (
            <article key={s.id} className={`card subject-card${sel[s.id] ? " selected" : ""}`}>
              <div className="body">
                <div className="subject-head">
                  <label className="check"><input type="checkbox" checked={!!sel[s.id]} onChange={(e) => setSel((p) => ({ ...p, [s.id]: e.target.checked }))} aria-label={`Select ${s.subject || s.id}`} /></label>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <h3>{s.subject || "Untitled subject"}</h3>
                    <p className="meta">{[s.exam, s.paper, s.time_info].filter(Boolean).join(" · ") || "No scope yet"}</p>
                  </div>
                  <span className={`chip priority-${(s.priority || "P3").toLowerCase()}`}>{s.priority || "P3"}</span>
                  {!status && <span className={`chip status-${s.status}`}>{s.status}</span>}
                </div>

                {editing?.id === s.id ? (
                  <SubjectForm value={editing} onChange={setEditing} onSubmit={saveEdit} onCancel={() => setEditing(null)} submitLabel="Save" />
                ) : (
                  <>
                    {s.playlist_name && <p className="why"><strong>Resource:</strong> {s.playlist_name}</p>}
                    {s.playlist_url && <p className="path-line"><a href={s.playlist_url} target="_blank" rel="noreferrer">{s.playlist_url}</a></p>}
                    {s.notes && <p className="meta subject-notes">{s.notes}</p>}
                    <ProgressBar subject={s} />
                    <Checklist items={s.checklist} onToggle={(i) => toggleStep(s, i)} />
                    <TagChips tags={s.tags} active={tag} onPick={toggleTag} />
                    <div className="foot subject-foot">
                      <div className="votes">
                        <button className="ghost" onClick={() => openEdit(s)}>Edit</button>
                        {moves.map(([next, label]) => <button key={next} className="ghost" onClick={() => move(s.id, next)}>{label}</button>)}
                        <button className="ghost danger" onClick={() => remove(s.id)}>Delete</button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      ))}

      {!loading && filtered.length === 0 && <div className="sentinel"><p>{items.length ? "No subjects match these filters." : "No subjects here yet."}</p>{items.length > 0 && <button className="ghost" onClick={clearFilters}>Clear filters</button>}</div>}
      <div className="toast" aria-live="polite" aria-atomic="true">{toast}</div>
    </section>
  );
}
