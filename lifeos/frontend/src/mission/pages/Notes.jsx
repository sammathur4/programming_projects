import { useEffect, useMemo, useState } from 'react';
import { get, post, patch, del } from '../store';
import { Banner, Button, Empty, Field, Input, Panel, Pill, Select, Skeleton, Tabs, Textarea } from '../../ui';
import { getPageCache, setPageCache } from '../../pageCache';
import { getHashParam, setHashParams } from '../../hashParams';
import '../mission.css';

const TAGS = ['all', 'day', 'habit', 'fitness', 'food', 'goal', 'idea'];

export default function Notes() {
  const [tag, _setTag] = useState(() => { const t = getHashParam('tag'); return TAGS.includes(t) ? t : 'all'; });
  const setTag = (t) => { _setTag(t); setHashParams({ tag: t === 'all' ? null : t }); };
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({});
  const [text, setText] = useState('');
  const [ntag, setNtag] = useState('idea');
  const [ref, setRef] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = async (t = tag) => {
    setError('');
    try {
      const q = t === 'all' ? '' : `?tag=${encodeURIComponent(t)}`;
      const r = await get(`/mission-api/notes/${q}`);
      const next = r.notes || r.results || r || [];
      const nextCounts = r.counts || {};
      setItems(next);
      setCounts(nextCounts);
      setPageCache(`m-notes-${t}`, { items: next, counts: nextCounts });
    } catch (e) { setError(e.message || 'Failed to load notes'); }
    finally { setLoading(false); }
  };
  useEffect(() => {
    const c = getPageCache(`m-notes-${tag}`);
    if (c) { setItems(c.items); setCounts(c.counts); setLoading(false); return; }
    setLoading(true);
    load(tag);
  }, [tag]);
  const add = async () => {
    if (!text.trim()) return;
    await post('/mission-api/notes/', { tag: ntag, ref: ref.trim(), text: text.trim(), date: new Date().toISOString().slice(0, 10) });
    setText(''); setRef(''); load();
  };
  const togglePin = async (n) => { await patch(`/mission-api/notes/${n.id}/`, { pinned: !n.pinned }); load(); };
  const startEdit = (n) => { setEditingId(n.id); setEditText(n.text || ''); };
  const saveEdit = async (n) => { if (!editText.trim()) return; await patch(`/mission-api/notes/${n.id}/`, { text: editText.trim() }); setEditingId(null); setEditText(''); load(); };
  const remove = async (n) => { if (confirm('Delete note?')) { await del(`/mission-api/notes/${n.id}/`); load(); } };
  const sorted = useMemo(() => [...items].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)), [items]);

  return (
    <div className="m-page">
      <header className="m-head">
        <div className="m-head__titles"><span className="m-head__eyebrow">Mission 2026</span><h2 className="m-head__title">Notes</h2></div>
        <div className="m-head__side"><Pill tone="accent">{counts.all ?? items.length} notes</Pill></div>
      </header>
      {error && <Banner tone="error" onDismiss={() => setError('')}>{error}</Banner>}

      <Panel title="Capture" subtitle="Quick note, tagged for later">
        <div className="ui-stack">
          <Field label="Note" htmlFor="n-text"><Textarea id="n-text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a note…" /></Field>
          <div className="m-form-grid">
            <Field label="Tag" htmlFor="n-tag"><Select id="n-tag" value={ntag} onChange={(e) => setNtag(e.target.value)}>{TAGS.filter((t) => t !== 'all').map((t) => <option key={t} value={t}>{t}</option>)}</Select></Field>
            <Field label="Reference (optional)" htmlFor="n-ref"><Input id="n-ref" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="habit, goal, link…" /></Field>
          </div>
          <div className="m-actions"><Button variant="primary" onClick={add} disabled={!text.trim()}>Add note</Button></div>
        </div>
      </Panel>

      <Panel title="Notes" subtitle={tag === 'all' ? 'All notes, pinned first' : `Filtered by ${tag}`}>
        <Tabs items={TAGS.map((t) => ({ id: t, label: t, count: counts[t] != null ? counts[t] : undefined }))} value={tag} onChange={setTag} label="Note tags" />
        {loading ? <Skeleton count={3} /> : sorted.length ? (
          <div className="m-list">{sorted.map((n) => (
            <div className="m-item" key={n.id}>
              <div className="m-item__main" style={{ width: '100%' }}>
                <div className="m-row" style={{ gap: 8 }}>
                  {n.pinned && <Pill tone="accent">Pinned</Pill>}
                  <Pill>{n.tag || 'note'}</Pill>
                  {n.ref && <span className="ui-dim">{n.ref}</span>}
                  {n.updated_at && <span className="ui-dim">· edited {String(n.updated_at).slice(0, 10)}</span>}
                </div>
                {editingId === n.id ? (
                  <div className="ui-stack" style={{ gap: 8, marginTop: 6 }}>
                    <Textarea value={editText} onChange={(e) => setEditText(e.target.value)} />
                    <div className="m-actions">
                      <Button size="sm" variant="primary" onClick={() => saveEdit(n)} disabled={!editText.trim()}>Save</Button>
                      <Button size="sm" onClick={() => { setEditingId(null); setEditText(''); }}>Cancel</Button>
                    </div>
                  </div>
                ) : (
                  <div className="m-item__title" style={{ whiteSpace: 'pre-wrap' }}>{n.text}</div>
                )}
                <span className="ui-dim">{n.date || ''}</span>
              </div>
              <div className="m-actions">
                <Button size="sm" onClick={() => startEdit(n)}>Edit</Button>
                <Button size="sm" onClick={() => togglePin(n)}>{n.pinned ? 'Unpin' : 'Pin'}</Button>
                <Button size="sm" variant="danger" onClick={() => remove(n)}>Delete</Button>
              </div>
            </div>
          ))}</div>
        ) : <Empty title="No notes" hint="Capture a thought above - it will show up here." />}
      </Panel>
    </div>
  );
}
