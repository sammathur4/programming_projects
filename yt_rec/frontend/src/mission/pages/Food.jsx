import { useEffect, useState } from 'react';
import { get, post, del } from '../store';
import { useApp } from '../store';
export default function Food() {
    const { date, setDate } = useApp();
    const [diary, setDiary] = useState(null);
    const [q, setQ] = useState('');
    const [foods, setFoods] = useState([]);
    const [meal, setMeal] = useState('Breakfast');
    const [qty, setQty] = useState(1);
    const load = async () => { const d = await get(`/mission-api/diary/?date=${date}`).catch(() => null); setDiary(d); };
    const search = async () => { const r = await get(`/mission-api/food/?q=${encodeURIComponent(q)}&limit=30`).catch(() => []); setFoods(r.results || r || []); };
    useEffect(() => { load(); }, [date]);
    useEffect(() => { search(); }, [q]);
    const add = async (foodId) => { await post('/mission-api/diary/', { date, meal, food_id: foodId, quantity: qty }); load(); };
    const remove = async (id) => { await del(`/mission-api/diary/${id}/`); load(); };
    const totals = diary?.totals || {};
    const rem = diary?.remaining_kcal;
    return <div className="grid" style={{ gap: 16 }}>
    <div className="card pad between"><div className="row"><input type="date" value={date} onChange={e => setDate(e.target.value)} style={{ width: 170 }}/></div><div className="row" style={{ gap: 18 }}><div><div className="kpi">{rem ?? '-'}</div><div className="kpi-label">kcal remaining</div></div><div><div className="kpi">{Math.round(totals.kcal || 0)}</div><div className="kpi-label">eaten</div></div></div></div>
    <div className="split">
      <div className="card pad"><h3>Diary</h3>
        {['Breakfast', 'Lunch', 'Dinner', 'Snack'].map(m => {
            const entries = (diary?.meals?.[m] || diary?.entries?.filter((e) => e.meal === m) || []);
            return <div key={m} style={{ marginBottom: 14 }}><div className="between"><strong>{m}</strong><span className="muted" style={{ fontSize: 12 }}>{entries.length} items</span></div>
          <div className="list">{entries.map((e) => <div key={e.id} className="list-item between"><div><div>{e.food_name || e.name}</div><div className="muted" style={{ fontSize: 12 }}>{e.quantity} × {e.serving || ''} · {Math.round(e.kcal || 0)} kcal P{Math.round(e.protein || 0)} C{Math.round(e.carbs || 0)} F{Math.round(e.fat || 0)}</div></div><button className="btn sm danger" onClick={() => remove(e.id)}>Remove</button></div>)}</div>
        </div>;
        })}
      </div>
      <div className="card pad"><h3>Add food</h3>
        <div className="two"><div className="field"><label>Meal</label><select value={meal} onChange={e => setMeal(e.target.value)}>{['Breakfast', 'Lunch', 'Dinner', 'Snack'].map(m => <option key={m}>{m}</option>)}</select></div><div className="field"><label>Quantity</label><input type="number" step="0.5" value={qty} onChange={e => setQty(Number(e.target.value))}/></div></div>
        <div className="field"><label>Search dish</label><input value={q} onChange={e => setQ(e.target.value)} placeholder="paneer, rice..."/></div>
        <div className="list" style={{ maxHeight: 420, overflow: 'auto' }}>{foods.map(f => <div key={f.id} className="list-item between"><div><div style={{ fontWeight: 600 }}>{f.name}</div><div className="muted" style={{ fontSize: 12 }}>{f.serving} · {f.kcal} kcal P{f.protein} C{f.carbs} F{f.fat}</div></div><button className="btn sm primary" onClick={() => add(f.id)}>Add</button></div>)}{!foods.length && <div className="muted">No foods</div>}</div>
      </div>
    </div>
  </div>;
}
