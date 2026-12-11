import { useCallback, useEffect, useRef, useState } from "react";
import { downloadMedia, fetchPlaylists, getFeed, getHistory, getNewToYou, getPlaylists, getTopics, logClick, muteChannel, searchYoutube, vote, votePlaylist } from "./api";
import { Banner, Button, Card, IconButton, Input, Pill, ProgressBar, SectionTitle, Select, Skeleton, Spinner, Stat, StatGrid, Toolbar, Toast, useToast } from "./ui";

const PAGE_SIZE = 12;
const fmt = (n) => Number(n || 0).toLocaleString("en-IN");
const fmtDur = (s) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};
const fmtUploaded = (u) => {
  if (!u || u.length < 8) return "";
  const d = new Date(`${u.slice(0, 4)}-${u.slice(4, 6)}-${u.slice(6, 8)}T00:00:00Z`);
  return isNaN(d) ? "" : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
};
const ago = (iso) => {
  const secs = (Date.now() - new Date(iso).getTime()) / 1000;
  if (secs < 60) return "just now";
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  return `${Math.floor(secs / 86400)}d ago`;
};

function VideoCard({ video, pos, mine, leaving, onVote, onMore, onMute, onDownload, extra }) {
  return (
    <article className={`ui-card video-card${leaving ? " is-leaving" : ""}${mine === -1 ? " is-gone" : ""}`}>
      <a className="video-card__thumb" href={video.url} target="_blank" rel="noreferrer"
        aria-label={`Open “${video.title}” on YouTube`} onClick={() => logClick(video.id, pos)}>
        <img src={video.thumb} alt="" loading="lazy" />
        {pos ? <span className="video-card__rank">#{pos}</span> : null}
        <span className="video-card__dur">{fmtDur(video.duration || 0)}</span>
      </a>
      <div className="video-card__body">
        <h3 className="video-card__title">{video.title}</h3>
        <p className="video-card__meta">
          {video.channel} <span aria-hidden="true">·</span> {fmt(video.views)} views
          {fmtUploaded(video.uploaded) && <> <span aria-hidden="true">·</span> {fmtUploaded(video.uploaded)}</>}
          {extra && <> <span aria-hidden="true">·</span> {extra}</>}
        </p>
        <p className="video-card__why" title={`Ranking score ${video.score}`}>Why: matches <strong>{video.topic}</strong></p>
        <div className="video-card__foot">
          <Pill title={`Topic: ${video.topic}`}>{video.topic}</Pill>
          <div className="ui-row ui-row--tight">
            {onMore && <Button variant="quiet" size="sm" title="More from this channel" onClick={() => onMore(video.channel)}>Similar</Button>}
            {onMute && <Button variant="quiet" size="sm" title="Mute this channel" onClick={() => onMute(video.channel)}>Mute</Button>}
            {onDownload && <Button variant="quiet" size="sm" title="Download to ~/Downloads" onClick={() => onDownload(video.url)}>Download</Button>}
            <button className={`vote-btn${mine === 1 ? " is-on" : ""}`} aria-pressed={mine === 1}
              aria-label="More like this" title="more like this" onClick={() => onVote(video.id, mine === 1 ? 0 : 1)}>👍</button>
            <button className={`vote-btn is-down${mine === -1 ? " is-on" : ""}`} aria-pressed={mine === -1}
              aria-label="Never show again" title="never show again" onClick={() => onVote(video.id, mine === -1 ? 0 : -1)}>👎</button>
          </div>
        </div>
      </div>
    </article>
  );
}

function PlaylistCard({ p, pos, mine, leaving, onVote, onDownload }) {
  return (
    <article className={`ui-card video-card${leaving ? " is-leaving" : ""}${mine === -1 ? " is-gone" : ""}`}>
      <a className="video-card__thumb" href={p.url} target="_blank" rel="noreferrer" aria-label={`Open playlist “${p.title}” on YouTube`}>
        <img src={p.thumb} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
        {pos ? <span className="video-card__rank">#{pos}</span> : null}
        <span className="video-card__dur">{p.video_count} videos</span>
      </a>
      <div className="video-card__body">
        <h3 className="video-card__title">{p.title}</h3>
        <p className="video-card__meta">{p.channel || "YouTube"} <span aria-hidden="true">·</span> {p.video_count} videos</p>
        <p className="video-card__why">Why: matches <strong>{p.topic || "your interests"}</strong></p>
        <div className="video-card__foot">
          <Pill>{p.topic || "playlist"}</Pill>
          <div className="ui-row ui-row--tight">
            {onDownload && <Button variant="quiet" size="sm" title="Download playlist to ~/Downloads" onClick={() => onDownload(p.url)}>Download</Button>}
            <button className={`vote-btn${mine === 1 ? " is-on" : ""}`} aria-pressed={mine === 1}
              aria-label="More like this playlist" title="more like this" onClick={() => onVote(p.id, mine === 1 ? 0 : 1)}>👍</button>
            <button className={`vote-btn is-down${mine === -1 ? " is-on" : ""}`} aria-pressed={mine === -1}
              aria-label="Never show this playlist" title="never show again" onClick={() => onVote(p.id, mine === -1 ? 0 : -1)}>👎</button>
          </div>
        </div>
      </div>
    </article>
  );
}

function YoutubeResult({ v, onDownload }) {
  return (
    <article className="ui-card video-card">
      <a className="video-card__thumb" href={v.url} target="_blank" rel="noreferrer" aria-label={`Open “${v.title}” on YouTube`}>
        <img src={v.thumb} alt="" loading="lazy" />
        {v.duration > 0 && <span className="video-card__dur">{fmtDur(v.duration)}</span>}
      </a>
      <div className="video-card__body">
        <h3 className="video-card__title">{v.title}</h3>
        <p className="video-card__meta">{v.channel}{v.views > 0 && <> <span aria-hidden="true">·</span> {fmt(v.views)} views</>}</p>
        <div className="video-card__foot">
          <Pill>YouTube</Pill>
          {onDownload && <Button variant="quiet" size="sm" title="Download to ~/Downloads" onClick={() => onDownload(v.url)}>Download</Button>}
        </div>
      </div>
    </article>
  );
}

let _cache = null;
const CACHE_TTL = 60 * 60 * 1000;

export default function Feed({ tab, onNavigate, onOpenDownloads }) {
  const c = _cache && Date.now() - _cache._ts < CACHE_TTL ? _cache : null;
  const [videos, setVideos] = useState(c?.videos || []);
  const [totals, setTotals] = useState(c?.totals || null);
  const [note, setNote] = useState(c?.note || "");
  const [exhausted, setExhausted] = useState(c?.exhausted || false);
  const [feedTopics, setFeedTopics] = useState(c?.feedTopics || []);
  const [feedTopic, setFeedTopic] = useState(c?.feedTopic || "");
  const [feedMinDur, setFeedMinDur] = useState(c?.feedMinDur || 0);
  const [feedChannel, setFeedChannel] = useState(c?.feedChannel || "");
  const [newToYou, setNewToYou] = useState(c?.newToYou || { topics: [], videos: [] });

  const [ytQuery, setYtQuery] = useState("");
  const [ytResults, setYtResults] = useState([]);
  const [ytBusy, setYtBusy] = useState(false);
  const [ytNote, setYtNote] = useState("");
  const [ytActive, setYtActive] = useState(false);

  const [history, setHistory] = useState(c?.history || []);
  const [historyTotal, setHistoryTotal] = useState(c?.historyTotal || 0);
  const [historyDone, setHistoryDone] = useState(c?.historyDone || false);
  const [historyStarted, setHistoryStarted] = useState(c?.historyStarted || false);
  const [playlists, setPlaylists] = useState(c?.playlists || []);
  const [playlistsTotal, setPlaylistsTotal] = useState(c?.playlistsTotal || 0);
  const [playlistsDone, setPlaylistsDone] = useState(c?.playlistsDone || false);
  const [playlistsStarted, setPlaylistsStarted] = useState(c?.playlistsStarted || false);
  const [playlistVoted, setPlaylistVoted] = useState(c?.playlistVoted || {});

  const [voted, setVoted] = useState(c?.voted || {});
  const [leaving, setLeaving] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useToast(1800);

  const feedLoading = useRef(false), historyLoading = useRef(false), playlistsLoading = useRef(false);
  const offset = useRef(c?.offset || 0), playlistsOffset = useRef(c?.playlistsOffset || 0), seenIds = useRef(new Set(c?.seenIds || []));
  const feedTopicRef = useRef(c?.feedTopic || ""), feedMinDurRef = useRef(c?.feedMinDur || 0), feedChannelRef = useRef(c?.feedChannel || "");
  const feedGen = useRef(0), ytGen = useRef(0);
  const interestScroll = useRef(null), sentinel = useRef(null);

  useEffect(() => {
    _cache = {
      _ts: Date.now(),
      videos, totals, note, exhausted, feedTopics, feedTopic, feedMinDur, feedChannel, newToYou,
      history, historyTotal, historyDone, historyStarted, playlists, playlistsTotal, playlistsDone, playlistsStarted, playlistVoted,
      voted, offset: offset.current, playlistsOffset: playlistsOffset.current, seenIds: [...seenIds.current],
    };
  }, [videos, totals, note, exhausted, feedTopics, feedTopic, feedMinDur, feedChannel, newToYou, history, historyTotal, historyDone, historyStarted, playlists, playlistsTotal, playlistsDone, playlistsStarted, playlistVoted, voted]);

  const loadFeed = useCallback(async (reset = false) => {
    if (feedLoading.current && !reset) return;
    const gen = reset ? ++feedGen.current : feedGen.current;
    if (reset) {
      seenIds.current = new Set();
      setVideos([]); setVoted({}); setExhausted(false); setNote("");
    }
    feedLoading.current = true; setBusy(true);
    try {
      const exclude = reset ? [] : [...seenIds.current];
      const data = await getFeed(PAGE_SIZE, feedTopicRef.current, feedMinDurRef.current, feedChannelRef.current, exclude);
      if (gen !== feedGen.current) return;
      const fresh = data.videos.filter((v) => !seenIds.current.has(v.id));
      if (!fresh.length) setExhausted(true);
      fresh.forEach((v) => seenIds.current.add(v.id));
      setVideos((prev) => (reset ? fresh : [...prev, ...fresh]));
      setTotals(data.totals);
      setNote(data.note);
      setError("");
    } catch (e) {
      if (gen === feedGen.current) setError(e.message);
    } finally {
      if (gen === feedGen.current) { feedLoading.current = false; setBusy(false); }
    }
  }, []);

  const loadHistory = useCallback(async () => {
    if (historyLoading.current) return;
    historyLoading.current = true; setBusy(true);
    try {
      const data = await getHistory(24, offset.current);
      offset.current = data.next;
      setHistory((prev) => [...prev, ...data.videos]);
      setHistoryTotal(data.total);
      if (offset.current >= data.total) setHistoryDone(true);
      setVoted((prev) => {
        const next = { ...prev };
        data.videos.forEach((v) => { if (v.vote) next[v.id] = v.vote; });
        return next;
      });
      setHistoryStarted(true); setError("");
    } catch (e) { setError(e.message); }
    finally { historyLoading.current = false; setBusy(false); }
  }, []);

  const loadPlaylists = useCallback(async () => {
    if (playlistsLoading.current) return;
    playlistsLoading.current = true; setBusy(true);
    try {
      const data = await getPlaylists(24, playlistsOffset.current);
      playlistsOffset.current = data.next;
      setPlaylists((prev) => [...prev, ...data.playlists]);
      setPlaylistsTotal(data.total);
      setPlaylistVoted((prev) => {
        const next = { ...prev };
        data.playlists.forEach((p) => { if (p.vote) next[p.id] = p.vote; });
        return next;
      });
      if (playlistsOffset.current >= data.total) setPlaylistsDone(true);
      setPlaylistsStarted(true); setError("");
    } catch (e) { setError(e.message); }
    finally { playlistsLoading.current = false; setBusy(false); }
  }, []);

  const doFetchPlaylists = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetchPlaylists(6);
      setNote(`fetched playlists: +${res.created} new (${res.scanned} scanned)`);
      playlistsOffset.current = 0; setPlaylists([]); setPlaylistsDone(false); setPlaylistsStarted(true);
      const data = await getPlaylists(24, 0);
      playlistsOffset.current = data.next;
      setPlaylists(data.playlists); setPlaylistsTotal(data.total);
      setPlaylistVoted(() => Object.fromEntries(data.playlists.filter((p) => p.vote).map((p) => [p.id, p.vote])));
      if (playlistsOffset.current >= data.total) setPlaylistsDone(true);
      setError("");
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }, []);

  const clearYoutubeSearch = useCallback(() => {
    ++ytGen.current;
    setYtActive(false); setYtQuery(""); setYtResults([]); setYtNote(""); setYtBusy(false);
  }, []);

  const downloadUrl = useCallback(async (url) => {
    if (!url) return;
    try {
      const res = await downloadMedia(url.trim());
      setToast(res.message || "Download started");
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }, [setToast]);

  const onDownload = useCallback(() => {
    if (onOpenDownloads) return onOpenDownloads();
    const url = window.prompt("Paste YouTube video or playlist URL to download:");
    if (!url) return;
    downloadUrl(url);
  }, [onOpenDownloads, downloadUrl]);
  const restart = useCallback(() => { clearYoutubeSearch(); loadFeed(true); }, [clearYoutubeSearch, loadFeed]);

  const doYoutubeSearch = useCallback(async (e) => {
    e?.preventDefault();
    const q = ytQuery.trim();
    if (q.length < 2) return;
    const gen = ++ytGen.current;
    setYtActive(true); setYtBusy(true); setYtNote("");
    try {
      const d = await searchYoutube(q);
      if (gen !== ytGen.current) return;
      setYtResults(d.videos || []);
      setYtNote(d.videos?.length ? `Results for “${q}”` : `No results for “${q}”`);
    } catch (err) {
      if (gen === ytGen.current) setYtNote(err.message);
    } finally { if (gen === ytGen.current) setYtBusy(false); }
  }, [ytQuery]);

  const pickFeedTopic = useCallback((id) => {
    const picked = String(id || "") === feedTopicRef.current ? "" : String(id || "");
    if (picked === feedTopicRef.current) return;
    clearYoutubeSearch();
    feedTopicRef.current = picked; setFeedTopic(picked); loadFeed(true);
  }, [clearYoutubeSearch, loadFeed]);

  const applyFeedFilters = useCallback((minDur, channel) => {
    clearYoutubeSearch();
    feedMinDurRef.current = Number(minDur) || 0;
    feedChannelRef.current = String(channel || "").trim();
    setFeedMinDur(feedMinDurRef.current); setFeedChannel(feedChannelRef.current);
    loadFeed(true);
  }, [clearYoutubeSearch, loadFeed]);

  const onMoreLike = useCallback((channel) => applyFeedFilters(feedMinDurRef.current, channel), [applyFeedFilters]);
  const onMuteChannel = useCallback(async (channel) => {
    try { await muteChannel(channel); setNote(`Muted ${channel}`); loadFeed(true); }
    catch (e) { setError(e.message); }
  }, [loadFeed]);

  useEffect(() => {
    if (tab !== "feed" || c) return;
    getTopics().then((d) => setFeedTopics((d.topics || []).filter((t) => t.active))).catch(() => {});
    getNewToYou().then(setNewToYou).catch(() => {});
  }, [tab]);

  const started = useRef(!!c);
  useEffect(() => {
    if (started.current || !["feed", "history", "playlists"].includes(tab)) return;
    started.current = true;
    if (tab === "history") {
      setHistoryStarted(true); loadHistory();
      if (!playlistsStarted) { setPlaylistsStarted(true); loadPlaylists(); }
    } else if (tab === "playlists") {
      setPlaylistsStarted(true); loadPlaylists();
    } else loadFeed();
  }, [tab, loadFeed, loadHistory, loadPlaylists, playlistsStarted]);

  const onSentinel = useRef(() => {});
  onSentinel.current = () => {
    if (ytActive || busy) return;
    if (tab === "feed" && !exhausted) loadFeed();
    if (tab === "history" && historyStarted && !historyDone) loadHistory();
    if (tab === "playlists" && playlistsStarted && !playlistsDone) loadPlaylists();
  };
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => entries[0].isIntersecting && onSentinel.current(), { rootMargin: "900px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest("input,textarea,select")) return;
      if (e.key === "r" && tab === "feed") restart();
      if (e.key === "h") onNavigate(tab === "history" ? "feed" : "history");
      if (e.key === "p") onNavigate(tab === "playlists" ? "feed" : "playlists");
      if (e.key === "i") onNavigate(tab === "interests" ? "feed" : "interests");
      if (e.key === "s") onNavigate(tab === "stats" ? "feed" : "stats");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [restart, onNavigate, tab]);

  const onPlaylistVote = async (id, value) => {
    setPlaylistVoted((prev) => ({ ...prev, [id]: value }));
    if (value !== 0) {
      setLeaving((prev) => new Set(prev).add(id));
      setTimeout(() => {
        setPlaylists((prev) => prev.filter((p) => p.id !== id));
        setLeaving((prev) => { const next = new Set(prev); next.delete(id); return next; });
      }, 240);
      if (playlists.length <= 6) loadPlaylists();
    }
    try {
      await votePlaylist(id, value);
      setToast(value === 1 ? "Playlist liked" : value === -1 ? "Playlist hidden" : "Vote cleared");
    } catch (e) { setError(e.message); }
  };

  const onVote = async (videoId, value) => {
    setVoted((prev) => ({ ...prev, [videoId]: value }));
    if (tab === "feed" && value !== 0) {
      setLeaving((prev) => new Set(prev).add(videoId));
      setTimeout(() => {
        setVideos((prev) => prev.filter((v) => v.id !== videoId));
        setNewToYou((prev) => ({ ...prev, videos: prev.videos.filter((v) => v.id !== videoId) }));
        setLeaving((prev) => { const next = new Set(prev); next.delete(videoId); return next; });
      }, 240);
      if (videos.length <= PAGE_SIZE / 2) loadFeed();
    }
    try {
      const res = await vote(videoId, value);
      setTotals((t) => (t ? { ...t, up: res.up, down: res.down } : t));
      setToast(value === 1 ? "Liked — more like this" : value === -1 ? "Hidden from feed" : "Vote cleared");
    } catch (e) { setError(e.message); }
  };

  const showing = tab === "history" ? history : tab === "playlists" ? playlists : videos;
  const firstLoad = busy && showing.length === 0;
  const progress = totals?.pool ? Math.round((totals.seen / totals.pool) * 100) : 0;

  return (
    <div className="ui-stack">
      {error && <Banner onDismiss={() => setError("")}>{error} <Button variant="quiet" size="sm" onClick={() => tab === "feed" ? loadFeed() : loadHistory()}>retry</Button></Banner>}
      {note && <Banner tone="ok">{note}</Banner>}

      {tab === "feed" && !ytActive && (
        <>
          <Card className="ui-card--pad-lg">
            <div className="ui-row--between">
              <div>
                <h2 style={{ margin: 0, fontSize: 16 }}>Feed progress</h2>
                <span className="ui-muted">{totals ? `${fmt(totals.seen)}/${fmt(totals.pool)} videos savored` : "Brewing…"}</span>
              </div>
              <div className="ui-row">
                <Pill tone="accent">{fmt(totals?.unseen)} freshly brewed</Pill>
                <Button variant="primary" onClick={restart} disabled={busy} aria-keyshortcuts="r">↻ new set</Button>
              </div>
            </div>
            <StatGrid className="feed-stats">
              <Stat label="Total videos" value={totals ? fmt(totals.pool) : "—"} />
              <Stat label="Watched" value={totals ? fmt(totals.seen) : "—"} />
              <Stat label="Freshly brewed" value={totals ? fmt(totals.unseen) : "—"} tone="accent" />
              <Stat label="Progress" value={`${progress}%`} />
            </StatGrid>
            <div className="progress-row">
              <ProgressBar value={progress} label="Feed progress" />
            </div>
          </Card>
          {feedTopics.length > 0 && (
            <section aria-label="Feed interests">
              <SectionTitle hint="filter by topic">Interests</SectionTitle>
              <div className="interest-row">
                <IconButton label="Scroll interests left" size="sm" className="interest-nav" onClick={() => interestScroll.current?.scrollBy({ left: -240, behavior: "smooth" })}>‹</IconButton>
                <div className="interest-btns" ref={interestScroll}>
                  <button className={`interest-btn${!feedTopic ? " is-active" : ""}`} onClick={() => pickFeedTopic("")}>All</button>
                  {feedTopics.map((t) => (
                    <button key={t.id} className={`interest-btn${String(t.id) === feedTopic ? " is-active" : ""}`} onClick={() => pickFeedTopic(t.id)}>{t.text}</button>
                  ))}
                </div>
                <IconButton label="Scroll interests right" size="sm" className="interest-nav" onClick={() => interestScroll.current?.scrollBy({ left: 240, behavior: "smooth" })}>›</IconButton>
              </div>
            </section>
          )}
          {(newToYou.topics.length > 0 || newToYou.videos.length > 0) && (
            <section aria-label="New to you">
              <SectionTitle hint="topics and videos you haven't interacted with yet">New To You</SectionTitle>
              {newToYou.topics.length > 0 && (
                <div className="ui-row" style={{ flexWrap: "wrap", marginBottom: 12 }}>
                  {newToYou.topics.map((t) => (
                    <Pill key={t.id} tone="accent" title={`${t.video_count} videos`}>{t.text}</Pill>
                  ))}
                </div>
              )}
              {newToYou.videos.length > 0 && (
                <div className="video-grid">
                  {newToYou.videos.map((video) => (
                    <VideoCard key={`nty-${video.id}`} video={video} pos={0}
                      mine={voted[video.id]} leaving={leaving.has(video.id)} onVote={onVote}
                      onMore={onMoreLike} onMute={onMuteChannel} onDownload={downloadUrl} />
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {tab === "feed" && (
        <Toolbar>
          <form className="ui-toolbar feed-search-form" onSubmit={doYoutubeSearch}>
            <Input placeholder="Search YouTube…" value={ytQuery} onChange={(e) => setYtQuery(e.target.value)} aria-label="Search YouTube" />
            <Button variant="primary" type="submit" disabled={ytBusy || ytQuery.trim().length < 2}>{ytBusy ? "Searching…" : "Search YouTube"}</Button>
            {ytActive && <Button type="button" variant="ghost" onClick={clearYoutubeSearch}>Back to feed</Button>}
          </form>
          <Button type="button" onClick={onDownload} disabled={busy}>Download</Button>
          {ytActive && ytNote && <span className="ui-muted">{ytNote}</span>}
        </Toolbar>
      )}
      {tab === "feed" && !ytActive && (
        <Toolbar>
          <Select value={feedMinDur} onChange={(e) => applyFeedFilters(e.target.value, feedChannel)} aria-label="Minimum duration">
            <option value="0">Any duration</option><option value="300">5+ min</option><option value="600">10+ min</option><option value="1200">20+ min</option><option value="3600">60+ min</option>
          </Select>
          <Input placeholder="Filter channel…" value={feedChannel} onChange={(e) => applyFeedFilters(feedMinDur, e.target.value)} aria-label="Filter channel" />
          {feedChannel && <Button variant="ghost" onClick={() => applyFeedFilters(feedMinDur, "")}>Clear channel</Button>}
        </Toolbar>
      )}

      {tab === "history" && (
        <div className="ui-row--between">
          <span className="ui-muted">{fmt(historyTotal)} seen</span>
          <Button variant="primary" onClick={loadHistory} disabled={busy || historyDone}>↓ load older</Button>
        </div>
      )}
      {tab === "playlists" && (
        <div className="ui-row--between">
          <Pill tone="accent">{fmt(playlistsTotal)} playlists</Pill>
          <div className="ui-row">
            <Button variant="primary" onClick={doFetchPlaylists} disabled={busy}>↻ fetch playlists</Button>
            <Button onClick={loadPlaylists} disabled={busy || playlistsDone}>↓ more</Button>
          </div>
        </div>
      )}

      {firstLoad ? (
        <div className="video-grid">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} />)}</div>
      ) : (
        <div className="video-grid">
          {tab === "feed" && ytActive
            ? ytResults.map((v) => <YoutubeResult key={v.id} v={v} onDownload={downloadUrl} />)
            : tab === "playlists"
              ? playlists.map((p, i) => <PlaylistCard key={p.id} p={p} pos={i + 1} mine={playlistVoted[p.id]} leaving={leaving.has(p.id)} onVote={onPlaylistVote} onDownload={downloadUrl} />)
              : showing.map((video, i) => (
                <VideoCard key={video.id} video={video} pos={tab === "feed" ? i + 1 : 0}
                  mine={voted[video.id]} leaving={leaving.has(video.id)} onVote={onVote}
                  onMore={tab === "feed" ? onMoreLike : undefined} onMute={tab === "feed" ? onMuteChannel : undefined} onDownload={downloadUrl}
                  extra={tab === "history" ? `seen ${video.seen_count}× · ${ago(video.seen_at)}` : ""} />
              ))}
        </div>
      )}

      {tab === "history" && playlists.length > 0 && (
        <section>
          <SectionTitle hint={`${fmt(playlistsTotal)} playlists`}>Playlists</SectionTitle>
          <div className="video-grid">
            {playlists.map((p, i) => <PlaylistCard key={`hpl-${p.id}`} p={p} pos={i + 1} mine={playlistVoted[p.id]} leaving={leaving.has(p.id)} onVote={onPlaylistVote} onDownload={downloadUrl} />)}
          </div>
        </section>
      )}

      <div ref={sentinel} className="sentinel" aria-live="polite">
        {ytBusy && <Spinner />}
        {!ytActive && busy && showing.length > 0 && <Spinner />}
        {!ytActive && !busy && tab === "feed" && exhausted && <><p>That's everything new for now.</p><Button variant="ghost" onClick={restart}>brew another batch</Button></>}
        {!busy && tab === "history" && historyStarted && history.length === 0 && <p>Nothing tasted yet — browse the feed first.</p>}
        {!busy && tab === "history" && historyDone && history.length > 0 && <p>You're at the very first brew.</p>}
        {!busy && tab === "playlists" && playlistsStarted && playlists.length === 0 && <p>No playlists yet — hit “fetch playlists” to brew some.</p>}
        {!busy && tab === "playlists" && playlistsDone && playlists.length > 0 && <p>That's all the playlists for now.</p>}
      </div>
      <Toast>{toast}</Toast>
    </div>
  );
}
