import { useEffect, useState } from "react";
import { fetchNewVideos, getStats } from "./api";
import { Banner, Button, Panel, Pill, ProgressBar, Skeleton, Stat, StatGrid } from "./ui";
import { getPageCache, setPageCache } from "./pageCache";

const pct = (x) => `${(Number(x || 0) * 100).toFixed(1)}%`;
const fmt = (n) => Number(n || 0).toLocaleString("en-IN");

export default function FeedStats() {
  const cache = getPageCache('feed-stats');
  const [data, setData] = useState(cache?.data || null);
  const [error, setError] = useState("");
  const [fetching, setFetching] = useState(false);
  const [msg, setMsg] = useState("");
  const load = () => {
    setError("");
    getStats().then((d) => { setData(d); setPageCache('feed-stats', { data: d }); }).catch((e) => setError(e.message));
  };
  const doFetch = async () => {
    setFetching(true); setMsg(""); setError("");
    try { const r = await fetchNewVideos(); setMsg(`Fetched ${r.seen} videos, ${r.created} new.`); load(); }
    catch (e) { setError(e.message); }
    finally { setFetching(false); }
  };
  useEffect(() => { if (!cache) load(); }, []);

  if (error) return <Banner onDismiss={() => setError("")}>{error} <Button variant="quiet" size="sm" onClick={load}>retry</Button></Banner>;
  if (!data) return <div className="ui-stack">{[0, 1].map((i) => <Skeleton key={i} count={2} />)}</div>;

  const best = data.topics?.[0];
  const topClick = data.most_clicked?.[0];
  const totalVotes = (data.votes?.up || 0) + (data.votes?.down || 0);
  const saveRate = totalVotes ? data.votes.up / totalVotes : 0;

  return (
    <div className="ui-stack">
      {msg && <Banner tone="ok" onDismiss={() => setMsg("")}>{msg}</Banner>}
      <Panel title="Your stats" subtitle={`How the last ${fmt(data.impressions)} impressions performed.`} actions={<Button variant="primary" size="sm" onClick={doFetch} disabled={fetching}>{fetching ? "Fetching…" : "Fetch new videos"}</Button>}>
        <StatGrid>
          <Stat label="Click-through" value={pct(data.ctr)} hint={`${fmt(data.clicks)} clicks`} tone="accent" />
          <Stat label="Save rate" value={totalVotes ? pct(saveRate) : "—"} hint={`👍 ${data.votes.up} · 👎 ${data.votes.down}`} />
          <Stat label="Best topic" value={best ? pct(best.c / best.i) : "—"} hint={best?.topic || "Need more data"} />
          <Stat label="Most clicked" value={topClick ? `${topClick.n}×` : "—"} hint={topClick?.title || "No clicks yet"} />
        </StatGrid>
      </Panel>
      <Panel title="Topics by CTR">
        {!data.topics?.length ? (
          <p className="ui-muted">Not enough impressions per topic yet (needs 10+). Keep exploring.</p>
        ) : (
          <div className="ui-table--scroll">
            <table className="ui-table">
              <thead><tr><th>Topic</th><th>Impressions</th><th>Clicks</th><th>CTR</th></tr></thead>
              <tbody>
                {data.topics.map((t) => (
                  <tr key={t.topic}>
                    <td>{t.topic}</td>
                    <td>{t.i}</td>
                    <td>{t.c}</td>
                    <td>
                      <div className="ui-row ui-row--tight">
                        <div style={{ width: 110 }}><ProgressBar value={(t.c / t.i) * 100} label={`${t.topic} CTR`} /></div>
                        <Pill tone="accent">{pct(t.c / t.i)}</Pill>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
