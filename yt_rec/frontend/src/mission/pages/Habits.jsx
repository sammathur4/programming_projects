import { useEffect, useState } from 'react';
import { get, post, patch, del } from '../store';
import { useApp } from '../store';
const empty = { name: '', emoji: '✅', color: '#4f7cff', description: '', target_value: '', unit: '', status: 'active' };
export default function Habits() {
    const { date, refresh: refreshApp } = useApp();
    const [items, setItems] = useState([]);
    const [form, setForm] = useState(empty);
    const [editing, setEditing] = useState(null);
    const [heat, setHeat] = useState(null);
    const load = async () => { const [h, hm] = await Promise.all([get('/mission-api/habits/'), get('/mission-api/habits/heatmap/?days=120').catch(() => null)]); setItems(h.results || h || []); setHeat(hm); };
    useEffect(() => { load(); }, []);
    const save = async () => { const payload = { ...form }; if (payload.target_value === '')
        payload.target_value = null; if (editing)
        await patch(`/mission-api/habits/${editing.id}/`, payload);
    else
        await post('/mission-api/habits/', payload); setForm(empty); setEditing(null); load(); refreshApp(); };
    const act = async (id, a) => { await post(`/mission-api/habits/${id}/${a}/`); load(); refreshApp(); };
    const remove = async (id) => { if (confirm('Delete habit?')) {
        await del(`/mission-api/habits/${id}/`);
        load();
        refreshApp();
    } };
    const toggle = async (h) => { const next = h.today_status === 'done' ? 'pending' : 'done'; await post('/mission-api/habits/toggle/', { habit: h.id, date, status: next }); load(); refreshApp(); };
    return <div className="grid" style={{ gap: 16 }}>
    <div className="card pad"><h3>{editing ? 'Edit habit' : 'Add habit'}</h3>
      <div className="two"><div className="field"><label htmlFor="h-name">Name</label><input id="h-name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}/></div><div className="field"><label htmlFor="h-emoji">Emoji</label><input id="h-emoji" value={form.emoji || ''} onChange={e => setForm({ ...form, emoji: e.target.value })}/></div></div>
      <div className="two"><div className="field"><label htmlFor="h-color">Color</label><input id="h-color" value={form.color || ''} onChange={e => setForm({ ...form, color: e.target.value })}/></div><div className="field"><label htmlFor="h-status">Status</label><select id="h-status" value={form.status || 'active'} onChange={e => setForm({ ...form, status: e.target.value })}><option value="active">active</option><option value="paused">paused</option></select></div></div>
      <div className="two"><div className="field"><label htmlFor="h-target">Target value</label><input id="h-target" value={form.target_value ?? ''} onChange={e => setForm({ ...form, target_value: e.target.value })}/></div><div className="field"><label htmlFor="h-unit">Unit</label><input id="h-unit" value={form.unit || ''} onChange={e => setForm({ ...form, unit: e.target.value })}/></div></div>
      <div className="field"><label htmlFor="h-description">Description</label><textarea id="h-description" value={form.description || ''} onChange={e => setForm({ ...form, description: e.target.value })}/></div>
      <div className="row"><button className="btn primary" onClick={save}>{editing ? 'Update' : 'Add'}</button>{editing && <button className="btn" onClick={() => { setEditing(null); setForm(empty); }}>Cancel</button>}</div>
    </div>
    <div className="card pad"><h3>Habits</h3>
      <div className="table-scroll"><table><thead><tr><th>Habit</th><th>Status</th><th>Streak</th><th>30d</th><th></th></tr></thead><tbody>
        {items.map(h => <tr key={h.id}><td><div className="row"><span>{h.emoji || '•'}</span><div><div style={{ fontWeight: 650 }}>{h.name}</div><div className="muted" style={{ fontSize: 12 }}>{h.description || ''}</div></div></div></td><td><span className="tag">{h.status}</span></td><td>{h.streak ?? '-'}</td><td>{h.completion_30d != null ? `${Math.round(h.completion_30d)}%` : '-'}</td><td><div className="row" style={{ flexWrap: 'wrap' }}>
          <button className="btn sm" onClick={() => toggle(h)}>Toggle today</button>
          <button className="btn sm" onClick={() => { setEditing(h); setForm({ name: h.name, emoji: h.emoji || '', color: h.color || '#4f7cff', description: h.description || '', target_value: h.target_value ?? '', unit: h.unit || '', status: h.status || 'active' }); }}>Edit</button>
          {h.status !== 'paused' ? <button className="btn sm" onClick={() => act(h.id, 'pause')}>Pause</button> : <button className="btn sm" onClick={() => act(h.id, 'resume')}>Resume</button>}
          <button className="btn sm" onClick={() => act(h.id, 'restart')}>Restart</button>
          <button className="btn sm danger" onClick={() => remove(h.id)}>Delete</button>
        </div></td></tr>)}
      </tbody></table></div>
      {!items.length && <div className="empty">No habits</div>}
    </div>
    <div className="card pad"><h3>Heatmap (120 days)</h3><div className="muted" style={{ fontSize: 13 }}>{heat ? `Habits: ${(heat.habits || []).length}, days: ${Object.keys(heat.marks || {}).length}` : 'No heatmap data'}</div></div>
  </div>;
}
