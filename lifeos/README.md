# LifeOS — Django + React

Local YouTube recommender. `yt-dlp` fetches candidates, Django scores/ranks them with
what you've voted on, React renders. No account, no API key, no Google recommendations.

## Layout

```
backend/
  ytrec/            settings (reads ../db.ini), urls, wsgi/asgi
  recs/             models, views, admin, services (search/score/enrich/feed/stats)
    management/commands/  seed_topics, fetch_videos, enrich_videos, grow_catalog, import_legacy
frontend/           Vite + React app (feed, history, interests, votes, stats)
db.ini              MySQL credentials (not committed)
interests.txt       seed topics for `manage.py seed_topics`
recommend.py        legacy single-file version, superseded (kept for reference)
videos.json         legacy backup from before MySQL
```

## Run

```bash
./run.sh                                     # Django :8000 + Vite :5173 together
```

or separately:

```bash
cd backend  && python3 manage.py runserver 127.0.0.1:8000
cd frontend && npm run dev                    # http://127.0.0.1:5173
```

First-time only (already done on this machine):

```bash
cd backend
python3 manage.py migrate
python3 manage.py seed_topics        # interests.txt -> topics table
python3 manage.py import_legacy      # old videos/votes/events tables -> Django models
```

## Commands

| command | what it does |
|---|---|
| `manage.py fetch_videos [--per-topic 15]` | yt-dlp search per topic, score, store |
| `manage.py enrich_videos [--limit N]` | cache description/tags/likes per video |
| `manage.py grow_catalog` | continuous growth: videos + playlists from least-recently-searched active topics |
| `manage.py seed_topics` | import `interests.txt` (skips existing) |
| `manage.py import_legacy` | copy old MySQL tables into Django models |
| `manage.py mark_missed_subtasks --once` | past-due unchecked study tasks → `skipped` (cron every 5 min) |
| `/admin/` | browse topics, videos, votes, events, suggestions |

Topics live in the DB — manage them in the **Interests** tab (add/edit/delete/toggle weight) or in `/admin/`. `interests.txt` is only a seed.

## API

| endpoint | method | body / params |
|---|---|---|
| `/api/feed?n=30` | GET | fresh unseen videos, logs impressions |
| `/api/history?limit=24&offset=0` | GET | seen videos, newest first, with vote/seen count/time |
| `/api/videos/<id>/vote` | POST | `{"value": -1\|0\|1}` |
| `/api/videos/<id>/click` | POST | `{"pos": 3}` |
| `/api/stats` | GET | CTR overall, per variant, per topic, most clicked |
| `/api/topics` | GET | per-topic stats (videos, unseen, impressions, CTR, votes) |
| `/api/topics/new` | POST | `{"text":"...", "weight":2}` |
| `/api/topics/<id>` | PATCH/DELETE | patch `text`/`weight`/`active`, or delete |
| `/api/suggestions?status=new` | GET | mined topic suggestions |
| `/api/suggestions/refresh` | POST | mine suggestions from liked/disliked titles+tags |
| `/api/suggestions/<id>/accept\|dismiss` | POST | accept creates an active AI topic; dismiss hides it |

Ranking = `score × learned multiplier`, where the multiplier comes from your votes **and
clicks**: topics and title words you downvote fade, upvoted videos get 1.5×, and clicks
add a smaller positive nudge (capped per video). Videos you 👎 are excluded forever;
impressions are recorded, so a page refresh always shows new videos.

Each batch is picked greedily with a small MMR-style penalty so the same channel/topic/title
words don't clump together, plus up to 2 slots reserved for unseen videos outside the
top-scored pool. CTR is grouped by `VARIANT`, bumped when ranking changes.

## Infinite scroll & a growing catalog

- The feed serves 12 at a time; scrolling appends the next batch (each batch is logged as
  impressions, so nothing repeats until the pool is exhausted).
- When fewer than `max(3n, 60)` videos are unseen, Django starts a **background yt-dlp fetch**
  (daemon thread, 5-minute cooldown, one at a time) instead of making you wait:
  the 8 least-recently-searched active topics, newest-first search, and rotating query wording
  (`""`, `" latest"`, `" 2026 analysis"`) so repeated runs surface different videos.
- `manage.py grow_catalog` runs the same growth loop continuously for videos and playlists; `fetch_videos` is a manual big pull.

## Interests

The **Interests** tab manages topics: add/edit/delete, toggle active, weight, and per-topic stats
(videos, unseen, impressions, CTR, votes). Inactive topics are excluded from feed/replenish.

**Suggested interests** are mined from liked vs disliked video titles/tags (TF-IDF-like phrase score
with a generic-word filter and document-frequency penalty). Accepting a suggestion creates an active
AI-sourced topic; dismissing hides it.

## Notes

- Django 5.2 (not 6.x) because the local server is MySQL 8.0; Django 6 needs 8.4.
- `pymysql` is aliased as `MySQLdb` in `ytrec/__init__.py` so the stock MySQL backend works.
- API endpoints are `csrf_exempt` and unauthenticated: local tool, single user, bound to 127.0.0.1.
- Plain Django JSON views, no DRF — add DRF when you want auth, pagination schemas, or a browsable API.
