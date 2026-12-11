import { useEffect, useState } from 'react';
import { useApp, post } from '../store';
import { Banner, Button, Field, IconButton, Input, Panel, Skeleton, Stat, StatGrid, Textarea, Pill, ProgressBar } from '../../ui';
import '../mission.css';

const STATUSES = [
  ['pending', 'Pending', '○'], ['in_progress', 'In progress', '◐'],
  ['done', 'Done', '✓'], ['skipped', 'Skipped', '–'],
];
const statusOf = (h) => h.status_today || (h.done_today ? 'done' : 'pending');

function HabitRow({ h, date, onStatus }) {
  const st = statusOf(h);
  const [val, setVal] = useState('');
  const measurable = !!h.target_value;
  const logValue = async () => {
    const v = Number(val);
    if (!v) return;
    await onStatus(h, 'done', v);
    setVal('');
  };
  return (
    <div className="m-habit">
      <div className="m-habit__id">
        <span className="m-icon" style={{ background: (h.color || '#8B9CFF') + '22' }} aria-hidden="true">{h.emoji || '•'}</span>
        <span className="m-item__text">
          <a href="#/m-habits" className="m-item__title" style={{ color: 'inherit', textDecoration: 'none' }}>{h.name}</a>
          <span className="ui-dim">streak {h.streak ?? '-'}{h.target_value ? ` · target ${h.target_value}${h.target_unit || ''}` : ''}</span>
        </span>
      </div>
      <div className="ui-row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        {measurable && (
          <>
            <Input type="number" step="0.1" aria-label={`Value for ${h.name}`} value={val} onChange={(e) => setVal(e.target.value)} style={{ width: 72, minHeight: 30, padding: '4px 8px', fontSize: 12 }} placeholder="value" />
            <Button size="sm" onClick={logValue} disabled={!val}>Log</Button>
          </>
        )}
        <div className="m-status-group" role="group" aria-label={`Status for ${h.name}`}>
        {STATUSES.map(([key, label, mark]) => (
          <button key={key} type="button" className={`m-status-chip is-${key}${st === key ? ' is-active' : ''}`}
            aria-pressed={st === key} onClick={() => onStatus(h, key)}>
            <span aria-hidden="true">{mark}</span>{label}
          </button>
        ))}
      </div>
      </div>
    </div>
  );
}

export default function Today() {
  const { date, setDate, overview, loading, error, refresh, action, pending } = useApp();
  const [note, setNote] = useState('');
  useEffect(() => { setNote(overview?.day_note || ''); }, [overview?.day_note, date]);

  const habits = overview?.habits || [];
  const score = overview?.daily_score ?? 0;
  const total = overview?.habit_total ?? habits.length;
  const done = overview?.done_today ?? 0;
  const skipped = overview?.skipped_today ?? 0;
  const inProgress = overview?.in_progress_today ?? 0;
  const pendingCount = Math.max(0, total - done - skipped - inProgress);
  const fitness = overview?.fitness || {};
  const study = overview?.study || {};
  const next = habits.find((h) => statusOf(h) === 'pending') || habits.find((h) => statusOf(h) === 'in_progress');

  const setStatus = async (h, status, value) => {
    const payload = { habit: h.id, date, status };
    if (value != null) payload.value = value;
    await action(() => post('/mission-api/habits/toggle/', payload,
      { offline: true, label: `Habit ${h.name} -> ${status}`, dedupe: `habit-${h.id}-${date}` }));
    refresh();
  };
  const saveNote = async () => { await post('/mission-api/day-note/', { date, note }); refresh(); };
  const shift = (n) => {
    const [y, m, d] = date.split('-').map(Number);
    const dt = new Date(y, m - 1, d + n);
    setDate(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`);
  };
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dayName = dt.toLocaleDateString(undefined, { weekday: 'long' });
  const dateLabel = dt.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const isToday = date === new Date().toISOString().slice(0, 10);
  const pct = total ? Math.round((done / total) * 100) : 0;

  return (
    <div className="m-page">
      <header className="m-head">
        <div className="m-head__titles">
          <span className="m-head__eyebrow">Mission 2026 · {dayName}</span>
          <h2 className="m-head__title">{isToday ? 'Today' : dateLabel}</h2>
          <p className="m-head__date">
            {isToday && <span className="ui-pill ui-pill--accent">Today</span>}
            <span className="ui-dim">{dateLabel}</span>
            {pending > 0 && <span className="ui-pill ui-pill--warn">{pending} queued</span>}
          </p>
        </div>
        <div className="m-date-nav" role="group" aria-label="Choose date">
          <IconButton label="Previous day" variant="ghost" size="sm" onClick={() => shift(-1)}>‹</IconButton>
          <Input type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} className="m-date" />
          <IconButton label="Next day" variant="ghost" size="sm" onClick={() => shift(1)}>›</IconButton>
        </div>
      </header>

      {error && <Banner tone="error">{error}</Banner>}

      <div className="m-today-grid">
        <div className="ui-stack">
          {/* Hero progress */}
          <Panel className="ui-card--pad-lg">
            <div className="ui-row ui-row--between" style={{ alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
              <div>
                <div className="ui-dim" style={{ textTransform: 'uppercase', letterSpacing: '.12em', fontSize: 10, fontWeight: 700 }}>Daily progress</div>
                <div className="m-tap-count" style={{ fontSize: 48 }}>{pct}<span style={{ fontSize: 18, color: 'var(--muted)', marginLeft: 4 }}>%</span></div>
                <div className="ui-dim">{done} of {total} habits complete · {pendingCount} left</div>
                <ProgressBar value={pct} label="Daily completion" tone={pct >= 80 ? 'ok' : pct >= 40 ? undefined : 'warn'} />
              </div>
              <div style={{ width: 96, height: 96, borderRadius: '50%', background: `conic-gradient(var(--accent) 0 ${pct}%, var(--surface-3) ${pct}% 100%)`, display: 'grid', placeItems: 'center', position: 'relative', flex: '0 0 auto' }}>
                <div style={{ position: 'absolute', inset: 8, borderRadius: '50%', background: 'var(--surface)' }} />
                <strong style={{ position: 'relative', fontSize: 20, fontVariantNumeric: 'tabular-nums' }}>{pct}%</strong>
              </div>
            </div>
          </Panel>

          {/* Next best action */}
          {next && (
            <Panel title="Next best action" subtitle="Deterministic: first pending habit">
              <div className="ui-row ui-row--between">
                <div className="ui-row" style={{ gap: 12 }}>
                  <span className="m-icon" style={{ background: (next.color || '#8B9CFF') + '22', width: 44, height: 44, fontSize: 20 }} aria-hidden="true">{next.emoji || '•'}</span>
                  <div>
                    <strong className="m-item__title" style={{ fontSize: 16 }}>{next.name}</strong>
                    <div className="ui-dim">streak {next.streak ?? '-'}{next.target_value ? ` · target ${next.target_value}${next.target_unit || ''}` : ''}</div>
                  </div>
                </div>
                <Button variant="primary" onClick={() => setStatus(next, 'done')}>Mark done</Button>
              </div>
            </Panel>
          )}

          {/* Checklist */}
          <Panel title="Today's checklist" subtitle={`${done} of ${total} complete`} actions={<a className="ui-btn ui-btn--sm ui-btn--ghost" href="#/m-habits">Edit habits</a>}>
            {loading && !overview ? <Skeleton count={4} /> : (
              <div className="m-list">
                {habits.map((h) => <HabitRow key={h.id} h={h} date={date} onStatus={setStatus} />)}
                {!habits.length && <div className="m-empty" role="status">No habits for this day.</div>}
              </div>
            )}
          </Panel>
        </div>

        <div className="ui-stack">
          {/* Quick add */}
          <Panel title="Quick add">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
              {[
                ['Habit', '#/m-habits'], ['Water', '#/m-fitness'], ['Food', '#/m-food'],
                ['Weight', '#/m-fitness'], ['Workout', '#/m-fitness'], ['Note', '#/m-notes'],
                ['Study', '#/subjects-all'], ['Checkpoint', '#/m-goals'],
              ].map(([label, href]) => (
                <a key={label} href={href} className="ui-btn ui-btn--ghost" style={{ justifyContent: 'center', fontSize: 12 }}>{label}</a>
              ))}
            </div>
          </Panel>

          {/* At a glance */}
          <Panel title="At a glance">
            <StatGrid>
              <Stat label="Weight" value={fitness.weight_kg != null ? `${fitness.weight_kg} kg` : '-'} />
              <Stat label="Water" value={fitness.water_litres != null ? `${fitness.water_litres} L` : '-'} />
              <Stat label="Calories" value={fitness.calories_in != null ? `${fitness.calories_in} kcal` : '-'} />
              <Stat label="Study" value={study.study_hours != null ? `${study.study_hours} h` : '-'} />
            </StatGrid>
          </Panel>

          {/* Day note */}
          <Panel title="Day note" subtitle="Autosaved on save">
            <Field label="How did today go?" htmlFor="day-note">
              <Textarea id="day-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What is one thing worth remembering about today?" />
            </Field>
            <Button size="sm" variant="primary" onClick={saveNote}>Save note</Button>
          </Panel>

          {/* Sync */}
          <Panel title="Sync status">
            <div className="ui-row ui-row--between">
              <span className="ui-dim">{pending > 0 ? `${pending} change${pending > 1 ? 's' : ''} pending` : 'All changes saved'}</span>
              <Pill tone={pending > 0 ? 'warn' : 'ok'}>{pending > 0 ? 'PENDING' : 'SYNCED'}</Pill>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}