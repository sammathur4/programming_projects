import { useEffect, useState } from "react";
import { getHealthStatus } from "./api";

export default function Health() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const load = async () => { try { setD(await getHealthStatus()); setErr(""); } catch(e){ setErr(e.message); } };
  useEffect(() => { load(); }, []);
  return (
    <section className="local-files">
      {err && <div className="error" role="alert"><span>{err}</span></div>}
      <div className="panel">
        <header><div><h2>Health</h2><p className="meta">Local system status</p></div><div className="row-actions"><button className="ghost" onClick={load}>Refresh</button></div></header>
        {d && <>
          <div className="local-stats-grid">
            {Object.entries(d.db||{}).map(([k,v]) => <div key={k} className="tile"><span>{k.replace("_"," ")}</span><strong>{v}</strong></div>)}
          </div>
          <p className="meta" style={{marginTop:12}}>Last local scan: {d.scans?.local_last || "never"} · Last PDF scan: {d.scans?.pdf_last || "never"}</p>
          <h3 className="subheading" style={{marginTop:16}}>grow_catalog log tail</h3>
          <pre style={{whiteSpace:"pre-wrap",fontSize:12,color:"var(--dim)",maxHeight:260,overflow:"auto",margin:0}}>{d.grow_log_tail || "No log found."}</pre>
        </>}
      </div>
    </section>
  );
}
