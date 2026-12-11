import { useState } from 'react';
import { useApp, post } from './store';
import { Button, Field, IconButton, Input, Modal, Textarea, Pill } from '../ui';
import './mission.css';

export default function QuickAdd() {
  const { date, refresh, action } = useApp();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState(null);
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');

  const close = () => { setOpen(false); setMode(null); setValue(''); setNote(''); };

  const doWater = async () => {
    await action(() => post('/mission-api/drinks/', { date, drink_type: 'water', volume_ml: 250 }, { offline: true, label: 'Water 250ml' }));
    setMsg('Added 250ml water'); refresh();
  };
  const doWeight = async () => {
    const w = Number(value);
    if (!w) return;
    await action(() => post('/mission-api/fitness/weight/', { date, weight_kg: w }, { offline: true, label: `Weight ${w}kg` }));
    setMsg(`Logged weight ${w} kg`); setValue(''); refresh();
  };
  const doNote = async () => {
    if (!note.trim()) return;
    await post('/mission-api/day-note/', { date, note });
    setMsg('Note saved'); setNote(''); refresh();
  };

  return (
    <>
      <button type="button" className="quickadd-fab" aria-label="Quick add" onClick={() => setOpen(true)}>＋</button>
      <Modal open={open} title="Quick add" onClose={close}>
        {!mode && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
            {[
              ['Water +250ml', () => doWater()],
              ['Weight', () => setMode('weight')],
              ['Day note', () => setMode('note')],
              ['Food diary', () => { close(); window.location.hash = '#/m-food'; }],
              ['Workout', () => { close(); window.location.hash = '#/m-fitness'; }],
              ['Study', () => { close(); window.location.hash = '#/subjects-all'; }],
              ['Habits', () => { close(); window.location.hash = '#/m-habits'; }],
              ['Goal checkpoint', () => { close(); window.location.hash = '#/m-goals'; }],
            ].map(([label, fn]) => (
              <Button key={label} variant="ghost" onClick={fn} style={{ justifyContent: 'center' }}>{label}</Button>
            ))}
          </div>
        )}
        {mode === 'weight' && (
          <>
            <Field label="Weight (kg)" htmlFor="qa-weight"><Input id="qa-weight" type="number" step="0.1" value={value} onChange={(e) => setValue(e.target.value)} autoFocus /></Field>
            <div className="ui-row" style={{ justifyContent: 'flex-end' }}>
              <Button variant="ghost" onClick={() => setMode(null)}>Back</Button>
              <Button variant="primary" onClick={doWeight} disabled={!value}>Save</Button>
            </div>
          </>
        )}
        {mode === 'note' && (
          <>
            <Field label="Note" htmlFor="qa-note"><Textarea id="qa-note" value={note} onChange={(e) => setNote(e.target.value)} autoFocus /></Field>
            <div className="ui-row" style={{ justifyContent: 'flex-end' }}>
              <Button variant="ghost" onClick={() => setMode(null)}>Back</Button>
              <Button variant="primary" onClick={doNote} disabled={!note.trim()}>Save</Button>
            </div>
          </>
        )}
        {msg && <Pill tone="ok">{msg}</Pill>}
      </Modal>
    </>
  );
}