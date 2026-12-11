"""Import Google Takeout YouTube data into yt_rec.

Reads the "YouTube and YouTube Music" folder from a Takeout export:
- watch-history.html  -> mark videos seen (impression events)
- search-history.html -> create Topic rows
- subscriptions.csv   -> create Topic rows from channel names
- playlists/*.csv     -> ensure playlist video IDs exist in catalog
"""
import csv
import re
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from recs.models import Event, Topic, Video
from recs.services import VARIANT, short_interest

WATCH_RE = re.compile(
    r'Watched(?:\xa0| )<a href="https://www\.youtube\.com/watch\?v=([^"]+)">([^<]*)</a>'
    r'(?:<br><a href="https://www\.youtube\.com/channel/[^"]+">([^<]*)</a>)?',
    re.I,
)
SEARCH_RE = re.compile(
    r'Searched for(?:\xa0| )<a href="https://www\.youtube\.com/results\?search_query=([^"]+)">([^<]*)</a>',
    re.I,
)


def _find_yt_dir(path):
    p = Path(path).expanduser()
    if (p / "history").is_dir():
        return p
    for candidate in [p / "Takeout/YouTube and YouTube Music", p / "YouTube and YouTube Music"]:
        if candidate.is_dir():
            return candidate
    # search one level deep
    for child in p.rglob("YouTube and YouTube Music"):
        if child.is_dir() and (child / "history").is_dir():
            return child
    raise CommandError(f"Could not find 'YouTube and YouTube Music' under {p}")


def parse_watch_history(path):
    text = Path(path).read_text(errors="ignore")
    seen = {}
    for vid, title, channel in WATCH_RE.findall(text):
        vid = vid.strip()
        if not vid or vid in seen:
            continue
        seen[vid] = {"title": title.strip(), "channel": (channel or "").strip()}
    # fallback: any watch?v= IDs we missed (removed videos etc.)
    for vid in re.findall(r"youtube\.com/watch\?v=([A-Za-z0-9_-]{6,})", text):
        seen.setdefault(vid, {"title": "", "channel": ""})
    return seen


def parse_search_history(path):
    text = Path(path).read_text(errors="ignore")
    queries = []
    for raw_q, label in SEARCH_RE.findall(text):
        q = label.strip() or re.sub(r"\+", " ", raw_q).strip()
        q = re.sub(r"\s+", " ", q)
        if q:
            queries.append(q)
    # dedupe preserving order
    out, seen = [], set()
    for q in queries:
        k = q.lower()
        if k not in seen:
            seen.add(k)
            out.append(q)
    return out


def parse_subscriptions(path):
    rows = []
    with open(path, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            title = (row.get("Channel title") or "").strip()
            url = (row.get("Channel URL") or "").strip()
            cid = (row.get("Channel ID") or "").strip()
            if title:
                rows.append({"title": title, "url": url, "channel_id": cid})
    return rows


def parse_playlists(playlists_dir):
    videos = {}  # vid -> source playlist name
    for p in sorted(Path(playlists_dir).glob("*.csv")):
        if p.name == "playlists.csv":
            continue
        name = p.stem.replace(" videos", "")
        with open(p, newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                vid = (row.get("Video ID") or "").strip()
                if vid and re.fullmatch(r"[A-Za-z0-9_-]{6,}", vid):
                    videos.setdefault(vid, name)
    return videos


def ensure_videos(video_ids, meta=None, dry=False):
    """Create minimal Video rows for unknown IDs. Returns (created, known_ids)."""
    meta = meta or {}
    ids = list(dict.fromkeys(video_ids))
    known = set(Video.objects.filter(id__in=ids).values_list("id", flat=True))
    now = timezone.now()
    fresh = []
    for vid in ids:
        if vid in known:
            continue
        m = meta.get(vid, {})
        fresh.append(Video(
            id=vid,
            url=f"https://www.youtube.com/watch?v={vid}",
            title=m.get("title") or "",
            channel=m.get("channel") or "",
            first_seen=now, last_seen=now,
        ))
    if fresh and not dry:
        Video.objects.bulk_create(fresh, batch_size=500, ignore_conflicts=True)
        known.update(v.id for v in fresh)
    return (0 if dry else len(fresh)), known


class Command(BaseCommand):
    help = "Import Google Takeout YouTube data (watch/search history, subscriptions, playlists)"

    def add_arguments(self, parser):
        parser.add_argument("path", help="Path to Takeout dir or 'YouTube and YouTube Music' dir")
        parser.add_argument("--dry-run", action="store_true", help="Parse and report, don't write")

    def handle(self, *args, **opts):
        yt_dir = _find_yt_dir(opts["path"])
        dry = opts["dry_run"]
        self.stdout.write(f"Takeout: {yt_dir}")

        # 1) Watch history -> impressions (seen)
        watch_path = yt_dir / "history/watch-history.html"
        watched = parse_watch_history(watch_path) if watch_path.exists() else {}
        watched_ids = list(watched.keys())
        w_created, known = ensure_videos(watched_ids, watched, dry=dry)
        already_seen = set()
        if known:
            already_seen = set(Event.objects.filter(kind=Event.IMPRESSION, video_id__in=known)
                               .values_list("video_id", flat=True))
        to_mark = [vid for vid in watched_ids if vid in known and vid not in already_seen]
        if not dry and to_mark:
            now = timezone.now()
            Event.objects.bulk_create(
                [Event(kind=Event.IMPRESSION, video_id=vid, pos=0, variant=VARIANT, t=now) for vid in to_mark],
                batch_size=500,
            )
        self.stdout.write(f"watch history: {len(watched)} videos, {w_created} new stubs, {len(to_mark)} marked seen")

        # 2) Search history -> Topics
        search_path = yt_dir / "history/search-history.html"
        searches = parse_search_history(search_path) if search_path.exists() else []
        s_created = 0
        for q in searches:
            text = short_interest(q, max_words=4) or q[:200]
            text = text[:200].strip()
            if len(text) < 2:
                continue
            exists = Topic.objects.filter(text__iexact=text).exists()
            if not exists:
                s_created += 1
                if not dry:
                    Topic.objects.create(text=text, weight=1.5, source=Topic.AI, active=True)
        self.stdout.write(f"search history: {len(searches)} queries, {s_created} new topics")

        # 3) Subscriptions -> Topics
        subs_path = yt_dir / "subscriptions/subscriptions.csv"
        subs = parse_subscriptions(subs_path) if subs_path.exists() else []
        sub_created = 0
        for sub in subs:
            text = sub["title"][:200].strip()
            if len(text) < 2:
                continue
            exists = Topic.objects.filter(text__iexact=text).exists()
            if not exists:
                sub_created += 1
                if not dry:
                    Topic.objects.create(text=text, weight=1.0, source=Topic.AI, active=True)
        self.stdout.write(f"subscriptions: {len(subs)} channels, {sub_created} new topics")

        # 4) Playlists -> ensure videos exist
        playlists_dir = yt_dir / "playlists"
        pl_videos = parse_playlists(playlists_dir) if playlists_dir.is_dir() else {}
        p_created, p_known = ensure_videos(list(pl_videos.keys()), dry=dry)
        self.stdout.write(f"playlists: {len(pl_videos)} unique videos, {p_created} new stubs, {len(p_known) - p_created} already in catalog")

        if dry:
            self.stdout.write(self.style.WARNING("dry-run: no changes written"))
        else:
            self.stdout.write(self.style.SUCCESS("import complete"))
