import { useCallback, useEffect, useRef, useState } from "react";
import {
  createContentLanguage, createContentRegion, createTopic,
  deleteContentLanguage, deleteContentRegion, deleteTopic,
  getContentLanguages, getContentRegions, getSuggestions, getTopics,
  refreshSuggestions, suggestionAction,
  updateContentLanguage, updateContentRegion, updateTopic,
} from "./api";
import {
  Banner, Button, Card, Empty, IconButton, Input, Panel, Pill,
  Select, Spinner, Stat, StatGrid, Toggle, Toolbar,
} from "./ui";
import "./core.css";

const fmt = (n) => n.toLocaleString("en-IN");
const pct = (x) => `${(x * 100).toFixed(1)}%`;

function ago(iso) {
  if (!iso) return "never";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

function Status({ active }) {
  return <Pill tone={active ? "ok" : "neutral"}>{active ? "On" : "Off"}</Pill>;
}

function SummaryTiles({ summary }) {
  return (
    <StatGrid className="int-stats">
      <Stat label="Interests" value={summary.topics} />
      <Stat label="Active" value={summary.active} />
      <Stat label="Videos" value={fmt(summary.videos)} />
      <Stat label="CTR" value={pct(summary.ctr)} tone="accent" />
      <Stat label="Votes" value={`👍 ${summary.up} 👎 ${summary.down}`} />
    </StatGrid>
  );
}

function InterestCard({ topic, busy, onToggle, onDelete }) {
  return (
    <Card className={`int-item${topic.active ? "" : " is-off"}`}>
      <div className="int-item__main">
        <div className="int-item__title">
          <strong>{topic.text}</strong>
          {topic.source !== "manual" && <Pill>{topic.source}</Pill>}
        </div>
        <p className="ui-dim">{fmt(topic.videos)} videos · {fmt(topic.unseen)} freshly brewed</p>
      </div>
      <div className="ui-row--between int-item__actions">
        <Status active={topic.active} />
        <div className="ui-row ui-row--tight">
          <Toggle checked={topic.active} onChange={() => onToggle(topic)}
            label={topic.active ? "Turn interest off" : "Turn interest on"} disabled={busy} />
          <IconButton label="Delete interest" variant="ghost" size="sm" className="int-del" disabled={busy}
            onClick={() => { if (window.confirm(`Delete “${topic.text}”?`)) onDelete(topic.id); }}>✕</IconButton>
        </div>
      </div>
    </Card>
  );
}

function SuggestionCard({ suggestion, busy, onAction }) {
  return (
    <Card className="int-sug">
      <div className="int-sug__main">
        <strong>{suggestion.text}</strong>
        <p className="ui-dim">{suggestion.evidence}</p>
      </div>
      <div className="ui-row int-sug__actions">
        <Button variant="primary" size="sm" disabled={busy}
          onClick={() => onAction(suggestion.id, "accept")}>Add</Button>
        <Button variant="ghost" size="sm" disabled={busy}
          onClick={() => onAction(suggestion.id, "dismiss")}>Dismiss</Button>
      </div>
    </Card>
  );
}

function PrefPanel({ title, items, onAdd, onToggle, onDelete, codeLabel, codePlaceholder }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const submit = (e) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return;
    onAdd(code.trim(), name.trim());
    setCode("");
    setName("");
  };
  return (
    <Panel title={title}
      subtitle={`${items.filter((x) => x.active).length} active · ${items.length} total`}
      className="int-pref">
      <form className="int-add" onSubmit={submit}>
        <Input placeholder={codePlaceholder} value={code} onChange={(e) => setCode(e.target.value)} aria-label={codeLabel} />
        <Input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" />
        <Button type="submit" variant="primary" size="sm" disabled={!code.trim() || !name.trim()}>add</Button>
      </form>
      <div className="int-pref__list">
        {items.map((x) => (
          <Card key={x.id} className={`int-pref-item${x.active ? "" : " is-off"}`}>
            <div className="int-item__title">
              <strong>{x.name}</strong>
              <Pill>{x.code}</Pill>
            </div>
            <div className="ui-row ui-row--tight">
              <Status active={x.active} />
              <Toggle checked={x.active} onChange={() => onToggle(x)}
                label={x.active ? `Turn ${x.name} off` : `Turn ${x.name} on`} />
              <IconButton label={`Delete ${x.name}`} variant="ghost" size="sm" className="int-del"
                onClick={() => { if (window.confirm(`Delete ${x.name}?`)) onDelete(x.id); }}>✕</IconButton>
            </div>
          </Card>
        ))}
        {items.length === 0 && <Empty title="None yet." />}
      </div>
    </Panel>
  );
}

function TopicTable({ rows, busy, query, setQuery, sort, setSort, onToggle, onDelete }) {
  return (
    <Panel title="Interest stats">
      <Toolbar>
        <Input placeholder="filter…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter interests" />
        <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">
          <option value="impressions">most impressions</option>
          <option value="ctr">best CTR</option>
          <option value="videos">most videos</option>
          <option value="name">name</option>
        </Select>
        <span className="ui-dim">{rows.length} shown</span>
      </Toolbar>
      <div className="int-table-scroll">
        <table className="ui-table int-table">
          <thead>
            <tr>
              <th>on</th><th>interest</th><th>videos</th><th>fresh</th>
              <th>impressions</th><th>clicks</th><th>CTR</th><th>votes</th>
              <th>fetched</th><th />
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id} className={t.active ? "" : "is-off"}>
                <td data-label="Active">
                  <div className="ui-row ui-row--tight">
                    <Status active={t.active} />
                    <Toggle checked={t.active} onChange={() => onToggle(t)}
                      label={t.active ? `Turn ${t.text} off` : `Turn ${t.text} on`} disabled={busy} />
                  </div>
                </td>
                <td className="int-name" data-label="Interest">
                  {t.text}{t.source !== "manual" && <span className="int-src ui-dim">{t.source}</span>}
                </td>
                <td className="num" data-label="Videos">{fmt(t.videos)}</td>
                <td className="num" data-label="Freshly brewed">{fmt(t.unseen)}</td>
                <td className="num" data-label="Impressions">{fmt(t.impressions)}</td>
                <td className="num" data-label="Clicks">{fmt(t.clicks)}</td>
                <td className="num" data-label="CTR">
                  {t.impressions >= 10 ? pct(t.ctr) : <span className="ui-muted">—</span>}
                </td>
                <td className="num" data-label="Votes">👍 {t.up} · 👎 {t.down}</td>
                <td className="ui-dim" data-label="Fetched">{ago(t.last_fetched)}</td>
                <td className="int-table__actions" data-label="Actions">
                  <IconButton label={`Delete ${t.text}`} variant="ghost" size="sm" className="int-del" disabled={busy}
                    onClick={() => { if (window.confirm(`Delete “${t.text}”?`)) onDelete(t.id); }}>✕</IconButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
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
    try {
      const [l, r] = await Promise.all([getContentLanguages(), getContentRegions()]);
      setLangs(l.languages || []);
      setRegions(r.regions || []);
    } catch {}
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

  const run = async (fn) => {
    setBusy(true);
    try { await fn(); await Promise.all([loadTopics(), loadSuggestions(true)]); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const add = async (e) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    await run(async () => { await createTopic(v, 2); setText(""); });
  };

  const addLang = async (code, name) => { try { await createContentLanguage({ code, name, active: true }); loadPrefs(); } catch (e) { setError(e.message); } };
  const toggleLang = async (x) => { try { await updateContentLanguage(x.id, { active: !x.active }); loadPrefs(); } catch (e) { setError(e.message); } };
  const delLang = async (id) => { try { await deleteContentLanguage(id); loadPrefs(); } catch (e) { setError(e.message); } };
  const addRegion = async (code, name) => { try { await createContentRegion({ code, name, active: true }); loadPrefs(); } catch (e) { setError(e.message); } };
  const toggleRegion = async (x) => { try { await updateContentRegion(x.id, { active: !x.active }); loadPrefs(); } catch (e) { setError(e.message); } };
  const delRegion = async (id) => { try { await deleteContentRegion(id); loadPrefs(); } catch (e) { setError(e.message); } };

  if (!data) return (
    <div className="int-root">
      {error ? <Banner tone="error">{error}</Banner> : (
        <Panel><div className="int-wait"><Spinner /><span>Loading interests…</span></div></Panel>
      )}
    </div>
  );

  const sorter = {
    impressions: (a, b) => b.impressions - a.impressions,
    ctr: (a, b) => b.ctr - a.ctr,
    videos: (a, b) => b.videos - a.videos,
    name: (a, b) => a.text.localeCompare(b.text),
  }[sort] || ((a, b) => b.impressions - a.impressions);
  const rows = data.topics.filter((t) => t.text.toLowerCase().includes(query.toLowerCase())).sort(sorter);

  const sugSubtitle = "from liked/disliked videos, trending in your pool, and what you might like"
    + (sugTotal ? ` · ${sugTotal} suggestions` : "")
    + (mining || sugLoading ? " · loading…" : "");

  return (
    <section className="int-root">
      {error && <Banner tone="error" onDismiss={() => setError("")}>{error}</Banner>}

      <Panel title="Interests"
        subtitle={`${data.summary.active} active · ${fmt(data.summary.videos)} videos`}
        className="int-surface"
        actions={<>
          <Button variant="ghost" size="sm" onClick={() => setShowInterests((s) => !s)}>
            {showInterests ? "Collapse" : "Expand"}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setShowMore((s) => !s)}>
            {showMore ? "Hide stats" : "Show more"}
          </Button>
        </>}>
        {showInterests && <>
          <form className="int-add" onSubmit={add}>
            <Input placeholder="new interest (max 2 words)…" value={text}
              onChange={(e) => setText(e.target.value)} maxLength={60} aria-label="New interest" />
            <Button type="submit" variant="primary" disabled={busy || !text.trim()}>add</Button>
          </form>
          <div className="int-items">
            {rows.map((t) => (
              <InterestCard key={t.id} topic={t} busy={busy}
                onToggle={(item) => run(() => updateTopic(item.id, { active: !item.active }))}
                onDelete={(id) => run(() => deleteTopic(id))} />
            ))}
            {rows.length === 0 && <Empty title="No interests found." />}
          </div>
        </>}
      </Panel>

      <Panel title="Suggested Interest Keywords" subtitle={sugSubtitle}
        className="int-surface int-surface--suggest">
        {suggestions.length === 0 ? (
          <div className="int-wait">
            {(sugLoading || mining) && <Spinner />}
            <span>Finding suggestions for you…</span>
          </div>
        ) : <>
          <div className="int-sugs">
            {suggestions.map((s) => (
              <SuggestionCard key={s.id} suggestion={s} busy={busy}
                onAction={(id, action) => run(() => suggestionAction(id, action))} />
            ))}
          </div>
          <div ref={sugSentinel} className="sentinel" aria-live="polite">
            {(sugLoading || mining) && <Spinner />}
            {!sugLoading && !mining && sugDone && <p className="ui-dim">You're all caught up.</p>}
          </div>
        </>}
      </Panel>

      {showMore && <>
        <SummaryTiles summary={data.summary} />
        <TopicTable rows={rows} busy={busy} query={query} setQuery={setQuery} sort={sort} setSort={setSort}
          onToggle={(item) => run(() => updateTopic(item.id, { active: !item.active }))}
          onDelete={(id) => run(() => deleteTopic(id))} />
      </>}

      <div className="int-prefs">
        <PrefPanel title="Content Languages" items={langs}
          onAdd={addLang} onToggle={toggleLang} onDelete={delLang}
          codeLabel="Language code" codePlaceholder="Code (e.g. en, hi, fr)" />
        <PrefPanel title="Content Regions" items={regions}
          onAdd={addRegion} onToggle={toggleRegion} onDelete={delRegion}
          codeLabel="Region code" codePlaceholder="Code (e.g. IN, US, FR)" />
      </div>
    </section>
  );
}
