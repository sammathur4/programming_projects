import { useState } from 'react';
import { useApp, get } from '../store';
import { clearQueue } from '../api';
export default function Settings() {
    const { settings, saveSetting, base, setServer, resetServer, sync, pending, refresh } = useApp();
    const [url, setUrl] = useState(base);
    const [msg, setMsg] = useState('');
    const [k, setK] = useState('');
    const [v, setV] = useState('');
    const test = async () => { try {
        await get('/mission-api/settings/');
        setMsg('Connected');
    }
    catch (e) {
        setMsg('Failed: ' + e.message);
    } };
    const saveKV = async () => { if (!k)
        return; await saveSetting(k, v); setK(''); setV(''); setMsg('Saved'); };
    const doSync = async () => { const r = await sync(); setMsg(`Synced ok=${r.ok} failed=${r.failed} remaining=${r.remaining}`); };
    const entries = Object.entries(settings || {});
    return <div className="grid" style={{ gap: 16 }}>
    <div className="card pad">
      <h3>Server / Sync</h3>
      <div className="row"><input value={url} onChange={e => setUrl(e.target.value)} placeholder="http://localhost:8000"/><button className="btn primary" onClick={() => { setServer(url); setMsg('Saved base URL'); }}>Save</button><button className="btn" onClick={() => { resetServer(); setUrl(window.location.origin); setMsg('Reset to auto'); }}>Auto</button><button className="btn" onClick={test}>Test</button></div>
      <div className="row" style={{ marginTop: 12 }}><button className="btn" onClick={doSync}>Sync now ({pending})</button><button className="btn danger" onClick={() => { clearQueue(); refresh(); setMsg('Queue cleared'); }}>Clear queue</button></div>
      {msg && <div className="muted" style={{ marginTop: 10 }}>{msg}</div>}
    </div>
    <div className="card pad">
      <h3>Settings</h3>
      <div className="row" style={{ marginBottom: 12 }}><input placeholder="key" value={k} onChange={e => setK(e.target.value)}/><input placeholder="value" value={v} onChange={e => setV(e.target.value)}/><button className="btn primary" onClick={saveKV}>Save</button></div>
      <table><thead><tr><th>Key</th><th>Value</th></tr></thead><tbody>
        {entries.map(([key, val]) => <tr key={key}><td>{key}</td><td><input defaultValue={String(val)} onBlur={e => { if (String(val) !== e.target.value)
        saveSetting(key, e.target.value); }}/></td></tr>)}
        {!entries.length && <tr><td colSpan={2} className="muted">No settings</td></tr>}
      </tbody></table>
    </div>
  </div>;
}
