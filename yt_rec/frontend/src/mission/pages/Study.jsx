import { useEffect, useState } from 'react';
import { get, post, patch, del } from '../store';
import { useApp } from '../store';
export default function Study() {
    const { date, setDate } = useApp();
    const [day, setDay] = useState(null);
    const [resources, setResources] = useState([]);
    const [analytics, setAnalytics] = useState(null);
    const [tab, setTab] = useState('in_progress');
    const [resForm, setResForm] = useState({ name: '', subject: '', track: 'pending', exam: '', videos: 0, videos_done: 0 });
    const load = async () => { const [d, r, a] = await Promise.all([get(`/mission-api/study/${date}/`).catch(() => null), get('/mission-api/resources/').catch(() => []), get('/mission-api/study/analytics/?days=60').catch(() => null)]); setDay(d); setResources(r.results || r || []); setAnalytics(a); };
    useEffect(() => { load(); }, [date]);
    const saveDay = async () => { await patch(`/mission-api/study/${date}/`, day || { date }); load(); };
    const addRes = async () => { if (!resForm.name)
        return; await post('/mission-api/resources/', resForm); setResForm({ name: '', subject: '', track: 'pending', exam: '', videos: 0, videos_done: 0 }); load(); };
    const move = async (id, track) => { await post(`/mission-api/resources/${id}/move/`, { track }); load(); };
    const removeRes = async (id) => { if (confirm('Delete resource?'))
        await del(`/mission-api/resources/${id}/`); load(); };
    const filtered = resources.filter(r => r.track === tab);
    const s = analytics || {};
    return <div className="grid" style={{ gap: 16 }}>
    <div className="cards">{[['Hours', s.hours ?? day?.hours ?? 0], ['AW', s.aw ?? day?.aw ?? 0], ['MCQs', s.mcq ?? day?.mcq ?? 0], ['Resources', resources.length]].map(([l, v]) => <div key={String(l)} className="card pad"><div className="kpi">{v}</div><div className="kpi-label">{l}</div></div>)}</div>
    <div className="split">
      <div className="card pad"><div className="between"><h3>Study day</h3><input type="date" value={date} onChange={e => setDate(e.target.value)} style={{ width: 170 }}/></div>
        <div className="two"><div className="field"><label>Mode</label><input value={day?.mode || ''} onChange={e => setDay({ ...day, mode: e.target.value })}/></div><div className="field"><label>Hours</label><input type="number" step="0.5" value={day?.hours || 0} onChange={e => setDay({ ...day, hours: Number(e.target.value) })}/></div></div>
        <div className="two"><div className="field"><label>AW</label><input type="number" value={day?.aw || 0} onChange={e => setDay({ ...day, aw: Number(e.target.value) })}/></div><div className="field"><label>MCQs</label><input type="number" value={day?.mcq || 0} onChange={e => setDay({ ...day, mcq: Number(e.target.value) })}/></div></div>
        <div className="field"><label>Notes</label><textarea value={day?.notes || ''} onChange={e => setDay({ ...day, notes: e.target.value })}/></div>
        <button className="btn primary" onClick={saveDay}>Save day</button>
      </div>
      <div className="card pad"><h3>Add resource</h3>
        <div className="field"><label>Name</label><input value={resForm.name} onChange={e => setResForm({ ...resForm, name: e.target.value })}/></div>
        <div className="two"><div className="field"><label>Subject</label><input value={resForm.subject || ''} onChange={e => setResForm({ ...resForm, subject: e.target.value })}/></div><div className="field"><label>Track</label><select value={resForm.track} onChange={e => setResForm({ ...resForm, track: e.target.value })}><option value="pending">pending</option><option value="in_progress">in_progress</option><option value="completed">completed</option></select></div></div>
        <button className="btn primary" onClick={addRes}>Add</button>
      </div>
    </div>
    <div className="card pad"><div className="row" style={{ marginBottom: 12 }}>{['pending', 'in_progress', 'completed'].map(t => <button key={t} className={`btn sm ${tab === t ? 'primary' : ''}`} onClick={() => setTab(t)}>{t}</button>)}</div>
      <div className="list">{filtered.map(r => <div key={r.id} className="list-item between"><div><div style={{ fontWeight: 650 }}>{r.name}</div><div className="muted" style={{ fontSize: 12 }}>{r.subject || ''} · {r.videos_done || 0}/{r.videos || 0} videos</div></div><div className="row">{tab !== 'pending' && <button className="btn sm" onClick={() => move(r.id, 'pending')}>Pending</button>}{tab !== 'in_progress' && <button className="btn sm" onClick={() => move(r.id, 'in_progress')}>In progress</button>}{tab !== 'completed' && <button className="btn sm" onClick={() => move(r.id, 'completed')}>Done</button>}<button className="btn sm danger" onClick={() => removeRes(r.id)}>Delete</button></div></div>)}{!filtered.length && <div className="empty">No resources</div>}</div>
    </div>
  </div>;
}
