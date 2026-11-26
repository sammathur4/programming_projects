import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { fetchPlaylists, getFeed, getHistory, getPlaylists, getStats, getTopics, logClick, muteChannel, openPdfDocument, playLocalVideo, searchAll, searchYoutube, vote, votePlaylist } from "./api";
import Interests from "./Interests";
import LocalFiles from "./LocalFiles";
import PdfFiles from "./PdfFiles";
import StudySubjects from "./StudySubjects";
import Health from "./Health";
import { Provider as MissionProvider } from "./mission/store";
import Today from "./mission/pages/Today";
import Habits from "./mission/pages/Habits";
import MissionStudy from "./mission/pages/Study";
import Fitness from "./mission/pages/Fitness";
import Jaap from "./mission/pages/Jaap";
import Food from "./mission/pages/Food";
import Goals from "./mission/pages/Goals";
import Notes from "./mission/pages/Notes";
import MissionStats from "./mission/pages/Stats";
import Timeline from "./mission/pages/Timeline";
import Vision from "./mission/pages/Vision";
import MissionSettings from "./mission/pages/Settings";
import "./mission/mission.css";
const UpscApp = lazy(() => import("./upsc/UpscApp"));

const PAGE_SIZE = 12;
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const fmt = (n) => n.toLocaleString("en-IN");
const fmtDur = (s) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};
const fmtUploaded = (u) => {
  if (!u || u.length < 8) return "";
  const d = new Date(`${u.slice(0,4)}-${u.slice(4,6)}-${u.slice(6,8)}T00:00:00Z`);
  return isNaN(d) ? "" : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
};

function ago(iso) {
  const secs = (Date.now() - new Date(iso).getTime()) / 1000;
  if (secs < 60) return "just now";
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  return `${Math.floor(secs / 86400)}d ago`;
}

function Card({ video, pos, voted, onVote, extra, leaving, onMore, onMute }) {
  const mine = voted[video.id];
  const state = leaving ? " leaving" : mine === -1 ? " gone" : "";
  return (
    <article className={`card${state}`}>
      <a className="thumb" href={video.url} target="_blank" rel="noreferrer" onClick={() => logClick(video.id, pos)} aria-label={`Open “${video.title}” on YouTube`}>
        <img src={video.thumb} alt="" loading="lazy" />
        {pos && <span className="rank">#{pos}</span>}
        <span className="dur">{fmtDur(video.duration || 0)}</span>
      </a>
      <div className="body">
        <h3>{video.title}</h3>
        <p className="meta">{video.channel} <span className="dot">·</span> {fmt(video.views)} views{fmtUploaded(video.uploaded) && <> <span className="dot">·</span> {fmtUploaded(video.uploaded)}</>}{extra && <> <span className="dot">·</span> {extra}</>}</p>
        <p className="why" title={`Ranking score ${video.score}`}>Why: matches <strong>{video.topic}</strong></p>
        <div className="foot">
          <span className="chip" title={`Topic: ${video.topic}`}>{video.topic}</span>
          <div className="votes">
            {onMore && <button className="ghost" title="More from this channel" onClick={() => onMore(video.channel)}>Similar</button>}
            {onMute && <button className="ghost" title="Mute this channel" onClick={() => onMute(video.channel)}>Mute</button>}
            <button className={`vote${mine === 1 ? " on" : ""}`} aria-pressed={mine === 1} aria-label="More like this" title="more like this" onClick={() => onVote(video.id, mine === 1 ? 0 : 1)}>👍</button>
            <button className={`vote down${mine === -1 ? " on" : ""}`} aria-pressed={mine === -1} aria-label="Never show again" title="never show again" onClick={() => onVote(video.id, mine === -1 ? 0 : -1)}>👎</button>
          </div>
        </div>
      </div>
    </article>
  );
}


function PlaylistCard({ p, pos, voted, onVote, leaving }) {
  const mine = voted[p.id] || 0;
  const state = leaving ? " leaving" : mine === -1 ? " gone" : "";
  return (
    <article className={`card playlist-card${state}`}>
      <a className="thumb" href={p.url} target="_blank" rel="noreferrer"
         aria-label={`Open playlist “${p.title}” on YouTube`}>
        <img src={p.thumb} alt="" loading="lazy"
             onError={(e) => { e.currentTarget.style.display = "none"; }} />
        {pos ? <span className="rank">#{pos}</span> : null}
        <span className="dur">{p.video_count} videos</span>
      </a>
      <div className="body">
        <h3>{p.title}</h3>
        <p className="meta">
          {p.channel || "YouTube"} <span className="dot">·</span> {p.video_count} videos
        </p>
        <p className="why">Why: matches <strong>{p.topic || "your interests"}</strong></p>
        <div className="foot">
          <span className="chip" title={`Topic: ${p.topic}`}>{p.topic || "playlist"}</span>
          <div className="votes">
            <button
              className={`vote${mine === 1 ? " on" : ""}`}
              aria-pressed={mine === 1}
              aria-label="More like this playlist"
              title="more like this"
              onClick={() => onVote(p.id, mine === 1 ? 0 : 1)}
            >
              👍
            </button>
            <button
              className={`vote down${mine === -1 ? " on" : ""}`}
              aria-pressed={mine === -1}
              aria-label="Never show this playlist"
              title="never show again"
              onClick={() => onVote(p.id, mine === -1 ? 0 : -1)}
            >
              👎
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

function Skeleton() {
  return (
    <article className="card skeleton" aria-hidden="true">
      <div className="sk-thumb" />
      <div className="body">
        <div className="sk-line w90" />
        <div className="sk-line w60" />
        <div className="sk-line w40" />
      </div>
    </article>
  );
}

function Stats({ data, onClose }) {
  const best = data.topics?.[0];
  const topClick = data.most_clicked?.[0];
  const totalVotes = (data.votes?.up || 0) + (data.votes?.down || 0);
  const saveRate = totalVotes ? (data.votes.up / totalVotes) : 0;
  return (
    <section className="panel stats" aria-label="Stats">
      <header>
        <div>
          <h2>Your stats</h2>
          <p className="meta">How the last {fmt(data.impressions)} impressions performed.</p>
        </div>
        {onClose && <button className="ghost" onClick={onClose} aria-label="Close stats">✕</button>}
      </header>

      <div className="insights">
        <div className="insight"><div className="k">Click-through</div><div className="v">{pct(data.ctr)}</div><div className="s">{fmt(data.clicks)} clicks</div></div>
        <div className="insight"><div className="k">Save rate</div><div className="v">{totalVotes ? pct(saveRate) : "—"}</div><div className="s">👍 {data.votes.up} · 👎 {data.votes.down}</div></div>
        <div className="insight"><div className="k">Best topic</div><div className="v">{best ? pct(best.c / best.i) : "—"}</div><div className="s" title={best?.topic}>{best?.topic || "Need more data"}</div></div>
        <div className="insight"><div className="k">Most clicked</div><div className="v">{topClick ? `${topClick.n}×` : "—"}</div><div className="s" title={topClick?.title}>{topClick?.title || "No clicks yet"}</div></div>
      </div>

      <h3>Topics by CTR</h3>
      {data.topics.length === 0 ? (
        <p className="meta">Not enough impressions per topic yet (needs 10+). Keep exploring.</p>
      ) : (
        <table>
          <thead>
            <tr><th>Topic</th><th>Impressions</th><th>Clicks</th><th>CTR</th></tr>
          </thead>
          <tbody>
            {data.topics.map((t) => (
              <tr key={t.topic}>
                <td className="topic-cell">{t.topic}</td>
                <td>{t.i}</td>
                <td>{t.c}</td>
                <td>
                  <div className="bar"><span style={{ width: pct(t.c / t.i) }} /></div>
                  {pct(t.c / t.i)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export default function App() {
  const [tab, setTab] = useState(() => {
    const hash = window.location.hash.replace("#", "");
    if (hash === "m2026" || hash === "mission" || hash === "today" || hash === "habits" || hash === "fitness" || hash === "food" || hash === "jaap") return "m2026-daily";
    if (hash === "journal-notes" || hash === "timeline" || hash === "vision") return "m2026-journal";
    return ["feed","playlists","local","watched-local","pdfs","watched-pdfs","history","interests","subjects-all","subjects-current","subjects-pending","subjects-completed","study-log","study-resources","study-goals","m2026-daily","m2026-journal","stats","settings","health","upsc"].includes(hash) ? hash : "feed";
  });
  const [mDailyTab, setMDailyTab] = useState("today");
  const [mJournalTab, setMJournalTab] = useState("journal-notes");
  const [resume, setResume] = useState(() => { try { return JSON.parse(localStorage.getItem("ytrec-resume") || "null"); } catch { return null; } });
  const [palette, setPalette] = useState(false);
  const [palQ, setPalQ] = useState("");
  const [palRes, setPalRes] = useState([]);

  const [videos, setVideos] = useState([]);
  const [totals, setTotals] = useState(null);
  const [variant, setVariant] = useState("");
  const [note, setNote] = useState("");
  const [exhausted, setExhausted] = useState(false);
  const [feedTopic, setFeedTopic] = useState("");
  const [feedTopics, setFeedTopics] = useState([]);
  const [feedMinDur, setFeedMinDur] = useState(0);
  const [feedChannel, setFeedChannel] = useState("");

  const [ytQuery, setYtQuery] = useState("");
  const [ytResults, setYtResults] = useState([]);
  const [ytBusy, setYtBusy] = useState(false);
  const [ytNote, setYtNote] = useState("");
  const [ytActive, setYtActive] = useState(false);
  const ytGen = useRef(0);

  const [history, setHistory] = useState([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyDone, setHistoryDone] = useState(false);
  const [historyStarted, setHistoryStarted] = useState(false);

  const [playlists, setPlaylists] = useState([]);
  const [playlistsTotal, setPlaylistsTotal] = useState(0);
  const [playlistsDone, setPlaylistsDone] = useState(false);
  const [playlistsStarted, setPlaylistsStarted] = useState(false);
  const [playlistVoted, setPlaylistVoted] = useState({});
  const [playlistVoteCounts, setPlaylistVoteCounts] = useState(null);

  const [voted, setVoted] = useState({});
  const [leaving, setLeaving] = useState(() => new Set());
  const [voteCounts, setVoteCounts] = useState(null);
  const [stats, setStats] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 1800);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (tab !== "feed") return;
    getTopics().then((d) => setFeedTopics((d.topics || []).filter((t) => t.active))).catch(() => {});
  }, [tab]);

  const feedLoading = useRef(false);
  const historyLoading = useRef(false);
  const playlistsLoading = useRef(false);
  const offset = useRef(0);
  const playlistsOffset = useRef(0);
  const seenIds = useRef(new Set());
  const feedTopicRef = useRef("");
  const feedMinDurRef = useRef(0);
  const feedChannelRef = useRef("");
  const feedGen = useRef(0);
  const interestScroll = useRef(null);
  const tabsScroll = useRef(null);
  const sentinel = useRef(null);

  const loadFeed = useCallback(async (reset = false) => {
    if (feedLoading.current && !reset) return;
    const gen = reset ? ++feedGen.current : feedGen.current;
    if (reset) {
      seenIds.current = new Set();
      setVideos([]);
      setVoted({});
      setExhausted(false);
      setNote("");
    }
    feedLoading.current = true;
    setBusy(true);
    try {
      const data = await getFeed(PAGE_SIZE, feedTopicRef.current, feedMinDurRef.current, feedChannelRef.current);
      if (gen !== feedGen.current) return;
      const fresh = data.videos.filter((v) => !seenIds.current.has(v.id));
      if (!fresh.length) setExhausted(true);
      fresh.forEach((v) => seenIds.current.add(v.id));
      setVideos((prev) => (reset ? fresh : [...prev, ...fresh]));
      setTotals(data.totals);
      setVoteCounts({ up: data.totals.up, down: data.totals.down });
      setVariant(data.variant);
      setNote(data.note);
      setError("");
    } catch (e) {
      if (gen === feedGen.current) setError(e.message);
    } finally {
      if (gen === feedGen.current) {
        feedLoading.current = false;
        setBusy(false);
      }
    }
  }, []);

  const loadHistory = useCallback(async () => {
    if (historyLoading.current) return;
    historyLoading.current = true;
    setBusy(true);
    try {
      const data = await getHistory(24, offset.current);
      offset.current = data.next;
      setHistory((prev) => [...prev, ...data.videos]);
      setHistoryTotal(data.total);
      setVoteCounts(data.votes);
      if (offset.current >= data.total) setHistoryDone(true);
      setVoted((prev) => {
        const next = { ...prev };
        data.videos.forEach((v) => {
          if (v.vote) next[v.id] = v.vote;
        });
        return next;
      });
      setHistoryStarted(true);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      historyLoading.current = false;
      setBusy(false);
    }
  }, []);



  const loadPlaylists = useCallback(async () => {
    if (playlistsLoading.current) return;
    playlistsLoading.current = true;
    setBusy(true);
    try {
      const data = await getPlaylists(24, playlistsOffset.current);
      playlistsOffset.current = data.next;
      setPlaylists((prev) => [...prev, ...data.playlists]);
      setPlaylistsTotal(data.total);
      if (data.votes) setPlaylistVoteCounts(data.votes);
      setPlaylistVoted((prev) => {
        const next = { ...prev };
        data.playlists.forEach((p) => { if (p.vote) next[p.id] = p.vote; });
        return next;
      });
      if (playlistsOffset.current >= data.total) setPlaylistsDone(true);
      setPlaylistsStarted(true);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      playlistsLoading.current = false;
      setBusy(false);
    }
  }, []);

  const doFetchPlaylists = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetchPlaylists(6);
      setNote(`fetched playlists: +${res.created} new (${res.scanned} scanned)`);
      playlistsOffset.current = 0;
      setPlaylists([]);
      setPlaylistsDone(false);
      setPlaylistsStarted(true);
      const data = await getPlaylists(24, 0);
      playlistsOffset.current = data.next;
      setPlaylists(data.playlists);
      setPlaylistsTotal(data.total);
      if (data.votes) setPlaylistVoteCounts(data.votes);
      setPlaylistVoted((prev) => {
        const next = { ...prev };
        data.playlists.forEach((p) => { if (p.vote) next[p.id] = p.vote; });
        return next;
      });
      if (playlistsOffset.current >= data.total) setPlaylistsDone(true);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }, []);

  const clearYoutubeSearch = useCallback(() => {
    ++ytGen.current;
    setYtActive(false);
    setYtQuery("");
    setYtResults([]);
    setYtNote("");
    setYtBusy(false);
  }, []);

  const restart = useCallback(() => { clearYoutubeSearch(); loadFeed(true); }, [clearYoutubeSearch, loadFeed]);

  const doYoutubeSearch = useCallback(async (e) => {
    e?.preventDefault();
    const q = ytQuery.trim();
    if (q.length < 2) return;
    const gen = ++ytGen.current;
    setYtActive(true);
    setYtBusy(true);
    setYtNote("");
    try {
      const d = await searchYoutube(q);
      if (gen !== ytGen.current) return;
      setYtResults(d.videos || []);
      setYtNote(d.videos?.length ? `Results for “${q}”` : `No results for “${q}”`);
    } catch (err) {
      if (gen === ytGen.current) setYtNote(err.message);
    } finally {
      if (gen === ytGen.current) setYtBusy(false);
    }
  }, [ytQuery]);

  const pickFeedTopic = useCallback((id) => {
    const next = String(id || "");
    const picked = next === feedTopicRef.current ? "" : next;
    if (picked === feedTopicRef.current) return;
    clearYoutubeSearch();
    feedTopicRef.current = picked;
    setFeedTopic(picked);
    loadFeed(true);
  }, [clearYoutubeSearch, loadFeed]);

  const applyFeedFilters = useCallback((minDur, channel) => {
    clearYoutubeSearch();
    feedMinDurRef.current = Number(minDur) || 0;
    feedChannelRef.current = String(channel || "").trim();
    setFeedMinDur(feedMinDurRef.current);
    setFeedChannel(feedChannelRef.current);
    loadFeed(true);
  }, [clearYoutubeSearch, loadFeed]);

  const onMoreLike = useCallback((channel) => applyFeedFilters(feedMinDurRef.current, channel), [applyFeedFilters]);
  const onMuteChannel = useCallback(async (channel) => { try { await muteChannel(channel); setNote(`Muted ${channel}`); loadFeed(true); } catch(e){ setError(e.message); } }, [loadFeed]);

  const switchTab = useCallback(
    (next) => {
      setTab(next);
      window.location.hash = next === "feed" ? "" : next;
      if (next === "history") { if (!historyStarted) loadHistory(); if (!playlistsStarted) loadPlaylists(); }
      if (next === "playlists" && !playlistsStarted) loadPlaylists();
    },
    [historyStarted, loadHistory],
  );

  // first load (StrictMode-safe)
  const started = useRef(false);
  useEffect(() => {
    if (tab === "mission") return;
    if (started.current) return;
    started.current = true;
    if (tab === "history") {
      setHistoryStarted(true);
      loadHistory();
      if (!playlistsStarted) { setPlaylistsStarted(true); loadPlaylists(); }
    } else if (tab === "playlists") {
      setPlaylistsStarted(true);
      loadPlaylists();
    } else {
      loadFeed();
    }
  }, [tab, loadFeed, loadHistory, loadPlaylists]);

  // infinite scroll for whichever tab is open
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
    const io = new IntersectionObserver(
      (entries) => entries[0].isIntersecting && onSentinel.current(),
      { rootMargin: "900px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // keyboard: r = new set, s = stats, h = history, esc = close stats, ctrl+k = search
  useEffect(() => {
    const onKey = async (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette(p => !p); return; }
      if (e.key === "Escape") { setStats(null); setPalette(false); return; }
      if (e.target.closest("input,textarea")) return;
      if (e.key === "r") restart();
      if (e.key === "s") switchTab(tab === "stats" ? "feed" : "stats");
      if (e.key === "h") switchTab(tab === "history" ? "feed" : "history");
      if (e.key === "i") switchTab(tab === "interests" ? "feed" : "interests");
      if (e.key === "p") switchTab(tab === "playlists" ? "feed" : "playlists");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [restart, switchTab, tab]);

  useEffect(() => {
    if (!palette) return;
    const q = palQ.trim();
    if (q.length < 2) { setPalRes([]); return; }
    const t = setTimeout(async () => { try { const d = await searchAll(q); setPalRes(d.results || []); } catch {} }, 200);
    return () => clearTimeout(t);
  }, [palette, palQ]);

  useEffect(() => { if (tab === "stats") getStats().then(setStats).catch((e) => setError(e.message)); }, [tab]);



  const onPlaylistVote = async (playlistId, value) => {
    setPlaylistVoted((prev) => ({ ...prev, [playlistId]: value }));
    if (value !== 0) {
      setLeaving((prev) => new Set(prev).add(playlistId));
      setTimeout(() => {
        setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
        setLeaving((prev) => { const next = new Set(prev); next.delete(playlistId); return next; });
      }, 240);
      if (playlists.length <= 6) loadPlaylists();
    }
    try {
      const res = await votePlaylist(playlistId, value);
      setPlaylistVoteCounts({ up: res.up, down: res.down });
      setToast(value === 1 ? "Playlist liked" : value === -1 ? "Playlist hidden" : "Vote cleared");
    } catch (e) {
      setError(e.message);
    }
  };

  const onVote = async (videoId, value) => {
    setVoted((prev) => ({ ...prev, [videoId]: value }));
    if (tab === "feed" && value !== 0) {
      // voted in the feed: fade the card out, then drop it from the list
      setLeaving((prev) => new Set(prev).add(videoId));
      setTimeout(() => {
        setVideos((prev) => prev.filter((v) => v.id !== videoId));
        setLeaving((prev) => {
          const next = new Set(prev);
          next.delete(videoId);
          return next;
        });
      }, 240);
      if (videos.length <= PAGE_SIZE / 2) loadFeed();
    }
    try {
      const res = await vote(videoId, value);
      setVoteCounts({ up: res.up, down: res.down });
      setTotals((t) => (t ? { ...t, up: res.up, down: res.down } : t));
      setToast(value === 1 ? "Liked — more like this" : value === -1 ? "Hidden from feed" : "Vote cleared");
    } catch (e) {
      setError(e.message);
    }
  };

  const showing = tab === "history" ? history : tab === "playlists" ? playlists : videos;
  const firstLoad = busy && showing.length === 0;
  const GROUPS = [
    { id: "browse", label: "Browse", tabs: [["feed","Feed"],["playlists","Playlists"],["history","History"]] },
    { id: "library", label: "Library", tabs: [["local","Local Videos"],["pdfs","Documents"],["watched-local","Watched"],["watched-pdfs","Read"]] },
    { id: "study", label: "Study", tabs: [["study-log","Log"],["study-resources","Resources"],["subjects-all","All"],["subjects-current","Current"],["subjects-pending","Pending"],["subjects-completed","Completed"],["study-goals","Goals"]] },
    { id: "m2026", label: "M2026", tabs: [["m2026-daily","Daily"],["m2026-journal","Journal"]] },
    { id: "more", label: "More", tabs: [["interests","Interests"],["stats","Stats"],["settings","Settings"],["health","Health"]] },
    { id: "upsc", label: "UPSC", tabs: [["upsc","UPSC App"]] },
  ];
  const activeGroup = GROUPS.find(g => g.tabs.some(([id]) => id === tab)) || GROUPS[0];

  return (
    <>
      <header className="top">
        <div className="top-bar">
          <div className="wordmark" aria-label="Mission 2026">
            <span className="wordmark-main">MISSION</span><span className="wordmark-accent">2026</span>
          </div>
          <div className="top-meta">
            {tab === "feed" && !ytActive && totals && <span className="pill accent">{fmt(totals.unseen)} freshly brewed</span>}
            {tab === "history" && historyTotal > 0 && <span className="pill">{fmt(historyTotal)} seen</span>}
            {tab === "playlists" && playlistsTotal > 0 && <span className="pill accent">{fmt(playlistsTotal)} playlists</span>}
            <div className="actions">
              {tab === "feed" && <button className="primary" onClick={restart} disabled={busy} aria-keyshortcuts="r">↻ new set</button>}
              {tab === "history" && <button className="primary" onClick={loadHistory} disabled={busy || historyDone}>↓ load older</button>}
              {tab === "playlists" && <>
                <button className="primary" onClick={doFetchPlaylists} disabled={busy}>↻ fetch playlists</button>
                <button className="ghost" onClick={loadPlaylists} disabled={busy || playlistsDone}>↓ more</button>
              </>}
            </div>
          </div>
        </div>
        <div className="nav-stack">
          <div className="tabs top-tabs" role="tablist" aria-label="Sections">
            {GROUPS.map(g => (
              <button key={g.id} role="tab" aria-selected={activeGroup.id===g.id} className={activeGroup.id===g.id?"active":""} onClick={() => switchTab(g.tabs[0][0])}>{g.label}</button>
            ))}
          </div>
          <div className="tabs-row">
            <button className="tabs-nav" aria-label="Scroll tabs left" onClick={() => tabsScroll.current?.scrollBy({ left: -220, behavior: "smooth" })}>‹</button>
            <div className="tabs sub-tabs" role="tablist" aria-label="Views" ref={tabsScroll}>
              {activeGroup.tabs.map(([id,label]) => (
                <button key={id} role="tab" aria-selected={tab===id} data-tab={id} className={tab===id?"active":""} onClick={()=>switchTab(id)}>
                  {label}{id==="playlists"&&playlistsTotal>0&&<span className="count">{fmt(playlistsTotal)}</span>}{id==="history"&&historyTotal>0&&<span className="count">{fmt(historyTotal)}</span>}
                </button>
              ))}
            </div>
            <button className="tabs-nav" aria-label="Scroll tabs right" onClick={() => tabsScroll.current?.scrollBy({ left: 220, behavior: "smooth" })}>›</button>
          </div>
          {(tab === "m2026-daily" || tab === "m2026-journal") && (
            <div className="tabs-row">
              <div className="tabs sub-tabs" role="tablist" aria-label="M2026 pages">
                {(tab === "m2026-daily"
                  ? [["today","Today"],["habits","Habits"],["fitness","Fitness"],["food","Food"],["jaap","Jaap"]]
                  : [["journal-notes","Notes"],["timeline","Timeline"],["vision","Vision"]]
                ).map(([id,label]) => {
                  const active = tab === "m2026-daily" ? mDailyTab === id : mJournalTab === id;
                  return <button key={id} className={active ? "active" : ""} onClick={() => tab === "m2026-daily" ? setMDailyTab(id) : setMJournalTab(id)}>{label}</button>;
                })}
              </div>
            </div>
          )}
        </div>
      </header>

      <main className="wrap">
        {error && (
          <div className="error" role="alert">
            <span>{error}</span>
            <button className="ghost" onClick={tab === "feed" ? loadFeed : loadHistory}>retry</button>
          </div>
        )}
        {(tab === "feed" || tab === "playlists") && note && <p className="note">{note}</p>}
        {resume && (
          <div className="note" style={{display:"flex",gap:10,alignItems:"center",justifyContent:"space-between"}}>
            <span>Resume: <strong>{resume.name}</strong></span>
            <span style={{display:"flex",gap:8}}>
              <button className="primary" onClick={async()=>{ try { if(resume.type==="local") await playLocalVideo(resume.id); else await openPdfDocument(resume.id); } catch(e){ setError(e.message); } }}>Open</button>
              <button className="ghost" onClick={()=>{ localStorage.removeItem("ytrec-resume"); setResume(null); }}>Dismiss</button>
            </span>
          </div>
        )}

        <div style={{ display: tab === "interests" ? undefined : "none" }}><Interests /></div>
        <div style={{ display: tab === "local" ? undefined : "none" }}><LocalFiles /></div>
        <div style={{ display: tab === "watched-local" ? undefined : "none" }}><LocalFiles watched /></div>
        <div style={{ display: tab === "pdfs" ? undefined : "none" }}><PdfFiles /></div>
        <div style={{ display: tab === "watched-pdfs" ? undefined : "none" }}><PdfFiles watched /></div>
        <div style={{ display: tab === "subjects-all" ? undefined : "none" }}><StudySubjects status="" /></div>
        <div style={{ display: tab === "subjects-current" ? undefined : "none" }}><StudySubjects status="current" /></div>
        <div style={{ display: tab === "subjects-pending" ? undefined : "none" }}><StudySubjects status="pending" /></div>
        <div style={{ display: tab === "subjects-completed" ? undefined : "none" }}><StudySubjects status="completed" /></div>
        <div style={{ display: tab === "health" ? undefined : "none" }}><Health /></div>
        <div style={{ display: tab === "stats" ? undefined : "none" }}>
          {stats ? <Stats data={stats} /> : <div className="panel"><p className="meta">Loading stats…</p></div>}
        </div>
        {["stats","settings","m2026-daily","m2026-journal","study-log","study-resources","study-goals"].includes(tab) && (
          <MissionProvider>
            {tab === "stats" && <div className="mission-scope" style={{marginTop:16}}><MissionStats /></div>}
            {tab === "settings" && <div className="mission-scope"><MissionSettings /></div>}
            {tab === "m2026-daily" && <div className="mission-scope">
              {mDailyTab === "today" && <Today />}
              {mDailyTab === "habits" && <Habits />}
              {mDailyTab === "fitness" && <Fitness />}
              {mDailyTab === "food" && <Food />}
              {mDailyTab === "jaap" && <Jaap />}
            </div>}
            {tab === "m2026-journal" && <div className="mission-scope">
              {mJournalTab === "journal-notes" && <Notes />}
              {mJournalTab === "timeline" && <Timeline />}
              {mJournalTab === "vision" && <Vision />}
            </div>}
            {(tab === "study-log" || tab === "study-resources") && <div className="mission-scope"><MissionStudy /></div>}
            {tab === "study-goals" && <div className="mission-scope"><Goals /></div>}
          </MissionProvider>
        )}
        <div style={{ display: tab === "upsc" ? undefined : "none" }}><Suspense fallback={null}><UpscApp /></Suspense></div>
        {(tab === "feed" || tab === "playlists" || tab === "history") && (
        <>
        {tab === "feed" && !ytActive && (totals || firstLoad) && (
          <div className={`local-stats${firstLoad ? " loading" : ""}`} aria-label="Feed progress">
            <div className="local-stats-grid">
              <div className="tile"><span>Total videos</span><strong>{totals ? fmt(totals.pool) : "—"}</strong></div>
              <div className="tile"><span>Watched</span><strong>{totals ? fmt(totals.seen) : "—"}</strong></div>
              <div className="tile"><span>Freshly brewed</span><strong>{totals ? fmt(totals.unseen) : "—"}</strong></div>
              <div className="tile accent"><span>Progress</span><strong>{totals && totals.pool ? Math.round((totals.seen / totals.pool) * 100) : 0}%</strong></div>
            </div>
            <div className="progress-row">
              <div className="progress-bar" role="progressbar" aria-valuenow={totals && totals.pool ? Math.round((totals.seen / totals.pool) * 100) : 0} aria-valuemin="0" aria-valuemax="100">
                <span style={{ width: `${totals && totals.pool ? Math.min((totals.seen / totals.pool) * 100, 100) : 0}%` }} />
              </div>
              <span className="meta">{totals ? `${fmt(totals.seen)}/${fmt(totals.pool)} videos savored` : "Brewing…"}</span>
            </div>
          </div>
        )}
        {tab === "feed" && !ytActive && feedTopics.length > 0 && (
          <div className="feed-interests">
            <h3 className="subheading">Interests</h3>
            <div className="interest-row">
              <button className="interest-nav" aria-label="Scroll interests left" onClick={() => interestScroll.current?.scrollBy({ left: -240, behavior: "smooth" })}>‹</button>
              <div className="interest-btns" ref={interestScroll}>
                <button className={`interest-btn${!feedTopic ? " active" : ""}`} onClick={() => pickFeedTopic("")}>All</button>
                {feedTopics.map((t) => (
                  <button key={t.id} className={`interest-btn${String(t.id) === feedTopic ? " active" : ""}`} onClick={() => pickFeedTopic(t.id)}>{t.text}</button>
                ))}
              </div>
              <button className="interest-nav" aria-label="Scroll interests right" onClick={() => interestScroll.current?.scrollBy({ left: 240, behavior: "smooth" })}>›</button>
            </div>
          </div>
        )}
        {tab === "feed" && (
          <form className="toolbar" onSubmit={doYoutubeSearch} style={{marginBottom:12}}>
            <input placeholder="Search YouTube…" value={ytQuery} onChange={(e) => setYtQuery(e.target.value)} aria-label="Search YouTube" />
            <button className="primary" disabled={ytBusy || ytQuery.trim().length < 2}>{ytBusy ? "Searching…" : "Search YouTube"}</button>
            {ytActive && <button type="button" className="ghost" onClick={clearYoutubeSearch}>Back to feed</button>}
            {ytActive && ytNote && <span className="meta">{ytNote}</span>}
          </form>
        )}
        {tab === "feed" && !ytActive && (
          <div className="toolbar" style={{marginBottom:12}}>
            <select value={feedMinDur} onChange={e=>applyFeedFilters(e.target.value, feedChannel)} aria-label="Minimum duration">
              <option value="0">Any duration</option><option value="300">5+ min</option><option value="600">10+ min</option><option value="1200">20+ min</option><option value="3600">60+ min</option>
            </select>
            <input placeholder="Filter channel…" value={feedChannel} onChange={e=>applyFeedFilters(feedMinDur, e.target.value)} aria-label="Filter channel" />
            {feedChannel && <button className="ghost" onClick={()=>applyFeedFilters(feedMinDur,"")}>Clear channel</button>}
          </div>
        )}
        <div className="grid">
          {tab === "feed" && ytActive
            ? ytResults.map((v) => (
              <article className="card" key={v.id}>
                <a className="thumb" href={v.url} target="_blank" rel="noreferrer" aria-label={`Open “${v.title}” on YouTube`}>
                  <img src={v.thumb} alt="" loading="lazy" />
                  {v.duration > 0 && <span className="dur">{fmtDur(v.duration)}</span>}
                </a>
                <div className="body">
                  <h3>{v.title}</h3>
                  <p className="meta">{v.channel}{v.views > 0 && <> <span className="dot">·</span> {fmt(v.views)} views</>}</p>
                  <div className="foot"><span className="chip">YouTube</span></div>
                </div>
              </article>
            ))
            : firstLoad
            ? Array.from({ length: 8 }, (_, i) => <Skeleton key={i} />)
            : tab === "playlists"
              ? playlists.map((p, i) => <PlaylistCard key={p.id} p={p} pos={i + 1} voted={playlistVoted} leaving={leaving.has(p.id)} onVote={onPlaylistVote} />)
              : showing.map((video, i) => (
                <Card
                  key={video.id}
                  video={video}
                  pos={tab === "feed" ? i + 1 : 0}
                  voted={voted}
                  leaving={leaving.has(video.id)}
                  onVote={onVote}
                  onMore={tab === "feed" ? onMoreLike : undefined}
                  onMute={tab === "feed" ? onMuteChannel : undefined}
                  extra={
                    tab === "history"
                      ? `seen ${video.seen_count}× · ${ago(video.seen_at)}`
                      : ""
                  }
                />
              ))}
        </div>
        {tab === "history" && playlists.length > 0 && (
          <>
            <h3 className="subheading" style={{marginTop:24}}>Playlists</h3>
            <div className="grid">
              {playlists.map((p, i) => <PlaylistCard key={`hpl-${p.id}`} p={p} pos={i + 1} voted={playlistVoted} leaving={leaving.has(p.id)} onVote={onPlaylistVote} />)}
            </div>
          </>
        )}

        <div ref={sentinel} className="sentinel" aria-live="polite">
          {ytBusy && <span className="spinner" />}
          {!ytActive && busy && showing.length > 0 && <span className="spinner" />}
          {!ytActive && !busy && tab === "feed" && exhausted && (
            <>
              <p>That's everything new for now.</p>
              <button className="ghost" onClick={restart}>brew another batch</button>
            </>
          )}
          {!busy && tab === "history" && historyStarted && history.length === 0 && (
            <p>Nothing tasted yet — browse the feed first.</p>
          )}
          {!busy && tab === "history" && historyDone && history.length > 0 && (
            <p>You're at the very first brew.</p>
          )}
          {!busy && tab === "playlists" && playlistsStarted && playlists.length === 0 && (
            <p>No playlists yet — hit “fetch playlists” to brew some.</p>
          )}
          {!busy && tab === "playlists" && playlistsDone && playlists.length > 0 && (
            <p>That's all the playlists for now.</p>
          )}
        </div>
        </>
        )}
        <div className="toast" aria-live="polite" aria-atomic="true">{toast}</div>
        {palette && (
          <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.45)",zIndex:1000,display:"grid",placeItems:"start center",paddingTop:"10vh"}} onClick={()=>setPalette(false)}>
            <div style={{width:"min(720px,92vw)",background:"var(--panel,#141821)",border:"1px solid var(--line,#2a3342)",borderRadius:14,padding:14}} onClick={e=>e.stopPropagation()}>
              <input autoFocus placeholder="Search videos, playlists, docs, local files, subjects…" value={palQ} onChange={e=>setPalQ(e.target.value)} aria-label="Search" style={{width:"100%",marginBottom:10}} />
              <div style={{maxHeight:360,overflow:"auto",display:"grid",gap:6}}>
                {palRes.map((r,i) => (
                  <button key={i} className="ghost" style={{textAlign:"left",display:"flex",justifyContent:"space-between",gap:10}} onClick={() => {
                    setPalette(false); setPalQ(""); setPalRes([]);
                    if (r.type === "video" || r.type === "playlist") window.open(r.url, "_blank");
                    else if (r.type === "local") { playLocalVideo(r.id).catch(()=>{}); }
                    else if (r.type === "document") { openPdfDocument(r.id).catch(()=>{}); }
                    else if (r.type === "subject") { switchTab(`subjects-${r.status||"current"}`); }
                  }}>
                    <span><strong>{r.title}</strong> <span className="meta">· {r.sub}</span></span>
                    <span className="chip">{r.type}</span>
                  </button>
                ))}
                {palQ.trim().length >= 2 && palRes.length === 0 && <p className="meta">No results.</p>}
              </div>
            </div>
          </div>
        )}
      </main>
    </>
  );
}
