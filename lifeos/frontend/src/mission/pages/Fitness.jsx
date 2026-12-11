import { useEffect, useRef, useState } from 'react';
import { get, post, patch, del, useApp } from '../store';
import { Banner, Button, Empty, Field, Input, Panel, Pill, Select, Skeleton, Stat, StatGrid, Tabs, Textarea } from '../../ui';
import { getPageCache, setPageCache } from '../../pageCache';
import { getHashParam, setHashParams } from '../../hashParams';
import '../mission.css';
import AnatomyHeatmapPanel from '../anatomy/AnatomyHeatmapPanel';

const TABS = ['Today', 'Routines', 'Progress', 'Weight', 'Measures', 'Drinks', 'Library'];
const DRINKS = [['water', 'Water', '250'], ['tea', 'Tea', '200'], ['coffee', 'Coffee', '200'], ['milk', 'Milk', '250'], ['protein', 'Protein', '300']];
const num = (v) => (v === '' || v == null ? null : Number(v));
const numberOrNull = num;

function SetRow({ s, onSave }) {
  const [w, setW] = useState(s.weight_kg ?? s.weight ?? '');
  const [r, setR] = useState(s.reps ?? '');
  const [rpe, setRpe] = useState(s.rpe ?? '');
  const [type, setType] = useState(s.set_type || 'working');
  useEffect(() => { setW(s.weight_kg ?? s.weight ?? ''); setR(s.reps ?? ''); setRpe(s.rpe ?? ''); setType(s.set_type || 'working'); }, [s.id]);
  return (
    <div className="ui-row ui-row--tight" style={{ gap: 4 }}>
      <Input type="number" step="0.5" aria-label="Weight" value={w} onChange={(e) => setW(e.target.value)} style={{ width: 64, minHeight: 28, padding: '2px 6px', fontSize: 12 }} placeholder="kg" />
      <Input type="number" aria-label="Reps" value={r} onChange={(e) => setR(e.target.value)} style={{ width: 52, minHeight: 28, padding: '2px 6px', fontSize: 12 }} placeholder="reps" />
      <Select aria-label="Set type" value={type} onChange={(e) => setType(e.target.value)} style={{ width: 92, minHeight: 28, padding: '2px 6px', fontSize: 12 }}>
        {['working','warmup','drop','failure','amrap'].map((t) => <option key={t} value={t}>{t}</option>)}
      </Select>
      <Input type="number" step="0.5" aria-label="RPE" value={rpe} onChange={(e) => setRpe(e.target.value)} style={{ width: 52, minHeight: 28, padding: '2px 6px', fontSize: 12 }} placeholder="rpe" />
      <Button size="sm" variant={s.completed ? 'primary' : 'default'} onClick={() => onSave(s.id, { weight_kg: w === '' ? null : Number(w), reps: r === '' ? null : Number(r), set_type: type, rpe: rpe === '' ? null : Number(rpe), completed: !s.completed })}>{s.completed ? '✓' : '○'}</Button>
      <Button size="sm" onClick={() => onSave(s.id, { weight_kg: w === '' ? null : Number(w), reps: r === '' ? null : Number(r), set_type: type, rpe: rpe === '' ? null : Number(rpe) })}>Save</Button>
    </div>
  );
}
function WorkoutPanel({ workout, day, routines, assignedRoutine, startRoutine, addExercise, addSet, saveSet, exerciseName, setExerciseName, starting }) {
  const submit = async () => { if (!exerciseName) return; await addExercise(exerciseName); setExerciseName(''); };
  return (
    <Panel title="Workout" subtitle={`Status: ${workout?.status || day?.status || '-'} · Mode: ${day?.mode || '-'}`}>
      {assignedRoutine && <div className="ui-item" style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--surface-2, rgba(255,255,255,.03))', marginBottom: 8, display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <div><strong>Today&apos;s assigned routine</strong><div className="ui-dim" style={{ fontSize: 12 }}>{assignedRoutine.program ? `${assignedRoutine.program} · ` : ''}{assignedRoutine.name} ({(assignedRoutine.days||[]).join(', ')})</div></div>
        <Button size="sm" variant="primary" disabled={starting === assignedRoutine.id} onClick={() => startRoutine(assignedRoutine.id)}>{starting === assignedRoutine.id ? 'Starting…' : 'Start assigned'}</Button>
      </div>}
      <div className="m-actions">{routines.slice(0, 6).map((r) => <Button key={r.id} size="sm" variant={assignedRoutine?.id===r.id?'primary':'ghost'} disabled={starting === r.id} onClick={() => startRoutine(r.id)}>{starting === r.id ? 'Starting…' : `Start ${r.name}`}</Button>)}</div>
      {(workout?.exercises || []).length ? <div className="m-list">{(workout.exercises || []).map((ex) => (
        <div className="m-item" key={ex.id}>
          <div className="m-row m-row--between">
            <strong className="m-item__title">{ex.name || ex.exercise_name}</strong>
            <Button size="sm" onClick={() => addSet(ex.id)}>+ set</Button>
          </div>
          <div className="ui-stack" style={{ gap: 4, marginTop: 4 }}>
            {(ex.sets || []).map((s) => <SetRow key={s.id} s={s} onSave={saveSet} />)}
          </div>
        </div>
      ))}</div> : <Empty title="No workout for this day" hint="Start a routine or add exercise." />}
      <div className="m-actions">
        <Input id="newEx" className="m-inline-input" aria-label="New exercise name" value={exerciseName} onChange={(e) => setExerciseName(e.target.value)} placeholder="Add exercise name" />
        <Button variant="primary" onClick={submit}>Add</Button>
      </div>
    </Panel>
  );
}

function DayLogPanel({ day, setDay, date, saveDay }) {
  const set = (key, value) => setDay({ ...day, [key]: value });
  return (
    <Panel title="Day log" subtitle={date}>
      <div className="m-form-grid">
        <Field label="Mode" htmlFor="f-mode"><Input id="f-mode" value={day?.mode || ''} onChange={(e) => set('mode', e.target.value)} /></Field>
        <Field label="Status" htmlFor="f-status"><Input id="f-status" value={day?.status || ''} onChange={(e) => set('status', e.target.value)} /></Field>
        <Field label="Weight (kg)" htmlFor="f-weight"><Input id="f-weight" type="number" step="0.1" value={day?.weight_kg ?? ''} onChange={(e) => set('weight_kg', numberOrNull(e.target.value))} /></Field>
        <Field label="Calories in" htmlFor="f-cal"><Input id="f-cal" type="number" value={day?.calories_in ?? ''} onChange={(e) => set('calories_in', numberOrNull(e.target.value))} /></Field>
        <Field label="Water (L)" htmlFor="f-water"><Input id="f-water" type="number" step="0.1" value={day?.water_litres ?? ''} onChange={(e) => set('water_litres', numberOrNull(e.target.value))} /></Field>
        <Field label="Steps" htmlFor="f-steps"><Input id="f-steps" type="number" value={day?.steps ?? ''} onChange={(e) => set('steps', numberOrNull(e.target.value))} /></Field>
      </div>
      <Field label="Notes" htmlFor="f-notes"><Textarea id="f-notes" value={day?.notes || ''} onChange={(e) => set('notes', e.target.value)} /></Field>
      <Button variant="primary" onClick={saveDay}>Save day</Button>
    </Panel>
  );
}

const blankRoutine = (program = '') => ({ name: '', program, days: 'Mon', color: '#3b82f6', emoji: '💪', order: 0, exercises: [{ name: '', sets: 4, reps: '10', muscle: '', cardio: false, weight_kg: 0 }] });

function RoutinesPanel({ routines, date, startRoutine, starting, onSave, onDelete }) {
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(blankRoutine());
  const [saving, setSaving] = useState(false);
  const openNew = (program = '') => { setEditing('new'); setForm(blankRoutine(program)); };
  const openEdit = (r) => { setEditing(r.id); setForm({ name: r.name || '', program: r.program || '', days: (r.days || []).join(', '), color: r.color || '#3b82f6', emoji: r.emoji || '💪', order: r.order ?? 0, exercises: (r.exercises || []).map(e => ({ name: e.name || '', sets: e.sets ?? 4, reps: e.reps ?? '', muscle: e.muscle || '', cardio: !!e.cardio, weight_kg: e.weight_kg ?? 0 })) }); };
  const close = () => { setEditing(null); setForm(blankRoutine()); };
  const setEx = (i, k, v) => setForm(f => ({ ...f, exercises: f.exercises.map((e, j) => j === i ? { ...e, [k]: v } : e) }));
  const addEx = () => setForm(f => ({ ...f, exercises: [...f.exercises, { name: '', sets: 4, reps: '10', muscle: '', cardio: false, weight_kg: 0 }] }));
  const rmEx = (i) => setForm(f => ({ ...f, exercises: f.exercises.filter((_, j) => j !== i) }));
  const submit = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(), program: (form.program || '').trim(),
        days: form.days.split(',').map(s => s.trim()).filter(Boolean),
        color: form.color || '#3b82f6', emoji: form.emoji || '💪', order: Number(form.order) || 0,
        exercises: form.exercises.filter(e => e.name.trim()).map(e => ({ name: e.name.trim(), sets: Number(e.sets) || 0, reps: String(e.reps ?? ''), muscle: e.muscle || '', cardio: !!e.cardio, weight_kg: Number(e.weight_kg) || 0 })),
      };
      await onSave(payload, editing === 'new' ? null : editing);
      close();
    } finally { setSaving(false); }
  };

  const groups = [];
  const byProg = new Map();
  for (const r of routines) {
    const key = r.program ? `p:${r.program}` : `r:${r.id}`;
    if (!byProg.has(key)) { const g = { key, program: r.program || '', items: [] }; byProg.set(key, g); groups.push(g); }
    byProg.get(key).items.push(r);
  }

  return (
    <div className="ui-stack">
      <div className="m-actions"><Button variant="primary" size="sm" onClick={() => openNew('')}>+ Add routine</Button></div>
      {editing && <Panel title={editing === 'new' ? 'New routine split' : 'Edit routine split'} actions={<Button size="sm" onClick={close}>Close</Button>}>
        <div className="m-form-grid">
          <Field label="Program" htmlFor="r-prog"><Input id="r-prog" value={form.program} onChange={e => setForm(f => ({ ...f, program: e.target.value }))} placeholder="e.g. Lose Weight" /></Field>
          <Field label="Split name" htmlFor="r-name"><Input id="r-name" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></Field>
          <Field label="Days (comma sep)" htmlFor="r-days"><Input id="r-days" value={form.days} onChange={e => setForm(f => ({ ...f, days: e.target.value }))} placeholder="Mon, Thu" /></Field>
          <Field label="Color" htmlFor="r-color"><Input id="r-color" value={form.color} onChange={e => setForm(f => ({ ...f, color: e.target.value }))} /></Field>
          <Field label="Emoji" htmlFor="r-emoji"><Input id="r-emoji" value={form.emoji} onChange={e => setForm(f => ({ ...f, emoji: e.target.value }))} /></Field>
          <Field label="Order" htmlFor="r-order"><Input id="r-order" type="number" value={form.order} onChange={e => setForm(f => ({ ...f, order: e.target.value }))} /></Field>
        </div>
        <div className="ui-stack" style={{ marginTop: 8 }}>
          <div className="ui-row--between"><strong>Exercises</strong><Button size="sm" onClick={addEx}>+ Exercise</Button></div>
          {form.exercises.map((ex, i) => (
            <div key={i} className="ui-row ui-row--tight" style={{ gap: 4, flexWrap: 'wrap' }}>
              <Input aria-label="Exercise name" value={ex.name} onChange={e => setEx(i, 'name', e.target.value)} placeholder="Name" style={{ minWidth: 140, flex: 1 }} />
              <Input aria-label="Sets" type="number" value={ex.sets} onChange={e => setEx(i, 'sets', e.target.value)} placeholder="Sets" style={{ width: 64 }} />
              <Input aria-label="Reps" value={ex.reps} onChange={e => setEx(i, 'reps', e.target.value)} placeholder="Reps" style={{ width: 90 }} />
              <Input aria-label="Muscle" value={ex.muscle} onChange={e => setEx(i, 'muscle', e.target.value)} placeholder="Muscle" style={{ width: 100 }} />
              <label className="ui-dim" style={{ display: 'inline-flex', gap: 4, alignItems: 'center', fontSize: 12 }}><input type="checkbox" checked={!!ex.cardio} onChange={e => setEx(i, 'cardio', e.target.checked)} /> Cardio</label>
              <Button size="sm" variant="danger" onClick={() => rmEx(i)}>x</Button>
            </div>
          ))}
        </div>
        <div className="m-actions" style={{ marginTop: 8 }}><Button variant="primary" onClick={submit} disabled={saving || !form.name.trim()}>{saving ? 'Saving…' : 'Save'}</Button><Button onClick={close}>Cancel</Button></div>
      </Panel>}

      {groups.map(g => (
        <Panel key={g.key} title={g.program || g.items[0]?.name || 'Routine'} subtitle={g.program ? `${g.items.length} day splits` : (g.items[0]?.days || []).join(', ')}
          actions={g.program ? <Button size="sm" onClick={() => openNew(g.program)}>+ Split</Button> : <div className="m-actions">{g.items[0] && <><Button size="sm" onClick={() => openEdit(g.items[0])}>Edit</Button><Button size="sm" variant="danger" onClick={() => onDelete(g.items[0].id)}>Delete</Button></>}</div>}>
          <div className="ui-stack" style={{ gap: 10 }}>
            {g.items.sort((a,b)=>(a.order??0)-(b.order??0)).map(r => (
              <div key={r.id} style={{ padding: '12px', borderRadius: 10, background: 'var(--surface-2, rgba(255,255,255,.03))', display: 'grid', gap: 6 }}>
                <div className="ui-row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'grid', gap: 2 }}>
                    <strong>{g.program ? r.name : r.name}</strong>
                    <span className="ui-dim" style={{ fontSize: 12 }}>{(r.days || []).join(', ')}{r.muscles ? ` · ${(Array.isArray(r.muscles)?r.muscles:Object.keys(r.muscles||{})).join(', ')}` : ''}</span>
                  </div>
                  <div className="m-actions" style={{ gap: 6, marginLeft: 'auto' }}>
                    <Button size="sm" variant="primary" disabled={starting === r.id} onClick={() => startRoutine(r.id)}>{starting === r.id ? 'Starting…' : 'Start'}</Button>
                    {g.program && <Button size="sm" variant="ghost" onClick={() => openEdit(r)}>Edit</Button>}
                    {g.program && <Button size="sm" variant="danger" onClick={() => onDelete(r.id)}>Delete</Button>}
                  </div>
                </div>
                <div className="ui-dim" style={{ fontSize: 12 }}>{(r.exercises || []).slice(0, 8).map(e => e.name || e).join(' · ')}{(r.exercises||[]).length>8 ? ' …' : ''}</div>
              </div>
            ))}
          </div>
        </Panel>
      ))}
      {!routines.length && <Empty title="No routines" hint="Add a routine to get started." />}
    </div>
  );
}

function ProgressPanel({ weights, workoutHistory, onEditDate, onDeleteWorkout, onEditWeight, onDeleteWeight, onSelectSession }) {
  const [range, setRange] = useState(14);
  const [wRange, setWRange] = useState('30');
  const [wHover, setWHover] = useState(null);
  const since = Date.now() - range * 86400000;
  const hist = (workoutHistory || []).filter((h) => h?.date && new Date(h.date).getTime() >= since);
  const workouts = hist.length;
  const totalSets = hist.reduce((s, h) => s + Number(h.sets || 0), 0);
  const totalVol = hist.reduce((s, h) => s + Number(h.volume_kg || 0), 0);
  const maxTrend = Math.max(1, ...hist.map((h) => Number(h.volume_kg || h.sets || 0)));
  const wRanges = [['7','7d'],['15','15d'],['30','Month'],['180','6m'],['365','Year'],['all','All']];
  const wDays = wRange === 'all' ? Infinity : Number(wRange);
  const wCutoff = Date.now() - wDays * 86400000;
  const wPts = [...weights].filter((w) => Number.isFinite(Number(w.weight_kg ?? w.weight))).filter((w) => wRange === 'all' || new Date(w.date).getTime() >= wCutoff).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  const WW=560,WH=230,WP=40,WPB=30;
  const wVals = wPts.map((p)=>Number(p.weight_kg ?? p.weight));
  const wMinY = wVals.length ? Math.min(...wVals)-1 : 0, wMaxY = wVals.length ? Math.max(...wVals)+1 : 1, wSpan = wMaxY-wMinY || 1;
  const wxOf = (i) => WP + (i/Math.max(1,wPts.length-1))*(WW-WP*2);
  const wyOf = (v) => WH-WPB - ((v-wMinY)/wSpan)*(WH-WP-WPB);
  const wPath = wPts.map((_,i)=>`${i?'L':'M'} ${wxOf(i).toFixed(1)} ${wyOf(wVals[i]).toFixed(1)}`).join(' ');
  const wYTicks = [wMinY, wMinY+wSpan/2, wMaxY];
  const onWHover = (e) => {
    if (!wPts.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * WW;
    let idx = 0, best = Infinity;
    for (let i=0;i<wPts.length;i++){ const d = Math.abs(wxOf(i)-x); if (d<best){best=d; idx=i;} }
    setWHover(idx);
  };
  return (
    <div className="ui-stack">
      <div className="ui-row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div><strong>Training progress</strong><div className="ui-dim">Anatomy heatmap, volume, and training history</div></div>
        <div className="m-actions">{[7, 14, 30].map((d) => <Button key={d} size="sm" variant={range === d ? 'primary' : 'ghost'} onClick={() => setRange(d)}>{d}d summary</Button>)}</div>
      </div>
      <StatGrid>
        <Stat label="Workouts" value={workouts} />
        <Stat label="Total sets" value={totalSets} />
        <Stat label="Volume" value={totalVol ? `${Math.round(totalVol).toLocaleString()} kg` : '-'} />
        <Stat label="Recent sessions" value={hist.length} />
      </StatGrid>

      <Panel title="Muscle anatomy heatmap" subtitle="Detailed anatomy renderer with metric/date controls and selectable muscle detail">
        <AnatomyHeatmapPanel onSelectSession={onSelectSession} />
      </Panel>

      <Panel title="Volume trend" subtitle="Recent workout sessions">
        {hist.length ? <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(hist.length, 1)}, minmax(0,1fr))`, gap: 6, alignItems: 'end', minHeight: 140 }}>
          {[...hist].reverse().slice(-14).map((h, i) => {
            const val = Number(h.volume_kg || 0) || Number(h.sets || 0);
            return <div key={h.date + i} title={`${h.date}: ${h.sets || 0} sets, ${Math.round(h.volume_kg || 0)} kg`} style={{ display: 'grid', gap: 4, justifyItems: 'center' }}>
              <div className="ui-dim" style={{ fontSize: 10 }}>{Math.round(h.volume_kg || h.sets || 0)}</div>
              <div style={{ width: '100%', maxWidth: 28, height: `${Math.max(8, (val / maxTrend) * 100)}px`, background: 'linear-gradient(180deg, var(--accent), rgba(139,156,255,.35))', borderRadius: 6 }} />
              <div className="ui-dim" style={{ fontSize: 10 }}>{String(h.date).slice(5)}</div>
            </div>;
          })}
        </div> : <Empty title="No workout history" hint="Complete workouts to see volume trends." />}
      </Panel>

      <div className="ui-split">
        <Panel title="Recent workouts" subtitle="Latest training sessions">
          {hist.length ? <div className="m-list">{hist.slice(0, 8).map((h) => (
            <div className="m-item" key={h.date} style={{ display: 'grid', gap: 6, padding: '10px 12px', borderRadius: 10, background: 'var(--surface-2, rgba(255,255,255,.03))' }}>
              <div className="ui-row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'grid', gap: 2 }}>
                  <strong>{h.date}</strong>
                  <span className="ui-dim" style={{ fontSize: 12 }}>{h.module || h.status || 'Workout'}</span>
                </div>
                <div className="m-actions" style={{ gap: 8, marginLeft: 'auto', flexShrink: 0, alignItems: 'center' }}>
                  {onEditDate && <Button size="sm" variant="ghost" onClick={() => onEditDate(h.date)}>Edit</Button>}
                  {onDeleteWorkout && <Button size="sm" variant="danger" onClick={() => onDeleteWorkout(h.date)}>Delete</Button>}
                </div>
              </div>
              <div className="m-actions" style={{ gap: 6, flexWrap: 'wrap', fontSize: 12 }}>
                <span className="ui-dim">{h.sets || 0} sets</span>
                <span className="ui-dim">{h.reps || 0} reps</span>
                <span className="ui-dim">{Math.round(h.volume_kg || 0)} kg</span>
                {h.muscles?.length ? <span className="ui-dim">· {h.muscles.join(', ')}</span> : null}
              </div>
            </div>
          ))}</div> : <Empty title="No workouts yet" />}
        </Panel>
        <Panel title="Weight chart" subtitle="Actual weight only · hover/tap for details">
          <div className="m-actions" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>{wRanges.map(([k,l]) => <Button key={k} size="sm" variant={wRange===k?'primary':'ghost'} onClick={()=>{ setWRange(k); setWHover(null); }}>{l}</Button>)}</div>
          {wPts.length > 1 ? <svg viewBox={`0 0 ${WW} ${WH}`} style={{ width:'100%', height:230, display:'block', cursor:'crosshair' }}
            onMouseMove={onWHover} onMouseLeave={()=>setWHover(null)} onTouchMove={(e)=>{ if(e.touches[0]) onWHover({ currentTarget: e.currentTarget, clientX: e.touches[0].clientX }); }} onTouchEnd={()=>setWHover(null)}>
            {wYTicks.map((v,i)=><g key={i}><line x1={WP} x2={WW-WP} y1={wyOf(v)} y2={wyOf(v)} stroke="var(--line)" strokeDasharray="4 6" opacity=".5" /><text x={6} y={wyOf(v)+4} fontSize="10" fill="var(--muted)">{v.toFixed(1)}</text></g>)}
            <path d={wPath} fill="none" stroke="var(--accent,#8B9CFF)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            {wPts.map((p,i)=> (i===0||i===wPts.length-1||i%Math.ceil(wPts.length/6)===0) ? <text key={'x'+i} x={wxOf(i)} y={WH-8} fontSize="9" textAnchor="middle" fill="var(--muted)">{String(p.date).slice(5)}</text> : null)}
            {wHover!=null && wPts[wHover] && (() => { const i=wHover, x=wxOf(i), y=wyOf(wVals[i]), label=`${wPts[i].date}: ${wVals[i]} kg`; const tx=Math.min(Math.max(x-52, WP), WW-WP-104); return <g>
              <line x1={x} x2={x} y1={WP} y2={WH-WPB} stroke="var(--accent,#8B9CFF)" strokeDasharray="4 4" opacity=".5" />
              <circle cx={x} cy={y} r="5" fill="var(--accent,#8B9CFF)" /><circle cx={x} cy={y} r="2.5" fill="#fff" />
              <rect x={tx} y={WP} rx="6" ry="6" width="104" height="22" fill="var(--surface,#1a1a1a)" stroke="var(--line)" />
              <text x={tx+52} y={WP+15} fontSize="10" textAnchor="middle" fill="var(--text,#fff)">{label}</text>
            </g>; })()}
          </svg> : <Empty title="Not enough weight data" hint="Log weights to see the chart." />}
          <div className="m-list" style={{ marginTop: 8 }}>{wPts.slice(-8).reverse().map((w) => (
            <div className="m-item" key={w.id || w.date} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 10, background: 'var(--surface-2, rgba(255,255,255,.03))' }}>
              <div style={{ display: 'grid', gap: 2 }}><strong>{w.weight_kg ?? w.weight} kg</strong><span className="ui-dim" style={{ fontSize: 12 }}>{w.date}</span></div>
              <div className="m-actions" style={{ gap: 8, marginLeft: 'auto', flexShrink: 0, alignItems: 'center' }}>
                {onEditWeight && <Button size="sm" variant="ghost" onClick={() => onEditWeight(w.date)}>Edit</Button>}
                {onDeleteWeight && w.id && <Button size="sm" variant="danger" onClick={() => onDeleteWeight(w)}>Delete</Button>}
              </div>
            </div>
          ))}</div>
        </Panel>
      </div>
    </div>
  );
}

function WeightChart({ weights }) {
  const pts = [...weights].sort((a, b) => String(a.date).localeCompare(String(b.date))).map((x) => Number(x.weight_kg ?? x.weight));
  if (pts.length < 2) return null;
  const w = 320, h = 80, p = 6;
  const min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
  const xs = pts.map((_, i) => p + (i / (pts.length - 1)) * (w - p * 2));
  const ys = pts.map((v) => h - p - ((v - min) / span) * (h - p * 2));
  const d = xs.map((x, i) => `${i ? 'L' : 'M'} ${x.toFixed(1)} ${ys[i].toFixed(1)}`).join(' ');
  return <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 80, display: 'block' }} role="img" aria-label="Weight trend"><path d={d} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />{xs.map((x, i) => <circle key={i} cx={x} cy={ys[i]} r="2.5" fill="var(--accent)" />)}</svg>;
}
function PredictPanel({ weights, calDays, insights, onRefresh }) {
  const saved = !!(localStorage.getItem('m_maint_cal') || localStorage.getItem('m_target_cal'));
  const [maint, setMaint] = useState(() => localStorage.getItem('m_maint_cal') || '2200');
  const [target, setTarget] = useState(() => localStorage.getItem('m_target_cal') || '1800');
  const [editingCals, setEditingCals] = useState(!saved);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(true);
  const saveCals = async () => {
    setSaving(true);
    try {
      localStorage.setItem('m_maint_cal', maint); localStorage.setItem('m_target_cal', target);
      await post('/mission-api/settings/', { key: 'fit_daily_calorie', value: String(target) });
      await post('/mission-api/settings/', { key: 'maintenance_calories', value: String(maint) });
      setEditingCals(false);
      await onRefresh?.();
    } finally { setSaving(false); }
  };
  const wSeries = [...weights].filter(x => Number.isFinite(Number(x.weight_kg ?? x.weight))).sort((a,b)=>String(a.date).localeCompare(String(b.date))).slice(-45);
  const calMap = {}; for (const d of (calDays||[])) { if (d.date && d.calories_in != null) calMap[d.date] = Number(d.calories_in); }
  if (wSeries.length < 2) return <Panel title="Predict" subtitle="Weight prediction based on calories"><Empty title="Need more weight logs" hint="Log at least 2 weights to see prediction." /></Panel>;
  const m = Number(maint)||2200, t = Number(target)||1800;
  const startW = Number(wSeries[0].weight_kg ?? wSeries[0].weight);
  const dates = wSeries.map(x=>x.date);
  let expTarget = startW, expAbove = startW;
  const actual = [], atTarget = [], aboveTarget = [];
  for (let i=0;i<wSeries.length;i++) {
    const dw = Number(wSeries[i].weight_kg ?? wSeries[i].weight);
    actual.push({ x:i, y:dw, date:dates[i] });
    if (i>0) {
      const prev = new Date(dates[i-1]), cur = new Date(dates[i]);
      const daysDiff = Math.max(1, Math.round((cur-prev)/(86400000)));
      expTarget += ((t - m) / 7700) * daysDiff; // exactly target calories
      const aboveCal = m + Math.max(300, Math.round((m - t) * 0.3));
      expAbove += ((aboveCal - m) / 7700) * daysDiff; // above target / surplus
    }
    atTarget.push({ x:i, y:expTarget, date:dates[i] });
    aboveTarget.push({ x:i, y:expAbove, date:dates[i] });
  }
  const goalW = Number(insights?.goal_weight_kg);
  const hasGoal = Number.isFinite(goalW) && goalW > 0;
  const minY = 69, maxY = 110, span = maxY - minY;
  const W=560,H=420,P=40,PB=34;
  const xOf = (i)=>P + (i/Math.max(1,actual.length-1))*(W-P*2);
  const yOf = (v)=>{ const n = Number(v); return Number.isFinite(n) ? H-PB - ((n-minY)/span)*(H-P-PB) : H/2; };
  const path = (arr)=>arr.filter(p=>Number.isFinite(p.y)).map((p,i)=>`${i?'L':'M'} ${xOf(p.x).toFixed(1)} ${yOf(p.y).toFixed(1)}`).join(' ');
  const lastActual = actual[actual.length-1].y, lastTarget = atTarget[atTarget.length-1].y;
  const diff = lastActual - lastTarget;
  const goalDelta = hasGoal ? lastActual - goalW : null;
  const verdict = diff > 0.3 ? 'Above target-calorie pace' : diff < -0.3 ? 'Better than target-calorie pace' : 'On track with target calories';
  const trend = (atTarget[atTarget.length-1].y - atTarget[0].y);
  const trendLabel = trend < -0.2 ? 'Weight likely to go down' : trend > 0.2 ? 'Weight likely to go up' : 'Weight likely to remain same';
  const yTicks = [70, 80, 90, 100, 110];
  const areaD = actual.length ? `${path(actual)} L ${xOf(actual[actual.length-1].x).toFixed(1)} ${yOf(minY).toFixed(1)} L ${xOf(actual[0].x).toFixed(1)} ${yOf(minY).toFixed(1)} Z` : '';

  return (
    <Panel title="Predict" subtitle="Projection from maintenance and target calories (7700 kcal ≈ 1 kg)" actions={<Button size="sm" onClick={()=>setOpen(o=>!o)}>{open ? 'Hide' : 'Show'}</Button>}>
      {open && <><div className="m-form-grid">
        <Field label="Maintenance (kcal/day)" htmlFor="p-maint"><Input id="p-maint" type="number" value={maint} disabled={!editingCals} onChange={(e)=>setMaint(e.target.value)} /></Field>
        <Field label="Target (kcal/day)" htmlFor="p-target"><Input id="p-target" type="number" value={target} disabled={!editingCals} onChange={(e)=>setTarget(e.target.value)} /></Field>
      </div>
      <div className="m-actions" style={{ marginTop: 10, marginBottom: 8 }}>
        {editingCals ? <><Button size="sm" variant="primary" onClick={saveCals} disabled={saving}>{saving?'Saving…':'Save calorie targets'}</Button>{saved && <Button size="sm" onClick={()=>setEditingCals(false)}>Cancel</Button>}</> : <Button size="sm" onClick={()=>setEditingCals(true)}>Edit</Button>}
      </div>
      <StatGrid>
        <Stat label="Prediction" value={trendLabel} tone={trend < -0.2 ? 'ok' : trend > 0.2 ? 'warn' : undefined} />
        <Stat label="Vs target cal" value={`${diff>0?'+':''}${diff.toFixed(2)} kg`} />
        <Stat label="Delta to goal" value={hasGoal ? `${goalDelta>0?'+':''}${goalDelta.toFixed(2)} kg` : '-'} tone={hasGoal ? (goalDelta <= 0 ? 'ok' : 'warn') : undefined} />
        <Stat label="Goal weight" value={hasGoal ? `${goalW} kg` : '-'} />
      </StatGrid>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width:'100%', height:420, display:'block', marginTop: 12, borderRadius: 12 }} role="img" aria-label="Weight prediction chart">
        <rect x={P} y={P} width={W-P*2} height={H-P-PB} rx="8" fill="var(--surface-2, rgba(255,255,255,.03))" />
        {yTicks.map((v,i)=><g key={i}><line x1={P} x2={W-P} y1={yOf(v)} y2={yOf(v)} stroke="var(--line)" strokeDasharray="4 6" opacity=".6" /><text x={8} y={yOf(v)+4} fontSize="10" fill="var(--muted)">{v}</text></g>)}
        <path d={areaD} fill="var(--accent, #8B9CFF)" opacity=".08" />
        {hasGoal && <g>
          <line x1={P} x2={W-P} y1={yOf(goalW)} y2={yOf(goalW)} stroke="#ef4444" strokeWidth="1.8" strokeDasharray="8 5" opacity=".9" />
          <rect x={P+6} y={yOf(goalW)-18} rx="4" ry="4" width="72" height="16" fill="rgba(239,68,68,.12)" />
          <text x={P+10} y={yOf(goalW)-6} fontSize="10" fill="#ef4444" fontWeight="600">Target {goalW} kg</text>
          <line x1={xOf(actual.length-1)} x2={xOf(actual.length-1)} y1={yOf(lastActual)} y2={yOf(goalW)} stroke="#ef4444" strokeWidth="1.5" strokeDasharray="4 4" />
          <rect x={xOf(actual.length-1)-52} y={(yOf(lastActual)+yOf(goalW))/2-10} rx="4" ry="4" width="46" height="16" fill="rgba(239,68,68,.12)" />
          <text x={xOf(actual.length-1)-29} y={(yOf(lastActual)+yOf(goalW))/2+2} fontSize="10" textAnchor="middle" fill="#ef4444" fontWeight="600">Δ {Math.abs(goalDelta).toFixed(1)}</text>
        </g>}
        <path d={path(aboveTarget)} fill="none" stroke="var(--warn, #f59e0b)" strokeWidth="2.4" strokeLinecap="round" />
        <path d={path(atTarget)} fill="none" stroke="var(--ok, #22c55e)" strokeWidth="2.4" strokeLinecap="round" />
        <path d={path(actual)} fill="none" stroke="var(--accent, #8B9CFF)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        {actual.map((p,i)=> (i===0 || i===actual.length-1 || i%3===0) && <g key={i}>
          <circle cx={xOf(p.x)} cy={yOf(p.y)} r="4" fill="var(--surface, #111)" stroke="var(--accent, #8B9CFF)" strokeWidth="2" />
          <text x={xOf(p.x)} y={yOf(p.y)-10} fontSize="9" textAnchor="middle" fill="var(--muted)">{p.y.toFixed(1)}</text>
        </g>)}
        {[0, Math.floor((actual.length-1)/2), actual.length-1].map((i)=> i>=0 && <text key={`x${i}`} x={xOf(i)} y={H-10} fontSize="10" textAnchor="middle" fill="var(--muted)">{String(actual[i].date).slice(5)}</text>)}
      </svg>
      <div className="m-actions" style={{ gap: 8, flexWrap:'wrap', marginTop: 10 }}>
        {[['var(--accent, #8B9CFF)','Actual weight'],['var(--warn, #f59e0b)','Above target (surplus)'],['var(--ok, #22c55e)','Exactly target'],hasGoal&&['#ef4444','Target weight']].filter(Boolean).map(([c,l])=>(
          <span key={l} style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'4px 10px', borderRadius:999, background:'var(--surface-2)', fontSize:12 }}>
            <span style={{ width:10, height:10, borderRadius:999, background:c }} />{l}
          </span>
        ))}
      </div>
      <p className="ui-dim" style={{ margin: 0, fontSize: 12 }}>{verdict}. Projection uses 7700 kcal ≈ 1 kg.</p></>}
    </Panel>
  );
}

function WeightPanel({ weights, insights, date, onAdd, onUpdate, onDelete, onRefresh }) {
  const [w, setW] = useState('');
  const [editing, setEditing] = useState(null);
  const [height, setHeight] = useState('');
  const [goal, setGoal] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [showHistory, setShowHistory] = useState(true);
  useEffect(() => { setHeight(insights?.height_cm ?? ''); setGoal(insights?.goal_weight_kg ?? ''); }, [insights?.height_cm, insights?.goal_weight_kg]);
  const saveProfile = async () => {
    setSavingProfile(true);
    try {
      if (height !== '') await post('/mission-api/settings/', { key: 'height_cm', value: String(height) });
      if (goal !== '') await post('/mission-api/settings/', { key: 'goal_weight_kg', value: String(goal) });
      await onRefresh?.();
    } finally { setSavingProfile(false); }
  };
  const submit = async () => {
    if (!w) return;
    if (editing) { await onUpdate(editing.id, { weight_kg: Number(w), date: editing.date }); setEditing(null); }
    else await onAdd(Number(w));
    setW('');
  };
  return (
    <Panel title="Weight log" subtitle="Track bodyweight over time">
      <div className="m-form-grid" style={{ marginTop: 8 }}>
        <Field label="Height (cm)" htmlFor="w-height"><Input id="w-height" type="number" step="0.1" value={height} onChange={(e) => setHeight(e.target.value)} placeholder="e.g. 175" /></Field>
        <Field label="Goal weight (kg)" htmlFor="w-goal"><Input id="w-goal" type="number" step="0.1" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. 70" /></Field>
      </div>
      <div className="m-actions"><Button size="sm" onClick={saveProfile} disabled={savingProfile}>{savingProfile ? 'Saving…' : 'Save body profile'}</Button></div>
      {insights && <StatGrid>
        <Stat label="BMI" value={insights.bmi ?? '-'} />
        <Stat label="Category" value={insights.bmi_category || insights.category || '-'} />
        <Stat label="To goal (kg)" value={insights.to_goal_kg ?? insights.goal_delta ?? '-'} />
        <Stat label="30d trend (kg)" value={insights.trend_30d_kg ?? insights.trend_30d ?? '-'} />
      </StatGrid>}
      <div className="m-actions" style={{ marginTop: 8 }}>
        <Input type="number" step="0.1" aria-label="Weight kg" value={w} onChange={(e) => setW(e.target.value)} placeholder={editing ? `Edit weight for ${editing.date} (kg)` : `Weight for ${date} (kg)`} className="m-inline-input" />
        <Button variant="primary" onClick={submit} disabled={!w}>{editing ? 'Save' : 'Add'}</Button>
        {editing && <Button onClick={() => { setEditing(null); setW(''); }}>Cancel</Button>}
      </div>
      <div className="ui-row--between" style={{ marginTop: 8 }}>
        <strong>History</strong>
        <Button size="sm" onClick={() => setShowHistory(v => !v)}>{showHistory ? 'Hide' : 'Show'}</Button>
      </div>
      {showHistory && (weights.length ? (
        <div className="ui-table--scroll">
          <table className="ui-table"><thead><tr><th>Date</th><th>Weight</th><th>Notes</th><th></th></tr></thead>
            <tbody>{weights.map((x) => (
              <tr key={x.id || x.date}>
                <td>{x.date}</td><td><strong>{x.weight_kg ?? x.weight} kg</strong></td><td className="ui-dim">{x.notes || ''}</td>
                <td><div className="m-actions" style={{ justifyContent: 'flex-end' }}>
                  <Button size="sm" onClick={() => { setEditing(x); setW(String(x.weight_kg ?? x.weight ?? '')); }}>Edit</Button>
                  <Button size="sm" variant="danger" onClick={() => onDelete(x)}>Delete</Button>
                </div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <Empty title="No weight entries" hint="Add your weight above." />)}
    </Panel>
  );
}

const MEASURE_FIELDS = [['bodyweight_kg','Weight kg'],['chest_cm','Chest cm'],['waist_cm','Waist cm'],['hips_cm','Hips cm'],['neck_cm','Neck cm'],['left_arm_cm','L arm cm'],['right_arm_cm','R arm cm'],['body_fat_pct','Body fat %']];
const blankMeasure = () => Object.fromEntries(MEASURE_FIELDS.map(([k]) => [k, '']));
function MeasuresPanel({ measures, date, onAdd }) {
  const [form, setForm] = useState(blankMeasure);
  const rows = Array.isArray(measures) ? measures : (measures?.results || (measures ? [measures] : []));
  const submit = async () => {
    const payload = { date };
    for (const [k, v] of Object.entries(form)) if (v !== '') payload[k] = Number(v);
    if (Object.keys(payload).length === 1) return;
    await onAdd(payload);
    setForm(blankMeasure());
  };
  return (
    <Panel title="Body measurements" subtitle="Log measurements for the selected date">
      <div className="m-form-grid">
        {MEASURE_FIELDS.map(([k, label]) => (
          <Field key={k} label={label} htmlFor={`m-${k}`}><Input id={`m-${k}`} type="number" step="0.1" value={form[k] ?? ''} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} /></Field>
        ))}
      </div>
      <div className="m-actions"><Button variant="primary" onClick={submit}>Save measurement</Button></div>
      {rows.length ? (
        <div className="ui-table--scroll">
          <table className="ui-table"><thead><tr><th>Date</th><th>BW</th><th>Chest</th><th>Waist</th><th>Hips</th><th>Neck</th><th>Arm L/R</th><th>BF%</th></tr></thead>
            <tbody>{rows.slice(0, 20).map((m) => <tr key={m.id || m.date}><td>{m.date}</td><td>{m.bodyweight_kg ?? '-'}</td><td>{m.chest_cm ?? '-'}</td><td>{m.waist_cm ?? '-'}</td><td>{m.hips_cm ?? '-'}</td><td>{m.neck_cm ?? '-'}</td><td>{[m.left_arm_cm, m.right_arm_cm].some((x) => x != null) ? `${m.left_arm_cm ?? '-'} / ${m.right_arm_cm ?? '-'}` : '-'}</td><td>{m.body_fat_pct ?? '-'}</td></tr>)}</tbody>
          </table>
        </div>
      ) : <Empty title="No measurements" hint="Add measurements above to track progress." />}
    </Panel>
  );
}

function DrinksPanel({ drinks, addDrink }) {
  const total = drinks.reduce((s, d) => s + (Number(d.volume_ml ?? d.ml ?? 0) || 0), 0);
  return (
    <Panel title="Drinks" subtitle={`Total ${total} ml today`} actions={<div className="m-actions">{DRINKS.map(([type, label]) => <Button key={type} size="sm" onClick={() => addDrink(type)}>{label}</Button>)}</div>}>
      {drinks.length ? <div className="m-list">{drinks.map((d) => (
        <div className="m-item" key={d.id || `${d.drink_type}-${d.time}`}>
          <div className="m-item__main"><strong className="m-item__title">{d.drink_type || d.type || 'drink'}</strong><span className="ui-dim">{d.volume_ml ?? d.ml ?? 0} ml{d.caffeine_mg ? ` · ${d.caffeine_mg}mg caffeine` : ''}{d.calories ? ` · ${d.calories} kcal` : ''}</span></div>
          <span className="ui-dim">{d.time ? String(d.time).slice(0, 5) : ''}</span>
        </div>
      ))}</div> : <Empty title="No drinks logged" hint="Tap a drink above to log it." />}
    </Panel>
  );
}

function PlatePanel() {
  const [target, setTarget] = useState('');
  const [bar, setBar] = useState('20');
  const [res, setRes] = useState(null);
  const calc = async () => {
    if (!target) return;
    const r = await get(`/mission-api/plate-calc/?target=${encodeURIComponent(target)}&bar=${encodeURIComponent(bar)}`);
    setRes(r);
  };
  return (
    <Panel title="Plate calculator" subtitle="Load a target on a bar">
      <div className="m-actions">
        <Input type="number" step="0.5" aria-label="Target kg" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Target kg" className="m-inline-input" />
        <Input type="number" step="0.5" aria-label="Bar kg" value={bar} onChange={(e) => setBar(e.target.value)} placeholder="Bar kg" className="m-inline-input" />
        <Button variant="primary" onClick={calc} disabled={!target}>Calculate</Button>
      </div>
      {res && (
        <div className="ui-stack" style={{ marginTop: 8 }}>
          <p className="ui-dim" style={{ margin: 0 }}>{res.possible ? `Per side: ${res.per_side.join(' + ')} kg` : 'Not possible with available plates'} · remainder {res.remainder} kg</p>
        </div>
      )}
    </Panel>
  );
}
function LibraryPanel({ q, setQ, exLib, addExercise }) {
  const search = async (value) => { setQ(value); const r = await get(`/mission-api/exercises/?q=${encodeURIComponent(value)}`); setExLib(r.results || r || []); };
  return (
    <Panel title="Exercise library">
      <Field label="Search exercises" htmlFor="ex-q"><Input id="ex-q" value={q} onChange={(e) => search(e.target.value)} placeholder="Search exercises" /></Field>
      <div className="m-list m-list--scroll">{exLib.slice(0, 80).map((e) => (
        <div className="m-item" key={e.id}>
          <div className="m-item__main"><strong className="m-item__title">{e.name}</strong><span className="ui-dim">{e.muscle || ''} · {e.equipment || ''}</span></div>
          <Button size="sm" onClick={() => addExercise(e.name)}>Add to day</Button>
        </div>
      ))}</div>
    </Panel>
  );
}

export default function Fitness() {
  const { date, setDate } = useApp();
  const [tab, _setTab] = useState(() => { const t = getHashParam('tab'); return TABS.includes(t) ? t : 'Today'; });
  const setTab = (t) => { _setTab(t); setHashParams({ tab: t === 'Today' ? null : t }); };
  const [day, setDay] = useState(null);
  const [workout, setWorkout] = useState(null);
  const [routines, setRoutines] = useState([]);
  const [fatigue, setFatigue] = useState(null);
  const [weights, setWeights] = useState([]);
  const [insights, setInsights] = useState(null);
  const [measures, setMeasures] = useState(null);
  const [drinks, setDrinks] = useState([]);
  const [exLib, setExLib] = useState([]);
  const [calDays, setCalDays] = useState([]);
  const [workoutHistory, setWorkoutHistory] = useState([]);
  const [q, setQ] = useState('');
  const [exerciseName, setExerciseName] = useState('');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [starting, setStarting] = useState(null);
  const autoStarted = useRef({});
  const load = async (dte = date) => {
    const [d, w, r, f, wl, wi, m, dr, el, cl, wh] = await Promise.all([
      get(`/mission-api/fitness/${dte}/`).catch(() => null),
      get(`/mission-api/workout/${dte}/`).catch(() => null),
      get('/mission-api/workout-modules/').catch(() => []),
      get('/mission-api/muscle-fatigue/?days=14').catch(() => null),
      get('/mission-api/fitness/weight/').catch(() => []),
      get('/mission-api/weight-insights/').catch(() => null),
      get('/mission-api/body-measurements/').catch(() => null),
      get(`/mission-api/drinks/?date=${dte}`).catch(() => []),
      get('/mission-api/exercises/?q=').catch(() => []),
      get('/mission-api/fitness/?limit=90').catch(() => []),
      get('/mission-api/workout-history/?limit=30').catch(() => []),
    ]);
    const next = { day: d, workout: w, routines: Array.isArray(r) ? r : (r.results || r || []), fatigue: f, weights: Array.isArray(wl) ? wl : (wl.results || wl || []), insights: wi, measures: m, drinks: Array.isArray(dr) ? dr : (dr.results || dr || []), exLib: Array.isArray(el) ? el : (el.results || el || []), calDays: Array.isArray(cl) ? cl : (cl.results || cl || []), workoutHistory: Array.isArray(wh) ? wh : (wh.results || wh || []) };
    setDay(next.day); setWorkout(next.workout); setRoutines(next.routines); setFatigue(next.fatigue);
    setWeights(next.weights); setInsights(next.insights); setMeasures(next.measures);
    setDrinks(next.drinks); setExLib(next.exLib); setCalDays(next.calDays); setWorkoutHistory(next.workoutHistory);
    setPageCache(`m-fitness-${dte}`, next);
  };
  useEffect(() => {
    const c = getPageCache(`m-fitness-${date}`);
    if (c) { setDay(c.day); setWorkout(c.workout); setRoutines(c.routines || []); setFatigue(c.fatigue); setWeights(c.weights || []); setInsights(c.insights); setMeasures(c.measures); setDrinks(c.drinks || []); setExLib(c.exLib || []); setCalDays(c.calDays || []); setWorkoutHistory(c.workoutHistory || []); setLoading(false); }
    else setLoading(true);
    load(date).finally(() => setLoading(false));
  }, [date]);
  const saveDay = async () => { await patch(`/mission-api/fitness/${date}/`, day || { date }); load(); };
  const startRoutine = async (id) => { try { setErr(''); setStarting(id); await post(`/mission-api/workout/${date}/start/`, { module: id }); await load(); setTab('Today'); } catch (e) { setErr(e.message || 'Failed to start routine'); window.scrollTo({ top: 0, behavior: 'smooth' }); } finally { setStarting(null); } };
  const saveRoutine = async (payload, id) => { if (id) await patch(`/mission-api/workout-modules/${id}/`, payload); else await post('/mission-api/workout-modules/', payload); await load(date); };
  const deleteRoutine = async (id) => { if (!confirm('Delete this routine?')) return; try { await del(`/mission-api/workout-modules/${id}/`); await load(date); } catch (e) { setErr(e.message || 'Failed to delete routine'); } };
  const deleteWorkout = async (d) => { if (!confirm(`Delete workout for ${d}?`)) return; try { await del(`/mission-api/workout/${d}/`); await load(date); } catch (e) { setErr(e.message || 'Failed to delete workout'); } };
  const addExercise = async (name) => { await post(`/mission-api/workout/${date}/exercise/`, { name }); load(); };
  const addSet = async (exId) => { await post(`/mission-api/workout-exercise/${exId}/sets/`, { weight_kg: 0, reps: 0, completed: true, set_type: 'working' }); load(); };
  const toggleSet = async (s) => { await patch(`/mission-api/workout-set/${s.id}/`, { completed: !s.completed }); load(); };
  const saveSet = async (id, payload) => { await patch(`/mission-api/workout-set/${id}/`, payload); load(); };
  const addWeight = async (weight) => { await post('/mission-api/fitness/weight/', { date, weight_kg: weight }); try { await patch(`/mission-api/fitness/${date}/`, { weight_kg: weight }); } catch {} load(); };
  const updateWeight = async (id, payload) => { await patch(`/mission-api/fitness/weight/${id}/`, payload); load(); };
  const deleteWeight = async (entry) => { if (!confirm('Delete this weight entry?')) return; try { await del(`/mission-api/fitness/weight/${entry.id}/`); await load(date); } catch (e) { setErr(e.message || 'Failed to delete weight'); } };
  const addDrink = async (type) => { await post('/mission-api/drinks/', { date, drink_type: type, volume_ml: 250 }); load(); };
  const addMeasure = async (payload) => { await post('/mission-api/body-measurements/', payload); await load(); };

  const dayName = new Date(date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short' });
  const assignedRoutine = routines.find(r => (r.days || []).includes(dayName)) || null;
  useEffect(() => {
    if (loading || !assignedRoutine) return;
    const hasExercises = (workout?.exercises || []).length > 0;
    const key = `${date}:${assignedRoutine.id}`;
    if (!hasExercises && !autoStarted.current[key] && !starting) {
      autoStarted.current[key] = true;
      startRoutine(assignedRoutine.id);
    }
  }, [loading, date, assignedRoutine?.id, workout?.exercises?.length, starting]);

  return (
    <div className="m-page">
      <header className="m-head">
        <div className="m-head__titles"><span className="m-head__eyebrow">Mission 2026</span><h2 className="m-head__title">Fitness</h2></div>
        <Input type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} className="m-date" />
      </header>
      <StatGrid>
        <Stat label="Weight (kg)" value={(weights[0]?.weight_kg ?? day?.weight_kg) ?? '-'} />
        <Stat label="Calories in" value={day?.calories_in ?? '-'} />
        <Stat label="Water (L)" value={day?.water_litres ?? '-'} />
        <Stat label="Steps" value={day?.steps ?? '-'} />
      </StatGrid>
      <Tabs items={TABS} value={tab} onChange={setTab} label="Fitness sections" />
      {err && <Banner tone="error" onDismiss={() => setErr('')}>{err}</Banner>}
      {loading ? <Skeleton count={4} /> : (
        <>
          {tab === 'Today' && <div className="ui-split">
            <WorkoutPanel workout={workout} day={day} routines={routines} assignedRoutine={assignedRoutine} startRoutine={startRoutine} addExercise={addExercise} addSet={addSet} saveSet={saveSet} exerciseName={exerciseName} setExerciseName={setExerciseName} starting={starting} />
            <DayLogPanel day={day} setDay={setDay} date={date} saveDay={saveDay} />
          </div>}
          {tab === 'Routines' && <RoutinesPanel routines={routines} date={date} startRoutine={startRoutine} starting={starting} onSave={saveRoutine} onDelete={deleteRoutine} />}
          {tab === 'Progress' && <ProgressPanel fatigue={fatigue} weights={weights} workoutHistory={workoutHistory} onEditDate={(d) => { setDate(d); setTab('Today'); }} onDeleteWorkout={deleteWorkout} onEditWeight={(d) => { setDate(d); setTab('Weight'); }} onDeleteWeight={deleteWeight} onSelectSession={(d) => { setDate(d); setTab('Today'); }} />}
          {tab === 'Weight' && <div className="ui-stack"><WeightPanel weights={weights} insights={insights} date={date} onAdd={addWeight} onUpdate={updateWeight} onDelete={deleteWeight} onRefresh={() => load(date)} /><PredictPanel weights={weights} calDays={calDays} insights={insights} onRefresh={() => load(date)} /></div>}
          {tab === 'Measures' && <MeasuresPanel measures={measures} date={date} onAdd={addMeasure} />}
          {tab === 'Drinks' && <DrinksPanel drinks={drinks} addDrink={addDrink} />}
          {tab === 'Library' && <div className="ui-stack"><PlatePanel /><LibraryPanel q={q} setQ={setQ} exLib={exLib} addExercise={addExercise} /></div>}
        </>
      )}
    </div>
  );
}
