import { useEffect, useState } from 'react';
import { get, post, patch } from '../store';
import { useApp } from '../store';
const TABS = ['Today', 'Routines', 'Progress', 'Weight', 'Measures', 'Drinks', 'Library'];
export default function Fitness() {
    const { date, setDate } = useApp();
    const [tab, setTab] = useState('Today');
    const [day, setDay] = useState(null);
    const [workout, setWorkout] = useState(null);
    const [routines, setRoutines] = useState([]);
    const [fatigue, setFatigue] = useState(null);
    const [weights, setWeights] = useState([]);
    const [insights, setInsights] = useState(null);
    const [measures, setMeasures] = useState(null);
    const [drinks, setDrinks] = useState([]);
    const [exLib, setExLib] = useState([]);
    const [q, setQ] = useState('');
    const load = async () => {
        const [d, w, r, f, wl, wi, m, dr, el] = await Promise.all([
            get(`/mission-api/fitness/${date}/`).catch(() => null),
            get(`/mission-api/workout/${date}/`).catch(() => null),
            get('/mission-api/workout-modules/').catch(() => []),
            get('/mission-api/muscle-fatigue/?days=14').catch(() => null),
            get('/mission-api/fitness/weight/').catch(() => []),
            get('/mission-api/weight-insights/').catch(() => null),
            get('/mission-api/body-measurements/').catch(() => null),
            get(`/mission-api/drinks/?date=${date}`).catch(() => []),
            get('/mission-api/exercises/?q=').catch(() => []),
        ]);
        setDay(d);
        setWorkout(w);
        setRoutines(r.results || r || []);
        setFatigue(f);
        setWeights(wl.results || wl || []);
        setInsights(wi);
        setMeasures(m);
        setDrinks(dr.results || dr || []);
        setExLib(el.results || el || []);
    };
    useEffect(() => { load(); }, [date]);
    const saveDay = async () => { await patch(`/mission-api/fitness/${date}/`, day || { date }); load(); };
    const startRoutine = async (id) => { await post(`/mission-api/workout/${date}/start/`, { module_id: id }); load(); };
    const addExercise = async (name) => { await post(`/mission-api/workout/${date}/exercise/`, { name }); load(); };
    const addSet = async (exId) => { await post(`/mission-api/workout-exercise/${exId}/sets/`, { weight: 0, reps: 0, completed: true, set_type: 'working' }); load(); };
    const toggleSet = async (s) => { await patch(`/mission-api/workout-set/${s.id}/`, { completed: !s.completed }); load(); };
    const addWeight = async () => { const w = prompt('Weight (kg)?'); if (!w)
        return; await post('/mission-api/fitness/weight/', { date, weight: Number(w) }); load(); };
    const addDrink = async (type) => { await post('/mission-api/drinks/', { date, type }); load(); };
    const addMeasure = async () => { const bw = prompt('Bodyweight kg (optional)'); await post('/mission-api/body-measurements/', { date, bodyweight_kg: bw ? Number(bw) : null }); load(); };
    return <div className="grid" style={{ gap: 16 }}>
    <div className="card pad between"><div className="row"><input type="date" value={date} onChange={e => setDate(e.target.value)} style={{ width: 170 }}/></div><div className="row">{TABS.map(t => <button key={t} className={`btn sm ${tab === t ? 'primary' : ''}`} onClick={() => setTab(t)}>{t}</button>)}</div></div>

    {tab === 'Today' && <div className="split">
      <div className="card pad"><h3>Workout</h3>
        <div className="muted" style={{ marginBottom: 12 }}>Status: {workout?.status || day?.status || '-'} · Mode: {day?.mode || '-'}</div>
        <div className="row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>{routines.slice(0, 6).map(r => <button key={r.id} className="btn sm" onClick={() => startRoutine(r.id)}>Start {r.name}</button>)}</div>
        <div className="list">{(workout?.exercises || []).map((ex) => <div key={ex.id} className="list-item"><div className="between"><div style={{ fontWeight: 650 }}>{ex.name || ex.exercise_name}</div><button className="btn sm" onClick={() => addSet(ex.id)}>+ set</button></div>
          <div style={{ marginTop: 8 }}>{(ex.sets || []).map((s) => <button key={s.id} className={`btn sm ${s.completed ? 'primary' : ''}`} style={{ marginRight: 6, marginBottom: 6 }} onClick={() => toggleSet(s)}>{s.weight || 0}kg×{s.reps || 0}</button>)}</div>
        </div>)}{!(workout?.exercises || []).length && <div className="empty">No workout for this day. Start a routine or add exercise.</div>}</div>
        <div className="row" style={{ marginTop: 12 }}><input id="newEx" placeholder="Add exercise name"/><button className="btn primary" onClick={() => { const el = document.getElementById('newEx'); if (el.value) {
            addExercise(el.value);
            el.value = '';
        } }}>Add</button></div>
      </div>
      <div className="card pad"><h3>Day log</h3>
        <div className="two"><div className="field"><label>Mode</label><input value={day?.mode || ''} onChange={e => setDay({ ...day, mode: e.target.value })}/></div><div className="field"><label>Status</label><input value={day?.status || ''} onChange={e => setDay({ ...day, status: e.target.value })}/></div></div>
        <div className="two"><div className="field"><label>Weight</label><input type="number" step="0.1" value={day?.weight ?? ''} onChange={e => setDay({ ...day, weight: e.target.value === '' ? null : Number(e.target.value) })}/></div><div className="field"><label>Calories</label><input type="number" value={day?.calories ?? ''} onChange={e => setDay({ ...day, calories: e.target.value === '' ? null : Number(e.target.value) })}/></div></div>
        <div className="two"><div className="field"><label>Water</label><input type="number" step="0.1" value={day?.water ?? ''} onChange={e => setDay({ ...day, water: e.target.value === '' ? null : Number(e.target.value) })}/></div><div className="field"><label>Steps</label><input type="number" value={day?.steps ?? ''} onChange={e => setDay({ ...day, steps: e.target.value === '' ? null : Number(e.target.value) })}/></div></div>
        <div className="field"><label>Notes</label><textarea value={day?.notes || ''} onChange={e => setDay({ ...day, notes: e.target.value })}/></div>
        <button className="btn primary" onClick={saveDay}>Save day</button>
      </div>
    </div>}

    {tab === 'Routines' && <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 16 }}>{routines.map(r => <div key={r.id} className="card pad"><div className="between"><div style={{ fontWeight: 750 }}>{r.name}</div><span className="tag">{(r.days || []).join(', ')}</span></div><div className="muted" style={{ fontSize: 13, margin: '8px 0' }}>{(r.muscles || []).join(', ')}</div><div style={{ fontSize: 13 }}>{(r.exercises || []).slice(0, 6).map((e) => e.name || e.exercise_name || e).join(' · ')}</div><div style={{ marginTop: 12 }}><button className="btn sm primary" onClick={() => startRoutine(r.id)}>Start on {date}</button></div></div>)}{!routines.length && <div className="empty">No routines. Seed with `manage.py seed_training` or create via API.</div>}</div>}

    {tab === 'Progress' && <div className="split"><div className="card pad"><h3>Muscle fatigue (14d)</h3><div className="list">{Object.entries(fatigue?.muscles || fatigue || {}).slice(0, 14).map(([k, v]) => <div key={k} className="list-item between"><span>{k}</span><span className="muted">{typeof v === 'object' ? `${v.sets || 0} sets · ${v.volume || 0} vol` : String(v)}</span></div>)}</div></div><div className="card pad"><h3>Recent weights</h3><div className="list">{weights.slice(0, 12).map((w) => <div key={w.id || w.date} className="list-item between"><span>{w.date}</span><strong>{w.weight} kg</strong></div>)}</div></div></div>}

    {tab === 'Weight' && <div className="card pad"><div className="between"><h3>Weight log</h3><button className="btn primary sm" onClick={addWeight}>Add weight</button></div>
      {insights && <div className="cards" style={{ margin: '12px 0' }}>{[['BMI', insights.bmi ?? '-'], ['Category', insights.category || '-'], ['Goal delta', insights.goal_delta ?? '-'], ['30d trend', insights.trend_30d ?? '-']].map(([l, v]) => <div key={String(l)} className="card pad"><div className="kpi" style={{ fontSize: 22 }}>{String(v)}</div><div className="kpi-label">{String(l)}</div></div>)}</div>}
      <table><thead><tr><th>Date</th><th>Weight</th><th>Notes</th></tr></thead><tbody>{weights.map(w => <tr key={w.id}><td>{w.date}</td><td>{w.weight} kg</td><td>{w.notes || ''}</td></tr>)}</tbody></table>
    </div>}

    {tab === 'Measures' && <div className="card pad"><div className="between"><h3>Body measurements</h3><button className="btn primary sm" onClick={addMeasure}>Add</button></div><pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, background: '#f8fafc', padding: 12, borderRadius: 12, overflow: 'auto' }}>{JSON.stringify(measures, null, 2)}</pre></div>}

    {tab === 'Drinks' && <div className="card pad"><div className="between"><h3>Drinks</h3><div className="row">{['water', 'tea', 'coffee', 'milk', 'protein'].map(t => <button key={t} className="btn sm" onClick={() => addDrink(t)}>{t}</button>)}</div></div><div className="list">{drinks.map((d) => <div key={d.id} className="list-item between"><div>{d.type} · {d.ml} ml</div><span className="muted">{d.time || d.date}</span></div>)}{!drinks.length && <div className="empty">No drinks logged.</div>}</div></div>}

    {tab === 'Library' && <div className="card pad"><h3>Exercise library</h3><div className="field"><input value={q} onChange={async (e) => { setQ(e.target.value); const r = await get(`/mission-api/exercises/?q=${encodeURIComponent(e.target.value)}`); setExLib(r.results || r || []); }} placeholder="Search exercises"/></div><div className="list">{exLib.slice(0, 80).map((e) => <div key={e.id} className="list-item between"><div><div style={{ fontWeight: 600 }}>{e.name}</div><div className="muted" style={{ fontSize: 12 }}>{e.muscle || ''} · {e.equipment || ''}</div></div><button className="btn sm" onClick={() => addExercise(e.name)}>Add to day</button></div>)}</div></div>}
  </div>;
}
