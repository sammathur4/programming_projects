import { useEffect, useMemo, useState } from 'react';
import { get } from '../store';
import { Empty, Field, Input, Panel, Pill, Skeleton, Stat, StatGrid, Tabs } from '../../ui';
import { getPageCache, setPageCache } from '../../pageCache';
import { getHashParam, setHashParams } from '../../hashParams';
import '../mission.css';

const RANGES = [7, 30, 90, 365];
const KINDS = ['all', 'habit', 'fitness', 'weight', 'measurements', 'drinks', 'study', 'notes', 'goals', 'jaap'];
const KIND_TONE = { habit: 'ok', fitness: 'accent', weight: 'warn', measurements: 'neutral', drinks: 'neutral', jaap: 'accent', study: 'accent', notes: 'neutral', goals: 'accent' };
const KIND_ROUTE = { habit: '#/m-habits', fitness: '#/m-fitness', weight: '#/m-fitness', measurements: '#/m-fitness', drinks: '#/m-fitness', study: '#/subjects-all', notes: '#/m-notes', goals: '#/m-goals' };
const fmtDate = (d) => { const dt = new Date(d + 'T00:00:00'); return isNaN(dt) ? d : dt.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }); };

export default function Timeline() {
  const [days, _setDays] = useState(() => { const d = Number(getHashParam('days')); return RANGES.includes(d) ? d : 30; });
  const setDays = (d) => { _setDays(d); setHashParams({ days: d === 30 ? null : d }); };
  const [kind, _setKind] = useState(() => { const k = getHashParam('kind'); return KINDS.includes(k) ? k : 'all'; });
  const setKind = (k) => { _setKind(k); setHashParams({ kind: k === 'all' ? null : k }); };
  const [q, _setQ] = useState(() => getHashParam('q') || '');
  const setQ = (v) => { _setQ(v); setHashParams({ q: v || null }); };
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const key = `m-timeline-${days}`;
    const c = getPageCache(key);
    if (c) { setItems(c.items); setLoading(false); } else setLoading(true);
    const to = new Date(); const from = new Date(); from.setDate(to.getDate() - days);
    get(`/mission-api/journal/?from=${from.toISOString().slice(0, 10)}&to=${to.toISOString().slice(0, 10)}`)
      .then((r) => { const next = r.results || r.events || r || []; setItems(next); setPageCache(key, { items: next }); })
      .catch(() => setItems([])).finally(() => setLoading(false));
  }, [days]);

  const counts = useMemo(() => items.reduce((m, e) => { m[e.kind || 'event'] = (m[e.kind || 'event'] || 0) + 1; m.all++; return m; }, { all: 0 }), [items]);
  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return items.filter((e) => (kind === 'all' || e.kind === kind) && (!ql || `${e.title || ''} ${e.subtitle || ''} ${e.summary || ''} ${e.text || ''} ${e.note || ''}`.toLowerCase().includes(ql)));
  }, [items, kind, q]);
  const groups = useMemo(() => {
    const by = new Map();
    for (const e of filtered) { const k = e.date || 'unknown'; if (!by.has(k)) by.set(k, []); by.get(k).push(e); }
    return [...by.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered]);

  return (
    <div className="m-page">
      <header className="m-head">
        <div className="m-head__titles"><span className="m-head__eyebrow">Mission 2026</span><h2 className="m-head__title">Timeline</h2></div>
        <Tabs items={RANGES.map((d) => ({ id: d, label: `${d}d` }))} value={days} onChange={setDays} label="Time range" />
      </header>

      <StatGrid>
        <Stat label="Events" value={filtered.length} tone="accent" />
        <Stat label="Days" value={groups.length} />
        <Stat label="Total in range" value={items.length} />
        <Stat label="Filter" value={kind} />
      </StatGrid>

      <Panel title="Filters" subtitle="Narrow by kind or search text">
        <div className="ui-stack">
          <Field label="Search timeline" htmlFor="tl-q"><Input id="tl-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events..." /></Field>
          <div className="m-actions" style={{ flexWrap: 'wrap' }}>
            {KINDS.map((k) => (
              <button key={k} type="button" className={`m-status-chip ${kind === k ? 'is-active' : ''} is-${KIND_TONE[k] || 'neutral'}`} onClick={() => setKind(k)} style={{ cursor: 'pointer' }}>
                {k}{counts[k] ? ` ${counts[k]}` : ''}
              </button>
            ))}
          </div>
        </div>
      </Panel>

      {loading ? <Skeleton count={4} /> : groups.length ? (
        <div className="ui-stack">
          {groups.map(([date, evs]) => (
            <Panel key={date} title={fmtDate(date)} subtitle={`${evs.length} event${evs.length === 1 ? '' : 's'}`}>
              <div className="m-list">{evs.map((e, i) => {
                const route = KIND_ROUTE[e.kind];
                return (
                  <div className="m-item" key={i} style={{ cursor: route ? 'pointer' : 'default' }} onClick={() => { if (route) window.location.hash = route; }}>
                    <div className="m-item__main">
                      <div className="m-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <Pill tone={KIND_TONE[e.kind] || 'neutral'}>{e.kind || 'event'}</Pill>
                        <strong className="m-item__title">{e.title || e.type || 'Event'}</strong>
                        {e.state && <span className={`m-status-chip is-${e.state === 'done' ? 'done' : e.state === 'skipped' ? 'skipped' : 'pending'}`}>{e.state}</span>}
                      </div>
                      <span className="ui-dim">{e.subtitle || e.summary || e.text || e.note || ''}{e.at ? ` · ${new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}</span>
                    </div>
                    {route && <span className="ui-dim">Open →</span>}
                  </div>
                );
              })}</div>
            </Panel>
          ))}
        </div>
      ) : <Panel><Empty title="No activity found" hint={q || kind !== 'all' ? 'Try clearing filters or expanding the time range.' : 'Log habits, workouts, weight, or drinks to see them here.'} /></Panel>}
    </div>
  );
}
