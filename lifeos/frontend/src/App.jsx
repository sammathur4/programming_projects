import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { deleteDownload, downloadAction, downloadMedia, getDownloads, openPdfDocument, playLocalVideo, searchAll } from "./api";
import { parseHash } from "./hashParams";
import Feed from "./Feed";
import FeedStats from "./FeedStats";
import Interests from "./Interests";
import LocalFiles from "./LocalFiles";
import PdfFiles from "./PdfFiles";
import StudySubjects from "./StudySubjects";
import SubjectDetail from "./SubjectDetail";
import Health from "./Health";
import { Provider as MissionProvider, get as missionGet } from "./mission/store";
import Today from "./mission/pages/Today";
import Habits from "./mission/pages/Habits";
import Fitness from "./mission/pages/Fitness";
import Food from "./mission/pages/Food";
import Goals from "./mission/pages/Goals";
import GoalDetail from "./mission/pages/GoalDetail";
import Notes from "./mission/pages/Notes";
import MissionStats from "./mission/pages/Stats";
import Timeline from "./mission/pages/Timeline";
import Vision from "./mission/pages/Vision";
import MissionSettings from "./mission/pages/Settings";
import QuickAdd from "./mission/QuickAdd";
const UpscApp = lazy(() => import("./upsc/UpscApp"));

const NAV = [
  { id: "browse", label: "Browse", pages: [["feed", "📺 Feed"], ["playlists", "📂 Playlists"], ["history", "🕘 Watch history"]] },
  { id: "library", label: "Library", pages: [["local", "🎬 Local videos"], ["pdfs", "📄 Documents"], ["watched-local", "✅ Watched videos"], ["watched-pdfs", "📖 Read docs"]] },
  { id: "mission", label: "Mission", pages: [["m-today", "☀️ Today"], ["m-habits", "🔁 Habits"], ["m-fitness", "💪 Fitness"], ["m-food", "🥗 Food"], ["m-goals", "🎯 Goals"], ["m-notes", "📝 Notes"], ["m-timeline", "🗓️ Timeline"], ["m-vision", "🔭 Vision"], ["m-stats", "📊 Body Mission Stats"]] },
  { id: "study", label: "Study", pages: [["subjects-all", "📚 All subjects"], ["subjects-current", "▶️ Current"], ["subjects-pending", "⏳ Pending"], ["subjects-completed", "🏁 Completed"], ["subjects-skipped", "⏭️ Skipped"], ["subjects-tasks", "☑️ Tasks"]] },
  { id: "upsc", label: "UPSC", pages: [["upsc-syllabus", "🧭 Syllabus"], ["upsc-practice", "✍️ Practice"], ["upsc-quiz", "⚡ Quiz"], ["upsc-test", "🧪 Test"], ["upsc-review", "🔍 Review queue"], ["upsc-bookmarks", "🔖 Bookmarks"], ["upsc-history", "📜 Attempts"], ["upsc-account", "👤 Account"]] },
  { id: "more", label: "More", pages: [["stats", "📈 Feed stats"], ["health", "🩺 App Health"]] },
];
const PAGE_SUB = {
  feed: "Fresh videos picked for your interests.", playlists: "Saved playlists and collections.", history: "What you watched recently.",
  local: "Videos stored on this machine.", pdfs: "Documents and PDFs in your library.", "watched-local": "Local videos you’ve finished.", "watched-pdfs": "Documents you’ve already read.",
  "subjects-all": "All study subjects in one place.", "subjects-current": "Subjects you’re actively studying.", "subjects-pending": "Subjects waiting to start.", "subjects-completed": "Subjects you’ve finished.", "subjects-skipped": "Subjects you’ve skipped.", "subjects-tasks": "Tasks across your subjects.",
  "m-today": "Your daily dashboard and check-ins.", "m-habits": "Consistency, heatmaps, and habit settings.", "m-fitness": "Workouts, weight, measures, and daily logs.", "m-food": "Calories, macros, and meal diary.", "m-goals": "Long-term objectives and checkpoints.", "m-notes": "Quick notes tagged for later.", "m-timeline": "Activity across habits, fitness, and more.", "m-vision": "Your big picture and direction.", "m-stats": "Body, habits, study, and mission progress trends.",
  "upsc-syllabus": "Syllabus, subjects and PYQ topics.", "upsc-practice": "Search and attempt past questions.", "upsc-quiz": "Timed MCQ sets with instant scoring.", "upsc-test": "Yearwise timed mock tests for Prelims and Mains.", "upsc-review": "Questions flagged for a second pass.", "upsc-bookmarks": "Questions saved for later.", "upsc-history": "Your attempt history.", "upsc-account": "Profile, progress and goals.",
  stats: "Feed performance and engagement stats.", health: "System health and diagnostics.", interests: "Topics and preferences for your feed.",
};
const ROUTES = new Set(NAV.flatMap((s) => s.pages.map(([id]) => id)));
const ALIASES = {
  m2026: "m-today", mission: "m-today", today: "m-today", habits: "m-habits",
  fitness: "m-fitness", food: "m-food", "journal-notes": "m-notes",
  timeline: "m-timeline", vision: "m-vision",
  "study-goals": "m-goals", settings: "health", interests: "health",
  upsc: "upsc-syllabus",
};
const routeFromHash = () => {
  let { path: raw } = parseHash();
  if (raw.startsWith("upsc/")) raw = `upsc-${raw.slice(5)}`;
  if (raw.startsWith("upsc-practice/")) return "upsc-practice";
  if (raw.startsWith("subject/")) { const id = raw.slice(8); if (/^\d+$/.test(id)) return `subject-${id}`; }
  if (raw.startsWith("m-goal/")) { const id = raw.slice(7); if (/^\d+$/.test(id)) return `m-goal-${id}`; }
  if (/^subject-\d+$/.test(raw) || /^m-goal-\d+$/.test(raw)) return raw;
  return ROUTES.has(raw) ? raw : (ALIASES[raw] || "feed");
};
const MISSION_ROUTES = new Set(NAV.find((s) => s.id === "mission").pages.map(([id]) => id));

export default function App() {
  const [tab, setTab] = useState(routeFromHash);
  const [navOpen, setNavOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    const t = routeFromHash();
    const secId = /^subject-\d+$/.test(t) ? 'study' : /^m-goal-\d+$/.test(t) ? 'mission' : (NAV.find(s => s.pages.some(([id]) => id === t))?.id || 'browse');
    return Object.fromEntries(NAV.map(s => [s.id, s.id !== secId]));
  });
  const [palette, setPalette] = useState(false);
  const [palQ, setPalQ] = useState("");
  const [palRes, setPalRes] = useState([]);
  const [resume, setResume] = useState(() => {
    try { return JSON.parse(localStorage.getItem("ytrec-resume") || "null"); } catch { return null; }
  });
  const [resumeError, setResumeError] = useState("");
  const [dlOpen, setDlOpen] = useState(false);
  const [downloads, setDownloads] = useState([]);
  const [dlUrl, setDlUrl] = useState("");
  const [dlBusy, setDlBusy] = useState(false);
  const [dlError, setDlError] = useState("");

  const refreshDownloads = useCallback(async () => {
    try { setDownloads((await getDownloads(60)).downloads || []); }
    catch (e) { setDlError(e.message); }
  }, []);

  useEffect(() => {
    if (!dlOpen) return;
    refreshDownloads();
    const t = setInterval(refreshDownloads, 2000);
    return () => clearInterval(t);
  }, [dlOpen, refreshDownloads]);

  const submitDownload = useCallback(async (url) => {
    const u = (url || dlUrl).trim();
    if (!u) return;
    setDlBusy(true); setDlError("");
    try {
      await downloadMedia(u);
      setDlUrl("");
      await refreshDownloads();
    } catch (e) { setDlError(e.message); }
    finally { setDlBusy(false); }
  }, [dlUrl, refreshDownloads]);

  const onDownload = useCallback(() => { setDlOpen(true); setDlError(""); }, []);

  const onDlAction = useCallback(async (id, action) => {
    setDlError("");
    try { await downloadAction(id, action); await refreshDownloads(); }
    catch (e) { setDlError(e.message); }
  }, [refreshDownloads]);

  const onDlDelete = useCallback(async (id) => {
    setDlError("");
    try { await deleteDownload(id); await refreshDownloads(); }
    catch (e) { setDlError(e.message); }
  }, [refreshDownloads]);

  const switchTab = useCallback((next) => {
    setTab(next);
    setNavOpen(false);
    const hash = next === "feed" ? "" : `/${next}`;
    if (window.location.hash !== hash) window.location.hash = hash;
  }, []);

  useEffect(() => {
    if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
    const onHashChange = () => setTab(routeFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); return; }
      if (e.key === "Escape") { setPalette(false); setNavOpen(false); setDlOpen(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const el = document.querySelector('.rail-link.is-active');
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [tab, navOpen]);

  useEffect(() => {
    const secId = /^subject-\d+$/.test(tab) ? 'study' : /^m-goal-\d+$/.test(tab) ? 'mission' : (NAV.find(s => s.pages.some(([id]) => id === tab))?.id || 'browse');
    setCollapsed(c => c[secId] ? { ...c, [secId]: false } : c);
  }, [tab]);

  useEffect(() => {
    if (!palette) return;
    const q = palQ.trim().toLowerCase();
    if (q.length < 2) { setPalRes([]); return; }
    const t = setTimeout(() => {
      const baseResults = [];
      searchAll(palQ).then((d) => { baseResults.push(...(d.results || [])); }).catch(() => {}).finally(() => {
        Promise.allSettled([
          missionGet('/mission-api/notes/').then((d) => {
            const items = d.results || d || [];
            for (const n of items) if ((n.text || '').toLowerCase().includes(q) || (n.ref || '').toLowerCase().includes(q)) baseResults.push({ type: 'note', title: (n.text || '').slice(0, 60), sub: n.tag || 'note', id: n.id });
          }),
          missionGet('/mission-api/objectives/').then((d) => {
            const items = d.results || d || [];
            for (const g of items) if ((g.objective || '').toLowerCase().includes(q) || (g.area || '').toLowerCase().includes(q)) baseResults.push({ type: 'goal', title: g.objective, sub: g.area || 'goal', id: g.id });
          }),
          missionGet('/mission-api/habits/').then((d) => {
            const items = d.results || d || [];
            for (const h of items) if ((h.name || '').toLowerCase().includes(q)) baseResults.push({ type: 'habit', title: h.name, sub: 'habit', id: h.id });
          }),
        ]).finally(() => setPalRes(baseResults));
      });
    }, 200);
    return () => clearTimeout(t);
  }, [palette, palQ]);

  const openResult = (r) => {
    setPalette(false); setPalQ(""); setPalRes([]);
    if (r.type === "video" || r.type === "playlist") window.open(r.url, "_blank");
    else if (r.type === "local") playLocalVideo(r.id).catch(() => {});
    else if (r.type === "document") openPdfDocument(r.id).catch(() => {});
    else if (r.type === "subject") switchTab(`subjects-${r.status || "current"}`);
    else if (r.type === "note") switchTab("m-notes");
    else if (r.type === "goal") switchTab(`m-goal-${r.id}`);
    else if (r.type === "habit") switchTab("m-habits");
  };

  const isSubjectDetail = /^subject-\d+$/.test(tab);
  const isGoalDetail = /^m-goal-\d+$/.test(tab);
  const section = isSubjectDetail ? NAV.find((s) => s.id === "study") : isGoalDetail ? NAV.find((s) => s.id === "mission") : (NAV.find((s) => s.pages.some(([id]) => id === tab)) || NAV[0]);
  const pageLabel = isSubjectDetail ? "Subject" : isGoalDetail ? "Goal" : (section.pages.find(([id]) => id === tab)?.[1] || section.label);
  const pageSub = isSubjectDetail ? "Subject details and study resources." : isGoalDetail ? "Track progress, checkpoints, and key metrics." : (PAGE_SUB[tab] || "");
  const isFeedTab = ["feed", "playlists", "history"].includes(tab);

  return (
    <div className="shell">
      {navOpen && <div className="rail-scrim" aria-hidden="true" onClick={() => setNavOpen(false)} />}
      <aside id="main-nav" className={`rail${navOpen ? " is-open" : ""}`} aria-label="Main navigation">
        <div className="rail-top">
          <a className="rail-brand" href="#/feed"><span>MISSION</span><strong>2026</strong></a>
          <button className="rail-close ui-btn ui-icon-btn ui-btn--ghost" aria-label="Close navigation" onClick={() => setNavOpen(false)}>✕</button>
        </div>
        <nav>
          {NAV.map((s) => {
            const isCollapsed = !!collapsed[s.id];
            return (
              <div className="rail-group" key={s.id}>
                <button type="button" className="rail-label rail-label--toggle" aria-expanded={!isCollapsed} onClick={() => setCollapsed(c => ({ ...c, [s.id]: !c[s.id] }))}>
                  <span>{s.label}</span><span className="rail-caret" aria-hidden="true">{isCollapsed ? '▸' : '▾'}</span>
                </button>
                {!isCollapsed && s.pages.map(([id, label]) => (
                  <button key={id} className={`rail-link${tab === id || (isGoalDetail && id === "m-goals") ? " is-active" : ""}`}
                    aria-current={tab === id || (isGoalDetail && id === "m-goals") ? "page" : undefined} onClick={() => switchTab(id)}>
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            );
          })}
        </nav>
      </aside>
      <div className="shell-main">
        <header className="top">
          <div className="top-bar">
            <div className="ui-row">
              <button className="nav-toggle ui-btn ui-icon-btn ui-btn--ghost"
                aria-label={navOpen ? "Close navigation" : "Open navigation"}
                aria-expanded={navOpen} aria-controls="main-nav" onClick={() => setNavOpen((o) => !o)}>
                <span className="menu-icon" aria-hidden="true" />
              </button>
              <div className="crumb"><span>{section.label}</span><h1>{pageLabel}</h1>{pageSub && <p className="crumb-sub">{pageSub}</p>}</div>
            </div>
            <div className="top-meta">
              <button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={onDownload}>⬇ Download</button>
              <button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setPalette(true)} aria-keyshortcuts="Control+K">⌕ Search <span className="ui-dim">Ctrl K</span></button>
            </div>
          </div>
        </header>
        <main className="wrap">
          {resumeError && <div className="ui-banner ui-banner--error" role="alert">{resumeError}</div>}
          {resume && (
            <div className="ui-banner ui-banner--ok">
              <span>Resume: <strong>{resume.name}</strong></span>
              <span className="ui-row">
                <button className="ui-btn ui-btn--primary ui-btn--sm" onClick={async () => {
                  try {
                    if (resume.type === "local") await playLocalVideo(resume.id);
                    else await openPdfDocument(resume.id);
                  } catch (e) { setResumeError(e.message); }
                }}>Open</button>
                <button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => {
                  localStorage.removeItem("ytrec-resume"); setResume(null);
                }}>Dismiss</button>
              </span>
            </div>
          )}

          {isFeedTab && <Feed tab={tab} onNavigate={switchTab} onOpenDownloads={onDownload} />}
          {tab === "interests" && <Interests />}
          {tab === "local" && <LocalFiles key="local" />}
          {tab === "watched-local" && <LocalFiles key="watched-local" watched />}
          {tab === "pdfs" && <PdfFiles />}
          {tab === "watched-pdfs" && <PdfFiles watched />}
          {tab === "subjects-all" && <StudySubjects status="" />}
          {tab === "subjects-current" && <StudySubjects status="current" />}
          {tab === "subjects-pending" && <StudySubjects status="pending" />}
          {tab === "subjects-completed" && <StudySubjects status="completed" />}
          {tab === "subjects-skipped" && <StudySubjects status="skipped" />}
           {tab === "subjects-tasks" && <StudySubjects status="" mode="tasks" />}
          {tab.startsWith("subject-") && /^subject-\d+$/.test(tab) && <SubjectDetail id={tab.slice(8)} onBack={() => switchTab("subjects-all")} />}
          {tab === "health" && <Health />}
          {tab === "stats" && <FeedStats />}

          <MissionProvider>
            {(MISSION_ROUTES.has(tab) || isGoalDetail || tab === "health") && (
              <div className="mission-scope">
                {tab === "m-today" && <Today />}
                {tab === "m-habits" && <Habits />}
                {tab === "m-fitness" && <Fitness />}
                {tab === "m-food" && <Food />}
                {tab === "m-notes" && <Notes />}
                {tab === "m-timeline" && <Timeline />}
                {tab === "m-vision" && <Vision />}
                {tab === "m-goals" && <Goals />}
                {isGoalDetail && <GoalDetail id={tab.slice(7)} onBack={() => switchTab("m-goals")} />}
                {tab === "m-stats" && <MissionStats />}
                {tab === "health" && <Health />}
              </div>
            )}
            {(MISSION_ROUTES.has(tab) || isGoalDetail) && <QuickAdd />}
          </MissionProvider>
          {tab.startsWith("upsc-") && (
            <Suspense fallback={<div className="ui-card"><span className="ui-muted">Loading UPSC…</span></div>}>
              <UpscApp page={tab.slice(5)} onNavigate={(p) => switchTab(`upsc-${p}`)} />
            </Suspense>
          )}
        </main>
      </div>
      {dlOpen && (
        <div className="ui-modal-bg" onMouseDown={(e) => e.target === e.currentTarget && setDlOpen(false)}>
          <div className="ui-modal" role="dialog" aria-modal="true" aria-label="Downloads" onMouseDown={(e) => e.stopPropagation()} style={{ maxWidth: 720 }}>
            <header>
              <h2>Downloads</h2>
              <button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setDlOpen(false)} aria-label="Close downloads">✕</button>
            </header>
            <div className="ui-modal__body">
              <form className="ui-row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); submitDownload(); }}>
                <input className="ui-input" style={{ flex: 1 }} placeholder="Paste YouTube video or playlist URL…" value={dlUrl} onChange={(e) => setDlUrl(e.target.value)} aria-label="Download URL" />
                <button className="ui-btn ui-btn--primary" type="submit" disabled={dlBusy || !dlUrl.trim()}>{dlBusy ? "Starting…" : "Start"}</button>
              </form>
              {dlError && <div className="ui-banner ui-banner--error" role="alert">{dlError}</div>}
              <div style={{ display: "grid", gap: 10, maxHeight: "55vh", overflow: "auto" }}>
                {downloads.length === 0 && <p className="ui-muted" style={{ margin: 0 }}>No downloads yet.</p>}
                {downloads.map((d) => (
                  <div key={d.id} className="ui-card" style={{ padding: 12, display: "grid", gap: 8 }}>
                    <div className="ui-row--between" style={{ gap: 8, alignItems: "start" }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.title || d.yt_id || d.url}</div>
                        <div className="ui-muted" style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.url}</div>
                      </div>
                      <span className={`ui-pill${d.status === "completed" ? " ui-pill--ok" : d.status === "failed" ? " ui-pill--danger" : d.status === "running" ? " ui-pill--accent" : ""}`}>{d.status}</span>
                    </div>
                    {(d.status === "running" || d.status === "paused" || d.status === "queued") && (
                      <div>
                        <div className="ui-progress" role="progressbar" aria-valuenow={Math.round(d.progress || 0)} aria-valuemin="0" aria-valuemax="100"><span style={{ width: `${Math.max(0, Math.min(100, d.progress || 0))}%` }} /></div>
                        <div className="ui-muted" style={{ fontSize: 12, marginTop: 4 }}>{Math.round(d.progress || 0)}%{d.speed ? ` · ${d.speed}` : ""}{d.eta ? ` · ETA ${d.eta}` : ""}</div>
                      </div>
                    )}
                    {d.error && d.status !== "completed" && <div className="ui-muted" style={{ fontSize: 12, color: "var(--danger, #e55)" }}>{d.error}</div>}
                    <div className="ui-row" style={{ gap: 6, flexWrap: "wrap" }}>
                      {d.status === "running" && <button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => onDlAction(d.id, "pause")}>Pause</button>}
                      {d.status === "paused" && <button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => onDlAction(d.id, "resume")}>Resume</button>}
                      {(d.status === "running" || d.status === "paused" || d.status === "queued") && <button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => onDlAction(d.id, "cancel")}>Cancel</button>}
                      <button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => onDlDelete(d.id)}>Remove</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      {palette && (
        <div className="ui-modal-bg" onMouseDown={(e) => e.target === e.currentTarget && setPalette(false)}>
          <div className="ui-modal" role="dialog" aria-modal="true" aria-label="Search everything" onMouseDown={(e) => e.stopPropagation()}>
            <header><h2>Search everything</h2><button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setPalette(false)} aria-label="Close search">✕</button></header>
            <div className="ui-modal__body">
              <input autoFocus className="ui-input" placeholder="Search videos, playlists, docs, local files, subjects…"
                value={palQ} onChange={(e) => setPalQ(e.target.value)} aria-label="Search" />
              <div className="palette-results">
                {palRes.map((r, i) => (
                  <button key={i} className="ui-btn ui-btn--ghost palette-result" onClick={() => openResult(r)}>
                    <span><strong>{r.title}</strong> <span className="ui-muted">· {r.sub}</span></span>
                    <span className="ui-pill">{r.type}</span>
                  </button>
                ))}
                {palQ.trim().length >= 2 && palRes.length === 0 && <p className="ui-muted">No results.</p>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
