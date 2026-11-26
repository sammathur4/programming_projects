import { useEffect, useState } from 'react';
import { get } from '../store';
export default function Stats() {
    const [days, setDays] = useState(30);
    const [data, setData] = useState(null);
    useEffect(() => { get(`/mission-api/habit-analytics/?days=${days}`).then(setData).catch(() => setData(null)); }, [days]);
    const s = data?.summary || {};
    const habits = data?.habits || [];
    const insights = data?.insights || [];
    return <div className="grid" style={{ gap: 16 }}>
    <div className="row">{[7, 14, 30, 90].map(d => <button key={d} className={`btn sm ${days === d ? 'primary' : ''}`} onClick={() => setDays(d)}>{d}d</button>)}</div>
    <div className="cards">
      {[['Overall', `${Math.round(s.overall_rate || 0)}%`], ['Last 7d', `${Math.round(s.last7_rate || 0)}%`], ['Last 30d', `${Math.round(s.last30_rate || 0)}%`], ['Best streak', s.best_streak ?? '-']].map(([l, v]) => <div key={String(l)} className="card pad"><div className="kpi">{v}</div><div className="kpi-label">{l}</div></div>)}
    </div>
    <div className="split">
      <div className="card pad"><h3>Habits</h3><div className="table-scroll"><table><thead><tr><th>Habit</th><th>Rate</th><th>Streak</th><th>Change</th></tr></thead><tbody>{habits.map((h) => <tr key={h.id || h.name}><td>{h.emoji || ''} {h.name}</td><td>{Math.round(h.rate || h.completion || 0)}%</td><td>{h.streak ?? '-'}</td><td>{h.change != null ? `${h.change > 0 ? '+' : ''}${Math.round(h.change)}%` : '-'}</td></tr>)}</tbody></table></div>{!habits.length && <div className="empty">No analytics</div>}</div>
      <div className="card pad"><h3>Insights</h3><div className="list">{insights.map((i, idx) => <div key={idx} className="list-item"><div style={{ fontWeight: 600 }}>{i.title || i.type || 'Insight'}</div><div className="muted" style={{ fontSize: 13 }}>{i.body || i.message || JSON.stringify(i)}</div></div>)}{!insights.length && <div className="muted">No insights yet.</div>}</div></div>
    </div>
  </div>;
}
