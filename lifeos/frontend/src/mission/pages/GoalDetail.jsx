import { useEffect, useMemo, useState } from 'react';
import { get, post, patch } from '../store';
import { Banner, Button, Card, Empty, Field, Input, Panel, Pill, ProgressBar, Select, Skeleton, Stat, StatGrid, Textarea } from '../../ui';
import { getPageCache, setPageCache } from '../../pageCache';
import '../mission.css';

const fmt = (d) => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const slug = (name) => (name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/__+/g, '_');
const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : null; };

function LineChart({ points, color = 'var(--accent)', yLabel = '' }) {
  if (points.length < 2) return <Empty title="Not enough data for a chart" hint="Log at least 2 data points." />;
  const w = 720, h = 220, p = 28;
  const ys = points.map((p) => p.y);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = maxY - minY || 1;
  const x = (i) => p + (i / (points.length - 1)) * (w - p * 2);
  const y = (v) => h - p - ((v - minY) / span) * (h - p * 2);
  const d = points.map((pt, i) => `${i ? 'L' : 'M'} ${x(i).toFixed(1)} ${y(pt.y).toFixed(1)}`).join(' ');
  const area = `${d} L ${x(points.length - 1).toFixed(1)} ${(h - p).toFixed(1)} L ${x(0).toFixed(1)} ${(h - p).toFixed(1)} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label={yLabel || 'Trend chart'}>
      <defs><linearGradient id="g-line" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity="0.28" /><stop offset="100%" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      {[0, 0.5, 1].map((t) => { const yy = p + t * (h - p * 2); const val = (maxY - t * span).toFixed(1); return <g key={t}><line x1={p} x2={w - p} y1={yy} y2={yy} stroke="var(--line)" strokeDasharray="4 4" /><text x={4} y={yy + 4} fontSize="10" fill="var(--muted)">{val}</text></g>; })}
      <path d={area} fill="url(#g-line)" />
      <path d={d} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {points.map((pt, i) => <g key={i}><circle cx={x(i)} cy={y(pt.y)} r="3.5" fill={color} /><title>{pt.label}: {pt.y}</title></g>)}
      <text x={p} y={h - 6} fontSize="10" fill="var(--muted)">{points[0].label}</text>
      <text x={w - p} y={h - 6} fontSize="10" fill="var(--muted)" textAnchor="end">{points[points.length - 1].label}</text>
    </svg>
  );
}

export default function GoalDetail({ id, onBack }) {
  const [g, setG] = useState(null);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [habits, setHabits] = useState([]);
  const [weights, setWeights] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [cpPct, setCpPct] = useState('');
  const [cpNote, setCpNote] = useState('');
  const today = new Date().toISOString().slice(0, 10);

  const load = async (on = true) => {
    setLoading(true); setError('');
    try {
      const [goal, wl, hl] = await Promise.all([
        get(`/mission-api/objectives/${id}/`),
        get('/mission-api/fitness/weight/').catch(() => []),
        get('/mission-api/habits/').catch(() => []),
      ]);
      if (!on) return;
      setHabits(Array.isArray(hl) ? hl : (hl.results || hl || []));
      const nextW = (wl.results || wl || []).map((w) => ({ ...w, weight_kg: w.weight_kg ?? w.weight }));
      setG(goal);
      setWeights(nextW);
      setCpPct(String(goal?.progress_pct ?? ''));
      setPageCache(`m-goal-${id}`, { g: goal, weights: nextW });
    } catch (e) { if (on) setError(e.message || 'Failed to load goal'); }
    finally { if (on) setLoading(false); }
  };
  useEffect(() => {
    const c = getPageCache(`m-goal-${id}`);
    if (c) { setG(c.g); setWeights(c.weights || []); setCpPct(String(c.g?.progress_pct ?? '')); setLoading(false); return; }
    let on = true; load(on); return () => { on = false; };
  }, [id]);

  const addCheckpoint = async () => {
    if (cpPct === '') return;
    await post(`/mission-api/objectives/${id}/checkpoint/`, { progress_pct: Number(cpPct), note: cpNote, date: today });
    setCpNote(''); setMsg('Checkpoint saved'); load();
  };

  const weightSeries = useMemo(() => [...weights].filter((w) => num(w.weight_kg) != null).sort((a, b) => String(a.date).localeCompare(String(b.date))).map((w) => ({ label: String(w.date).slice(5), y: Number(w.weight_kg), date: w.date })), [weights]);
  const latestW = weightSeries[weightSeries.length - 1];
  const firstW = weightSeries[0];
  const deltaW = latestW && firstW ? (latestW.y - firstW.y).toFixed(1) : null;
  const cpSeries = useMemo(() => [...(g?.checkpoints || [])].sort((a, b) => String(a.date).localeCompare(String(b.date))).map((c) => ({ label: String(c.date).slice(5), y: Number(c.progress_pct || 0), date: c.date })), [g?.checkpoints]);

  if (loading) return <div className="m-page"><Skeleton count={4} /></div>;
  if (error) return <div className="m-page"><Banner tone="error">{error}</Banner><Button onClick={onBack}>Back to goals</Button></div>;
  if (!g) return <div className="m-page"><Empty title="Goal not found" /><Button onClick={onBack}>Back to goals</Button></div>;

  const cps = [...(g.checkpoints || [])].sort((a, b) => b.date.localeCompare(a.date));
  const prev = cps.find((c) => c.date < today);
  const todayCp = cps.find((c) => c.date === today);
  const isWeightGoal = /kg|weight|fat|lose|gain/i.test(`${g.objective} ${g.target} ${g.area}`);

  const icon = g.icon || '◇';
  const cover = g.cover_url || '';
  return (
    <div className="m-page">
      {cover && <div style={{ height: 120, borderRadius: 14, background: `url(${cover}) center/cover no-repeat`, marginBottom: 12 }} />}
      <header className="m-head">
        <div className="m-head__titles">
          <span className="m-head__eyebrow">Mission 2026 / Goal</span>
          <h2 className="m-head__title">{icon} {g.objective}</h2>
        </div>
        <div className="m-actions">
          <Pill tone={g.status === 'done' ? 'ok' : g.status === 'paused' ? 'warn' : 'accent'}>{g.status}</Pill>
          <Button size="sm" onClick={() => { setEditing(true); setEditForm({ objective: g.objective, area: g.area || '', target: g.target || '', status: g.status || 'active', start_date: g.start_date || '', target_date: g.target_date || '', progress_pct: g.progress_pct || 0, notes: g.notes || '', linked_habits: g.linked_habits || [] }); }}>Edit</Button>
          <Button size="sm" onClick={onBack}>Back to goals</Button>
        </div>
      </header>
      {msg && <Banner tone="ok" onDismiss={() => setMsg('')}>{msg}</Banner>}

      <StatGrid>
        <Stat label="Progress" value={`${g.progress_pct || 0}%`} tone="accent" />
        <Stat label="Days left" value={g.days_left != null ? `${g.days_left}d` : '—'} tone={g.days_left != null && g.days_left < 0 ? 'warn' : undefined} />
        <Stat label="Days elapsed" value={g.days_elapsed != null ? `${g.days_elapsed}d` : '—'} />
        <Stat label="Target date" value={fmt(g.target_date)} />
      </StatGrid>

      <Panel title="Goal details" subtitle={g.area || 'Objective'}>
        <ProgressBar value={Math.min(100, Number(g.progress_pct || 0))} label={`${g.objective} progress`} tone={Number(g.progress_pct || 0) >= 100 ? 'ok' : undefined} />
        <div className="ui-stack" style={{ gap: 6, marginTop: 10 }}>
          {g.target && <p className="ui-muted" style={{ margin: 0 }}><strong>Target:</strong> {g.target}</p>}
          <p className="ui-muted" style={{ margin: 0 }}><strong>Start:</strong> {fmt(g.start_date)} {g.target_date ? ` · Target: ${fmt(g.target_date)}` : ''}</p>
          {g.notes && <p className="ui-muted" style={{ margin: 0 }}><strong>Notes:</strong> {g.notes}</p>}
        </div>
      </Panel>

      {editing && (
        <Panel title="Edit goal">
          <div className="m-form-grid">
            <Field label="Objective" htmlFor="ed-obj"><Input id="ed-obj" value={editForm.objective} onChange={(e) => setEditForm((f) => ({ ...f, objective: e.target.value }))} /></Field>
            <Field label="Area" htmlFor="ed-area"><Input id="ed-area" value={editForm.area} onChange={(e) => setEditForm((f) => ({ ...f, area: e.target.value }))} /></Field>
            <Field label="Target" htmlFor="ed-target"><Input id="ed-target" value={editForm.target} onChange={(e) => setEditForm((f) => ({ ...f, target: e.target.value }))} /></Field>
            <Field label="Status" htmlFor="ed-status"><Select id="ed-status" value={editForm.status} onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}><option value="active">active</option><option value="paused">paused</option><option value="done">done</option></Select></Field>
            <Field label="Progress %" htmlFor="ed-prog"><Input id="ed-prog" type="number" value={editForm.progress_pct} onChange={(e) => setEditForm((f) => ({ ...f, progress_pct: Number(e.target.value) }))} /></Field>
            <Field label="Start date" htmlFor="ed-start"><Input id="ed-start" type="date" value={editForm.start_date || ''} onChange={(e) => setEditForm((f) => ({ ...f, start_date: e.target.value }))} /></Field>
            <Field label="Target date" htmlFor="ed-td"><Input id="ed-td" type="date" value={editForm.target_date || ''} onChange={(e) => setEditForm((f) => ({ ...f, target_date: e.target.value }))} /></Field>
          </div>
          <Field label="Notes" htmlFor="ed-notes"><Textarea id="ed-notes" value={editForm.notes || ''} onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))} /></Field>
          {habits.length > 0 && (
            <div className="m-stack-sm">
              <span className="ui-dim">Linked habits</span>
              <div className="m-actions" style={{ flexWrap: 'wrap' }}>
                {habits.map((h) => {
                  const key = slug(h.name);
                  const checked = (editForm.linked_habits || []).includes(key);
                  return (
                    <label key={h.id} className="m-status-chip is-pending" style={{ cursor: 'pointer', outline: checked ? '2px solid var(--accent)' : 'none' }}>
                      <input type="checkbox" checked={checked} style={{ display: 'none' }} onChange={() => {
                        const cur = editForm.linked_habits || [];
                        const next = checked ? cur.filter((k) => k !== key) : [...cur, key];
                        setEditForm((f) => ({ ...f, linked_habits: next }));
                      }} />
                      {h.emoji} {h.name}
                    </label>
                  );
                })}
              </div>
            </div>
          )}
          <div className="m-actions">
            <Button variant="primary" onClick={async () => {
              await patch(`/mission-api/objectives/${id}/`, { ...editForm, objective: editForm.objective || 'Untitled goal' });
              setEditing(false); setMsg('Goal updated'); load();
            }}>Save</Button>
            <Button onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </Panel>
      )}
      {isWeightGoal && (
        <Panel title="Weight trend" subtitle={latestW ? `Latest ${latestW.y} kg on ${fmt(latestW.date)}${deltaW ? ` · ${deltaW > 0 ? '+' : ''}${deltaW} kg since first log` : ''}` : 'No weight logs yet'}>
          {weightSeries.length ? (
            <>
              <StatGrid>
                <Stat label="Latest" value={latestW ? `${latestW.y} kg` : '-'} tone="accent" />
                <Stat label="First logged" value={firstW ? `${firstW.y} kg` : '-'} />
                <Stat label="Change" value={deltaW ? `${deltaW > 0 ? '+' : ''}${deltaW} kg` : '-'} tone={deltaW && Number(deltaW) < 0 ? 'ok' : undefined} />
                <Stat label="Logs" value={weightSeries.length} />
              </StatGrid>
              <LineChart points={weightSeries.slice(-60)} yLabel="Weight kg" />
            </>
          ) : <Empty title="No weight data" hint="Log weight in Fitness > Weight to see trend here." />}
        </Panel>
      )}

      <Panel title="Progress trend" subtitle={cpSeries.length ? `${cpSeries.length} checkpoints logged` : 'Add checkpoints to see progress over time'}>
        {cpSeries.length > 1 ? <LineChart points={cpSeries} yLabel="Progress %" /> : <Empty title="Not enough checkpoints" hint="Save at least 2 checkpoints to see a trend line." />}
      </Panel>

      <Panel title="Checkpoint" subtitle={todayCp ? `Today logged: ${todayCp.progress_pct}%` : 'Log today\'s progress'}>
        <div className="m-form-grid">
          <Field label="Progress %" htmlFor="cp-pct"><Input id="cp-pct" type="number" min="0" max="100" value={cpPct} onChange={(e) => setCpPct(e.target.value)} /></Field>
          <Field label="Note" htmlFor="cp-note"><Input id="cp-note" value={cpNote} onChange={(e) => setCpNote(e.target.value)} placeholder="What moved?" /></Field>
        </div>
        <div className="m-actions"><Button variant="primary" onClick={addCheckpoint} disabled={cpPct === ''}>Save checkpoint</Button></div>
      </Panel>

      <Panel title="Checkpoint history" subtitle={prev ? `Previous: ${fmt(prev.date)} · ${prev.progress_pct}%` : 'No previous checkpoint'}>
        {cps.length ? (
          <div className="m-list">{cps.map((c) => (
            <div key={c.id} className="m-item">
              <div className="m-item__main">
                <div className="m-row" style={{ gap: 8 }}><strong className="m-item__title">{fmt(c.date)}</strong>{c.date === today && <Pill tone="accent">Today</Pill>}</div>
                {c.note && <span className="ui-dim">{c.note}</span>}
              </div>
              <Pill tone={c.date === today ? 'accent' : 'neutral'}>{c.progress_pct}%</Pill>
            </div>
          ))}</div>
        ) : <Empty title="No checkpoints yet" hint="Save a checkpoint above to track progress over time." />}
      </Panel>
    </div>
  );
}
