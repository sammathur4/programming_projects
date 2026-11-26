import { useCallback, useEffect, useRef, useState } from "react";
import { createContentLanguage, createContentRegion, createTopic, deleteContentLanguage, deleteContentRegion, deleteTopic, getContentLanguages, getContentRegions, getSuggestions, getTopics, refreshSuggestions, suggestionAction, updateContentLanguage, updateContentRegion, updateTopic } from "./api";

const fmt = (n) => n.toLocaleString("en-IN");
const pct = (x) => `${(x * 100).toFixed(1)}%`;
function ago(iso) {
  if (!iso) return "never";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`; return `${Math.floor(s / 86400)}d ago`;
}

function Tiles({ summary }) {
  return (
    <div className="tiles">
      <div className="tile"><span>Interests</span><strong>{summary.topics}</strong></div>
      <div className="tile"><span>Active</span><strong>{summary.active}</strong></div>
      <div className="tile"><span>Videos</span><strong>{fmt(summary.videos)}</strong></div>
      <div className="tile accent"><span>CTR</span><strong>{pct(summary.ctr)}</strong></div>
      <div className="tile"><span>Votes</span><strong>👍 {summary.up} 👎 {summary.down}</strong></div>
    </div>
  );
}


function PrefPanel({ title, items, onAdd, onToggle, onDelete, codeLabel, codePlaceholder }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  return (
    <div className="panel">
      <header><div><h2>{title}</h2><p className="meta">{items.filter(x=>x.active).length} active · {items.length} total</p></div></header>
      <form className="add-form" onSubmit={e=>{e.preventDefault(); if(!code.trim()||!name.trim()) return; onAdd(code.trim(), name.trim()); setCode(""); setName("");}}>
        <input placeholder={codePlaceholder} value={code} onChange={e=>setCode(e.target.value)} aria-label={codeLabel} />
        <input placeholder="Name" value={name} onChange={e=>setName(e.target.value)} aria-label="Name" />
        <button className="primary" disabled={!code.trim()||!name.trim()}>add</button>
      </form>
      <div className="interest-cards">
        {items.map(x => (
          <article key={x.id} className={`interest-card${x.active ? "" : " off"}`}>
            <div className="interest-card-main"><div className="interest-card-title"><strong>{x.name}</strong><span className="src">{x.code}</span></div></div>
            <div className="row-actions">
              <span className={`status-label ${x.active ? "on" : "off"}`}>{x.active ? "On" : "Off"}</span>
              <button className={`toggle${x.active?" on":""}`} aria-pressed={x.active} aria-label={x.active ? `Turn ${x.name} off` : `Turn ${x.name} on`} onClick={()=>onToggle(x)}><span /></button>
              <button className="ghost danger" onClick={()=>{ if(window.confirm(`Delete ${x.name}?`)) onDelete(x.id); }}>✕</button>
            </div>
          </article>
        ))}
        {items.length === 0 && <p className="meta">None yet.</p>}
      </div>
    </div>
  );
}

export default function Interests() {
  const [data, setData] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [sugTotal, setSugTotal] = useState(0);
  const [sugDone, setSugDone] = useState(false);
  const [sugLoading, setSugLoading] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [mining, setMining] = useState(false);
  const [error, setError] = useState("");
  const [showMore, setShowMore] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("impressions");
  const [showInterests, setShowInterests] = useState(true);
  const [langs, setLangs] = useState([]);
  const [regions, setRegions] = useState([]);
  const sugNext = useRef(0);
  const sugLoadingRef = useRef(false);
  const sugDoneRef = useRef(false);
  const sugReq = useRef(0);
  const sugSentinel = useRef(null);
  const autoMined = useRef(false);
  const endMinedTotal = useRef(-1);

  const loadTopics = useCallback(async () => {
    const t = await getTopics();
    setData(t);
  }, []);

  const loadSuggestions = useCallback(async (reset = false) => {
    if (sugLoadingRef.current) return;
    if (!reset && sugDoneRef.current) return;
    const req = ++sugReq.current;
    sugLoadingRef.current = true;
    setSugLoading(true);
    if (reset) { sugNext.current = 0; sugDoneRef.current = false; setSugDone(false); }
    const off = reset ? 0 : sugNext.current;
    let shouldMine = false;
    try {
      const d = await getSuggestions(24, off);
      if (req !== sugReq.current) return;
      sugNext.current = d.next;
      setSugTotal(d.total);
      setSuggestions((prev) => reset ? d.suggestions : [...prev, ...d.suggestions]);
      const done = d.next >= d.total;
      sugDoneRef.current = done;
      setSugDone(done);
      if (reset && d.total === 0 && !autoMined.current) { autoMined.current = true; shouldMine = true; }
      else if (done && d.total > 0 && endMinedTotal.current !== d.total) { endMinedTotal.current = d.total; shouldMine = true; }
    } catch (e) { if (req === sugReq.current) setError(e.message); }
    finally { if (req === sugReq.current) { sugLoadingRef.current = false; setSugLoading(false); } }
    if (shouldMine) {
      setMining(true);
      try { await refreshSuggestions(); await loadSuggestions(true); }
      catch (e) { setError(e.message); }
      finally { setMining(false); }
    }
  }, []);

  const loadPrefs = useCallback(async () => {
    try { const [l,r] = await Promise.all([getContentLanguages(), getContentRegions()]); setLangs(l.languages||[]); setRegions(r.regions||[]); } catch {}
  }, []);
  const load = useCallback(async () => {
    try {
      await Promise.all([loadTopics(), loadSuggestions(true), loadPrefs()]);
      setError("");
    } catch (e) { setError(e.message); }
  }, [loadTopics, loadSuggestions, loadPrefs]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const el = sugSentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !sugLoadingRef.current && !sugDoneRef.current) loadSuggestions(false);
    }, { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [sugDone, loadSuggestions, suggestions.length]);

  const run = async (fn) => { setBusy(true); try { await fn(); await Promise.all([loadTopics(), loadSuggestions(true)]); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const add = async (e) => { e.preventDefault(); const v = text.trim(); if (!v) return; await run(async () => { await createTopic(v, 2); setText(""); }); };
  const mine = async () => { setMining(true); try { const r = await refreshSuggestions(); if (r.note) setError(r.note); await loadSuggestions(true); } catch (e) { setError(e.message); } finally { setMining(false); } };
  const addLang = async (code,name) => { try { await createContentLanguage({code,name,active:true}); loadPrefs(); } catch(e){ setError(e.message); } };
  const toggleLang = async (x) => { try { await updateContentLanguage(x.id,{active:!x.active}); loadPrefs(); } catch(e){ setError(e.message); } };
  const delLang = async (id) => { try { await deleteContentLanguage(id); loadPrefs(); } catch(e){ setError(e.message); } };
  const addRegion = async (code,name) => { try { await createContentRegion({code,name,active:true}); loadPrefs(); } catch(e){ setError(e.message); } };
  const toggleRegion = async (x) => { try { await updateContentRegion(x.id,{active:!x.active}); loadPrefs(); } catch(e){ setError(e.message); } };
  const delRegion = async (id) => { try { await deleteContentRegion(id); loadPrefs(); } catch(e){ setError(e.message); } };

  if (!data) return <div className="panel"><p className="meta">{error || "Loading interests…"}</p></div>;

  const sorter = { impressions: (a,b)=>b.impressions-a.impressions, ctr:(a,b)=>b.ctr-a.ctr, videos:(a,b)=>b.videos-a.videos, name:(a,b)=>a.text.localeCompare(b.text) }[sort] || ((a,b)=>b.impressions-a.impressions);
  const rows = data.topics.filter((t) => t.text.toLowerCase().includes(query.toLowerCase())).sort(sorter);

  return (
    <section className="interests">
      {error && <div className="error" role="alert"><span>{error}</span><button className="ghost" onClick={() => setError("")}>dismiss</button></div>}

      <div className="panel">
        <header>
          <div><h2>Interests</h2><p className="meta">{data.summary.active} active · {fmt(data.summary.videos)} videos</p></div>
          <div className="row-actions">
            <button className="ghost" onClick={() => setShowInterests(s => !s)}>{showInterests ? "Collapse" : "Expand"}</button>
            <button className="ghost" onClick={() => setShowMore((s) => !s)}>{showMore ? "Hide stats" : "Show more"}</button>
          </div>
        </header>

        {showInterests && <>
          <form className="add-form" onSubmit={add}>
            <input placeholder="new interest (max 2 words)…" value={text} onChange={(e) => setText(e.target.value)} maxLength={60} aria-label="New interest" />
            <button className="primary" disabled={busy || !text.trim()}>add</button>
          </form>

          <div className="interest-cards">
            {rows.map((t) => (
              <article key={t.id} className={`interest-card${t.active ? "" : " off"}`}>
                <div className="interest-card-main">
                  <div className="interest-card-title">
                    <strong>{t.text}</strong>
                    {t.source !== "manual" && <span className="src">{t.source}</span>}
                  </div>
                  <p className="meta">{fmt(t.videos)} videos · {fmt(t.unseen)} freshly brewed</p>
                </div>
                <div className="row-actions">
                  <span className={`status-label ${t.active ? "on" : "off"}`}>{t.active ? "On" : "Off"}</span>
                  <button className={`toggle${t.active ? " on" : ""}`} aria-pressed={t.active} aria-label={t.active ? "Turn interest off" : "Turn interest on"} disabled={busy} onClick={() => run(() => updateTopic(t.id, { active: !t.active }))}><span /></button>
                  <button className="ghost danger" disabled={busy} aria-label="Delete interest" onClick={() => { if (window.confirm(`Delete “${t.text}”?`)) run(() => deleteTopic(t.id)); }}>✕</button>
                </div>
              </article>
            ))}
            {rows.length === 0 && <p className="meta">No interests found.</p>}
          </div>
        </>}
      </div>

      <div className="panel">
        <header>
          <div><h2>Suggested Interest Keywords</h2><p className="meta">from liked/disliked videos, trending in your pool, and what you might like{sugTotal ? ` · ${sugTotal} suggestions` : ""}{mining || sugLoading ? " · loading…" : ""}</p></div>
        </header>
        {suggestions.length === 0 && !sugLoading && !mining ? <p className="meta"><span className="spinner" style={{marginRight:8}} />Finding suggestions for you…</p> : (
          <>
            {suggestions.length === 0 && (sugLoading || mining) && <p className="meta"><span className="spinner" style={{marginRight:8}} />Finding suggestions for you…</p>}
            <div className="suggestions-grid">
              {suggestions.map((s) => (
                <div key={s.id} className="suggestion-chip">
                  <div className="suggestion-main">
                    <strong>{s.text}</strong>
                    <span className="meta">{s.evidence}</span>
                  </div>
                  <div className="row-actions">
                    <button className="primary" disabled={busy} onClick={() => run(() => suggestionAction(s.id, "accept"))}>Add</button>
                    <button className="ghost" disabled={busy} onClick={() => run(() => suggestionAction(s.id, "dismiss"))}>Dismiss</button>
                  </div>
                </div>
              ))}
            </div>
            <div ref={sugSentinel} className="sentinel" aria-live="polite">
              {(sugLoading || mining) && suggestions.length > 0 && <span className="spinner" />}
              {!sugLoading && !mining && sugDone && suggestions.length > 0 && <p className="meta">You're all caught up.</p>}
            </div>
          </>
        )}
      </div>

      {showMore && <>
        <Tiles summary={data.summary} />
        <div className="panel">
          <div className="toolbar">
            <input placeholder="filter…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter interests" />
            <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">
              <option value="impressions">most impressions</option>
              <option value="ctr">best CTR</option>
              <option value="videos">most videos</option>
              <option value="name">name</option>
            </select>
            <span className="meta">{rows.length} shown</span>
          </div>
          <table className="topic-table">
            <thead><tr><th>on</th><th>interest</th><th>videos</th><th>fresh</th><th>impressions</th><th>clicks</th><th>CTR</th><th>votes</th><th>fetched</th><th></th></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} className={t.active ? "" : "off"}>
                  <td data-label="Active"><div className="status-cell"><span className={`status-label ${t.active ? "on" : "off"}`}>{t.active ? "On" : "Off"}</span><button className={`toggle${t.active ? " on" : ""}`} aria-pressed={t.active} disabled={busy} onClick={() => run(() => updateTopic(t.id, { active: !t.active }))}><span /></button></div></td>
                  <td className="name-cell" data-label="Interest">{t.text}{t.source !== "manual" && <span className="src">{t.source}</span>}</td>
                  <td className="num" data-label="Videos">{fmt(t.videos)}</td>
                  <td className="num" data-label="Freshly brewed">{fmt(t.unseen)}</td>
                  <td className="num" data-label="Impressions">{fmt(t.impressions)}</td>
                  <td className="num" data-label="Clicks">{fmt(t.clicks)}</td>
                  <td className="num" data-label="CTR">{t.impressions >= 10 ? <>{pct(t.ctr)}</> : <span className="muted">—</span>}</td>
                  <td className="num" data-label="Votes">👍 {t.up} · 👎 {t.down}</td>
                  <td className="muted" data-label="Fetched">{ago(t.last_fetched)}</td>
                  <td data-label="Actions"><button className="ghost danger" disabled={busy} onClick={() => { if (window.confirm(`Delete “${t.text}”?`)) run(() => deleteTopic(t.id)); }}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
      <PrefPanel title="Content Languages" items={langs} onAdd={addLang} onToggle={toggleLang} onDelete={delLang} codeLabel="Language code" codePlaceholder="Code (e.g. en, hi, fr)" />
      <PrefPanel title="Content Regions" items={regions} onAdd={addRegion} onToggle={toggleRegion} onDelete={delRegion} codeLabel="Region code" codePlaceholder="Code (e.g. IN, US, FR)" />
    </section>
  );
}
