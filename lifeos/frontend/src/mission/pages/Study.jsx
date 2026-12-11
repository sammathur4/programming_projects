import { useEffect, useRef, useState } from 'react';
import { get, post, patch, del, useApp } from '../store';
import { Banner, Button, Empty, Field, Input, Panel, ProgressBar, Select, Skeleton, Stat, StatGrid, Tabs, Textarea } from '../../ui';
import { getPageCache, setPageCache } from '../../pageCache';
import { getHashParam, setHashParams } from '../../hashParams';
import '../mission.css';

const TRACKS = ['pending', 'in_progress', 'completed'];
const blankRes = { name: '', subject: '', track: 'pending', exam: '', videos: 0, videos_done: 0 };

export default function Study() {
  const { date, setDate } = useApp();
  const [day, setDay] = useState(null);
  const [timerStart, setTimerStart] = useState(() => { const v = localStorage.getItem('study_timer_start'); return v ? Number(v) : null; });
  const [elapsed, setElapsed] = useState(0);
  const tickRef = useRef(null);
  useEffect(() => {
    if (tickRef.current) clearInterval(tickRef.current);
    if (timerStart) {
      const update = () => setElapsed(Math.floor((Date.now() - timerStart) / 1000));
      update();
      tickRef.current = setInterval(update, 1000);
    } else setElapsed(0);
    return () => { if (tickRef.current) clearInterval(tickRef.current); };
  }, [timerStart]);
  const startTimer = () => { const now = Date.now(); localStorage.setItem('study_timer_start', String(now)); setTimerStart(now); };
  const stopTimer = async () => {
    if (!timerStart) return;
    const mins = Math.round(elapsed / 60);
    localStorage.removeItem('study_timer_start');
    setTimerStart(null);
    if (mins > 0) {
      const cur = Number(day?.study_hours || day?.hours || 0);
      const next = (cur + mins / 60).toFixed(1);
      setDayField('study_hours', Number(next));
      await patch(`/mission-api/study/${date}/`, { study_hours: Number(next) });
      await post('/mission-api/study/activity/', { date, subject: 'Focus session', minutes: mins, output: 'timer' }).catch(() => {});
      setMsg(`Logged ${mins} min focus session`);
      load();
    }
  };
  const [resources, setResources] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [tab, _setTab] = useState(() => { const t = getHashParam('tab'); return TRACKS.includes(t) ? t : 'in_progress'; });
  const setTab = (t) => { _setTab(t); setHashParams({ tab: t === 'in_progress' ? null : t }); };
  const [resForm, setResForm] = useState(blankRes);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const load = async (dte = date) => {
    setError('');
    try {
      const [d, r, a] = await Promise.all([
        get(`/mission-api/study/${dte}/`).catch(() => null),
        get('/mission-api/resources/').catch(() => []),
        get('/mission-api/study/analytics/?days=60').catch(() => null),
      ]);
      const nextR = r.results || r || [];
      setDay(d); setResources(nextR); setAnalytics(a);
      setPageCache(`m-study-${dte}`, { day: d, resources: nextR, analytics: a });
    } catch (e) { setError(e.message || 'Failed to load study data'); }
    finally { setLoading(false); }
  };
  useEffect(() => {
    const c = getPageCache(`m-study-${date}`);
    if (c) { setDay(c.day); setResources(c.resources || []); setAnalytics(c.analytics); setLoading(false); setError(''); }
    else setLoading(true);
    load(date);
  }, [date]);
  const saveDay = async () => { await patch(`/mission-api/study/${date}/`, day || { date }); setMsg('Day saved'); load(); };
  const addRes = async () => {
    if (!resForm.name) return;
    await post('/mission-api/resources/', resForm);
    setResForm(blankRes); setMsg('Resource added'); load();
  };
  const move = async (id, track) => { await post(`/mission-api/resources/${id}/move/`, { track }); load(); };
  const removeRes = async (id) => { if (confirm('Delete resource?')) await del(`/mission-api/resources/${id}/`); load(); };
  const filtered = resources.filter((r) => r.track === tab);
  const s = analytics || {};
  const setRes = (key, value) => setResForm((f) => ({ ...f, [key]: value }));
  const setDayField = (key, value) => setDay((d) => ({ ...d, [key]: value }));

  return (
    <div className="m-page">
      <header className="m-head">
        <div className="m-head__titles"><span className="m-head__eyebrow">Mission 2026</span><h2 className="m-head__title">Study log</h2></div>
        <Input type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} className="m-date" />
      </header>
      <StatGrid>
        <Stat label="Hours" value={s.total_hours ?? day?.study_hours ?? 0} tone="accent" />
        <Stat label="AW" value={s.total_aw ?? day?.aw_count ?? 0} />
        <Stat label="MCQs" value={s.total_mcq ?? day?.mcq_count ?? 0} />
        <Stat label="Resources" value={resources.length} />
      </StatGrid>
      {msg && <Banner tone="ok" onDismiss={() => setMsg('')}>{msg}</Banner>}
      {error && <Banner tone="error" onDismiss={() => setError('')}>{error}</Banner>}
      {loading ? <Skeleton count={4} /> : (
        <>
          <div className="ui-split">
            <Panel title="Study day" subtitle={date}>
              <div className="m-form-grid">
                <Field label="Mode" htmlFor="s-mode"><Input id="s-mode" value={day?.mode || ''} onChange={(e) => setDayField('mode', e.target.value)} /></Field>
                <Field label="Hours" htmlFor="s-hours"><Input id="s-hours" type="number" step="0.5" value={day?.study_hours ?? 0} onChange={(e) => setDayField('study_hours', Number(e.target.value))} /></Field>
                <Field label="AW" htmlFor="s-aw"><Input id="s-aw" type="number" value={day?.aw_count ?? 0} onChange={(e) => setDayField('aw_count', Number(e.target.value))} /></Field>
                <Field label="MCQs" htmlFor="s-mcq"><Input id="s-mcq" type="number" value={day?.mcq_count ?? 0} onChange={(e) => setDayField('mcq_count', Number(e.target.value))} /></Field>
              </div>
              <Field label="Notes" htmlFor="s-notes"><Textarea id="s-notes" value={day?.notes || ''} onChange={(e) => setDayField('notes', e.target.value)} /></Field>
              <Button variant="primary" onClick={saveDay}>Save day</Button>
            </Panel>
            <Panel title="Add resource">
              <Field label="Name" htmlFor="r-name"><Input id="r-name" value={resForm.name} onChange={(e) => setRes('name', e.target.value)} /></Field>
              <div className="m-form-grid">
                <Field label="Subject" htmlFor="r-subject"><Input id="r-subject" value={resForm.subject || ''} onChange={(e) => setRes('subject', e.target.value)} /></Field>
                <Field label="Track" htmlFor="r-track">
                  <Select id="r-track" value={resForm.track} onChange={(e) => setRes('track', e.target.value)}>
                    {TRACKS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </Select>
                </Field>
              </div>
              <Button variant="primary" onClick={addRes}>Add</Button>
            </Panel>
          </div>
          <Panel title="Focus timer" subtitle="Durable across refresh">
            <div className="ui-row ui-row--between">
              <strong className="m-tap-count" style={{ fontSize: 32 }}>{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}</strong>
              {!timerStart ? <Button variant="primary" onClick={startTimer}>Start focus</Button> : <Button variant="danger" onClick={stopTimer}>Stop & log</Button>}
            </div>
            <p className="ui-dim" style={{ margin: 0 }}>Timer persists in this browser. Finishing logs minutes to today's study hours.</p>
          </Panel>
          <Panel title="Resources" subtitle="Move between tracks">
            <Tabs items={TRACKS.map((t) => ({ id: t, label: t, count: resources.filter((r) => r.track === t).length }))} value={tab} onChange={setTab} label="Resource track" />
            {filtered.length ? <div className="m-list">{filtered.map((r) => {
              const total = Number(r.videos) || 0; const done = Number(r.videos_done) || 0;
              const pct = total ? Math.round((done / total) * 100) : (r.track === 'completed' ? 100 : 0);
              return (
                <div className="m-item" key={r.id}>
                  <div className="m-item__main">
                    <div className="m-row m-row--between"><strong className="m-item__title">{r.name}</strong><span className="ui-dim">{pct}%</span></div>
                    <span className="ui-dim">{[r.subject, r.exam].filter(Boolean).join(' · ') || 'No subject'} · {done}/{total} videos</span>
                    <ProgressBar value={pct} label={`${r.name} progress`} tone={pct >= 100 ? 'ok' : undefined} />
                  </div>
                  <div className="m-actions">
                    {tab !== 'pending' && <Button size="sm" onClick={() => move(r.id, 'pending')}>Pending</Button>}
                    {tab !== 'in_progress' && <Button size="sm" onClick={() => move(r.id, 'in_progress')}>In progress</Button>}
                    {tab !== 'completed' && <Button size="sm" onClick={() => move(r.id, 'completed')}>Done</Button>}
                    <Button size="sm" variant="danger" onClick={() => removeRes(r.id)}>Delete</Button>
                  </div>
                </div>
              );
            })}</div> : <Empty title="No resources in this track" hint="Add a resource or move one here." />}
          </Panel>
        </>
      )}
    </div>
  );
}
