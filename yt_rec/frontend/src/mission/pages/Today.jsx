import { useEffect, useState } from 'react';
import { useApp, post } from '../store';
const CYCLE = { pending: 'done', done: 'skipped', skipped: 'pending', in_progress: 'done' };
export default function Today() {
    const { date, setDate, overview, refresh, action } = useApp();
    const [note, setNote] = useState('');
    useEffect(() => { setNote(overview?.day_note || ''); }, [overview?.day_note, date]);
    const habits = overview?.habits || [];
    const score = overview?.daily_score;
    const toggle = async (h) => {
        const next = CYCLE[h.status_today || (h.done_today ? 'done' : 'pending')] || 'done';
        await action(() => post('/mission-api/habits/toggle/', { habit: h.id, date, status: next }, { offline: true, label: `Habit ${h.name} -> ${next}`, dedupe: `habit-${h.id}-${date}` }));
        refresh();
    };
    const setStatus = async (h, status) => {
        await action(() => post('/mission-api/habits/toggle/', { habit: h.id, date, status }, { offline: true, label: `Habit ${h.name} -> ${status}`, dedupe: `habit-${h.id}-${date}` }));
        refresh();
    };
    const saveNote = async () => { await post('/mission-api/day-note/', { date, note }); refresh(); };
    const shift = (n) => { const d = new Date(date + 'T00:00:00'); d.setDate(d.getDate() + n); setDate(d.toISOString().slice(0, 10)); };
    return <div className="grid" style={{ gap: 16 }}>
    <div className="card pad between">
      <div className="row"><button className="btn sm" aria-label="Previous day" onClick={() => shift(-1)}>←</button><input type="date" aria-label="Date" value={date} onChange={e => setDate(e.target.value)} style={{ width: 170 }}/><button className="btn sm" aria-label="Next day" onClick={() => shift(1)}>→</button></div>
      <div className="row" style={{ gap: 20 }}>
        <div><div className="kpi">{score != null ? `${Math.round(score)}%` : '—'}</div><div className="kpi-label">Daily score</div></div>
        <div><div className="kpi">{overview?.done_today ?? 0}/{overview?.habit_total ?? habits.length}</div><div className="kpi-label">Done</div></div>
      </div>
    </div>
    <div className="split">
      <div className="card pad">
        <div className="between"><h3>Habits</h3><span className="muted">{habits.length} items</span></div>
        <div className="list">{habits.map((h) => {
            const st = h.status_today || (h.done_today ? 'done' : 'pending');
            return <div key={h.id} className="list-item between">
          <div className="row"><div style={{ width: 34, height: 34, borderRadius: 10, background: (h.color || '#eef2ff') + '22', display: 'grid', placeItems: 'center' }}>{h.emoji || '•'}</div><div><div style={{ fontWeight: 650 }}>{h.name}</div><div className="muted" style={{ fontSize: 12 }}>streak {h.streak ?? '-'} · {st}</div></div></div>
          <div className="row"><select value={st} onChange={e => setStatus(h, e.target.value)} style={{ width: 130 }}><option value="pending">pending</option><option value="in_progress">in progress</option><option value="done">done</option><option value="skipped">skipped</option></select><button className={`btn sm ${st === 'done' ? 'primary' : ''}`} onClick={() => toggle(h)}>{st === 'done' ? 'Done' : st === 'skipped' ? 'Skipped' : st === 'in_progress' ? 'In progress' : 'Mark'}</button></div>
        </div>;
        })}{!habits.length && <div className="empty">No habits for this day.</div>}</div>
      </div>
      <div className="grid" style={{ gap: 16 }}>
        <div className="card pad"><h3>Note for today</h3><textarea value={note} onChange={e => setNote(e.target.value)} placeholder="How did today go?"/><div style={{ marginTop: 10 }}><button className="btn primary sm" onClick={saveNote}>Save note</button></div></div>
        <div className="card pad"><h3>Study</h3>{overview?.study ? <div className="muted" style={{ fontSize: 14 }}>Hours: {overview.study.study_hours ?? 0} · AW: {overview.study.aw_count ?? 0} · MCQs: {overview.study.mcq_count ?? 0}<div style={{ marginTop: 6 }}>Mode: {overview.study.mode || '-'}</div></div> : <div className="muted">No study log.</div>}</div>
        <div className="card pad"><h3>Fitness</h3>{overview?.fitness ? <div className="muted" style={{ fontSize: 14 }}>Weight: {overview.fitness.weight_kg ?? '-'} · Calories: {overview.fitness.calories_in ?? '-'} · Water: {overview.fitness.water_litres ?? '-'}<div style={{ marginTop: 6 }}>Mode: {overview.fitness.mode || '-'}</div></div> : <div className="muted">No fitness log.</div>}</div>
      </div>
    </div>
  </div>;
}
