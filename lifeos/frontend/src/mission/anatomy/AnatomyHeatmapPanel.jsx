import React, { useEffect, useMemo, useState } from 'react';
import { get } from '../store';
import AnatomyRenderer from './AnatomyRenderer';
import { METRICS, RANGES, MUSCLES, muscleLabel } from './taxonomy';

const METRIC_LABEL = Object.fromEntries(METRICS.map((m) => [m.id, m.label]));

export default function AnatomyHeatmapPanel({ onSelectSession }) {
  const [metric, setMetric] = useState('sets');
  const [range, setRange] = useState('30d');
  const [view, setView] = useState('front');
  const [selectedId, setSelectedId] = useState(null);
  const [query, setQuery] = useState('');
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');

  const days = RANGES.find((r) => r.id === range)?.days ?? 30;

  useEffect(() => {
    let alive = true;
    setErr('');
    get(`/mission-api/muscle-heatmap/?days=${days}`)
      .then((res) => { if (alive) setData(res); })
      .catch((e) => { if (alive) setErr(e.message || 'Failed to load muscle heatmap'); });
    return () => { alive = false; };
  }, [days]);

  const muscles = data?.muscles || {};
  const stats = useMemo(() => MUSCLES.map((m) => ({ ...m, stat: muscles[m.id] || null })), [muscles]);

  const selected = selectedId ? stats.find((m) => m.id === selectedId) || null : null;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return stats;
    return stats.filter((m) => m.label.toLowerCase().includes(q) || m.group.toLowerCase().includes(q));
  }, [stats, query]);

  const scale = useMemo(() => buildScale(stats, metric), [stats, metric]);

  return (
    <div className="anatomy-panel">
      <div className="anatomy-controls">
        <div className="anatomy-controls__group" role="group" aria-label="Metric">
          {METRICS.map((m) => (
            <button key={m.id} type="button" className={`anatomy-chip${metric === m.id ? ' is-active' : ''}`} onClick={() => setMetric(m.id)}>{m.label}</button>
          ))}
        </div>
        <div className="anatomy-controls__group" role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <button key={r.id} type="button" className={`anatomy-chip${range === r.id ? ' is-active' : ''}`} onClick={() => setRange(r.id)}>{r.label}</button>
          ))}
        </div>
      </div>

      <HeatmapLegend metric={metric} />

      {err ? <div className="anatomy-error" role="status">{err}</div> : null}

      <div className="anatomy-layout">
        <div className="anatomy-layout__main">
          <AnatomyRenderer
            data={data}
            metric={metric}
            selectedId={selectedId}
            onSelect={(id) => setSelectedId((cur) => (cur === id ? null : id))}
            view={view}
            onViewChange={setView}
            colorFor={(stat) => colorFor(stat, metric, scale)}
          />

          <div className="anatomy-text-list">
            <div className="anatomy-text-list__head">
              <strong>All muscles</strong>
              <input
                aria-label="Search muscles"
                className="anatomy-search"
                placeholder="Search muscle or group"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="anatomy-text-list__rows" role="listbox" aria-label="Muscle list">
              {filtered.map((m) => {
                const level = levelFor(m.stat, metric, scale);
                const selectedRow = selectedId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="option"
                    aria-selected={selectedRow}
                    className={`anatomy-row${selectedRow ? ' is-selected' : ''}`}
                    onClick={() => { setSelectedId(m.id); setView(m.view); }}
                  >
                    <span className="anatomy-row__name">{m.label}<span className="anatomy-row__group">{m.group} · {m.view}</span></span>
                    <span className="anatomy-row__metric">{metricText(m.stat, metric)}</span>
                    <span className={`anatomy-level anatomy-level--${level.key}`} aria-label={level.label}>{level.label}</span>
                  </button>
                );
              })}
              {!filtered.length ? <div className="anatomy-empty">No muscles match “{query}”.</div> : null}
            </div>
          </div>
        </div>

        <div className="anatomy-layout__detail">
          <MuscleDetail muscle={selected} metric={metric} rangeLabel={RANGES.find((r) => r.id === range)?.label || range} onSelectSession={onSelectSession} />
        </div>
      </div>
    </div>
  );
}

function buildScale(stats, metric) {
  const vals = stats.map((m) => metricNum(m.stat, metric)).filter((v) => v > 0);
  const max = Math.max(0, ...vals);
  return { max };
}

function metricNum(stat, metric) {
  if (!stat) return 0;
  if (metric === 'volume') return Number(stat.volume_kg || 0);
  if (metric === 'sets') return Number(stat.sets || 0);
  if (metric === 'frequency') return Number(stat.frequency || 0);
  if (metric === 'recency') return stat.days_since == null ? 0 : Math.max(0, 365 - Number(stat.days_since || 0));
  return 0;
}

function metricText(stat, metric) {
  if (!stat) return 'No data';
  if (metric === 'volume') return `${Math.round(stat.volume_kg || 0).toLocaleString()} kg`;
  if (metric === 'sets') return `${Number(stat.sets || 0).toFixed(Number(stat.sets) % 1 ? 1 : 0)} sets`;
  if (metric === 'frequency') return `${stat.frequency || 0} sessions`;
  if (stat.days_since == null) return 'No data';
  return stat.days_since === 0 ? 'Today' : `${stat.days_since} days ago`;
}

const LEVEL_COLORS = {
  none: 'rgba(148,163,184,.22)',
  low: 'rgba(96,165,250,.55)',
  medium: 'rgba(251,191,36,.62)',
  high: 'rgba(249,115,22,.72)',
};

function colorFor(stat, metric, scale) {
  const level = levelFor(stat, metric, scale);
  return { fill: LEVEL_COLORS[level.key] || LEVEL_COLORS.none, level: level.key };
}

function levelFor(stat, metric, scale) {
  const hasData = stat && (Number(stat.sets || 0) > 0 || Number(stat.frequency || 0) > 0 || stat.last_trained);
  if (!hasData) return { key: 'none', label: 'No data' };
  if (metric === 'recency') {
    const d = stat.days_since;
    if (d == null) return { key: 'none', label: 'No data' };
    if (d <= 2) return { key: 'high', label: 'Recent' };
    if (d <= 5) return { key: 'medium', label: 'Moderate' };
    return { key: 'low', label: 'Rested' };
  }
  const v = metricNum(stat, metric);
  if (v <= 0) return { key: 'none', label: 'No data' };
  const ratio = scale.max > 0 ? v / scale.max : 0;
  if (ratio >= 0.66) return { key: 'high', label: 'High' };
  if (ratio >= 0.33) return { key: 'medium', label: 'Medium' };
  return { key: 'low', label: 'Low' };
}

function HeatmapLegend({ metric }) {
  const recency = metric === 'recency';
  const items = recency
    ? [['No data', 'none'], ['Rested', 'low'], ['Moderate', 'medium'], ['Recent', 'high']]
    : [['No data', 'none'], ['Low', 'low'], ['Medium', 'medium'], ['High', 'high']];
  return (
    <div className="anatomy-legend" aria-label="Heatmap legend">
      <span className="anatomy-legend__title">{METRIC_LABEL[metric]} legend</span>
      {items.map(([label, key]) => (
        <span key={key} className="anatomy-legend__item"><span className={`anatomy-level anatomy-level--${key}`} aria-hidden="true" />{label}</span>
      ))}
      <span className="anatomy-legend__note">Colors are from training logs; not a medical recovery measurement.</span>
    </div>
  );
}

function MuscleDetail({ muscle, metric, rangeLabel, onSelectSession }) {
  if (!muscle) {
    return (
      <div className="anatomy-detail">
        <h3 className="anatomy-detail__title">Muscle detail</h3>
        <p className="ui-dim">Select a muscle region to see metric, last trained date, contributing exercises, and sessions.</p>
      </div>
    );
  }
  const stat = muscle.stat;
  const exercises = stat?.contributing_exercises || [];
  const sessions = stat?.contributing_sessions || [];
  return (
    <div className="anatomy-detail">
      <div className="anatomy-detail__head">
        <div>
          <h3 className="anatomy-detail__title">{muscle.label}</h3>
          <div className="ui-dim">{muscle.group} · {muscle.view} view · {METRIC_LABEL[metric]} · {rangeLabel}</div>
        </div>
      </div>
      <div className="anatomy-detail__stats">
        <DetailStat label="Working sets" value={stat ? Number(stat.sets || 0).toFixed(Number(stat.sets) % 1 ? 1 : 0) : '0'} />
        <DetailStat label="Volume" value={stat ? `${Math.round(stat.volume_kg || 0).toLocaleString()} kg` : '0 kg'} />
        <DetailStat label="Frequency" value={stat ? `${stat.frequency || 0} sessions` : '0 sessions'} />
        <DetailStat label="Last trained" value={stat?.last_trained || 'No data'} />
      </div>

      <div className="anatomy-detail__section">
        <div className="anatomy-detail__section-title">Contributing exercises</div>
        {exercises.length ? <div className="anatomy-detail__list">
          {exercises.map((ex) => (
            <div key={ex.name} className="anatomy-detail__item">
              <div className="anatomy-detail__item-main"><strong>{ex.name}</strong><span className="ui-dim">{ex.frequency} sessions · last {ex.last_trained || '-'}</span></div>
              <div className="anatomy-detail__item-metric">{Number(ex.sets || 0).toFixed(Number(ex.sets) % 1 ? 1 : 0)} sets · {Math.round(ex.volume_kg || 0).toLocaleString()} kg</div>
            </div>
          ))}
        </div> : <div className="ui-dim">No contributing exercises in this range.</div>}
      </div>

      <div className="anatomy-detail__section">
        <div className="anatomy-detail__section-title">Contributing sessions</div>
        {sessions.length ? <div className="anatomy-detail__list">
          {sessions.map((s) => (
            <button key={s.date} type="button" className="anatomy-detail__item anatomy-detail__item--link" onClick={() => onSelectSession?.(s.date)}>
              <div className="anatomy-detail__item-main"><strong>{s.date}</strong><span className="ui-dim">{s.exercise_count} exercises</span></div>
              <div className="anatomy-detail__item-metric">{Number(s.sets || 0).toFixed(Number(s.sets) % 1 ? 1 : 0)} sets · {Math.round(s.volume_kg || 0).toLocaleString()} kg</div>
            </button>
          ))}
        </div> : <div className="ui-dim">No contributing sessions in this range.</div>}
      </div>
    </div>
  );
}

function DetailStat({ label, value }) {
  return <div className="anatomy-detail__stat"><span className="ui-dim">{label}</span><strong>{value}</strong></div>;
}
