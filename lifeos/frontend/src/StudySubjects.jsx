import { useCallback, useEffect, useMemo, useState } from "react";
import { createSubject, deleteSubject, getSubjects, updateSubject } from "./api";
import { getPageCache, setPageCache } from "./pageCache";
import {
  Banner, Button, Card, Empty, Field, IconButton, Input, Panel, Pill,
  ProgressBar, Select, Spinner, Tabs, Textarea, Toast, Toolbar, useToast,
} from "./ui";
import "./study.css";

const STATUSES = [
  ["current", "Current"],
  ["pending", "Pending"],
  ["completed", "Completed"],
  ["skipped", "Skipped"],
];
const PRIORITIES = ["P1", "P2", "P3"];
const PAPERS = ["Prelims", "GS 1", "GS 2", "GS 3", "GS 4", "Essay", "Interview", "Optional", "Qualifying"];
const EMPTY = { subject: "", exam: "UPSC", paper: "Prelims", priority: "P1", months: "", start_date: "", end_date: "", playlist_name: "", playlist_url: "", notes: "", tags: "", checklist: [], extra: {} };
const DDAY_KEY = "upsc-dday";
const QUICKS = [["", "All"], ["overdue", "Overdue"], ["due", "Due soon"], ["p1", "P1 pending"], ["week", "This week"]];
const VIEWS = [["cards", "Today"], ["past", "Past"], ["week", "Week"], ["month", "Month"], ["table", "Table"]];

const uniq = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b));
const parseTags = (v) => (v || "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000);
const fmtDate = (v) => v ? new Date(v + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (s, n) => { const d = new Date(s + "T00:00:00"); d.setDate(d.getDate() + n); return isoDate(d); };
const mondayOf = (s) => addDays(s, -((new Date(s + "T00:00:00").getDay() + 6) % 7));
const priorityTone = (p) => p === "P1" ? "bad" : p === "P2" ? "warn" : "neutral";
const statusTone = (s) => s === "completed" ? "ok" : s === "pending" ? "warn" : s === "skipped" ? "neutral" : "accent";
const SUBTASK_STATUSES = [["pending", "Pending"], ["done", "Done"], ["skipped", "Skipped"], ["not_done", "Not done"]];
const STATUS_SHORT = { pending: "P", done: "✓", skipped: "Skip", not_done: "Not" };
const subtaskStatusLabel = (s) => SUBTASK_STATUSES.find(([id]) => id === s)?.[1] || "Pending";
const subtaskStatusTone = (s) => s === "not_done" ? "bad" : s === "done" ? "ok" : s === "skipped" ? "neutral" : "warn";
const statusOf = (t) => t?.status || (t?.done ? "done" : "pending");

function StatusButtons({ value, onChange, label, compact = false }) {
  return (
    <div className={`study-status-picker${compact ? " is-compact" : ""}`} role="group" aria-label={label}>
      {SUBTASK_STATUSES.map(([id, text]) => {
        const active = value === id;
        return (
          <Button key={id} type="button" size="sm"
            className={`study-status-btn study-status-btn--${id}${active ? " is-active" : ""}`}
            variant={active ? "primary" : "ghost"}
            aria-label={text} aria-pressed={active} title={text} onClick={() => onChange(id)}>
            {compact ? STATUS_SHORT[id] : text}
          </Button>
        );
      })}
    </div>
  );
}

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
    <div className="ui-row ui-row--tight study-tags">
      {tags.map((t) => (
        <Button key={t} type="button" size="sm" variant={active === t ? "primary" : "ghost"}
          aria-pressed={active === t} onClick={() => onPick?.(t)}>#{t}</Button>
      ))}
    </div>
  );
}

function SubjectProgress({ subject }) {
  const start = subject?.start_date || "";
  const end = subject?.end_date || "";
  if (!start || !end) return null;
  const today = isoDate(new Date());
  const d = deadline(subject, today);
  if (!d) return <p className="ui-muted">{subject.subject || "Subject"}: invalid date range</p>;
  const { elapsed, remaining, pct, done, late, state, tone } = d;
  const label = `${subject.subject || "Subject"} progress`;
  return (
    <div className="study-progress" aria-label={label}>
      <div className="ui-row ui-row--between study-progress__head">
        <span className="ui-dim">{fmtDate(start)} → {fmtDate(end)}</span>
        <Pill tone={tone}>{state}</Pill>
      </div>
      <ProgressBar value={pct} label={label} tone={tone} />
      <div className="ui-row ui-row--between study-progress__meta">
        <span className="ui-dim">{elapsed}d elapsed</span>
        <span className="ui-dim">{done ? (late ? "past deadline" : "within timeline") : `${remaining}d remaining`}</span>
      </div>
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
    <Panel className="study-dday" title="UPSC D-Day"
      subtitle={date ? `${fmtDate(date)} · ${days >= 0 ? `${days} days remaining` : `${Math.abs(days)} days past`}` : "Set your target exam date."}
      actions={date && !edit && <Button variant="ghost" size="sm" onClick={() => setEdit(true)}>Change date</Button>}>
      {(!date || edit) && (
        <Toolbar className="study-dday-edit">
          <Field label="Target date" className="study-dday-field">
            <Input type="date" value={date} onChange={(e) => save(e.target.value)} aria-label="UPSC D-day date" />
          </Field>
          {date && <Button variant="ghost" size="sm" onClick={() => setEdit(false)}>Done</Button>}
        </Toolbar>
      )}
      {date && <SubjectProgress subject={{ subject: "D-Day", start_date: start, end_date: date, status: "current", updated_at: "" }} />}
    </Panel>
  );
}

function ChecklistEditor({ items = [], onChange }) {
  const [draft, setDraft] = useState("");
  const [draftDate, setDraftDate] = useState("");
  const [draftRec, setDraftRec] = useState("none");
  const [draftDays, setDraftDays] = useState([]);
  const toggleDay = (d) => setDraftDays((prev) => prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]);
  const add = () => {
    if (!draft.trim()) return;
    onChange([...items, { id: String(Date.now()), text: draft.trim(), done: false, status: "pending", date: draftDate,
      recurrence: draftRec, recur_days: draftDays, recur_until: null }]);
    setDraft(""); setDraftDate(""); setDraftRec("none"); setDraftDays([]);
  };
  return (
    <div className="study-checklist-editor">
      {items.map((it, i) => (
        <div className="study-check-row" key={it.id || i}>
          <input type="checkbox" checked={!!it.done}
            onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, done: e.target.checked, status: e.target.checked ? "done" : "pending" } : x)))}
            aria-label={`Done: ${it.text}`} />
          <Input value={it.text}
            onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
            aria-label={`SubTask ${i + 1}`} />
          <Input type="date" value={it.date || ""}
            onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))}
            aria-label={`Date for SubTask ${it.text}`} />
          {it.recurrence && it.recurrence !== 'none' && <Pill tone="accent">{it.recurrence}</Pill>}
          <IconButton label={`Remove ${it.text}`} variant="ghost" size="sm"
            onClick={() => onChange(items.filter((_, j) => j !== i))}>✕</IconButton>
        </div>
      ))}
      <div className="study-check-row study-check-row--draft" style={{ flexWrap: 'wrap' }}>
        <Input value={draft} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          placeholder="Add SubTask…" aria-label="New SubTask" />
        <Input type="date" value={draftDate} onChange={(e) => setDraftDate(e.target.value)} aria-label="Date for new SubTask" />
        <Select value={draftRec} onChange={(e) => setDraftRec(e.target.value)} aria-label="Recurrence">
          <option value="none">Once</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="x_per_week">X per week</option>
        </Select>
        {draftRec !== 'none' && (
          <div className="ui-row" style={{ gap: 4 }}>
            {['M','T','W','T','F','S','S'].map((d, i) => (
              <Button key={i} type="button" size="sm" variant={draftDays.includes(i) ? 'primary' : 'ghost'} onClick={() => toggleDay(i)}>{d}</Button>
            ))}
          </div>
        )}
        <Button variant="ghost" size="sm" type="button" onClick={add}>Add</Button>
      </div>
    </div>
  );
}

function Checklist({ items, onStatus }) {
  if (!items?.length) return null;
  const done = items.filter((x) => statusOf(x) === "done").length;
  const pct = Math.round((done / items.length) * 100);
  return (
    <div className="study-checklist-mini">
      <div className="ui-row ui-row--between">
        <span className="ui-dim">{done}/{items.length} SubTasks</span>
        <span className="ui-dim">{pct}%</span>
      </div>
      <ProgressBar value={pct} label="SubTasks complete" />
      <ul>
        {items.slice(0, 6).map((it, i) => (
          <li key={it.id || i} className={statusOf(it) === "done" ? "is-done" : ""}>
            <div className="study-checklist-mini__task">
              <span>{it.text}</span>
              {it.date && <span className="ui-dim">{fmtDate(it.date)}</span>}
            </div>
            {onStatus ? (
              <StatusButtons compact value={statusOf(it)}
                onChange={(next) => onStatus(it.index ?? i, next)} label={`Status for ${it.text}`} />
            ) : (
              <Pill tone={subtaskStatusTone(statusOf(it))}>{subtaskStatusLabel(statusOf(it))}</Pill>
            )}
          </li>
        ))}
        {items.length > 6 && <li className="ui-dim">+{items.length - 6} more</li>}
      </ul>
    </div>
  );
}

export function SubjectForm({ value, onChange, onSubmit, onCancel, submitLabel, showChecklist = true }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  return (
    <form className="study-form" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
      <div className="study-form-grid">
        <Field label="Subject"><Input value={value.subject} onChange={set("subject")} placeholder="e.g. Polity" required /></Field>
        <Field label="Exam"><Input value={value.exam} onChange={set("exam")} placeholder="UPSC / RAS" /></Field>
        <Field label="Paper">
          <Select value={value.paper} onChange={set("paper")}>
            {!PAPERS.includes(value.paper) && value.paper && <option value={value.paper}>{value.paper}</option>}
            <option value="">Select paper</option>
            {PAPERS.map((p) => <option key={p} value={p}>{p}</option>)}
          </Select>
        </Field>
        <Field label="Priority">
          <Select value={value.priority} onChange={set("priority")}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
          </Select>
        </Field>
        <Field label="Start date"><Input type="date" value={value.start_date || ""} onChange={set("start_date")} /></Field>
        <Field label="End date"><Input type="date" value={value.end_date || ""} onChange={set("end_date")} /></Field>
        <Field label="Tags"><Input value={value.tags} onChange={set("tags")} placeholder="comma, separated, tags" /></Field>
        <Field label="Resource / Playlist" className="study-form-wide">
          <Input value={value.playlist_name} onChange={set("playlist_name")} placeholder="Book, playlist, or resource name" />
        </Field>
        <Field label="Resource URL" className="study-form-wide">
          <Input value={value.playlist_url} onChange={set("playlist_url")} placeholder="https://..." />
        </Field>
        <Field label="Notes" className="study-form-wide">
          <Textarea value={value.notes} onChange={set("notes")} rows={3} placeholder="What to cover, what's done, next step" />
        </Field>
        <Field label="Icon">
          <div className="ui-row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <Input value={value.extra?.icon || ""} onChange={(e) => onChange({ ...value, extra: { ...(value.extra || {}), icon: e.target.value } })} placeholder="◉" style={{ width: 64 }} />
            {["◉","📚","🧮","🔬","⚙️","🌍","📖","🎯","🏛️","📐","🧪","💻","📊","🧠","📝","🗂️"].map((e) => (
              <Button key={e} type="button" size="sm" variant={value.extra?.icon === e ? "primary" : "ghost"} onClick={() => onChange({ ...value, extra: { ...(value.extra || {}), icon: e } })}>{e}</Button>
            ))}
          </div>
        </Field>
        <Field label="Cover image URL" className="study-form-wide">
          <Input value={value.extra?.cover || ""} onChange={(e) => onChange({ ...value, extra: { ...(value.extra || {}), cover: e.target.value } })} placeholder="https://... (optional)" />
          {value.extra?.cover && <img src={value.extra.cover} alt="cover preview" style={{ marginTop: 6, width: '100%', height: 80, objectFit: 'cover', borderRadius: 8 }} onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
        </Field>
        {showChecklist && (
          <div className="study-form-wide study-subtopics">
            <span className="ui-field__label">SubTasks</span>
            <ChecklistEditor items={value.checklist || []} onChange={(checklist) => onChange({ ...value, checklist })} />
          </div>
        )}
        <div className="ui-row study-form-actions study-form-wide">
          <Button variant="primary" type="submit">{submitLabel}</Button>
          <Button variant="ghost" type="button" onClick={onCancel}>Cancel</Button>
        </div>
      </div>
    </form>
  );
}

export default function StudySubjects({ status, mode }) {
  const isTasks = mode === "tasks";
  const cacheKey = `study-subjects:${status || ""}:${mode || ""}`;
  const scrollKey = `study-scroll:${status || ""}:${mode || ""}`;
  const [items, setItems] = useState(() => getPageCache(cacheKey)?.items || []);
  const [loading, setLoading] = useState(() => !getPageCache(cacheKey));
  const [error, setError] = useState("");
  const [toast, setToast] = useToast(2200);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("position");
  const [exam, setExam] = useState("");
  const [priority, setPriority] = useState("");
  const [tag, setTag] = useState("");
  const [quick, setQuick] = useState("");
  const [view, setView] = useState("cards");
  const [weekOffset, setWeekOffset] = useState(0);
  const [monthOffset, setMonthOffset] = useState(0);
  useEffect(() => { if (!isTasks && view !== "cards") setView("cards"); }, [isTasks, view]);
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY);

  useEffect(() => {
    if (!editing?.id) return;
    document.querySelector(`[data-subject-id="${editing.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [editing?.id]);

  const load = useCallback(async () => {
    const cached = getPageCache(cacheKey);
    if (!cached) setLoading(true);
    try {
      const d = await getSubjects(status);
      setItems(d.subjects || []);
      setPageCache(cacheKey, { items: d.subjects || [] });
      setError("");
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [status, cacheKey]);

  useEffect(() => { load(); setEditing(null); setAdding(false); setQ(""); setExam(""); setPriority(""); setTag(""); setQuick(""); }, [load]);
  useEffect(() => { if (items.length) setPageCache(cacheKey, { items }); }, [items, cacheKey]);
  useEffect(() => {
    if (loading) return;
    let saved = null;
    try { saved = sessionStorage.getItem(scrollKey); } catch {}
    if (saved == null) return;
    const y = Number(saved);
    try { sessionStorage.removeItem(scrollKey); } catch {}
    const doScroll = () => { window.scrollTo({ top: y, left: 0, behavior: "auto" }); };
    setTimeout(doScroll, 0);
    setTimeout(doScroll, 50);
    setTimeout(doScroll, 250);
  }, [loading, items, scrollKey]);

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
  const todayTasks = tasksOn(today);
  const pastTasks = tableTasks.filter((t) => t.date && t.date < today)
    .sort((a, b) => b.date.localeCompare(a.date) || (a.subject.subject || "").localeCompare(b.subject.subject || ""));
  const todayBySubject = new Map();
  todayTasks.forEach((t) => todayBySubject.set(t.subject.id, [...(todayBySubject.get(t.subject.id) || []), t]));
  const cardsToShow = isTasks ? filtered.filter((s) => todayBySubject.has(s.id)) : filtered;
  const isPlanView = view === "table" || view === "past";
  const planTasks = view === "past" ? pastTasks : tableTasks;
  const shownCount = view === "cards" ? cardsToShow.length : view === "past" ? pastTasks.length : filtered.length;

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
      setToast(`Moved to ${next}`);
    } catch (e) { setError(e.message); }
  };
  const remove = async (id) => { if (!window.confirm("Delete this subject?")) return; try { await deleteSubject(id); setItems((p) => p.filter((x) => x.id !== id)); } catch (e) { setError(e.message); } };

  const openEdit = (s) => { setAdding(false); setEditing({ ...s, tags: (s.tags || []).join(", "), checklist: s.checklist || [], extra: { ...(s.extra || {}), icon: s.extra?.icon || s.icon || "", cover: s.extra?.cover || s.cover_url || "" } }); };
  const saveEdit = async () => {
    const body = { ...editing, tags: parseTags(editing.tags),
      icon: editing.extra?.icon || editing.icon || "",
      cover_url: editing.extra?.cover || editing.cover_url || "",
      syllabus_prelims: editing.extra?.syllabus_prelims || editing.syllabus_prelims || "",
      syllabus_mains: editing.extra?.syllabus_mains || editing.syllabus_mains || "",
    };
    const u = await patch(editing.id, body, "Saved");
    if (u) setEditing(null);
  };
  const onAdd = async () => {
    if (!form.subject.trim()) return;
    try {
      const s = await createSubject({ ...form, status, tags: parseTags(form.tags),
        icon: form.extra?.icon || "", cover_url: form.extra?.cover || "",
        syllabus_prelims: form.extra?.syllabus_prelims || "", syllabus_mains: form.extra?.syllabus_mains || "" });
      setItems((p) => [s, ...p]);
      setForm(EMPTY);
      setAdding(false);
      setToast("Added");
    } catch (e) { setError(e.message); }
  };

  const toggleTag = (t) => setTag((v) => (v === t ? "" : t));
  const clearFilters = () => { setQ(""); setExam(""); setPriority(""); setTag(""); setQuick(""); setSort("position"); };
  const toggleStep = async (s, i) => {
    const checklist = (s.checklist || []).map((x, j) => {
      if (j !== i) return x;
      const done = !x.done;
      return { ...x, done, status: done ? "done" : "pending" };
    });
    await patch(s.id, { checklist }, "");
  };
  const setStepStatus = async (s, i, status) => {
    const checklist = (s.checklist || []).map((x, j) => (j === i ? { ...x, status, done: status === "done" } : x));
    await patch(s.id, { checklist }, "");
  };

  const viewActions = isTasks && (
    <Tabs items={VIEWS.map(([id, label]) => ({
      id, label,
      count: id === "cards" ? todayTasks.length : id === "past" ? pastTasks.length : undefined,
    }))} value={view} onChange={setView} label="Task views" />
  );

  return (
    <section className="study-subjects study-stack">
      {error && <Banner tone="error" onDismiss={() => setError("")}>{error}</Banner>}

      <DdayBanner />

      {isTasks && (
        <Panel className="study-today" title="Today's to do"
          subtitle={`${fmtDate(today)} · ${todayTasks.length} scheduled · ${todayTasks.filter((t) => !t.status || t.status === "pending").length} pending`}>
          {todayTasks.length === 0 ? (
            <p className="ui-muted">Nothing scheduled for today. Add a date to a SubTask in the edit form.</p>
          ) : (
            <ul className="study-today-list">
              {todayTasks.map((t) => (
                <li key={`${t.subject.id}-${t.index}`} className={statusOf(t) === "done" ? "is-done" : ""}>
                  <span className="study-today-task"><strong>{t.subject.subject || "Untitled"}</strong> · {t.text}</span>
                  <StatusButtons value={statusOf(t)}
                    onChange={(next) => setStepStatus(t.subject, t.index, next)} label={`Status for ${t.text}`} />
                  <Button variant="ghost" size="sm" onClick={() => { setView("cards"); openEdit(t.subject); }}>Edit</Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      <Panel className="study-controls"
        title={isTasks ? "Tasks" : `${statusLabel} Subjects`}
        subtitle={`${shownCount} shown · ${items.length} total`}
        actions={<>
          <Button variant="ghost" onClick={load} disabled={loading}>{loading ? "Loading…" : "Refresh"}</Button>
          <Button variant="primary" onClick={() => { setAdding((a) => !a); setEditing(null); }}>{adding ? "Close" : "Add subject"}</Button>
        </>}>
        <div className="ui-stack study-controls__body">
          {viewActions}
          <div>
            <span className="ui-field__label">Quick views</span>
            <div className="ui-row ui-row--tight study-quick" role="group" aria-label="Quick views">
              {QUICKS.map(([id, label]) => (
                <Button key={id} type="button" size="sm" variant={quick === id ? "primary" : "ghost"}
                  aria-pressed={quick === id} onClick={() => setQuick(id)}>{label}</Button>
              ))}
            </div>
          </div>
          <Toolbar className="study-filters">
            <Input placeholder="Search subject, resource, notes, tag…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search subjects" />
            <Select value={exam} onChange={(e) => setExam(e.target.value)} aria-label="Filter exam">
              <option value="">All exams</option>{exams.map((v) => <option key={v} value={v}>{v}</option>)}
            </Select>
            <Select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Filter priority">
              <option value="">All priorities</option>{priorities.map((v) => <option key={v} value={v}>{v}</option>)}
            </Select>
            <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort subjects">
              <option value="position">Default order</option><option value="subject">Subject</option><option value="priority">Priority</option><option value="exam">Exam</option><option value="recent">Recent</option>
            </Select>
            {(q || exam || priority || tag || quick || sort !== "position") && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>Clear filters</Button>
            )}
          </Toolbar>
          {tags.length > 0 && (
            <div className="ui-row ui-row--tight study-tagbar" role="group" aria-label="Filter by tag">
              {tags.map((t) => (
                <Button key={t} type="button" size="sm" variant={tag === t ? "primary" : "ghost"}
                  aria-pressed={tag === t} onClick={() => toggleTag(t)}>#{t}</Button>
              ))}
            </div>
          )}
        </div>
      </Panel>


      {adding && (
        <Panel className="study-add-panel" title="Add subject">
          <SubjectForm value={form} onChange={setForm} onSubmit={onAdd} onCancel={() => setAdding(false)} submitLabel="Add subject" showChecklist={isTasks} />
        </Panel>
      )}

      {editing && !(view === "cards" && cardsToShow.some((s) => s.id === editing.id)) && (
        <Panel className="study-add-panel" data-subject-id={editing.id} title={`Edit ${editing.subject || "subject"}`}>
          <SubjectForm value={editing} onChange={setEditing} onSubmit={saveEdit} onCancel={() => setEditing(null)} submitLabel="Save" showChecklist={isTasks} />
        </Panel>
      )}

      {view === "week" && (
        <Panel className="study-week-panel" title={`Week of ${fmtDate(weekStart)}`} subtitle="SubTasks scheduled by date."
          actions={<>
            <IconButton label="Previous week" variant="ghost" size="sm" onClick={() => setWeekOffset((n) => n - 1)}>‹</IconButton>
            <Button variant="ghost" size="sm" onClick={() => setWeekOffset(0)}>Today</Button>
            <IconButton label="Next week" variant="ghost" size="sm" onClick={() => setWeekOffset((n) => n + 1)}>›</IconButton>
          </>}>
          <div className="study-week">
            {weekDays.map((day) => {
              const tasks = tasksOn(day);
              return (
                <Card key={day} className={`study-week-day${day === today ? " is-today" : ""}`}>
                  <div className="study-week-day__head">{new Date(day + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</div>
                  {tasks.map((t, i) => (
                    <Button key={`${t.subject.id}-${i}`} variant="quiet" size="sm"
                      className={`study-task${t.done ? " is-done" : ""}`}
                      onClick={() => { setView("cards"); openEdit(t.subject); }}
                      title={`${t.subject.subject}: ${t.text}`}>
                      <span>{t.subject.subject || "Untitled"}: {t.text}</span>
                    </Button>
                  ))}
                  {tasks.length === 0 && <p className="ui-dim">—</p>}
                </Card>
              );
            })}
          </div>
        </Panel>
      )}

      {view === "month" && (
        <Panel className="study-month-panel"
          title={new Date(monthFirst + "T00:00:00").toLocaleDateString(undefined, { month: "long", year: "numeric" })}
          subtitle="Scheduled SubTasks. Click a day to open its week."
          actions={<>
            <IconButton label="Previous month" variant="ghost" size="sm" onClick={() => setMonthOffset((n) => n - 1)}>‹</IconButton>
            <Button variant="ghost" size="sm" onClick={() => setMonthOffset(0)}>Today</Button>
            <IconButton label="Next month" variant="ghost" size="sm" onClick={() => setMonthOffset((n) => n + 1)}>›</IconButton>
          </>}>
          <div className="study-month-weekdays">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d}>{d}</span>)}</div>
          <div className="study-month">
            {monthDays.map((day) => {
              const tasks = tasksOn(day);
              const outside = day.slice(0, 7) !== monthFirst.slice(0, 7);
              return (
                <button key={day} type="button"
                  className={`study-month-day${outside ? " is-outside" : ""}${day === today ? " is-today" : ""}${day === dday ? " is-dday" : ""}`}
                  aria-label={`Open week of ${fmtDate(day)}`}
                  onClick={() => { setWeekOffset(Math.round(daysBetween(mondayOf(today), mondayOf(day)) / 7)); setView("week"); }}>
                  <span className="study-month-day__num">{Number(day.slice(8))}</span>
                  {tasks.slice(0, 3).map((t, i) => (
                    <span key={i} className={`study-month-task${t.done ? " is-done" : ""}`} title={`${t.subject.subject}: ${t.text}`}>{t.subject.subject || "Untitled"}: {t.text}</span>
                  ))}
                  {tasks.length > 3 && <span className="ui-dim">+{tasks.length - 3} more</span>}
                </button>
              );
            })}
          </div>
        </Panel>
      )}

      {isPlanView && (
        <Panel className="study-table-panel"
          title={view === "past" ? "Past SubTasks" : "SubTask plan"}
          subtitle={view === "past"
            ? `${pastTasks.length} past-dated · done and Not done.`
            : `${taskEntries.length} SubTasks · sorted by date, then subject.`}>
          {planTasks.length === 0 ? (
            <p className="ui-muted">{view === "past" ? "No past SubTasks yet." : "No SubTasks yet. Add them in a subject's SubTasks section."}</p>
          ) : (
            <div className="ui-table--scroll">
              <table className="ui-table study-task-table">
                <thead><tr><th>Done</th><th>Subject</th><th>SubTask</th><th>Date</th><th>Priority</th><th>SubTask status</th></tr></thead>
                <tbody>
                  {planTasks.map((t) => (
                    <tr key={`${t.subject.id}-${t.index}`} className={t.done ? "is-done" : ""}>
                      <td><input type="checkbox" checked={!!t.done} onChange={() => toggleStep(t.subject, t.index)} aria-label={`Done: ${t.text}`} /></td>
                      <td><Button variant="quiet" size="sm" className="study-link" onClick={() => { setView("cards"); openEdit(t.subject); }}>{t.subject.subject || "Untitled"}</Button></td>
                      <td>{t.text}</td>
                      <td>{t.date ? fmtDate(t.date) : "—"}</td>
                      <td><Pill tone={priorityTone(t.subject.priority)} className={`priority-${(t.subject.priority || "P3").toLowerCase()}`}>{t.subject.priority || "P3"}</Pill></td>
                      <td><Pill tone={subtaskStatusTone(t.status)}>{subtaskStatusLabel(t.status)}</Pill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {view === "cards" && (loading && items.length === 0 ? (
        <div className="sentinel"><Spinner /><p>Loading subjects…</p></div>
      ) : (
        <div className="study-card-grid">
          {cardsToShow.map((s) => (
            <Card key={s.id} data-subject-id={s.id} className={`study-card${editing?.id !== s.id ? " study-card--link" : ""}`}
              onClick={(e) => { if (editing?.id === s.id) return; if (e.target.closest("button,a,input,select,textarea,label,[role='button']")) return; try { sessionStorage.setItem(scrollKey, String(window.scrollY)); } catch {} window.location.hash = `/subject/${s.id}`; }}>
              <div className="study-card__top">
                <div className="study-card__heading">
                  <h3>{s.subject || "Untitled subject"}</h3>
                  <p className="ui-muted">{[s.exam, s.paper, s.time_info].filter(Boolean).join(" · ") || "No scope yet"}</p>
                </div>
                <div className="study-card__pills">
                  <Pill tone={priorityTone(s.priority)}>{s.priority || "P3"}</Pill>
                  {!status && <Pill tone={statusTone(s.status)}>{s.status}</Pill>}
                </div>
              </div>

              {editing?.id === s.id ? (
                <SubjectForm value={editing} onChange={setEditing} onSubmit={saveEdit} onCancel={() => setEditing(null)} submitLabel="Save" showChecklist={isTasks} />
              ) : (
                <div className="study-card__body">
                  {s.playlist_name && <p className="study-card__resource"><strong>Resource:</strong> {s.playlist_name}</p>}
                  {s.playlist_url && <p className="ui-code"><a href={s.playlist_url} target="_blank" rel="noreferrer">{s.playlist_url}</a></p>}
                  {s.notes && <p className="ui-muted study-card__notes">{s.notes}</p>}
                  {isTasks && <SubjectProgress subject={s} />}
                  {isTasks && <Checklist items={todayBySubject.get(s.id) || []} />}
                  <TagChips tags={s.tags} active={tag} onPick={toggleTag} />
                  <div className="study-card__actions">
                    <div className="ui-row ui-row--tight">
                      <Button variant="ghost" size="sm" onClick={() => openEdit(s)}>Edit</Button>
                      <Button variant="danger" size="sm" onClick={() => remove(s.id)}>Delete</Button>
                    </div>
                    <div className="study-move-row">
                      <span className="ui-dim study-move-row__label">Move to</span>
                      <div className="ui-row ui-row--tight">
                        {STATUSES.map(([next, label]) => {
                          const active = s.status === next;
                          return (
                            <Button key={next} variant={active ? "primary" : "ghost"} size="sm"
                              aria-pressed={active} disabled={active}
                              onClick={() => move(s.id, next)}>{label}</Button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      ))}

      {!loading && !isPlanView && shownCount === 0 && (
        <Empty title={view === "cards" && isTasks && items.length ? "No SubTasks scheduled for today." : items.length ? "No subjects match these filters." : "No subjects here yet."}
          hint={items.length ? "Try a different search or clear the filters." : "Add a subject to get started."}
          action={items.length > 0 ? <Button variant="ghost" size="sm" onClick={clearFilters}>Clear filters</Button> : null} />
      )}
      <Toast>{toast}</Toast>
    </section>
  );
}
