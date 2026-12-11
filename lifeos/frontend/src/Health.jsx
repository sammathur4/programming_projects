import { useEffect, useState } from "react";
import { getHealthStatus } from "./api";
import { useApp, get } from "./mission/store";
import { clearQueue } from "./mission/api";
import Interests from "./Interests";
import { Banner, Button, Field, Input, Panel, SectionTitle, Spinner, Stat, StatGrid } from "./ui";
import { getPageCache, setPageCache } from "./pageCache";
import "./core.css";

function MissionConnection() {
  const { base, setServer, resetServer, sync, pending, refresh } = useApp();
  const [url, setUrl] = useState(base);
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("ok");
  const say = (m, t = "ok") => { setMsg(m); setTone(t); };
  const test = async () => { try { await get("/mission-api/settings/"); say("Connected to Mission API"); } catch (e) { say(`Connection failed: ${e.message}`, "error"); } };
  const doSync = async () => { const r = await sync(); say(`Sync: ${r.ok} ok, ${r.failed} failed, ${r.remaining} remaining`); };
  return (
    <Panel title="Mission connection" subtitle="API server, sync, and queue">
      <div className="ui-stack">
        <StatGrid>
          <Stat label="API base" value={base || window.location.origin} />
          <Stat label="Queued actions" value={pending} tone={pending ? "warn" : undefined} />
        </StatGrid>
        {msg && <Banner tone={tone} onDismiss={() => setMsg("")}>{msg}</Banner>}
        <Field label="Base URL" htmlFor="health-base-url" hint="Empty = same origin. Set when API runs on another host/port.">
          <Input id="health-base-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={window.location.origin} />
        </Field>
        <div className="m-actions">
          <Button variant="primary" onClick={() => { setServer(url); say("Base URL saved"); }}>Save URL</Button>
          <Button onClick={() => { resetServer(); setUrl(window.location.origin); say("Using current origin"); }}>Use origin</Button>
          <Button onClick={test}>Test connection</Button>
          <Button onClick={doSync} disabled={!pending}>Sync now</Button>
          <Button variant="danger" onClick={() => { clearQueue(); refresh(); say("Queue cleared", "warn"); }} disabled={!pending}>Clear queue</Button>
        </div>
      </div>
    </Panel>
  );
}

export default function Health() {
  const cache = getPageCache("health");
  const [d, setD] = useState(cache?.d || null);
  const [err, setErr] = useState("");
  const load = async () => { try { const next = await getHealthStatus(); setD(next); setPageCache("health", { d: next }); setErr(""); } catch (e) { setErr(e.message); } };
  useEffect(() => { if (!cache) load(); }, []);

  return (
    <div className="ui-stack">
      {err && <Banner tone="error">{err}</Banner>}
      <Panel title="App health" subtitle="Local system status" actions={<Button variant="ghost" size="sm" onClick={load}>Refresh</Button>}>
        {!d && !err ? <div className="int-wait"><Spinner /><span>Loading health…</span></div> : d && <>
          <StatGrid className="health-stats">
            {Object.entries(d.db || {}).map(([k, v]) => <Stat key={k} label={k.replace("_", " ")} value={v} />)}
          </StatGrid>
          <p className="health-scans ui-muted">
            Last local scan: <strong>{d.scans?.local_last || "never"}</strong>{" · "}Last PDF scan: <strong>{d.scans?.pdf_last || "never"}</strong>
          </p>
          <SectionTitle>grow_catalog log tail</SectionTitle>
          <pre className="health-log">{d.grow_log_tail || "No log found."}</pre>
        </>}
      </Panel>
      <MissionConnection />
      <Panel title="Feed & Interests" subtitle="Topics and preferences for your feed"><Interests /></Panel>
    </div>
  );
}
