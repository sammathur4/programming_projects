import { useEffect, useState } from 'react';
import { get, post, patch, del } from '../store';
const TAGS = ['all', 'day', 'habit', 'fitness', 'food', 'goal', 'idea'];
export default function Notes() {
    const [tag, setTag] = useState('all');
    const [items, setItems] = useState([]);
    const [counts, setCounts] = useState({});
    const [text, setText] = useState('');
    const [ntag, setNtag] = useState('idea');
    const [ref, setRef] = useState('');
    const load = async () => { const q = tag === 'all' ? '' : `?tag=${tag}`; const r = await get(`/mission-api/notes/${q}`); setItems(r.notes || r.results || r || []); setCounts(r.counts || {}); };
    useEffect(() => { load(); }, [tag]);
    const add = async () => { if (!text.trim())
        return; await post('/mission-api/notes/', { tag: ntag, ref, text, date: new Date().toISOString().slice(0, 10) }); setText(''); setRef(''); load(); };
    const togglePin = async (n) => { await patch(`/mission-api/notes/${n.id}/`, { pinned: !n.pinned }); load(); };
    const remove = async (n) => { if (confirm('Delete note?')) {
        await del(`/mission-api/notes/${n.id}/`);
        load();
    } };
    return <div className="grid" style={{ gap: 16 }}>
    <div className="card pad"><h3>New note</h3>
      <div className="two"><div className="field"><label>Tag</label><select value={ntag} onChange={e => setNtag(e.target.value)}>{TAGS.filter(t => t !== 'all').map(t => <option key={t} value={t}>{t}</option>)}</select></div><div className="field"><label>Ref</label><input value={ref} onChange={e => setRef(e.target.value)}/></div></div>
      <div className="field"><label>Text</label><textarea value={text} onChange={e => setText(e.target.value)}/></div>
      <button className="btn primary" onClick={add}>Add note</button>
    </div>
    <div className="card pad">
      <div className="row" style={{ flexWrap: 'wrap', marginBottom: 12 }}>{TAGS.map(t => <button key={t} className={`btn sm ${tag === t ? 'primary' : ''}`} onClick={() => setTag(t)}>{t} {counts[t] != null ? `(${counts[t]})` : ''}</button>)}</div>
      <div className="list">{items.map(n => <div key={n.id} className="list-item between"><div><div style={{ fontWeight: 600 }}>{n.pinned ? '📌 ' : ''}{n.text}</div><div className="muted" style={{ fontSize: 12 }}>{n.tag}{n.ref ? ` · ${n.ref}` : ''} · {n.date || ''}</div></div><div className="row"><button className="btn sm" onClick={() => togglePin(n)}>{n.pinned ? 'Unpin' : 'Pin'}</button><button className="btn sm danger" onClick={() => remove(n)}>Delete</button></div></div>)}{!items.length && <div className="empty">No notes</div>}</div>
    </div>
  </div>;
}
