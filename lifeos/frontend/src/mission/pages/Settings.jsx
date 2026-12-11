import { useState } from 'react';
import { useApp, get } from '../store';
import { clearQueue } from '../api';
import Interests from '../../Interests';
import { Banner, Button, Empty, Field, Input, Panel, Pill, Stat, StatGrid, Tabs } from '../../ui';
import { getHashParam, setHashParams } from '../../hashParams';
import '../mission.css';

function MissionSettings() {
  const { base, setServer, resetServer, sync, pending, refresh } = useApp();
  const [url, setUrl] = useState(base);
  const [msg, setMsg] = useState('');
  const [tone, setTone] = useState('ok');
  const say = (m, t = 'ok') => { setMsg(m); setTone(t); };
  const test = async () => { try { await get('/mission-api/settings/'); say('Connected to Mission API'); } catch (e) { say(`Connection failed: ${e.message}`, 'error'); } };
  const doSync = async () => { const r = await sync(); say(`Sync: ${r.ok} ok, ${r.failed} failed, ${r.remaining} remaining`); };
  return (
    <div className="ui-stack">
      <StatGrid>
        <Stat label="API base" value={base || window.location.origin} />
        <Stat label="Queued actions" value={pending} tone={pending ? 'warn' : undefined} />
      </StatGrid>
      {msg && <Banner tone={tone} onDismiss={() => setMsg('')}>{msg}</Banner>}
      <Panel title="Connection" subtitle="Mission API server and sync">
        <Field label="Base URL" htmlFor="set-url" hint="Empty = same origin. Set when API runs on another host/port.">
          <Input id="set-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={window.location.origin} />
        </Field>
        <div className="m-actions">
          <Button variant="primary" onClick={() => { setServer(url); say('Base URL saved'); }}>Save URL</Button>
          <Button onClick={() => { resetServer(); setUrl(window.location.origin); say('Using current origin'); }}>Use origin</Button>
          <Button onClick={test}>Test connection</Button>
          <Button onClick={doSync} disabled={!pending}>Sync now</Button>
          <Button variant="danger" onClick={() => { clearQueue(); refresh(); say('Queue cleared', 'warn'); }} disabled={!pending}>Clear queue</Button>
        </div>
      </Panel>
    </div>
  );
}

export default function Settings() {
  const [tab, _setTab] = useState(() => { const t = getHashParam('tab'); return ['mission','feed'].includes(t) ? t : 'mission'; });
  const setTab = (t) => { _setTab(t); setHashParams({ tab: t === 'mission' ? null : t }); };
  return (
    <div className="m-page">
      <header className="m-head">
        <div className="m-head__titles"><span className="m-head__eyebrow">Mission 2026</span><h2 className="m-head__title">Settings</h2></div>
        <div className="m-head__side"><Pill tone="accent">All settings</Pill></div>
      </header>
      <Tabs items={[{ id: 'mission', label: 'Mission & API' }, { id: 'feed', label: 'Feed & Interests' }]} value={tab} onChange={setTab} label="Settings sections" />
      {tab === 'mission' && <MissionSettings />}
      {tab === 'feed' && <Interests />}
    </div>
  );
}
