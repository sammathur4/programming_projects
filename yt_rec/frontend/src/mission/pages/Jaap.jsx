import { useEffect, useState } from 'react';
import { get, post } from '../store';
export default function Jaap() {
    const [data, setData] = useState(null);
    const [stats, setStats] = useState(null);
    const load = async () => { const [d, s] = await Promise.all([get('/mission-api/jaap/').catch(() => null), get('/mission-api/jaap/stats/?days=30').catch(() => null)]); setData(d); setStats(s); };
    useEffect(() => { load(); }, []);
    const tap = async (m, delta = 1) => { await post('/mission-api/jaap/tap/', { mantra: m.id, delta }); load(); };
    const mantras = data?.mantras || data?.library || [];
    return <div className="grid" style={{ gap: 16 }}>
    <div className="cards">{(stats?.per_mantra || mantras || []).slice(0, 4).map((m, i) => <div key={i} className="card pad"><div className="kpi">{m.today ?? m.count ?? 0}</div><div className="kpi-label">{m.name || m.mantra_name}</div></div>)}</div>
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 16 }}>
      {mantras.map((m) => {
            const count = m.today ?? m.count ?? 0;
            const beads = m.beads || m.mala_size || 108;
            const malas = Math.floor(count / beads);
            return <div key={m.id} className="card pad">
        <div className="between"><div><div style={{ fontWeight: 750, fontSize: 18 }}>{m.emoji || '📿'} {m.name}</div><div className="muted" style={{ fontSize: 13 }}>{m.devanagari || ''}</div></div><span className="tag">{beads} beads</span></div>
        <div style={{ fontSize: 42, fontWeight: 800, margin: '18px 0 6px' }}>{count}</div>
        <div className="muted">{malas} malas · goal {m.daily_goal || m.goal || '-'}</div>
        <div className="row" style={{ marginTop: 14 }}><button className="btn primary" onClick={() => tap(m, 1)}>Tap +1</button><button className="btn" onClick={() => tap(m, -1)}>-1</button><button className="btn" onClick={() => tap(m, beads)}>+1 mala</button></div>
      </div>;
        })}
      {!mantras.length && <div className="empty">No mantras found. Seed with `python manage.py seed_jaap`.</div>}
    </div>
  </div>;
}
