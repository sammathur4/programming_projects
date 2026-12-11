import { useEffect, useState } from 'react';
import { get, post, patch, del } from '../store';
import { Banner, Button, Card, Empty, Field, Input, Panel, Pill, ProgressBar, Skeleton, Stat, StatGrid, Textarea } from '../../ui';
import { getPageCache, setPageCache } from '../../pageCache';
import '../mission.css';

const blank = { objective: '', area: '', target: '', status: 'active', start_date: '', target_date: '', progress_pct: 0, notes: '', linked_habits: [], icon: '', cover_url: '' };

function Spark({ cps = [] }) {
  const pts = [...cps].sort((a, b) => String(a.date).localeCompare(String(b.date))).map((c) => Number(c.progress_pct || 0));
  if (pts.length < 2) return <div className="ui-dim" style={{ fontSize: 12 }}>Add checkpoints to see trend</div>;
  const w = 220, h = 48, p = 4, min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
  const x = (i) => p + (i / (pts.length - 1)) * (w - p * 2);
  const y = (v) => h - p - ((v - min) / span) * (h - p * 2);
  const d = pts.map((v, i) => `${i ? 'L' : 'M'} ${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  return <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 48, display: 'block' }} role="img" aria-label="Progress trend"><path d={d} fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />{pts.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="2.5" fill="var(--accent)" />)}</svg>;
}

export default function Goals() {
  const cache = getPageCache('m-goals');
  const [items, setItems] = useState(cache?.items || []);
  const [habits, setHabits] = useState([]);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [loading, setLoading] = useState(!cache);
  const [error, setError] = useState('');
  const slug = (name) => (name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/__+/g, '_');
  const load = async () => {
    setError('');
    try {
      const [r, h] = await Promise.all([get('/mission-api/objectives/'), get('/mission-api/habits/').catch(() => [])]);
      const next = r.results || r || [];
      setItems(next);
      setHabits(Array.isArray(h) ? h : (h.results || h || []));
      setPageCache('m-goals', { items: next });
    }
    catch (e) { setError(e.message || 'Failed to load goals'); }
    finally { setLoading(false); }
  };
  useEffect(() => { if (!cache) load(); }, []);
  const save = async () => {
    const payload = { ...form, objective: form.objective || form.area || 'Untitled goal' };
    if (editing) await patch(`/mission-api/objectives/${editing.id}/`, payload);
    else await post('/mission-api/objectives/', payload);
    setForm(blank); setEditing(null); setShowCreate(false); load();
  };
  const act = async (id, a) => { await post(`/mission-api/objectives/${id}/${a}/`); load(); };
  const remove = async (id) => { if (confirm('Delete goal?')) { await del(`/mission-api/objectives/${id}/`); load(); } };
  const cp = async (id) => {
    const p = prompt('Progress %?');
    if (p == null) return;
    await post(`/mission-api/objectives/${id}/checkpoint/`, { progress_pct: Number(p), note: '', date: new Date().toISOString().slice(0, 10) });
    load();
  };
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const startEdit = (g) => {
    setEditing(g);
    setForm({
      objective: g.objective, area: g.area || '', target: g.target || '', status: g.status || 'active',
      start_date: g.start_date || '', target_date: g.target_date || '', progress_pct: g.progress_pct || 0, notes: g.notes || '',
      linked_habits: g.linked_habits || [], icon: g.icon || '', cover_url: g.cover_url || '',
    });
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  };
  const avg = items.length ? Math.round(items.reduce((sum, g) => sum + Number(g.progress_pct || 0), 0) / items.length) : 0;

  return (
    <div className="m-page">
      <header className="m-head">
        <div className="m-head__titles"><span className="m-head__eyebrow">Mission 2026</span><h2 className="m-head__title">Goals</h2></div>
        <div className="m-head__side">
          <Pill tone="accent">{items.filter((g) => g.status === 'active').length} active</Pill>
          <Button size="sm" variant="primary" onClick={() => { setEditing(null); setForm(blank); setShowCreate((v) => !v); }}>{showCreate ? 'Close' : 'New goal'}</Button>
        </div>
      </header>
      <StatGrid>
        <Stat label="Goals" value={items.length} />
        <Stat label="Active" value={items.filter((g) => g.status === 'active').length} tone="accent" />
        <Stat label="Avg progress" value={`${avg}%`} />
      </StatGrid>
      {error && <Banner tone="error" onDismiss={() => setError('')}>{error}</Banner>}
      {loading ? <Skeleton count={4} /> : (
        <>
          {(editing || showCreate) && (
            <Panel title={editing ? 'Edit goal' : 'New goal'}>
              <div className="m-form-grid">
                <Field label="Objective" htmlFor="g-objective"><Input id="g-objective" value={form.objective} onChange={(e) => set('objective', e.target.value)} /></Field>
                <Field label="Area" htmlFor="g-area"><Input id="g-area" value={form.area} onChange={(e) => set('area', e.target.value)} /></Field>
                <Field label="Target" htmlFor="g-target"><Input id="g-target" value={form.target} onChange={(e) => set('target', e.target.value)} /></Field>
                <Field label="Progress %" htmlFor="g-progress"><Input id="g-progress" type="number" value={form.progress_pct} onChange={(e) => set('progress_pct', Number(e.target.value))} /></Field>
                <Field label="Start" htmlFor="g-start"><Input id="g-start" type="date" value={form.start_date || ''} onChange={(e) => set('start_date', e.target.value)} /></Field>
                <Field label="Target date" htmlFor="g-target-date"><Input id="g-target-date" type="date" value={form.target_date || ''} onChange={(e) => set('target_date', e.target.value)} /></Field>
              </div>
              <div className="m-stack-sm">
                <span className="ui-dim">Icon</span>
                <div className="m-actions" style={{ flexWrap: 'wrap' }}>
                  <Input value={form.icon || ''} onChange={(e) => set('icon', e.target.value)} placeholder="◇" style={{ width: 64 }} />
                  {["◇","🎯","🏆","📈","💪","📚","🧘","💰","❤️","🚀"].map((e) => (
                    <Button key={e} type="button" size="sm" variant={form.icon === e ? "primary" : "ghost"} onClick={() => set('icon', e)}>{e}</Button>
                  ))}
                </div>
              </div>
              <Field label="Cover image URL" htmlFor="g-cover"><Input id="g-cover" value={form.cover_url || ''} onChange={(e) => set('cover_url', e.target.value)} placeholder="https://... (optional)" /></Field>
              {form.cover_url && <img src={form.cover_url} alt="cover preview" style={{ width: '100%', height: 70, objectFit: 'cover', borderRadius: 8 }} onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
              <Field label="Notes" htmlFor="g-notes"><Textarea id="g-notes" value={form.notes || ''} onChange={(e) => set('notes', e.target.value)} /></Field>
              {habits.length > 0 && (
                <div className="m-stack-sm">
                  <span className="ui-dim">Linked habits (drive progress)</span>
                  <div className="m-actions" style={{ flexWrap: 'wrap' }}>
                    {habits.map((h) => {
                      const key = slug(h.name);
                      const checked = (form.linked_habits || []).includes(key);
                      return (
                        <label key={h.id} className="m-status-chip is-pending" style={{ cursor: 'pointer', outline: checked ? '2px solid var(--accent)' : 'none' }}>
                          <input type="checkbox" checked={checked} style={{ display: 'none' }} onChange={() => {
                            const cur = form.linked_habits || [];
                            const next = checked ? cur.filter((k) => k !== key) : [...cur, key];
                            set('linked_habits', next);
                          }} />
                          {h.emoji} {h.name}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="m-actions">
                <Button variant="primary" onClick={save}>{editing ? 'Update' : 'Create goal'}</Button>
                <Button onClick={() => { setEditing(null); setShowCreate(false); setForm(blank); }}>Cancel</Button>
              </div>
            </Panel>
          )}
          <div className="ui-grid">{items.map((g) => (
            <Card key={g.id} className="m-goal" role="button" tabIndex={0} style={{ cursor: 'pointer' }}
              onClick={() => { window.location.hash = `/m-goal/${g.id}`; }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); window.location.hash = `/m-goal/${g.id}`; } }}>
              <div className="m-row m-row--between">
                <div className="m-item__text"><strong className="m-item__title">{g.objective}</strong><span className="ui-dim">{g.area} · {g.status} · {g.progress_pct || 0}%</span></div>
                <Pill tone={g.status === 'done' ? 'ok' : g.status === 'paused' ? 'warn' : 'accent'}>{g.days_left != null ? `${g.days_left}d left` : 'no target'}</Pill>
              </div>
              <ProgressBar value={Math.min(100, Number(g.progress_pct || 0))} label={`${g.objective} progress`} />
              <Spark cps={g.checkpoints || []} />
              <p className="ui-muted">{g.target}</p>
              <div className="m-actions" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                <Button size="sm" onClick={() => cp(g.id)}>Checkpoint</Button>
                <Button size="sm" onClick={() => startEdit(g)}>Edit</Button>
                {g.status !== 'paused' ? <Button size="sm" onClick={() => act(g.id, 'pause')}>Pause</Button> : <Button size="sm" onClick={() => act(g.id, 'resume')}>Resume</Button>}
                {g.status !== 'done' && <Button size="sm" onClick={() => act(g.id, 'complete')}>Complete</Button>}
                <Button size="sm" onClick={() => act(g.id, 'restart')}>Restart</Button>
                <Button size="sm" variant="danger" onClick={() => remove(g.id)}>Delete</Button>
              </div>
            </Card>
          ))}{!items.length && <Empty title="No goals yet" hint="Goals will appear here once they exist." />}</div>
        </>
      )}
    </div>
  );
}
