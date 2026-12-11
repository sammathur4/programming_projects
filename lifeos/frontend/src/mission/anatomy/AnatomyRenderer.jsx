import React from 'react';
import { MUSCLES, MUSCLE_GROUPS } from './taxonomy';
import AnatomySvg from './AnatomySvg';

const VIEWS = ['front', 'back'];

export default function AnatomyRenderer({ data, metric, selectedId, onSelect, view, onViewChange, colorFor }) {
  const muscles = VIEWS.includes(view) ? MUSCLES.filter((m) => m.view === view) : MUSCLES;
  return (
    <div className="anatomy-renderer">
      <div className="anatomy-view-tabs" role="tablist" aria-label="Anatomy view">
        {VIEWS.map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            className={`anatomy-view-tab${view === v ? ' is-active' : ''}`}
            onClick={() => onViewChange?.(v)}
          >
            {v === 'front' ? 'Front' : 'Back'}
          </button>
        ))}
      </div>

      <div className="anatomy-canvas">
        <AnatomySvg
          view={view}
          metric={metric}
          data={data}
          selectedId={selectedId}
          onSelect={onSelect}
          colorFor={colorFor}
        />
      </div>

      <div className="anatomy-region-list" aria-label="Selectable muscle regions">
        {MUSCLE_GROUPS.map((group) => {
          const items = muscles.filter((m) => m.group === group);
          if (!items.length) return null;
          return (
            <div key={group} className="anatomy-region-group">
              <div className="anatomy-region-group__title">{group}</div>
              <div className="anatomy-region-group__items">
                {items.map((m) => {
                  const stat = data?.muscles?.[m.id];
                  const value = metricValue(stat, metric);
                  const selected = selectedId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`anatomy-region${selected ? ' is-selected' : ''}`}
                      aria-pressed={selected}
                      aria-label={`${m.label}, ${value.label}`}
                      onClick={() => onSelect?.(m.id)}
                    >
                      <span className="anatomy-region__name">{m.label}</span>
                      <span className="anatomy-region__value">{value.text}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function metricValue(stat, metric) {
  if (!stat) return { text: 'No data', label: 'no data' };
  if (metric === 'volume') return { text: `${Math.round(stat.volume_kg || 0).toLocaleString()} kg`, label: `${Math.round(stat.volume_kg || 0)} kilograms volume` };
  if (metric === 'sets') return { text: `${Number(stat.sets || 0).toFixed(stat.sets % 1 ? 1 : 0)} sets`, label: `${stat.sets || 0} sets` };
  if (metric === 'frequency') return { text: `${stat.frequency || 0} sessions`, label: `${stat.frequency || 0} sessions` };
  const d = stat.days_since;
  if (d == null) return { text: 'No data', label: 'no data' };
  return { text: d === 0 ? 'Today' : `${d}d ago`, label: d === 0 ? 'trained today' : `last trained ${d} days ago` };
}
