import { useEffect, useState } from 'react';
import { get } from '../store';
export default function Timeline() {
    const [days, setDays] = useState(30);
    const [items, setItems] = useState([]);
    useEffect(() => { const to = new Date(); const from = new Date(); from.setDate(to.getDate() - days); get(`/mission-api/journal/?from=${from.toISOString().slice(0, 10)}&to=${to.toISOString().slice(0, 10)}`).then(r => setItems(r.results || r.events || r || [])).catch(() => setItems([])); }, [days]);
    return <div className="grid" style={{ gap: 16 }}>
    <div className="row">{[7, 30, 90, 365].map(d => <button key={d} className={`btn sm ${days === d ? 'primary' : ''}`} onClick={() => setDays(d)}>{d}d</button>)}</div>
    <div className="card pad"><h3>Journal</h3><div className="list">{items.map((e, i) => <div key={i} className="list-item"><div className="between"><div style={{ fontWeight: 600 }}>{e.title || e.type || 'Event'}</div><span className="muted" style={{ fontSize: 12 }}>{e.date || e.at || ''}</span></div><div className="muted" style={{ fontSize: 13 }}>{e.summary || e.text || e.note || ''}</div></div>)}{!items.length && <div className="empty">No events</div>}</div></div>
  </div>;
}
