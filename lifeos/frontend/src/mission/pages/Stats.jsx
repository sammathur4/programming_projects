import { useEffect, useState } from 'react';
import { get } from '../store';
import { Banner, Card, Empty, Panel, Pill, Skeleton, Stat, StatGrid, Tabs } from '../../ui';
import { getPageCache, setPageCache } from '../../pageCache';
import '../mission.css';

const RANGES = [7, 14, 30, 90];
const LABELS = {
  most_consistent: 'Most consistent', improving: 'Improving', declining: 'Declining',
  attention: 'Needs attention', best_day: 'Best day', week_compare: 'Week on week', longest: 'Longest streak',
};
const MARK = { improving: '↑', declining: '↓', attention: '!', most_consistent: '★', longest: '◆' };
const insightLabel = (kind) => LABELS[kind] || String(kind || 'Insight').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const insightTone = (kind) => (kind === 'declining' || kind === 'attention' ? 'bad' : kind === 'improving' || kind === 'most_consistent' || kind === 'longest' ? 'ok' : 'accent');
const pct = (n) => `${Math.round(Number(n || 0))}%`;

function Insight({ item }) {
  const kind = item.kind || item.type || 'insight';
  const body = item.text || item.body || item.message || '';
  return (
    <Card className={`m-insight m-insight--${insightTone(kind)}`}>
      <span className="m-insight__mark" aria-hidden="true">{MARK[kind] || '•'}</span>
      <div className="m-insight__body">
        <div className="m-insight__head"><strong>{insightLabel(kind)}</strong><Pill tone={insightTone(kind)}>{insightTone(kind) === 'bad' ? 'watch' : 'signal'}</Pill></div>
        <p>{body}</p>
      </div>
    </Card>
  );
}

export default function Stats() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [extra, setExtra] = useState({ fitness: null, study: null, weight: null, goals: null });
  useEffect(() => {
    const key = `m-stats-${days}`;
    const c = getPageCache(key);
    if (c) { setData(c.data); setLoading(false); setError(''); }
    else { setLoading(true); setError(''); }
    get(`/mission-api/habit-analytics/?days=${days}`)
      .then((r) => { setData(r); setPageCache(key, { data: r }); })
      .catch(() => { setData(null); setError('Failed to load analytics'); })
      .finally(() => setLoading(false));
  }, [days]);
  useEffect(() => {
    Promise.all([
      get('/mission-api/fitness/analytics/').catch(() => null),
      get('/mission-api/study/analytics/').catch(() => null),
      get('/mission-api/weight-insights/').catch(() => null),
      get('/mission-api/objectives/').catch(() => null),
    ]).then(([f, s, w, g]) => setExtra({ fitness: f, study: s, weight: w, goals: g }));
  }, []);

  const s = data?.summary || {};
  const habits = data?.habits || [];
  const insights = data?.insights || data?.summary_insights || [];

  return (
    <div className="m-page">
      <header className="m-head">
        <div className="m-head__titles"><span className="m-head__eyebrow">Mission 2026</span><h2 className="m-head__title">Body Mission Stats</h2></div>
        <Tabs items={RANGES.map((d) => ({ id: d, label: `${d}d` }))} value={days} onChange={setDays} label="Stats range" />
      </header>
      <StatGrid>
        <Stat label="Overall" value={pct(s.overall ?? s.overall_rate)} tone="accent" />
        <Stat label="Last 7d" value={pct(s.last_7 ?? s.last7_rate)} />
        <Stat label="Last 30d" value={pct(s.last_30 ?? s.last30_rate)} />
        <Stat label="Best streak" value={s.best_streak ?? '-'} />
      </StatGrid>
      <Panel title="Cross-domain snapshot" subtitle="Fitness, study, weight and goals">
        <StatGrid>
          <Stat label="Workout days" value={extra.fitness?.workout_days ?? '-'} />
          <Stat label="Study hours" value={extra.study?.total_hours ?? '-'} />
          <Stat label="Weight now" value={extra.weight?.weight_kg ?? '-'} />
          <Stat label="Goals avg" value={Array.isArray(extra.goals) && extra.goals.length ? `${Math.round(extra.goals.reduce((a, g) => a + Number(g.progress_pct || 0), 0) / extra.goals.length)}%` : '-'} />
        </StatGrid>
      </Panel>
      {error && <Banner tone="error" onDismiss={() => setError('')}>{error}</Banner>}
      {loading ? <Skeleton count={4} /> : (
        <div className="ui-stack">
          <Panel title="Insights" subtitle={`What the last ${days} days are telling you`}
            actions={<Pill tone="accent">{insights.length} signals</Pill>}>
            {insights.length ? (
              <div className="m-insights">{insights.map((i, idx) => <Insight key={i.kind || idx} item={i} />)}</div>
            ) : <Empty title="No insights yet" hint="Log a few habits to generate signals." />}
          </Panel>
          <Panel title="Habits"
            subtitle={`${habits.length} tracked · ${s.done_today ?? 0} done, ${s.pending_today ?? 0} pending, ${s.skipped_today ?? 0} skipped today`}>
            <div className="ui-table--scroll">
              <table className="ui-table">
                <thead><tr><th>Habit</th><th>Rate</th><th>Streak</th><th>Change</th></tr></thead>
                <tbody>{habits.map((h) => (
                  <tr key={h.id || h.name}>
                    <td>{h.emoji || ''} {h.name}</td>
                    <td>{pct(h.rate ?? h.completion)}</td>
                    <td>{h.streak ?? '-'}</td>
                    <td>{h.change != null ? `${h.change > 0 ? '+' : ''}${Math.round(h.change)}%` : '-'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {!habits.length && <Empty title="No analytics" hint="No habit data for this range." />}
          </Panel>
        </div>
      )}
    </div>
  );
}
