"""One-time import of the tables written by the old single-file script.

Displayed values are fine to refresh: videos and votes are idempotent, events are
imported only when the events table is empty.
"""
import json

from django.core.management.base import BaseCommand
from django.db import connection
from django.utils import timezone

from recs.models import Event, Topic, Video, Vote


def legacy_tables():
    with connection.cursor() as cur:
        cur.execute("SHOW TABLES")
        return {row[0] for row in cur.fetchall()}


def aware(dt):
    """Legacy rows were stored naive; MySQL is read in UTC by Django."""
    return timezone.make_aware(dt) if dt is not None and timezone.is_naive(dt) else dt


def rows_as_dicts(cursor):
    cols = [c[0] for c in cursor.description]
    return [dict(zip(cols, row)) for row in cursor.fetchall()]


class Command(BaseCommand):
    help = "Import videos/votes/events from the old JSON-era MySQL tables"

    def handle(self, *args, **options):
        tables = legacy_tables()
        made_v = made_vote = made_ev = 0

        if "videos" in tables:
            with connection.cursor() as cur:
                cur.execute("SELECT * FROM videos")
                legacy = rows_as_dicts(cur)
            topics = {t.text: t for t in Topic.objects.all()}
            existing = set(Video.objects.values_list("id", flat=True))
            fresh = []
            for r in legacy:
                if r["id"] in existing:
                    continue
                name = r.get("topic") or "imported"
                if name not in topics:
                    topics[name] = Topic.objects.create(text=name, weight=1.0)
                fresh.append(Video(
                    id=r["id"], url=r.get("url") or "", title=r.get("title") or "",
                    channel=r.get("channel") or "", duration=r.get("duration") or 0,
                    views=r.get("views") or 0, topic=topics[name], score=r.get("score") or 0,
                    description=r.get("description") or "",
                    tags=json.loads(r["tags"]) if isinstance(r.get("tags"), str) else [],
                    categories=json.loads(r["categories"]) if isinstance(r.get("categories"), str) else [],
                    likes=r.get("likes") or 0, followers=r.get("followers") or 0,
                    uploaded=r.get("uploaded") or "",
                    first_seen=aware(r.get("first_seen")), last_seen=aware(r.get("last_seen")),
                    enriched_at=aware(r.get("enriched_at")),
                ))
            Video.objects.bulk_create(fresh, batch_size=200)
            made_v = len(fresh)

        if "votes" in tables:
            known = set(Video.objects.values_list("id", flat=True))
            with connection.cursor() as cur:
                cur.execute("SELECT video_id, v FROM votes")
                legacy = rows_as_dicts(cur)
            Vote.objects.bulk_create(
                [Vote(video_id=r["video_id"], value=r["v"]) for r in legacy
                 if r["video_id"] in known], ignore_conflicts=True)
            made_vote = Vote.objects.count()

        if "events" in tables and not Event.objects.exists():
            known = set(Video.objects.values_list("id", flat=True))
            with connection.cursor() as cur:
                cur.execute("SELECT t, kind, video_id, pos, score, variant FROM events "
                            "WHERE kind IN ('impression','click')")
                legacy = rows_as_dicts(cur)
            Event.objects.bulk_create(
                [Event(t=aware(r["t"]), kind=r["kind"], video_id=r["video_id"], pos=r["pos"] or 0,
                       score=r["score"], variant=r["variant"] or "")
                 for r in legacy if r["video_id"] in known], batch_size=500)
            made_ev = Event.objects.count()

        self.stdout.write(self.style.SUCCESS(
            f"imported {made_v} videos, {made_vote} votes, {made_ev} events "
            f"(pool now {Video.objects.count()})"))
