"""The recommender itself: yt-dlp search, scoring, enrichment, feed ranking, stats."""
import hashlib
import json
import math
import os
import random
import re
import shutil
import subprocess
import threading
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path

from django.conf import settings
from django.db import connection
from django.db.models import Avg, Count, F, Max, Q, Sum
from django.utils import timezone

from .models import (ContentLanguage, ContentRegion, Event, LocalFolder, LocalVideo, MutedChannel, PdfDocument, PdfFolder, Playlist, PlaylistVote,
                     StudySubtask, Topic, TopicSuggestion, Video, Vote)

ROOT = Path(__file__).resolve().parents[2]
WATCHED_FILES = [ROOT / "watched.txt", Path.home() / "Videos/YouTube/downloaded.txt"]
VARIANT = "kw-views-v3"   # bump when scoring changes so CTR stays comparable
STOP = set("the and for with you your this that from what how why best top new full "
           "video videos watch hindi english lecture lectures class part".split())


def mark_missed_subtasks(today=None):
    """Past-date subtasks left unchecked become Skipped. Returns rows changed."""
    today = today or timezone.localdate()
    StudySubtask.objects.filter(done=True).exclude(status=StudySubtask.DONE).update(status=StudySubtask.DONE)
    return StudySubtask.objects.filter(done=False, date__lt=today) \
        .exclude(status=StudySubtask.SKIPPED).update(status=StudySubtask.SKIPPED)


# --- scoring ---------------------------------------------------------------

def words(text):
    return {w for w in re.findall(r"[a-z0-9]+", (text or "").lower())
            if len(w) > 2 and w not in STOP}


def short_interest(text, max_words=2):
    toks = [w for w in re.findall(r"[a-z0-9]+", (text or "").lower()) if len(w) > 2 and w not in STOP]
    if not toks:
        toks = [w for w in re.findall(r"[a-z0-9]+", (text or "").lower()) if w]
    return " ".join(toks[:max(1, min(max_words, 3))])


def score_video(video, topic_text, weight):
    """Bigger is better. Keyword match + popularity + topic weight."""
    hits = len(words(topic_text) & words(video.get("title")))
    views = video.get("view_count") or 0
    s = weight * (1 + 2 * hits) * (1 + math.log10(views + 1) / 10)
    if 0 < (video.get("duration") or 0) < 60:      # almost always shorts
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


# --- yt-dlp ----------------------------------------------------------------

def _active_langs():
    try: return [c.lower() for c in ContentLanguage.objects.filter(active=True).values_list("code", flat=True)]
    except Exception: return ["en", "hi"]

def _active_regions():
    try: return [c.upper() for c in ContentRegion.objects.filter(active=True).values_list("code", flat=True)]
    except Exception: return []

def search(query, n=15, sort_by_date=False):
    langs = _active_langs()
    regions = _active_regions()
    prefix = "ytsearchdate" if sort_by_date else "ytsearch"
    cmd = ["yt-dlp", f"{prefix}{n}:{query}", "--flat-playlist",
           "--dump-json", "--no-warnings", "--ignore-errors"]
    if langs:
        cmd += ["--extractor-args", f"youtube:lang={langs[0]}"]
    if regions:
        cmd += ["--geo-bypass-country", regions[0]]
    try:
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=180).stdout
    except subprocess.TimeoutExpired:
        return []
    rows = [json.loads(line) for line in out.splitlines() if line.startswith("{")]
    if langs:
        allowed = set(langs)
        filtered = []
        for v in rows:
            lang = str(v.get("language") or v.get("audio_language") or "").lower()[:2]
            if not lang or lang in allowed:
                filtered.append(v)
        rows = filtered
    return rows


def details(video_id):
    """Full metadata for one video: description, tags, likes, followers, date."""
    cmd = ["yt-dlp", f"https://www.youtube.com/watch?v={video_id}", "--dump-json",
           "--no-warnings", "--no-playlist", "--ignore-no-formats-error"]
    try:
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=180).stdout
        return json.loads(out) if out.strip() else None
    except (subprocess.TimeoutExpired, json.JSONDecodeError):
        return None


QUERY_VARIANTS = ("", " latest", " 2026 analysis")


def build_queries(topics):
    """Rotate query wording per topic so repeated searches surface new videos."""
    hour = int(time.time() // 3600)
    return [(t, t.text + QUERY_VARIANTS[(t.id + hour) % len(QUERY_VARIANTS)]) for t in topics]


def fetch_into_db(topics, per_topic=15, workers=4, sort_by_date=False):
    """Search every topic, keep the best-scoring videos, store them."""
    queries = build_queries(list(topics))
    with ThreadPoolExecutor(max_workers=workers) as pool:
        found = list(pool.map(lambda q: (q[0], search(q[1], per_topic, sort_by_date)), queries))

    best, per_channel, watched = {}, Counter(), watched_ids()
    for topic, videos in found:
        for v in videos:
            vid = v.get("id")
            if not vid or vid in watched or vid in best:
                continue
            s, _ = score_video(v, topic.text, topic.weight)
            ch = v.get("channel") or "?"
            if per_channel[ch] >= 2:
                continue
            per_channel[ch] += 1
            best[vid] = (s, topic, v)

    now = timezone.now()
    created = 0
    for vid, (s, topic, v) in best.items():
        obj, was_new = Video.objects.get_or_create(id=vid, defaults=dict(
            url=v.get("url") or f"https://www.youtube.com/watch?v={vid}",
            title=v.get("title") or "", channel=v.get("channel") or "",
            duration=int(v.get("duration") or 0), views=v.get("view_count") or 0,
            topic=topic, score=s, first_seen=now, last_seen=now,
        ))
        if not was_new:
            Video.objects.filter(pk=vid).update(
                score=max(s, obj.score), last_seen=now,
                views=obj.views or (v.get("view_count") or 0),
            )
        created += was_new
    return created, len(best)


def enrich(batch=40, workers=4, limit=None):
    """Cache description/tags/likes once per video."""
    qs = Video.objects.filter(enriched_at__isnull=True).order_by("-score")
    todo = list(qs.values_list("id", flat=True)[:limit] if limit else qs.values_list("id", flat=True))
    print(f"enriching {len(todo)} videos ({workers} at a time)")
    done = failed = 0
    for i in range(0, len(todo), batch):
        chunk = todo[i:i + batch]
        with ThreadPoolExecutor(max_workers=workers) as pool:
            found = list(pool.map(details, chunk))
        changed = []
        for vid, d in zip(chunk, found):
            if not d:
                failed += 1
                continue
            changed.append(Video(
                id=vid,
                enriched_at=timezone.now(),
                description=(d.get("description") or "")[:4000],
                tags=d.get("tags") or [],
                categories=d.get("categories") or [],
                likes=d.get("like_count") or 0,
                followers=d.get("channel_follower_count") or 0,
                uploaded=d.get("upload_date") or "",
            ))
            done += 1
        Video.objects.bulk_update(changed, ["enriched_at", "description", "tags", "categories",
                                            "likes", "followers", "uploaded"])
        print(f"  {min(i + batch, len(todo))}/{len(todo)}  ok {done}  failed {failed}")
    return done, failed


def replenish(per_topic=12, topics_per_batch=8, workers=4, sort_by_date=True):
    """Grow the pool: search the topics searched longest ago, newest videos first."""
    topics = list(Topic.objects.filter(active=True)
                  .order_by(F("last_fetched").asc(nulls_first=True))[:topics_per_batch])
    if not topics:
        return 0, 0
    created, found = fetch_into_db(topics, per_topic, workers, sort_by_date)
    Topic.objects.filter(id__in=[t.id for t in topics]).update(last_fetched=timezone.now())
    return created, found


FETCH_INTERVAL = timedelta(minutes=5)     # don't hammer YouTube
_REPLENISH_LOCK = threading.Lock()
_last_replenish = [None]


def maybe_replenish(unseen, threshold=60):
    """Start a background fetch when the unseen pool is running dry. Never blocks."""
    if unseen >= threshold or _REPLENISH_LOCK.locked():
        return False
    now = timezone.now()
    if _last_replenish[0] and now - _last_replenish[0] < FETCH_INTERVAL:
        return False
    _last_replenish[0] = now
    threading.Thread(target=_replenish_worker, daemon=True).start()
    return True


def _replenish_worker():
    if not _REPLENISH_LOCK.acquire(blocking=False):
        return
    try:
        created, found = replenish()
        print(f"[replenish] +{created} new videos ({found} results scanned)")
    except Exception as exc:                       # keep serving even if yt-dlp fails
        print(f"[replenish] failed: {exc}")
    finally:
        connection.close()                         # thread-local DB connection
        _REPLENISH_LOCK.release()


# --- ranking ---------------------------------------------------------------

def learned_weights():
    """Topic and title-word weights from votes + clicks. No model, no dependencies."""
    topic_w, word_w = defaultdict(float), defaultdict(float)
    for vote in Vote.objects.select_related("video__topic"):
        topic_w[vote.video.topic.text if vote.video.topic else ""] += vote.value
        for word in words(vote.video.title):
            word_w[word] += vote.value
    clicks = (Event.objects.filter(kind=Event.CLICK)
              .values("video__topic__text", "video__title").annotate(n=Count("id")))
    for row in clicks:
        boost = min(row["n"], 3) * 0.5      # cap so one viral video can't take over
        topic_w[row["video__topic__text"] or ""] += boost
        for word in words(row["video__title"]):
            word_w[word] += boost
    return topic_w, word_w


def multiplier(video, weights, vote=0):
    if vote == 1:
        return 1.5
    topic_w, word_w = weights
    hits = [word_w.get(w, 0) for w in words(video.title)]
    word_avg = sum(hits) / len(hits) if hits else 0
    topic = video.topic.text if video.topic else ""
    raw = (1 + 0.15 * topic_w.get(topic, 0)) * (1 + 0.10 * word_avg)
    return max(0.3, min(3.0, raw))


def _similarity_penalty(video, picked):
    """How much a candidate repeats cards already chosen this batch."""
    best = 0
    for p in picked:
        sim = (1 if video.channel and video.channel == p.channel else 0)
        sim += (1 if video.topic_id and video.topic_id == p.topic_id else 0)
        sim += len(words(video.title) & words(p.title))
        best = max(best, sim)
    return best


def feed(n=30, topic_id=None, min_duration=0, channel="", exclude=None):
    """Pick n fresh videos, score with votes/clicks, diversify, log impressions."""
    down = set(Vote.objects.filter(value=-1).values_list("video_id", flat=True))
    liked = set(Vote.objects.filter(value=1).values_list("video_id", flat=True))
    seen = set(Event.objects.filter(kind=Event.IMPRESSION).values_list("video_id", flat=True))
    # liked videos stay excluded so a refresh always surfaces unseen videos
    if exclude:
        seen |= set(exclude)
    muted = set(MutedChannel.objects.values_list("name", flat=True))

    base = Video.objects.exclude(pk__in=down).exclude(topic__active=False)
    if muted:
        base = base.exclude(channel__in=muted)
    if topic_id:
        base = base.filter(topic_id=topic_id)
    if min_duration > 0:
        base = base.filter(duration__gte=min_duration)
    if channel:
        base = base.filter(channel__icontains=channel)
    pool = base.count()
    unseen = base.exclude(pk__in=seen).count()
    if not topic_id:
        maybe_replenish(unseen, threshold=max(3 * n, 60))
    candidates = list(base.exclude(pk__in=seen).order_by("-score")[: max(n * 15, n)])
    note = ""
    cycled = False
    if not candidates:
        candidates = list(base.order_by("-score")[: max(n * 15, n)])
        note = "pool exhausted, cycling - fetching more in the background"
        cycled = True

    weights = learned_weights()
    votes = dict(Vote.objects.values_list("video_id", "value"))

    def display(v):
        return round(v.score * multiplier(v, weights, votes.get(v.id, 0)), 3)

    for video in candidates:
        video.display = display(video)

    # ponytail: greedy MMR over 3n shuffled candidates; O(n²) is fine at n<=30,
    # swap in vectorised similarity if the sample grows.
    sample = candidates[: max(n * 3, n)]
    random.shuffle(sample)
    chosen = []
    while len(chosen) < n and sample:
        best = max(sample, key=lambda v: v.display - 0.4 * _similarity_penalty(v, chosen))
        chosen.append(best)
        sample.remove(best)

    explore_n = 0 if cycled else min(2, n // 6)
    if explore_n:
        top_ids = {v.id for v in candidates}
        explore = list(base.exclude(pk__in=seen).exclude(pk__in=top_ids).order_by("?")[:explore_n])
        for v in explore:
            v.display = display(v)
        chosen = chosen[: n - explore_n] + explore
    chosen.sort(key=lambda v: -v.display)
    Event.objects.bulk_create([
        Event(kind=Event.IMPRESSION, video=v, pos=i + 1, score=v.display, variant=VARIANT)
        for i, v in enumerate(chosen)
    ])
    return {
        "note": note,
        "variant": VARIANT,
        "videos": [serialize(v) for v in chosen],
        "totals": {
            "pool": pool,
            "unseen": unseen,
            "seen": pool - unseen,
            "up": len(liked),
            "down": len(down),
        },
    }


def history(limit=24, offset=0):
    """Everything you've been shown, newest first, with vote and click state."""
    seen = Q(events__kind=Event.IMPRESSION)
    qs = (Video.objects.select_related("topic")
          .annotate(seen_at=Max("events__t", filter=seen),
                    times_seen=Count("events", filter=seen),
                    clicks=Count("events", filter=Q(events__kind=Event.CLICK)))
          .filter(times_seen__gt=0)
          .order_by("-seen_at"))
    total = qs.count()
    votes = dict(Vote.objects.values_list("video_id", "value"))
    rows = []
    for v in qs[offset:offset + limit]:
        row = serialize(v)
        row.update(vote=votes.get(v.id, 0), seen_at=v.seen_at.isoformat(),
                   seen_count=v.times_seen, clicks=v.clicks)
        rows.append(row)
    return {"videos": rows, "total": total, "next": offset + len(rows),
            "votes": {"up": Vote.objects.filter(value=1).count(),
                      "down": Vote.objects.filter(value=-1).count()}}


def serialize(v):
    return {
        "id": v.id,
        "url": v.url,
        "title": v.title,
        "channel": v.channel,
        "duration": v.duration,
        "views": v.views,
        "uploaded": v.uploaded or "",
        "topic": v.topic.text if v.topic else "",
        "score": getattr(v, "display", v.score),
        "thumb": f"https://i.ytimg.com/vi/{v.id}/hqdefault.jpg",
    }


def stats():
    totals = {row["kind"]: row["n"] for row in
              Event.objects.values("kind").annotate(n=Count("id"))}
    impressions, clicks = totals.get(Event.IMPRESSION, 0), totals.get(Event.CLICK, 0)

    per_variant = list(
        Event.objects.values("variant")
        .annotate(i=Count("id", filter=Q(kind=Event.IMPRESSION)),
                  c=Count("id", filter=Q(kind=Event.CLICK)))
        .order_by("variant"))

    per_topic = list(
        Event.objects.exclude(video__topic__isnull=True)
        .values(topic=F("video__topic__text"))
        .annotate(i=Count("id", filter=Q(kind=Event.IMPRESSION)),
                  c=Count("id", filter=Q(kind=Event.CLICK)))
        .filter(i__gte=10)
        .order_by("-c", "-i")[:12])

    most_clicked = list(
        Event.objects.filter(kind=Event.CLICK)
        .values("video__id", "video__title")
        .annotate(n=Count("id")).order_by("-n")[:5])

    return {
        "impressions": impressions, "clicks": clicks,
        "ctr": (clicks / impressions) if impressions else 0,
        "variants": per_variant, "topics": per_topic,
        "most_clicked": [
            {"video_id": r["video__id"], "title": r["video__title"], "n": r["n"]}
            for r in most_clicked
        ],
        "votes": {"up": Vote.objects.filter(value=1).count(),
                  "down": Vote.objects.filter(value=-1).count()},
    }


def new_to_you(video_limit=12, topic_limit=12):
    """Topics and videos the user has never interacted with (no impression, click, or vote)."""
    interacted = set(Event.objects.values_list("video_id", flat=True))
    interacted |= set(Vote.objects.values_list("video_id", flat=True))
    down = set(Vote.objects.filter(value=-1).values_list("video_id", flat=True))
    muted = set(MutedChannel.objects.values_list("name", flat=True))

    base_videos = Video.objects.exclude(pk__in=down).exclude(topic__active=False)
    if muted:
        base_videos = base_videos.exclude(channel__in=muted)

    topic_rows = []
    for t in Topic.objects.filter(active=True).order_by("-weight", "text"):
        vids = base_videos.filter(topic=t)
        if not vids.exists():
            continue
        if vids.filter(pk__in=interacted).exists():
            continue
        sample = list(vids.order_by("-score")[:4])
        topic_rows.append({
            "id": t.id, "text": t.text, "weight": t.weight,
            "video_count": vids.count(),
            "videos": [serialize(v) for v in sample],
        })
        if len(topic_rows) >= topic_limit:
            break

    fresh_videos = list(
        base_videos.exclude(pk__in=interacted).exclude(topic__isnull=True)
        .select_related("topic").order_by("-score")[:video_limit]
    )
    return {
        "topics": topic_rows,
        "videos": [serialize(v) for v in fresh_videos],
    }


# --- interests -------------------------------------------------------------

def topic_stats():
    """Per-topic numbers for the Interests tab (4 queries total, no N+1)."""
    topics = list(Topic.objects.all())
    videos = {r["topic_id"]: r for r in Video.objects.values("topic_id")
              .annotate(n=Count("id"), avg_score=Avg("score"))}
    seen = Event.objects.filter(kind=Event.IMPRESSION).values("video_id")
    unseen = {r["topic_id"]: r["n"] for r in
              Video.objects.exclude(pk__in=seen).values("topic_id").annotate(n=Count("id"))}
    events = {r["video__topic_id"]: r for r in Event.objects.values("video__topic_id")
              .annotate(i=Count("id", filter=Q(kind=Event.IMPRESSION)),
                        c=Count("id", filter=Q(kind=Event.CLICK)))}
    votes = {r["video__topic_id"]: r for r in Vote.objects.values("video__topic_id")
             .annotate(up=Count("pk", filter=Q(value=1)),
                       down=Count("pk", filter=Q(value=-1)))}

    rows = []
    for t in topics:
        e, v = events.get(t.id, {}), votes.get(t.id, {})
        imps, clicks = e.get("i", 0), e.get("c", 0)
        rows.append({
            "id": t.id, "text": t.text, "weight": t.weight, "active": t.active,
            "source": t.source,
            "last_fetched": t.last_fetched.isoformat() if t.last_fetched else None,
            "videos": videos.get(t.id, {}).get("n", 0),
            "unseen": unseen.get(t.id, 0),
            "avg_score": round(videos.get(t.id, {}).get("avg_score") or 0, 2),
            "impressions": imps, "clicks": clicks,
            "ctr": round(clicks / imps, 4) if imps else 0.0,
            "up": v.get("up", 0), "down": v.get("down", 0),
        })
    rows.sort(key=lambda r: (-r["active"], -r["impressions"], r["text"]))
    summary = {
        "topics": len(rows),
        "active": sum(1 for r in rows if r["active"]),
        "videos": sum(r["videos"] for r in rows),
        "impressions": sum(r["impressions"] for r in rows),
        "clicks": sum(r["clicks"] for r in rows),
        "up": sum(r["up"] for r in rows),
        "down": sum(r["down"] for r in rows),
    }
    summary["ctr"] = round(summary["clicks"] / summary["impressions"], 4) if summary["impressions"] else 0
    return {"topics": rows, "summary": summary}


GENERIC = STOP | set(
    "complete ultimate free course online video series part full latest new best top "
    "tips tricks guide tutorial explained hindi english review update news live day "
    "days hour hours minute minutes step steps easy quick simple super mega".split())


def _tokens(text):
    return [w for w in re.findall(r"[a-z0-9]+", (text or "").lower())
            if len(w) > 2 and w not in GENERIC and not w.isdigit()]


def _phrases(titles, tags=()):
    """Unigrams + bigrams from titles; tags count double (they're curated)."""
    counts = Counter()
    for title in titles:
        toks = _tokens(title)
        counts.update(toks)
        counts.update(f"{a} {b}" for a, b in zip(toks, toks[1:]))
    for tag_list in tags:
        for tag in tag_list or []:
            words_ = _tokens(tag)
            if words_:
                counts[" ".join(words_[:2])] += 2
    return counts


def mine_suggestions(limit=40):
    """Suggest interests from liked/disliked, trending pool, and horizon-expanding picks."""
    liked = list(Video.objects.filter(vote__value=1).values_list("title", "tags"))
    disliked = list(Video.objects.filter(vote__value=-1).values_list("title", "tags"))
    trending = list(Video.objects.exclude(topic__active=False).order_by("-score", "-views")[:250].values_list("title", "tags"))

    like_counts = _phrases([t for t, _ in liked], [g for _, g in liked])
    dislike_counts = _phrases([t for t, _ in disliked], [g for _, g in disliked])
    trend_counts = _phrases([t for t, _ in trending], [g for _, g in trending])
    local_names = list(LocalVideo.objects.filter(missing=False).values_list("name", flat=True)[:500]) + \
                  list(PdfDocument.objects.filter(missing=False).values_list("name", flat=True)[:500])
    local_folder_names = list(LocalFolder.objects.filter(enabled=True).values_list("label", flat=True)) + \
                         list(PdfFolder.objects.filter(enabled=True).values_list("label", flat=True))
    local_counts = _phrases(local_names, [])
    for n in local_folder_names:
        p = short_interest(n)
        if p: local_counts[p] += 3

    all_titles = list(Video.objects.values_list("title", flat=True))
    all_counts = _phrases(all_titles)
    total = max(len(all_titles), 1)

    existing = [t.text.lower() for t in Topic.objects.all()]
    known_sugs = {s.text.lower(): s.status for s in TopicSuggestion.objects.all()}
    dismissed_words = set()
    for text, status in known_sugs.items():
        if status == TopicSuggestion.DISMISSED:
            dismissed_words.update(re.findall(r"[a-z0-9]+", text))
    known_words = set()
    for text in existing:
        known_words.update(re.findall(r"[a-z0-9]+", text))

    candidates = {}
    for phrase, hits in like_counts.items():
        candidates.setdefault(phrase, {"like": 0, "trend": 0, "explore": 0, "local": 0})["like"] += hits
    for phrase, hits in trend_counts.items():
        candidates.setdefault(phrase, {"like": 0, "trend": 0, "explore": 0, "local": 0})["trend"] += hits
    for phrase, hits in local_counts.items():
        candidates.setdefault(phrase, {"like": 0, "trend": 0, "explore": 0, "local": 0})["local"] += hits

    # horizon: explore keywords outside usual interests
    horizon = [
        "space exploration", "quantum biology", "climate tech", "urban farming", "mental models",
        "world history", "design thinking", "personal finance", "public speaking", "creative writing",
        "robotics", "cybersecurity", "philosophy", "documentaries", "music theory",
        "biographies", "geopolitics", "health science", "astronomy", "entrepreneurship",
        "art history", "psychology", "neuroscience", "economics", "data science",
        "machine learning", "cooking", "photography", "architecture", "sociology",
        "anthropology", "linguistics", "ethics", "law basics", "investing",
        "startups", "productivity", "meditation", "fitness", "nutrition",
        "environment", "renewable energy", "space tech", "ancient civilizations", "mythology",
        "film making", "graphic design", "chess", "mathematics", "statistics",
        "biology", "chemistry", "physics", "geology", "oceanography",
        "political science", "international relations", "public policy", "urban planning", "game design",
    ]
    for h in horizon:
        p = short_interest(h) or h
        if p and p not in existing and p not in known_sugs:
            candidates.setdefault(p, {"like": 0, "trend": 0, "explore": 0, "local": 0})["explore"] += 3

    agg = {}
    for phrase, c in candidates.items():
        p = short_interest(phrase) or phrase
        if not p:
            continue
        a = agg.setdefault(p, {"like": 0, "trend": 0, "explore": 0, "local": 0})
        a["like"] += c["like"]; a["trend"] += c["trend"]; a["explore"] += c["explore"]; a["local"] += c.get("local", 0)

    scored = []
    for phrase, c in agg.items():
        status = known_sugs.get(phrase)
        if status in (TopicSuggestion.DISMISSED, TopicSuggestion.ACCEPTED):
            continue
        words_ = phrase.split()
        if len(words_) > 3:
            continue
        if len(words_) == 1 and phrase in known_words:
            continue
        if any(phrase in text or text in phrase for text in existing):
            continue
        like_hits, trend_hits, explore_hits, local_hits = c["like"], c["trend"], c["explore"], c["local"]
        neg = dislike_counts.get(phrase, 0)
        dismiss_penalty = 1.5 if any(w in dismissed_words for w in words_) else 0
        idf = math.log(1 + total / (1 + all_counts.get(phrase, 0)))
        score = round(like_hits * 2.0 * idf + trend_hits * 0.35 * idf + explore_hits * 1.2 + local_hits * 1.0 * idf - 2.0 * neg - dismiss_penalty, 2)
        if score < 2.5:
            continue
        src = []
        if like_hits > 0: src.append(f"liked {like_hits}×")
        if local_hits > 0: src.append("from your local files")
        if trend_hits > 0: src.append("trending in pool")
        if explore_hits > 0 and not src: src.append("explore something new")
        evidence = " · ".join(src) if src else "suggested for you"
        scored.append((score, phrase, evidence, status))
    scored.sort(reverse=True)

    created = 0
    for score, phrase, evidence, status in scored[:limit]:
        if status == TopicSuggestion.NEW:
            TopicSuggestion.objects.filter(text=phrase).update(score=score, evidence=evidence)
        elif status is None:
            TopicSuggestion.objects.create(text=phrase, score=score, status=TopicSuggestion.NEW, evidence=evidence)
            created += 1
    note = f"{len(scored)} candidates mined" if scored else "vote on videos or fetch more to get suggestions"
    return {"created": created, "note": note}

def accept_suggestion(suggestion):
    text = short_interest(suggestion.text) or suggestion.text.strip().lower()
    topic, _ = Topic.objects.get_or_create(
        text=text,
        defaults={"weight": 2.0, "source": Topic.AI, "active": True})
    suggestion.status = TopicSuggestion.ACCEPTED
    suggestion.save(update_fields=["status", "updated_at"])
    return topic


def dismiss_suggestion(suggestion):
    suggestion.status = TopicSuggestion.DISMISSED
    suggestion.save(update_fields=["status", "updated_at"])

# --- playlists -------------------------------------------------------------

def search_playlist_ids(query, n=10):
    """Find playlist IDs from YouTube search (playlist filter) via the search page."""
    import urllib.request, urllib.parse
    q = urllib.parse.quote(query)
    url = f"https://www.youtube.com/results?search_query={q}&sp=EgIQAw%3D%3D"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    try:
        html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", "ignore")
    except Exception:
        return []
    ids = list(dict.fromkeys(re.findall(r'"playlistId":"(PL[\w-]{10,})"', html)))
    return ids[:n]


def playlist_details(playlist_id):
    cmd = ["yt-dlp", "--dump-single-json", "--flat-playlist", "--playlist-end", "1",
           f"https://www.youtube.com/playlist?list={playlist_id}",
           "--no-warnings", "--ignore-errors"]
    try:
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=90).stdout
        d = json.loads(out) if out.strip() else None
    except (subprocess.TimeoutExpired, json.JSONDecodeError):
        return None
    return d if isinstance(d, dict) and d.get("title") else None


def fetch_playlists(topics=None, per_topic=6, workers=4):
    topics = list(topics or Topic.objects.filter(active=True).order_by(F("last_fetched").asc(nulls_first=True))[:8])
    if not topics:
        return 0, 0
    queries = build_queries(topics)
    with ThreadPoolExecutor(max_workers=workers) as pool:
        found = list(pool.map(lambda q: (q[0], search_playlist_ids(q[1], per_topic)), queries))

    # flatten unique ids, keep topic association
    seen_ids = set(Playlist.objects.values_list("id", flat=True))
    todo = []
    for topic, ids in found:
        for pid in ids:
            if pid in seen_ids:
                continue
            seen_ids.add(pid)
            todo.append((topic, pid))

    with ThreadPoolExecutor(max_workers=workers) as pool:
        details_list = list(pool.map(lambda t: (t[0], t[1], playlist_details(t[1])), todo))

    now = timezone.now()
    created = 0
    for topic, pid, d in details_list:
        if not d:
            continue
        title = d.get("title") or d.get("playlist_title") or ""
        if not title:
            continue
        thumb = ""
        thumbs = d.get("thumbnails") or []
        if thumbs:
            thumb = thumbs[-1].get("url") or thumbs[0].get("url") or ""
        obj, was_new = Playlist.objects.get_or_create(id=pid, defaults=dict(
            url=d.get("webpage_url") or f"https://www.youtube.com/playlist?list={pid}",
            title=title,
            channel=d.get("channel") or d.get("uploader") or "",
            video_count=int(d.get("playlist_count") or d.get("n_entries") or 0),
            thumb=thumb,
            topic=topic,
            score=round(topic.weight * 10, 3),
            first_seen=now, last_seen=now,
        ))
        if not was_new:
            Playlist.objects.filter(pk=pid).update(last_seen=now, title=title or obj.title,
                                                   video_count=obj.video_count or int(d.get("playlist_count") or 0))
        created += was_new
    return created, len(todo)


def playlist_feed(limit=24, offset=0):
    down = set(PlaylistVote.objects.filter(value=-1).values_list("playlist_id", flat=True))
    qs = (Playlist.objects.select_related("topic")
          .exclude(pk__in=down)
          .exclude(topic__active=False)
          .order_by("-score", "-last_seen", "-first_seen"))
    total = qs.count()
    votes = dict(PlaylistVote.objects.values_list("playlist_id", "value"))
    rows = []
    for p in qs[offset:offset + limit]:
        row = serialize_playlist(p)
        row["vote"] = votes.get(p.id, 0)
        rows.append(row)
    return {
        "playlists": rows, "total": total, "next": offset + len(rows),
        "votes": {"up": PlaylistVote.objects.filter(value=1).count(),
                  "down": PlaylistVote.objects.filter(value=-1).count()},
    }


def serialize_playlist(p):
    return {
        "id": p.id,
        "url": p.url or f"https://www.youtube.com/playlist?list={p.id}",
        "title": p.title,
        "channel": p.channel,
        "video_count": p.video_count,
        "thumb": p.thumb or f"https://i.ytimg.com/vi/{p.id}/hqdefault.jpg",
        "topic": p.topic.text if p.topic else "",
        "score": p.score,
    }




def file_subfolder(file_path, root_path):
    try:
        rel = Path(file_path).resolve().relative_to(Path(root_path).resolve())
        parts = rel.parts
        return nice_name(parts[0]) if len(parts) > 1 else ''
    except Exception:
        return ''
# --- local files -----------------------------------------------------------

VIDEO_EXTS = {'.mp4','.mkv','.webm','.avi','.mov','.m4v','.mpg','.mpeg','.wmv','.flv','.ts','.m2ts'}
_KEEP_UPPER = {'upsc','csat','gs','pyq','pyqs','pcb','ncert','ias','ips','irs','capf','cds','nda','gdp','rbi','imf','eco','polity','ir','anc','med','mod','art','cul'}


def nice_name(name):
    s = str(name or '').strip()
    s = re.sub(r'^[\[\]\(\)\s._-]+', '', s)
    s = re.sub(r'^\d+[\s._-]+', '', s)  # leading numbering
    s = re.sub(r'[_\-]+', ' ', s)
    s = re.sub(r'([a-z])([A-Z])', r'\1 \2', s)  # camelCase
    s = re.sub(r'\s+', ' ', s).strip()
    words = []
    for w in s.split():
        wl = w.lower().strip('[](),')
        if wl in _KEEP_UPPER:
            words.append(wl.upper())
        elif w.isupper() and 2 <= len(w) <= 6:
            words.append(w)
        elif re.match(r'^[A-Za-z]+\d+$', w):
            m = re.match(r'^([A-Za-z]+)(\d+)$', w)
            p1, p2 = m.group(1), m.group(2)
            words.append((p1.upper() if p1.lower() in _KEEP_UPPER else p1.capitalize()) + p2)
        elif re.match(r'^\d+[A-Za-z]+$', w):
            words.append(w.upper())
        elif w[:1].islower():
            words.append(w.capitalize())
        else:
            words.append(w)
    out = ' '.join(words).strip()
    return out or str(name or '').strip()


def local_folder_label(path):
    return nice_name(os.path.basename(os.path.normpath(str(path))))


def local_file_id(path):
    return hashlib.sha1(str(path).encode('utf-8', 'ignore')).hexdigest()[:40]


def probe_local_video(path):
    """Return {duration,width,height} using ffprobe, or zeros if unavailable."""
    cmd = ['ffprobe', '-v', 'error', '-select_streams', 'v:0',
           '-show_entries', 'stream=width,height,duration',
           '-show_entries', 'format=duration',
           '-of', 'json', str(path)]
    try:
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=30).stdout
        d = json.loads(out or '{}')
    except Exception:
        return {'duration': 0, 'width': 0, 'height': 0}
    stream = (d.get('streams') or [{}])[0]
    dur = stream.get('duration') or d.get('format', {}).get('duration') or 0
    try:
        dur = int(float(dur))
    except Exception:
        dur = 0
    return {
        'duration': max(dur, 0),
        'width': int(stream.get('width') or 0),
        'height': int(stream.get('height') or 0),
    }


def ensure_local_thumb(path, fid, duration=0):
    """Generate a jpg thumbnail with ffmpeg; return media-relative path or ''."""
    thumb_dir = Path(settings.MEDIA_ROOT) / 'local_thumbs'
    thumb_dir.mkdir(parents=True, exist_ok=True)
    out = thumb_dir / f'{fid}.jpg'
    if out.exists() and out.stat().st_size > 0:
        return f'local_thumbs/{fid}.jpg'
    if not shutil.which('ffmpeg'):
        return ''
    ss = '3' if duration > 6 else '0'
    cmd = ['ffmpeg', '-y', '-ss', ss, '-i', str(path), '-frames:v', '1',
           '-vf', 'scale=640:-2', str(out), '-loglevel', 'error']
    try:
        subprocess.run(cmd, capture_output=True, text=True, timeout=45)
    except Exception:
        return ''
    return f'local_thumbs/{fid}.jpg' if out.exists() and out.stat().st_size > 0 else ''


def scan_local_folder(folder):
    root = Path(folder.path).expanduser()
    if not root.exists() or not root.is_dir():
        folder.last_scanned = timezone.now()
        folder.save(update_fields=['last_scanned'])
        return {'created': 0, 'updated': 0, 'missing': 0, 'error': 'folder not found'}
    walker = root.rglob('*') if folder.recursive else root.glob('*')
    seen = set()
    created = updated = 0
    now = timezone.now()
    for p in walker:
        try:
            if not p.is_file() or p.suffix.lower() not in VIDEO_EXTS:
                continue
            sp = str(p)
            fid = local_file_id(sp)
            seen.add(fid)
            st = p.stat()
            mtime = datetime.fromtimestamp(st.st_mtime, tz=timezone.get_current_timezone())
            obj = LocalVideo.objects.filter(id=fid).first()
            if obj and obj.size == st.st_size and obj.mtime == mtime and not obj.missing:
                if obj.folder_id != folder.id or obj.last_seen.date() != now.date():
                    LocalVideo.objects.filter(id=fid).update(folder=folder, last_seen=now, missing=False)
                continue
            meta = probe_local_video(sp)
            thumb = ensure_local_thumb(sp, fid, meta['duration'])
            defaults = dict(
                folder=folder, path=sp, name=p.name, subfolder=file_subfolder(sp, folder.path),
                size=st.st_size, mtime=mtime,
                duration=meta['duration'], width=meta['width'], height=meta['height'],
                thumb=thumb or (obj.thumb if obj else ''), missing=False, last_seen=now,
            )
            _, was_new = LocalVideo.objects.update_or_create(id=fid, defaults=defaults)
            created += int(was_new)
            updated += int(not was_new)
        except Exception:
            continue
    missing = LocalVideo.objects.filter(folder=folder).exclude(id__in=seen).update(missing=True)
    folder.last_scanned = now
    folder.save(update_fields=['last_scanned'])
    return {'created': created, 'updated': updated, 'missing': missing, 'error': ''}


def scan_all_local_folders():
    totals = {'created': 0, 'updated': 0, 'missing': 0, 'folders': 0}
    for folder in LocalFolder.objects.filter(enabled=True):
        r = scan_local_folder(folder)
        for k in ('created', 'updated', 'missing'):
            totals[k] += r.get(k, 0)
        totals['folders'] += 1
    return totals


def local_videos_feed(limit=24, offset=0, folder_id=None, q='', watched=False, subfolder=''):
    qs = LocalVideo.objects.select_related('folder').filter(missing=False, folder__enabled=True)
    qs = qs.filter(watched_at__isnull=not watched) if not watched else qs.filter(watched_at__isnull=False)
    if folder_id:
        qs = qs.filter(folder_id=folder_id)
    if subfolder:
        qs = qs.filter(subfolder=subfolder)
    if q:
        qs = qs.filter(name__icontains=q)
    qs = qs.order_by('-watched_at', 'name', 'path') if watched else qs.order_by('name', 'path')
    total = qs.count()
    rows = [serialize_local_video(v) for v in qs[offset:offset + limit]]
    return {'videos': rows, 'total': total, 'next': offset + len(rows)}


def serialize_local_video(v):
    return {
        'id': v.id,
        'name': v.name,
        'path': v.path,
        'size': v.size,
        'mtime': v.mtime.isoformat() if v.mtime else None,
        'duration': v.duration,
        'width': v.width,
        'height': v.height,
        'thumb': f'/media/{v.thumb}' if v.thumb else '',
        'folder': v.subfolder or (v.folder.label or v.folder.path if v.folder_id else ''),
        'folder_id': v.folder_id,
        'subfolder': v.subfolder,
        'missing': v.missing,
        'watched_at': v.watched_at.isoformat() if v.watched_at else None,
        'note': v.note or '',
        'tags': v.tags or '',
        'pinned': bool(v.pinned),
    }


def play_local_video(video):
    path = Path(video.path)
    if not path.exists():
        video.missing = True
        video.save(update_fields=['missing'])
        return {'ok': False, 'error': 'file missing'}
    vlc = shutil.which('vlc') or shutil.which('cvlc') or shutil.which('/usr/bin/vlc')
    if not vlc:
        return {'ok': False, 'error': 'VLC not found. Install vlc.'}
    cmd = [vlc, '--one-instance', '--playlist-enqueue', str(path)]
    try:
        subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True)
    except Exception as e:
        return {'ok': False, 'error': str(e)}
    return {'ok': True}


def local_stats(folder_id=None):
    qs = LocalVideo.objects.filter(missing=False, folder__enabled=True)
    if folder_id:
        qs = qs.filter(folder_id=folder_id)
    agg = qs.aggregate(
        total=Count('id'),
        watched=Count('id', filter=Q(watched_at__isnull=False)),
        total_dur=Sum('duration'),
        watched_dur=Sum('duration', filter=Q(watched_at__isnull=False)),
    )
    total = agg['total'] or 0
    watched = agg['watched'] or 0
    total_dur = agg['total_dur'] or 0
    watched_dur = agg['watched_dur'] or 0
    return {
        'total_videos': total,
        'watched_videos': watched,
        'unwatched_videos': total - watched,
        'total_duration': total_dur,
        'watched_duration': watched_dur,
        'remaining_duration': max(total_dur - watched_dur, 0),
        'progress': (watched / total) if total else 0,
        'time_progress': (watched_dur / total_dur) if total_dur else 0,
    }


# --- pdf files -------------------------------------------------------------

DOC_EXTS = {'.pdf', '.md', '.markdown', '.txt', '.ppt', '.pptx'}


def probe_pdf(path):
    try:
        out = subprocess.run(['pdfinfo', str(path)], capture_output=True, text=True, timeout=20).stdout
        m = re.search(r'^Pages:\s+(\d+)', out, re.M)
        return {'pages': int(m.group(1)) if m else 0}
    except Exception:
        return {'pages': 0}


def ensure_pdf_thumb(path, fid):
    thumb_dir = Path(settings.MEDIA_ROOT) / 'pdf_thumbs'
    thumb_dir.mkdir(parents=True, exist_ok=True)
    out = thumb_dir / f'{fid}.jpg'
    if out.exists() and out.stat().st_size > 0:
        return f'pdf_thumbs/{fid}.jpg'
    # try pdftoppm
    if shutil.which('pdftoppm'):
        tmp = thumb_dir / f'{fid}.tmp'
        try:
            subprocess.run(['pdftoppm', '-f', '1', '-singlefile', '-jpeg', '-scale-to', '640', str(path), str(tmp)],
                           capture_output=True, text=True, timeout=45)
            gen = Path(str(tmp) + '.jpg')
            if gen.exists() and gen.stat().st_size > 0:
                gen.replace(out)
                return f'pdf_thumbs/{fid}.jpg'
        except Exception:
            pass
    # ffmpeg fallback
    if shutil.which('ffmpeg'):
        try:
            subprocess.run(['ffmpeg','-y','-i',str(path),'-frames:v','1','-vf','scale=640:-2',str(out),'-loglevel','error'],
                           capture_output=True, text=True, timeout=45)
        except Exception:
            return ''
    return f'pdf_thumbs/{fid}.jpg' if out.exists() and out.stat().st_size > 0 else ''


def scan_pdf_folder(folder):
    root = Path(folder.path).expanduser()
    if not root.exists() or not root.is_dir():
        folder.last_scanned = timezone.now(); folder.save(update_fields=['last_scanned'])
        return {'created':0,'updated':0,'missing':0,'error':'folder not found'}
    walker = root.rglob('*') if folder.recursive else root.glob('*')
    seen=set(); created=updated=0; now=timezone.now()
    for p in walker:
        try:
            if not p.is_file() or p.suffix.lower() not in DOC_EXTS: continue
            sp=str(p); fid=local_file_id(sp); seen.add(fid)
            st=p.stat(); mtime=datetime.fromtimestamp(st.st_mtime, tz=timezone.get_current_timezone())
            obj = PdfDocument.objects.filter(id=fid).first()
            if obj and obj.size==st.st_size and obj.mtime==mtime and not obj.missing:
                if obj.folder_id!=folder.id or obj.last_seen.date()!=now.date():
                    PdfDocument.objects.filter(id=fid).update(folder=folder,last_seen=now,missing=False)
                continue
            is_pdf = p.suffix.lower() == '.pdf'
            meta = probe_pdf(sp) if is_pdf else {'pages': 0}
            thumb = ensure_pdf_thumb(sp, fid) if is_pdf else (obj.thumb if obj else '')
            defaults = dict(folder=folder,path=sp,name=p.name,subfolder=file_subfolder(sp,folder.path),
                            size=st.st_size,mtime=mtime,
                            pages=meta['pages'], thumb=thumb or (obj.thumb if obj else ''),
                            missing=False,last_seen=now)
            _, was_new = PdfDocument.objects.update_or_create(id=fid, defaults=defaults)
            created += int(was_new); updated += int(not was_new)
        except Exception:
            continue
    missing = PdfDocument.objects.filter(folder=folder).exclude(id__in=seen).update(missing=True)
    folder.last_scanned=now; folder.save(update_fields=['last_scanned'])
    return {'created':created,'updated':updated,'missing':missing,'error':''}


def scan_all_pdf_folders():
    totals = {'created': 0, 'updated': 0, 'missing': 0, 'folders': 0}
    for folder in PdfFolder.objects.filter(enabled=True):
        r = scan_pdf_folder(folder)
        for k in ('created', 'updated', 'missing'):
            totals[k] += r.get(k, 0)
        totals['folders'] += 1
    return totals


def pdf_feed(limit=24, offset=0, folder_id=None, q='', watched=False, subfolder=''):
    qs = PdfDocument.objects.select_related('folder').filter(missing=False, folder__enabled=True)
    qs = qs.filter(watched_at__isnull=not watched) if not watched else qs.filter(watched_at__isnull=False)
    if folder_id: qs = qs.filter(folder_id=folder_id)
    if subfolder: qs = qs.filter(subfolder=subfolder)
    if q: qs = qs.filter(name__icontains=q)
    qs = qs.order_by('-watched_at','name','path') if watched else qs.order_by('name','path')
    total = qs.count()
    rows = [serialize_pdf(v) for v in qs[offset:offset+limit]]
    return {'documents': rows, 'total': total, 'next': offset+len(rows)}


def serialize_pdf(v):
    return {
        'id': v.id, 'name': v.name, 'path': v.path, 'size': v.size,
        'mtime': v.mtime.isoformat() if v.mtime else None,
        'pages': v.pages, 'thumb': f'/media/{v.thumb}' if v.thumb else '',
        'folder': v.subfolder or (v.folder.label or v.folder.path if v.folder_id else ''),
        'folder_id': v.folder_id, 'subfolder': v.subfolder, 'missing': v.missing,
        'watched_at': v.watched_at.isoformat() if v.watched_at else None,
        'note': v.note or '',
        'tags': v.tags or '',
        'pinned': bool(v.pinned),
    }


def pdf_stats(folder_id=None):
    qs = PdfDocument.objects.filter(missing=False, folder__enabled=True)
    if folder_id: qs = qs.filter(folder_id=folder_id)
    agg = qs.aggregate(total=Count('id'), watched=Count('id', filter=Q(watched_at__isnull=False)),
                       total_pages=Sum('pages'), watched_pages=Sum('pages', filter=Q(watched_at__isnull=False)))
    total=agg['total'] or 0; watched=agg['watched'] or 0
    return {'total_documents':total,'watched_documents':watched,'unwatched_documents':total-watched,
            'total_pages':agg['total_pages'] or 0,'watched_pages':agg['watched_pages'] or 0,
            'remaining_pages':max((agg['total_pages'] or 0)-(agg['watched_pages'] or 0),0),
            'progress':(watched/total) if total else 0}


def open_pdf(doc):
    path = Path(doc.path)
    if not path.exists():
        doc.missing=True; doc.save(update_fields=['missing'])
        return {'ok':False,'error':'file missing'}
    opener = shutil.which('xdg-open') or shutil.which('open')
    if not opener:
        return {'ok':False,'error':'no opener found (xdg-open)'}
    try:
        subprocess.Popen([opener, str(path)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    except Exception as e:
        return {'ok':False,'error':str(e)}
    return {'ok':True}


def reveal_file(path):
    p = Path(path)
    target = p.parent if p.exists() else p.parent
    if not target.exists():
        return {'ok': False, 'error': 'folder not found'}
    opener = shutil.which('xdg-open') or shutil.which('open')
    if not opener:
        return {'ok': False, 'error': 'no opener found (xdg-open)'}
    try:
        subprocess.Popen([opener, str(target)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    except Exception as e:
        return {'ok': False, 'error': str(e)}
    return {'ok': True}


def local_subfolders(folder_id=None, watched=False):
    qs = LocalVideo.objects.filter(missing=False, folder__enabled=True)
    qs = qs.filter(watched_at__isnull=not watched) if not watched else qs.filter(watched_at__isnull=False)
    if folder_id: qs = qs.filter(folder_id=folder_id)
    return list(qs.exclude(subfolder='').values_list('subfolder', flat=True).distinct().order_by('subfolder'))

def pdf_subfolders(folder_id=None, watched=False):
    qs = PdfDocument.objects.filter(missing=False, folder__enabled=True)
    qs = qs.filter(watched_at__isnull=not watched) if not watched else qs.filter(watched_at__isnull=False)
    if folder_id: qs = qs.filter(folder_id=folder_id)
    return list(qs.exclude(subfolder='').values_list('subfolder', flat=True).distinct().order_by('subfolder'))
