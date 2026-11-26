#!/usr/bin/env python3
"""Local YouTube recommender.

Reads interests.txt, pulls fresh search results with yt-dlp, ranks them here
on your machine. No account, no API key, no Google recommendations.

Videos are kept in videos.json (id, url, title ... ). The generated page shows a
random slice of that pool and remembers what it already showed in localStorage,
so every refresh gives you different videos. Thumbs up/down are saved to
votes.json when you browse with --serve.

    python3 recommend.py              # fetch, save pool, open page
    python3 recommend.py --serve      # serve the page so votes/clicks are saved
    python3 recommend.py --enrich     # cache description/tags/likes for pool videos
    python3 recommend.py --stats      # impressions, clicks and CTR so far
    python3 recommend.py --self-test
"""
import argparse
import configparser
import json
import math
import re
import shutil
import subprocess
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path

import pymysql
from pymysql.cursors import DictCursor

HERE = Path(__file__).resolve().parent
OUT = HERE / "recommendations.html"
DB_CONF = HERE / "db.ini"
LEGACY_POOL = HERE / "videos.json"      # pre-MySQL files, only read by --migrate
LEGACY_VOTES = HERE / "votes.json"
LEGACY_EVENTS = HERE / "events.jsonl"
WATCHED_FILES = [HERE / "watched.txt", Path.home() / "Videos/YouTube/downloaded.txt"]
VARIANT = "kw-views-v1"   # bump when the scoring changes, so CTR logs stay comparable
STOP = set("the and for with you your this that from what how why best top new full "
           "video videos watch hindi english lecture lectures class part".split())

SCHEMA = """
CREATE TABLE IF NOT EXISTS videos (
  id VARCHAR(16) PRIMARY KEY,
  url VARCHAR(512), title TEXT, channel VARCHAR(255),
  duration INT DEFAULT 0, views BIGINT DEFAULT 0,
  topic VARCHAR(200), score DOUBLE DEFAULT 0,
  description MEDIUMTEXT, tags JSON, categories JSON,
  likes BIGINT DEFAULT 0, followers BIGINT DEFAULT 0, uploaded CHAR(8),
  first_seen DATETIME, last_seen DATETIME, enriched_at DATETIME,
  KEY idx_score (score)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS votes (
  video_id VARCHAR(16) PRIMARY KEY, v TINYINT NOT NULL, updated_at DATETIME
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS events (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  t DATETIME NOT NULL, kind ENUM('impression','click') NOT NULL,
  video_id VARCHAR(16) NOT NULL, pos INT DEFAULT 0,
  topic VARCHAR(200), score DOUBLE, variant VARCHAR(20),
  KEY idx_t (t), KEY idx_kind (kind), KEY idx_video (video_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
"""

VIDEO_COLS = ("id", "url", "title", "channel", "duration", "views", "topic", "score",
              "description", "tags", "categories", "likes", "followers", "uploaded",
              "first_seen", "last_seen", "enriched_at")


def connect():
    cp = configparser.ConfigParser()
    if not cp.read(DB_CONF):
        sys.exit(f"missing {DB_CONF.name} - [mysql] host/user/password/database")
    c = cp["mysql"]
    return pymysql.connect(host=c["host"], user=c["user"], password=c["password"],
                           database=c["database"], charset="utf8mb4",
                           autocommit=True, cursorclass=DictCursor)


def ensure_schema():
    conn = connect()
    with conn, conn.cursor() as cur:
        for stmt in SCHEMA.strip().split(";"):
            if stmt.strip():
                cur.execute(stmt)


def _json(v):
    if isinstance(v, (list, dict)):
        return json.dumps(v)
    return v or "[]"


def _unjson(v):
    if isinstance(v, (bytes, str)):
        try:
            return json.loads(v)
        except json.JSONDecodeError:
            return []
    return v or []


def load_pool():
    conn = connect()
    with conn, conn.cursor() as cur:
        cur.execute("SELECT * FROM videos")
        rows = cur.fetchall()
    for r in rows:
        r["tags"], r["categories"] = _unjson(r["tags"]), _unjson(r["categories"])
    return {r["id"]: r for r in rows}


def upsert_videos(recs):
    rows = [tuple(_json(r.get(c)) if c in ("tags", "categories") else r.get(c)
                  for c in VIDEO_COLS) for r in recs]
    if not rows:
        return
    update = ", ".join(f"{c}=VALUES({c})" for c in VIDEO_COLS if c != "id")
    conn = connect()
    with conn, conn.cursor() as cur:
        cur.executemany(
            f"INSERT INTO videos ({', '.join(VIDEO_COLS)}) "
            f"VALUES ({', '.join(['%s'] * len(VIDEO_COLS))}) "
            f"ON DUPLICATE KEY UPDATE {update}", rows)


def load_votes():
    conn = connect()
    with conn, conn.cursor() as cur:
        cur.execute("SELECT video_id, v FROM votes")
        return {r["video_id"]: r["v"] for r in cur.fetchall()}


def set_vote(vid, v):
    conn = connect()
    now = datetime.now().isoformat(sep=" ", timespec="seconds")
    with conn, conn.cursor() as cur:
        if v:
            cur.execute("REPLACE INTO votes (video_id, v, updated_at) VALUES (%s, %s, %s)",
                        (vid, v, now))
        else:
            cur.execute("DELETE FROM votes WHERE video_id = %s", (vid,))


def load_topics():
    topics = []
    for line in (HERE / "interests.txt").read_text().splitlines():
        line = line.split("#")[0].strip()
        if not line:
            continue
        topic, _, weight = line.partition("|")
        topics.append((topic.strip(), float(weight) if weight.strip() else 1.0))
    return topics


def fetch(topic, n):
    cmd = ["yt-dlp", f"ytsearch{n}:{topic}", "--flat-playlist",
           "--dump-json", "--no-warnings", "--ignore-errors"]
    try:
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=180).stdout
    except subprocess.TimeoutExpired:
        print(f"  ! timed out: {topic}", file=sys.stderr)
        return []
    return [json.loads(line) for line in out.splitlines() if line.startswith("{")]


def words(text):
    return {w for w in re.findall(r"[a-z0-9]+", (text or "").lower())
            if len(w) > 2 and w not in STOP}


def score(video, topic, weight):
    """Bigger is better. Keyword match + popularity + your topic weight."""
    hits = len(words(topic) & words(video.get("title")))
    views = video.get("view_count") or 0
    s = weight * (1 + 2 * hits) * (1 + math.log10(views + 1) / 10)
    if 0 < (video.get("duration") or 0) < 60:   # almost always shorts
        s *= 0.2
    return round(s, 3), hits


def watched_ids():
    ids = set()
    for path in WATCHED_FILES:
        if not path.exists():
            continue
        for line in path.read_text().splitlines():
            parts = line.split()
            if parts:
                ids.add(parts[-1] if parts[0] == "youtube" else parts[0])
    return ids


def collect(topics, per_topic):
    with ThreadPoolExecutor(max_workers=4) as pool:
        raw = list(pool.map(lambda t: fetch(t[0], per_topic), topics))
    best, channel_count, seen = {}, {}, watched_ids()
    for (topic, weight), videos in zip(topics, raw):
        for v in videos:
            vid = v.get("id")
            if not vid or vid in seen or vid in ("", None):
                continue
            s, hits = score(v, topic, weight)
            if vid in best and best[vid][0] >= s:
                continue
            ch = v.get("channel") or "?"
            if channel_count.get(ch, 0) >= 2 and vid not in best:
                continue
            if vid not in best:
                channel_count[ch] = channel_count.get(ch, 0) + 1
            best[vid] = (s, topic, hits, v)
    return [row for row in best.values()], raw


def merge(pool, rows):
    """Add this run's videos to the saved pool. Keeps the best score per id."""
    now = datetime.now().isoformat(timespec="seconds")
    for s, topic, _hits, v in rows:
        vid = v["id"]
        rec = pool.get(vid) or {"id": vid, "first_seen": now}
        rec.update({
            "url": v.get("url") or f"https://www.youtube.com/watch?v={vid}",
            "title": v.get("title") or "",
            "channel": v.get("channel") or "",
            "duration": int(v.get("duration") or 0),
            "views": v.get("view_count") or 0,
            "topic": topic,
            "score": max(s, rec.get("score", 0)),
            "last_seen": now,
        })
        pool[vid] = rec
    return pool


def details(vid):
    """Full metadata for one video: description, tags, likes, followers, date."""
    cmd = ["yt-dlp", f"https://www.youtube.com/watch?v={vid}", "--dump-json", "--no-warnings",
           "--no-playlist", "--ignore-no-formats-error"]
    try:
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=180).stdout
        return json.loads(out) if out.strip() else None
    except (subprocess.TimeoutExpired, json.JSONDecodeError):
        return None


def enrich(pool, workers=4, batch=40):
    """Fetch description/tags/likes once per video and cache them in MySQL."""
    todo = [vid for vid, r in pool.items() if not r.get("enriched_at")]
    print(f"Enriching {len(todo)} of {len(pool)} videos ({workers} at a time)...")
    done = failed = 0
    for i in range(0, len(todo), batch):
        chunk = todo[i:i + batch]
        with ThreadPoolExecutor(max_workers=workers) as ex:
            found = list(ex.map(details, chunk))
        changed = []
        for vid, d in zip(chunk, found):
            if not d:
                failed += 1
                continue
            rec = pool[vid]
            rec.update({
                "enriched_at": datetime.now().replace(microsecond=0),
                "description": (d.get("description") or "")[:4000],
                "tags": d.get("tags") or [],
                "categories": d.get("categories") or [],
                "likes": d.get("like_count") or 0,
                "followers": d.get("channel_follower_count") or 0,
                "uploaded": d.get("upload_date") or "",
            })
            rec["views"] = rec.get("views") or d.get("view_count") or 0
            changed.append(rec)
            done += 1
        upsert_videos(changed)
        print(f"  {min(i + batch, len(todo))}/{len(todo)}  ok {done}  failed {failed}")
    print(f"enriched {done}, failed {failed} - rerun --enrich to retry failures")


EVENT_KINDS = {"impression", "click"}


def normalize_events(payload):
    """Accepts one event or {kind, v, items: [...]}; returns clean event dicts."""
    if isinstance(payload, dict) and isinstance(payload.get("items"), list):
        payload = [dict(it, kind=payload.get("kind"), v=payload.get("v"))
                   for it in payload["items"] if isinstance(it, dict)]
    elif isinstance(payload, dict):
        payload = [payload]
    if not isinstance(payload, list):
        return []
    now = datetime.now().isoformat(timespec="seconds")
    out = []
    for e in payload[:500]:
        if not isinstance(e, dict):
            continue
        kind, vid = e.get("kind"), str(e.get("id") or "")
        if kind not in EVENT_KINDS or not vid:
            continue
        try:
            pos = int(e.get("pos") or 0)
        except (TypeError, ValueError):
            pos = 0
        out.append({"t": now, "kind": kind, "id": vid, "pos": pos,
                    "topic": str(e.get("topic") or "")[:200],
                    "score": e.get("score"), "v": str(e.get("v") or "")[:20]})
    return out


def log_events(events):
    conn = connect()
    with conn, conn.cursor() as cur:
        cur.executemany(
            "INSERT INTO events (t, kind, video_id, pos, topic, score, variant) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s)",
            [(e["t"], e["kind"], e["id"], e["pos"], e["topic"], e["score"], e["v"])
             for e in events])


def print_stats():
    conn = connect()
    with conn, conn.cursor() as cur:
        cur.execute("SELECT kind, COUNT(*) n FROM events GROUP BY kind")
        totals = {r["kind"]: r["n"] for r in cur.fetchall()}
        ti, tc = totals.get("impression", 0), totals.get("click", 0)
        if not ti:
            print("no events yet - browse with --serve and click a few videos")
            return
        print(f"impressions {ti}  clicks {tc}  CTR {tc / ti:.1%}")
        cur.execute("SELECT variant, SUM(kind='impression') i, SUM(kind='click') c "
                    "FROM events GROUP BY variant")
        for r in cur.fetchall():
            print(f"  variant {r['variant'] or '?'}: {r['c']}/{r['i']} clicks  "
                  f"{(r['c'] / r['i'] if r['i'] else 0):.1%}")
        cur.execute("SELECT topic, SUM(kind='impression') i, SUM(kind='click') c "
                    "FROM events GROUP BY topic HAVING i >= 10 ORDER BY c / i DESC LIMIT 12")
        print("top topics by CTR (min 10 impressions):")
        for r in cur.fetchall():
            print(f"  {r['c'] / r['i']:6.1%}  {r['c']:3}/{r['i']:3}  {(r['topic'] or '')[:60]}")
        cur.execute("SELECT e.video_id, COUNT(*) n, v.title FROM events e "
                    "LEFT JOIN videos v ON v.id = e.video_id "
                    "WHERE e.kind = 'click' GROUP BY e.video_id, v.title "
                    "ORDER BY n DESC LIMIT 5")
        clicked = cur.fetchall()
        if clicked:
            print("most clicked:")
            for r in clicked:
                print(f"  {r['n']:3} clicks  {(r['title'] or r['video_id'])[:60]}")


def migrate():
    """One-time import of the old videos.json / votes.json / events.jsonl files."""
    ensure_schema()
    n = 0
    if LEGACY_POOL.exists():
        pool = json.loads(LEGACY_POOL.read_text())
        for rec in pool.values():
            rec.setdefault("first_seen", None)
            rec.setdefault("last_seen", None)
        upsert_videos(pool.values())
        n = len(pool)
    if LEGACY_VOTES.exists():
        for vid, v in json.loads(LEGACY_VOTES.read_text()).items():
            set_vote(vid, int(v))
    events = []
    if LEGACY_EVENTS.exists():
        for line in LEGACY_EVENTS.read_text().splitlines():
            try:
                e = json.loads(line)
            except json.JSONDecodeError:
                continue
            events += normalize_events(e)
        log_events(events)
    print(f"imported {n} videos, {len(events)} events from JSON")


def with_votes(videos, votes, pool=None):
    """Drop downvoted videos; upvote lift + learned topic/keyword weights."""
    pool = pool or {}
    topic_w, word_w = defaultdict(float), defaultdict(float)
    for vid, v in votes.items():
        rec = pool.get(vid)
        if not rec:
            continue
        topic_w[rec["topic"]] += v
        for w in words(rec["title"]):
            word_w[w] += v
    out = []
    for rec in videos:
        vote = votes.get(rec["id"], 0)
        if vote == -1:                       # never show again
            continue
        score = rec["score"]
        if vote == 1:
            score *= 1.5
        else:                                # no explicit vote: learn from the rest
            ws = [word_w.get(w, 0) for w in words(rec["title"])]
            ww = sum(ws) / len(ws) if ws else 0
            score *= max(0.3, min(3.0, (1 + 0.15 * topic_w[rec["topic"]]) * (1 + 0.10 * ww)))
        out.append(dict(rec, vote=vote, score=round(score, 3)))
    return out


def serve(port, per_page, topics):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def reply(self, body, ctype="text/html; charset=utf-8"):
            data = body.encode()
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            if self.path.split("?")[0] not in ("/", "/index.html", "/recommendations.html"):
                return self.send_error(404)
            p = load_pool()
            videos = with_votes(p.values(), load_votes(), p)
            self.reply(render(videos, per_page, topics))

        def do_POST(self):
            path = self.path.split("?")[0]
            try:
                body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)))
            except (json.JSONDecodeError, ValueError):
                return self.send_error(400, "bad json")
            if path == "/event":
                events = normalize_events(body)
                if not events:
                    return self.send_error(400, "no usable events")
                log_events(events)
                return self.reply(json.dumps({"ok": True, "n": len(events)}), "application/json")
            if path != "/vote":
                return self.send_error(404)
            try:
                vid, v = str(body["id"]), int(body["v"])
            except (ValueError, KeyError, TypeError):
                return self.send_error(400, "want {id, v: -1|0|1}")
            if not vid or v not in (-1, 0, 1):
                return self.send_error(400, "bad vote")
            votes = load_votes()
            if v:
                votes[vid] = v
            else:
                votes.pop(vid, None)
            set_vote(vid, v)
            self.reply(json.dumps({"ok": True, "votes": len(votes)}), "application/json")

    url = f"http://127.0.0.1:{port}/"
    print(f"Serving {len(load_pool())} videos from MySQL\n  {url}  (ctrl-c to stop)")
    if shutil.which("brave-browser") or shutil.which("brave"):
        brave = shutil.which("brave-browser") or shutil.which("brave")
        subprocess.Popen([brave, url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
    except KeyboardInterrupt:
        print("\nstopped")


def render(pool, per_page, topics):
    videos = sorted(pool, key=lambda v: v["score"], reverse=True)
    keep = ("id", "url", "title", "channel", "duration", "views", "topic", "score", "vote")
    data = json.dumps([{k: v.get(k) for k in keep} for v in videos],
                      separators=(",", ":"), ensure_ascii=False).replace("</", "<\\/")
    return f"""<!doctype html>
<html><head><meta charset="utf-8"><title>My YouTube</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{{background:#0f0f0f;color:#eee;font:15px/1.4 system-ui,sans-serif;margin:0;padding:24px}}
  h1{{font-size:20px;margin:0 0 4px}} .sub{{color:#888;margin:0 0 20px;font-size:13px}}
  .grid{{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(320px,1fr))}}
  .card{{background:#1a1a1a;border-radius:10px;overflow:hidden}}
  .card:hover{{outline:1px solid #444}}
  a.thumb{{text-decoration:none;color:inherit;display:block}}
  img{{width:100%;aspect-ratio:16/9;object-fit:cover;display:block;background:#222}}
  .body{{padding:10px 12px 8px}} h3{{font-size:15px;margin:0 0 6px;font-weight:600}}
  .meta{{color:#999;font-size:12px;margin:0}}
  .foot{{display:flex;align-items:center;gap:6px;padding:0 12px 10px;font-size:11px;color:#777}}
  .chip{{background:#26324a;color:#9cc0ff;border-radius:4px;padding:1px 6px}}
  .rank{{color:#666}} .score{{margin-right:auto}}
  .vote{{background:#222;border:1px solid #333;color:#aaa;border-radius:6px;
        padding:2px 8px;font-size:13px;line-height:1.4;cursor:pointer}}
  .vote:hover{{border-color:#666}}
  .vote.on{{background:#1e3a24;border-color:#2f6b3a}}
  .vote.down.on{{background:#3a1e1e;border-color:#6b2f2f}}
  .card.gone{{opacity:.3;filter:grayscale(1)}}
</style></head><body>
<h1>My recommendations</h1>
<p class="sub" id="sub"></p>
<div class="grid" id="grid"></div>
<script>
const POOL = {data};
const PER_PAGE = {per_page};
const K_SHOWN = "ytrec.shown", K_UP = "ytrec.liked", K_DOWN = "ytrec.disliked";
const esc = s => {{ const d = document.createElement("div"); d.textContent = s || ""; return d.innerHTML; }};
const load = k => {{ try {{ return new Set(JSON.parse(localStorage.getItem(k) || "[]")); }} catch (e) {{ return new Set(); }} }};
const save = (k, s) => {{ try {{ localStorage.setItem(k, JSON.stringify([...s])); }} catch (e) {{}} }};
const send = (id, v) => {{ try {{
  fetch("vote", {{ method: "POST", headers: {{ "Content-Type": "application/json" }},
                 body: JSON.stringify({{ id, v }}) }}).catch(() => {{}});
}} catch (e) {{}} }};
const VAR = "{VARIANT}";
const logEvent = payload => {{
  const body = JSON.stringify(payload);
  try {{ if (navigator.sendBeacon && navigator.sendBeacon("event", new Blob([body], {{ type: "application/json" }}))) return; }} catch (e) {{}}
  try {{ fetch("event", {{ method: "POST", headers: {{ "Content-Type": "application/json" }}, body }}).catch(() => {{}}); }} catch (e) {{}}
}};
const shown = load(K_SHOWN), liked = load(K_UP), disliked = load(K_DOWN);
const grid = document.getElementById("grid");

let fresh = POOL.filter(v => !disliked.has(v.id) && (!shown.has(v.id) || liked.has(v.id)));
let note = "";
if (!fresh.length) {{
  fresh = POOL.filter(v => !disliked.has(v.id));
  shown.clear();
  note = "pool exhausted, cycling &mdash; rerun recommend.py for more &middot; ";
}}
const chosen = fresh.slice().sort(() => Math.random() - 0.5).slice(0, PER_PAGE)
  .sort((a, b) => (liked.has(b.id) - liked.has(a.id)) || b.score - a.score);
chosen.forEach(v => shown.add(v.id));
save(K_SHOWN, shown);

grid.innerHTML = chosen.map((v, i) => `
  <div class="card">
    <a class="thumb" href="${{esc(v.url)}}" target="_blank" rel="noreferrer">
      <img loading="lazy" src="https://i.ytimg.com/vi/${{esc(v.id)}}/hqdefault.jpg" alt="">
      <div class="body">
        <h3>${{esc(v.title)}}</h3>
        <p class="meta">${{esc(v.channel)}} &middot; ${{Math.floor(v.duration / 60)}}:${{String(v.duration % 60).padStart(2, "0")}} &middot; ${{v.views.toLocaleString()}} views</p>
      </div>
    </a>
    <div class="foot">
      <span class="rank">#${{i + 1}}</span><span class="chip" title="matched topic">${{esc(v.topic)}}</span>
      <span class="score">score ${{v.score}}</span>
      <button class="vote up"   data-id="${{esc(v.id)}}" data-v="1"  title="more like this">&#128077;</button>
      <button class="vote down" data-id="${{esc(v.id)}}" data-v="-1" title="never show again">&#128078;</button>
    </div>
  </div>`).join("");

function paint() {{
  grid.querySelectorAll(".vote").forEach(b => {{
    const id = b.dataset.id, down = b.dataset.v === "-1";
    b.classList.toggle("on", (down ? disliked : liked).has(id));
    if (down) b.closest(".card").classList.toggle("gone", disliked.has(id));
  }});
  document.getElementById("sub").innerHTML = note +
    `${{chosen.length}} of ${{POOL.length}} saved videos &middot; refresh for a new set &middot; ` +
    `&#128077; ${{liked.size}} &#128078; ${{disliked.size}} &middot; made {datetime.now():%d %b %Y %H:%M}`;
}}

grid.addEventListener("click", e => {{
  const b = e.target.closest("button.vote");
  if (b) {{
    const id = b.dataset.id, down = b.dataset.v === "-1";
    const mine = down ? disliked : liked, other = down ? liked : disliked;
    other.delete(id);
    if (mine.has(id)) {{ mine.delete(id); if (down) shown.delete(id); send(id, 0); }}
    else {{ mine.add(id); if (!down) shown.delete(id); send(id, down ? -1 : 1); }}
    save(K_UP, liked); save(K_DOWN, disliked); save(K_SHOWN, shown);
    paint();
    return;
  }}
  const a = e.target.closest("a.thumb");
  if (!a) return;
  const pos = [...grid.querySelectorAll("a.thumb")].indexOf(a);
  const v = chosen[pos];
  if (v) logEvent({{ kind: "click", v: VAR, id: v.id, pos: pos + 1, topic: v.topic, score: v.score }});
}});

logEvent({{ kind: "impression", v: VAR,
           items: chosen.map((v, i) => ({{ id: v.id, pos: i + 1, topic: v.topic, score: v.score }})) }});

paint();
</script></body></html>"""


def self_test():
    t = "upsc sociology optional"
    a = {"id": "a", "title": "Sociology Optional Strategy for UPSC", "channel": "x",
         "duration": 600, "view_count": 10000}
    b = {"id": "b", "title": "Cat videos compilation", "channel": "y",
         "duration": 600, "view_count": 9999999}
    short = dict(a, id="s", duration=30)
    sa, ha = score(a, t, 3)
    sb, hb = score(b, t, 3)
    ss, _ = score(short, t, 3)
    assert ha == 3 and hb == 0, (ha, hb)
    assert sa > sb * 3, (sa, sb)          # relevance beats raw views
    assert ss < sa, (ss, sa)              # same video as a short is demoted

    pool = {}
    merge(pool, [(sa, t, ha, a), (sb, t, hb, b)])
    merge(pool, [(sa * 2, t, ha, a)])     # rescoring keeps the better score
    assert set(pool) == {"a", "b"} and pool["a"]["score"] == sa * 2
    kept = with_votes(pool.values(), {"a": 1, "b": -1}, pool)
    assert [v["id"] for v in kept] == ["a"] and kept[0]["score"] > sa * 2
    assert with_votes(pool.values(), {}, pool)[0]["score"] == sa * 2
    # learning: downvoted topic/keywords fade for unvoted videos, others don't
    base = {"id": "f", "title": "cats compilation", "topic": "cats", "score": 10.0,
            "url": "u", "channel": "y", "duration": 600, "views": 1}
    plain = dict(base, id="g", topic="other", title="dogs playing outside")
    voted = {"c": dict(base, id="c"), "d": dict(base, id="d")}
    got = {v["id"]: v for v in with_votes([base, plain], {"c": -1, "d": -1}, voted)}
    assert got["f"]["score"] < 10, got["f"]
    assert got["g"]["score"] == 10, got["g"]
    page = render(list(pool.values()), 30, [(t, 3)])
    assert '"a"' in page and "ytrec.disliked" in page and "PER_PAGE = 30" in page
    assert 'class="vote up"' in page and "</script>" in page
    assert VARIANT in page and 'kind: "impression"' in page and "sendBeacon" in page

    # event logging: batch form expanded, junk dropped, kinds whitelisted, capped
    ev = normalize_events({"kind": "impression", "v": "t1",
                           "items": [{"id": "a", "pos": "2", "topic": "up"},
                                     {"id": ""}, "junk", {"id": "b"}]})
    assert [(e["id"], e["pos"], e["kind"], e["v"]) for e in ev] == \
        [("a", 2, "impression", "t1"), ("b", 0, "impression", "t1")], ev
    assert normalize_events({"kind": "click", "id": "a"})[0]["pos"] == 0
    assert normalize_events({"kind": "purchase", "id": "a"}) == []
    assert normalize_events("nope") == []
    assert len(normalize_events([{"kind": "click", "id": "x"}] * 900)) == 500
    assert watched_ids() is not None
    print("self-test ok")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--per-topic", type=int, default=15)
    ap.add_argument("--top", type=int, default=30, help="videos shown per refresh")
    ap.add_argument("--serve", action="store_true", help="serve locally so votes are saved")
    ap.add_argument("--enrich", action="store_true", help="cache description/tags/likes per video")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--stats", action="store_true", help="impressions, clicks and CTR so far")
    ap.add_argument("--migrate", action="store_true", help="import old JSON files into MySQL")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--no-open", action="store_true")
    ap.add_argument("--self-test", action="store_true")
    args = ap.parse_args()
    if args.self_test:
        return self_test()
    ensure_schema()
    if args.migrate:
        return migrate()
    if args.stats:
        return print_stats()
    if args.enrich:
        pool = load_pool()
        if not pool:
            sys.exit("videos table is empty - run recommend.py once first")
        return enrich(pool, args.workers)

    topics = load_topics()
    if not topics:
        sys.exit("interests.txt is empty - add a topic per line")
    if args.serve:
        return serve(args.port, args.top, topics)

    print(f"Searching {len(topics)} topics...")
    rows, _raw = collect(topics, args.per_topic)
    rows.sort(key=lambda r: r[0], reverse=True)

    pool = load_pool()
    watched = watched_ids()
    pool = {k: v for k, v in pool.items() if k not in watched}
    merge(pool, rows)
    if not pool:
        sys.exit("no results - is yt-dlp installed and online?")
    upsert_videos(pool.values())
    OUT.write_text(render(with_votes(pool.values(), load_votes(), pool), args.top, topics))

    print(f"pool: {len(pool)} videos in MySQL")
    print(f"page: {min(args.top, len(pool))} shown per refresh -> {OUT}")
    for i, row in enumerate(rows[:10], 1):
        s, topic, _hits, v = row
        print(f"{i:2}. [{s:5}] {v.get('title', '')[:70]}")
    if not args.no_open:
        brave = shutil.which("brave-browser") or shutil.which("brave")
        if not brave:
            sys.exit("brave-browser not found - open recommendations.html yourself")
        subprocess.Popen([brave, OUT.as_uri()], stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL)


if __name__ == "__main__":
    main()
