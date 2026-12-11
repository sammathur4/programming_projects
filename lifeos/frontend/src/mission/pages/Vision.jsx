import { useEffect, useState } from 'react';
import { Banner, Button, Empty, Field, Input, Panel, Pill, Select, Textarea } from '../../ui';
import '../mission.css';

const KEY = 'm-vision-board-v1';
const TYPES = ['goal', 'quote', 'image', 'affirmation'];
const COLORS = ['#8B9CFF', '#F39A72', '#5CE08F', '#FFD166', '#F472B6', '#60A5FA'];
const uid = () => Math.random().toString(36).slice(2, 10);
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const save = (items) => localStorage.setItem(KEY, JSON.stringify(items));

const blank = { type: 'goal', title: '', text: '', image: '', color: COLORS[0] };

function CardItem({ item, onEdit, onDelete }) {
  return (
    <div className="ui-card" style={{ padding: 0, overflow: 'hidden', borderColor: item.color + '55' }}>
      {item.image && <img src={item.image} alt="" style={{ width: '100%', height: 160, objectFit: 'cover', display: 'block' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
      <div style={{ padding: 14, display: 'grid', gap: 8 }}>
        <div className="ui-row--between" style={{ gap: 8 }}>
          <Pill tone="accent" style={{ borderColor: item.color + '66', color: item.color }}>{item.type}</Pill>
          <div className="m-actions" style={{ gap: 4 }}>
            <Button size="sm" onClick={() => onEdit(item)}>Edit</Button>
            <Button size="sm" variant="danger" onClick={() => onDelete(item.id)}>Delete</Button>
          </div>
        </div>
        {item.title && <strong style={{ fontSize: 15, lineHeight: 1.3 }}>{item.title}</strong>}
        {item.text && <p className="ui-muted" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{item.text}</p>}
      </div>
    </div>
  );
}

export default function Vision() {
  const [items, setItems] = useState(load);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState(null);
  const [filter, setFilter] = useState('all');
  const [msg, setMsg] = useState('');
  useEffect(() => { save(items); }, [items]);

  const reset = () => { setForm(blank); setEditing(null); };
  const submit = () => {
    if (!form.title.trim() && !form.text.trim() && !form.image.trim()) return;
    if (editing) setItems((xs) => xs.map((x) => x.id === editing ? { ...x, ...form } : x));
    else setItems((xs) => [{ ...form, id: uid(), createdAt: Date.now() }, ...xs]);
    setMsg(editing ? 'Updated.' : 'Added to vision board.'); reset();
  };
  const edit = (item) => { setEditing(item.id); setForm({ type: item.type, title: item.title || '', text: item.text || '', image: item.image || '', color: item.color || COLORS[0] }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const delItem = (id) => { if (confirm('Delete this vision item?')) setItems((xs) => xs.filter((x) => x.id !== id)); };
  const shown = filter === 'all' ? items : items.filter((i) => i.type === filter);

  return (
    <div className="m-page">
      <header className="m-head">
        <div className="m-head__titles"><span className="m-head__eyebrow">Mission 2026</span><h2 className="m-head__title">Vision Board</h2></div>
        <div className="m-head__side"><Pill tone="accent">{items.length} items</Pill></div>
      </header>
      {msg && <Banner tone="ok" onDismiss={() => setMsg('')}>{msg}</Banner>}

      <Panel title={editing ? 'Edit vision item' : 'Add to vision board'} subtitle="Goals, quotes, images, affirmations — kept locally in your browser">
        <div className="m-form-grid">
          <Field label="Type" htmlFor="v-type"><Select id="v-type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</Select></Field>
          <Field label="Color" htmlFor="v-color"><div className="m-actions" style={{ gap: 6 }}>{COLORS.map((c) => <button key={c} type="button" onClick={() => setForm({ ...form, color: c })} aria-label={c} style={{ width: 28, height: 28, borderRadius: 999, border: form.color === c ? '2px solid var(--text)' : '1px solid var(--line)', background: c, cursor: 'pointer' }} />)}</div></Field>
        </div>
        <Field label="Title" htmlFor="v-title"><Input id="v-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. IAS 2026" /></Field>
        <Field label="Text / affirmation" htmlFor="v-text"><Textarea id="v-text" value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} placeholder="Why it matters, or a quote..." /></Field>
        <Field label="Image URL (optional)" htmlFor="v-img"><Input id="v-img" value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })} placeholder="https://..." /></Field>
        <div className="m-actions">
          <Button variant="primary" onClick={submit}>{editing ? 'Save changes' : 'Add item'}</Button>
          {editing && <Button onClick={reset}>Cancel</Button>}
        </div>
      </Panel>

      <Panel title="Your board" subtitle="Filter and review your vision" actions={<div className="m-actions" style={{ gap: 6, flexWrap: 'wrap' }}>{['all', ...TYPES].map((t) => <Button key={t} size="sm" variant={filter === t ? 'primary' : 'ghost'} onClick={() => setFilter(t)}>{t}</Button>)}</div>}>
        {shown.length ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))', gap: 12 }}>
            {shown.map((item) => <CardItem key={item.id} item={item} onEdit={edit} onDelete={delItem} />)}
          </div>
        ) : <Empty title="No vision items yet" hint="Add a goal, quote, image, or affirmation above." />}
      </Panel>
    </div>
  );
}
