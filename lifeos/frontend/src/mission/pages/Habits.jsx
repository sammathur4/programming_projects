import { useEffect, useMemo, useState } from 'react';
import { get, post, patch, del, useApp } from '../store';
import { Banner, Button, Empty, Field, Input, Panel, Pill, ProgressBar, Select, Skeleton, Stat, StatGrid, Tabs, Textarea } from '../../ui';
import { getPageCache, setPageCache } from '../../pageCache';
import '../mission.css';

const empty = { name: '', emoji: '✅', color: '#4f7cff', description: '', target_value: '', unit: '', status: 'active' };
const RANGES = [{ id: '12w', label: '12 weeks', days: 84 }, { id: '6m', label: '6 months', days: 182 }, { id: '1y', label: '1 year', days: 365 }];
const dayKey = (d) => d.toISOString().slice(0, 10);

function buildDays(days, end = new Date()) {
  const out = [];
  const start = new Date(end); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - (days - 1));
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) out.push(dayKey(d));
  return out;
}
function level(n, total) { if (!n) return 0; const r = n / Math.max(1, total); return r >= 1 ? 4 : r >= .66 ? 3 : r >= .33 ? 2 : 1; }

function DayHeat({ days, marks, habitIds, total, color }) {
  return (
    <div className="m-heat" role="img" aria-label="Completion heatmap">
      {days.map((d) => {
        const ids = marks[d] || [];
        const n = habitIds ? (habitIds.filter((id) => ids.includes(id)).length) : ids.length;
        const lvl = level(n, total);
        const style = color && lvl ? { background: `color-mix(in srgb, ${color} ${20 + lvl * 20}%, transparent)`, borderColor: 'transparent' } : undefined;
        return <span key={d} className={`m-heat__cell is-${lvl}`} style={style} title={`${d}: ${n}/${total}`} />;
      })}
    </div>
  );
}

function WeeklyBars({ days, marks, habitIds, total }) {
  const weeks = [];
  for (let i = 0; i < days.length; i += 7) {
    const slice = days.slice(i, i + 7);
    const done = slice.reduce((s, d) => s + (habitIds ? habitIds.filter((id) => (marks[d] || []).includes(id)).length : (marks[d] || []).length), 0);
    const max = Math.max(1, slice.length * total);
    weeks.push({ label: slice[0]?.slice(5), pct: Math.round((done / max) * 100), done, max });
  }
  return (
    <div className="m-weekbars" aria-label="Weekly completion">
      {weeks.map((w, i) => (
        <div key={i} className="m-weekbars__col" title={`${w.label}: ${w.pct}%`}>
          <div className="m-weekbars__bar"><span style={{ height: `${w.pct}%` }} /></div>
          <span className="m-weekbars__label">{i % 2 === 0 ? w.label : ''}</span>
        </div>
      ))}
    </div>
  );
}

function MonthlyBars({ days, marks, habitIds, total }) {
  const byMonth = new Map();
  for (const d of days) {
    const m = d.slice(0, 7);
    if (!byMonth.has(m)) byMonth.set(m, { m, done: 0, max: 0 });
    const row = byMonth.get(m);
    row.done += habitIds ? habitIds.filter((id) => (marks[d] || []).includes(id)).length : (marks[d] || []).length;
    row.max += total;
  }
  const months = [...byMonth.values()].map((x) => ({ ...x, pct: x.max ? Math.round((x.done / x.max) * 100) : 0 }));
  return (
    <div className="ui-stack" style={{ gap: 8 }}>
      {months.map((m) => (
        <div key={m.m} className="m-stack-sm">
          <div className="m-row m-row--between"><span className="ui-dim">{m.m}</span><strong className="m-item__title">{m.pct}%</strong></div>
          <ProgressBar value={m.pct} label={`${m.m} completion`} tone={m.pct >= 70 ? 'ok' : undefined} />
        </div>
      ))}
    </div>
  );
}

export default function Habits() {
  const { refresh: refreshApp } = useApp();
  const cache = getPageCache('m-habits');
  const [items, setItems] = useState(cache?.items || []);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [heat, setHeat] = useState(cache?.heat || null);
  const [range, setRange] = useState('12w');
  const [loading, setLoading] = useState(!cache);
  const [error, setError] = useState('');
  const load = async () => {
    setError('');
    try {
      const [h, hm] = await Promise.all([get('/mission-api/habits/'), get('/mission-api/habits/heatmap/?days=365').catch(() => null)]);
      const next = h.results || h || [];
      setItems(next); setHeat(hm);
      setPageCache('m-habits', { items: next, heat: hm });
    } catch (e) { setError(e.message || 'Failed to load habits'); }
    finally { setLoading(false); }
  };
  useEffect(() => { if (!cache) load(); }, []);

  const save = async () => {
    const payload = { ...form }; if (payload.target_value === '') payload.target_value = null;
    if (editing) await patch(`/mission-api/habits/${editing.id}/`, payload); else await post('/mission-api/habits/', payload);
    setForm(empty); setEditing(null); setShowForm(false); load(); refreshApp();
  };
  const act = async (id, a) => { await post(`/mission-api/habits/${id}/${a}/`); load(); refreshApp(); };
  const remove = async (id) => { if (confirm('Delete habit?')) { await del(`/mission-api/habits/${id}/`); load(); refreshApp(); } };
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const startEdit = (h) => { setEditing(h); setShowForm(true); setForm({ name: h.name, emoji: h.emoji || '', color: h.color || '#4f7cff', description: h.description || '', target_value: h.target_value ?? '', unit: h.unit || '', status: h.status || 'active' }); };

  const days = useMemo(() => buildDays(RANGES.find((r) => r.id === range)?.days || 84), [range]);
  const marks = heat?.marks || {};
  const active = items.filter((h) => h.status === 'active');
  const activeIds = active.map((h) => h.id);
  const overallPct = useMemo(() => {
    const max = Math.max(1, days.length * Math.max(1, activeIds.length));
    const done = days.reduce((s, d) => s + activeIds.filter((id) => (marks[d] || []).includes(id)).length, 0);
    return Math.round((done / max) * 100);
  }, [days, marks, activeIds]);

  return (
    <div className="m-page">
      <header className="m-head">
        <div className="m-head__titles"><span className="m-head__eyebrow">Mission 2026</span><h2 className="m-head__title">Habits</h2></div>
        <div className="m-head__side"><Button size="sm" variant="primary" onClick={() => { setEditing(null); setForm(empty); setShowForm((v) => !v); }}>{showForm ? 'Close' : 'Add habit'}</Button></div>
      </header>
      <StatGrid>
        <Stat label="Active habits" value={active.length} tone="accent" />
        <Stat label="Paused" value={items.length - active.length} />
        <Stat label={`${RANGES.find((r) => r.id === range)?.label} completion`} value={`${overallPct}%`} />
        <Stat label="Best streak" value={Math.max(0, ...items.map((h) => h.streak || 0))} />
      </StatGrid>
      {error && <Banner tone="error" onDismiss={() => setError('')}>{error}</Banner>}
      {loading ? <Skeleton count={4} /> : (
        <>
          {showForm && (
            <Panel title={editing ? `Edit habit: ${editing.name}` : 'New habit'} subtitle="Habit settings">
              <div className="m-form-grid">
                <Field label="Name" htmlFor="h-name"><Input id="h-name" value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
                <Field label="Emoji" htmlFor="h-emoji"><Input id="h-emoji" value={form.emoji || ''} onChange={(e) => set('emoji', e.target.value)} /></Field>
                <Field label="Color" htmlFor="h-color"><Input id="h-color" value={form.color || ''} onChange={(e) => set('color', e.target.value)} placeholder="#4f7cff" /></Field>
                <Field label="Status" htmlFor="h-status"><Select id="h-status" value={form.status || 'active'} onChange={(e) => set('status', e.target.value)}><option value="active">active</option><option value="paused">paused</option></Select></Field>
                <Field label="Target value" htmlFor="h-target"><Input id="h-target" type="number" value={form.target_value ?? ''} onChange={(e) => set('target_value', e.target.value)} /></Field>
                <Field label="Unit" htmlFor="h-unit"><Input id="h-unit" value={form.unit || ''} onChange={(e) => set('unit', e.target.value)} placeholder="min, pages, reps" /></Field>
              </div>
              <Field label="Description" htmlFor="h-description"><Textarea id="h-description" value={form.description || ''} onChange={(e) => set('description', e.target.value)} /></Field>
              <div className="m-actions"><Button variant="primary" onClick={save} disabled={!form.name.trim()}>{editing ? 'Save changes' : 'Add habit'}</Button><Button onClick={() => { setEditing(null); setForm(empty); setShowForm(false); }}>Cancel</Button></div>
            </Panel>
          )}

          <Panel title="Aggregate consistency" subtitle="Daily check-off lives in Today; this view is for patterns" actions={<Tabs items={RANGES} value={range} onChange={setRange} label="Range" />}>
            {heat?.marks ? (
              <div className="ui-stack">
                <DayHeat days={days} marks={marks} habitIds={activeIds} total={Math.max(1, activeIds.length)} />
                <div className="ui-split">
                  <div><div className="ui-section-title"><div><h3>Weekly</h3><span className="ui-muted">Completion by week</span></div></div><WeeklyBars days={days} marks={marks} habitIds={activeIds} total={Math.max(1, activeIds.length)} /></div>
                  <div><div className="ui-section-title"><div><h3>Monthly</h3><span className="ui-muted">Completion by month</span></div></div><MonthlyBars days={days} marks={marks} habitIds={activeIds} total={Math.max(1, activeIds.length)} /></div>
                </div>
              </div>
            ) : <Empty title="No heatmap data" hint="Habit logs will appear here once tracked." />}
          </Panel>

          <Panel title="Per-habit heatmaps" subtitle="Streak, 30-day rate, and consistency over the selected range">
            {items.length ? <div className="ui-stack">{items.map((h) => {
              const hid = [h.id];
              const done = days.filter((d) => (marks[d] || []).includes(h.id)).length;
              const pct = days.length ? Math.round((done / days.length) * 100) : 0;
              return (
                <section key={h.id} className="ui-card" style={{ display: 'grid', gap: 10 }}>
                  <div className="m-row m-row--between">
                    <div className="m-row" style={{ gap: 10 }}>
                      <span className="m-icon" style={{ background: (h.color || '#4f7cff') + '22' }} aria-hidden="true">{h.emoji || '•'}</span>
                      <span className="m-item__text">
                        <strong className="m-item__title">{h.name}</strong>
                        <span className="ui-dim">{h.status} · streak {h.streak ?? 0} · 30d {h.completion_30d != null ? `${Math.round(h.completion_30d)}%` : '-'} · range {pct}%</span>
                      </span>
                    </div>
                    <div className="m-actions">
                      <Pill tone={h.status === 'paused' ? 'warn' : 'ok'}>{h.status}</Pill>
                      <Button size="sm" onClick={() => startEdit(h)}>Edit</Button>
                      {h.status !== 'paused' ? <Button size="sm" onClick={() => act(h.id, 'pause')}>Pause</Button> : <Button size="sm" onClick={() => act(h.id, 'resume')}>Resume</Button>}
                      <Button size="sm" variant="danger" onClick={() => remove(h.id)}>Delete</Button>
                    </div>
                  </div>
                  {h.description && <p className="ui-dim" style={{ margin: 0 }}>{h.description}</p>}
                  <DayHeat days={days} marks={marks} habitIds={hid} total={1} color={h.color} />
                </section>
              );
            })}</div> : <Empty title="No habits yet" hint="Add a habit to see per-habit consistency." />}
          </Panel>
        </>
      )}
    </div>
  );
}
