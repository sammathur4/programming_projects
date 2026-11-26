import time
from datetime import datetime

from django.core.management.base import BaseCommand
from django.utils import timezone

from recs import services
from recs.models import Event, Playlist, Video


class Command(BaseCommand):
    help = "Keep fetching new videos forever: one batch of least-recently-searched topics per interval"

    def add_arguments(self, parser):
        parser.add_argument("--interval", type=int, default=600, help="seconds between batches")
        parser.add_argument("--per-topic", type=int, default=12)
        parser.add_argument("--topics", type=int, default=8)
        parser.add_argument("--workers", type=int, default=4)
        parser.add_argument("--once", action="store_true", help="one batch then exit")

    def handle(self, *args, **options):
        while True:
            started = time.time()
            try:
                created, found = services.replenish(
                    options["per_topic"], options["topics"], options["workers"])
                unseen = Video.objects.exclude(
                    events__kind=Event.IMPRESSION).distinct().count()
                msg = (f"[{datetime.now():%H:%M:%S}] videos +{created} ({found} scanned) · "
                       f"pool {Video.objects.count()} · unseen {unseen}")
                try:
                    p_created, p_scanned = services.fetch_playlists(per_topic=6, workers=options["workers"])
                    msg += f" · playlists +{p_created} ({p_scanned} scanned) · pool {Playlist.objects.count()}"
                except Exception as exc:
                    msg += f" · playlists failed: {exc}"
                msg += f" · {time.time() - started:.0f}s"
                self.stdout.write(msg)
            except KeyboardInterrupt:
                raise
            except Exception as exc:              # network hiccups must not kill the loop
                self.stderr.write(f"[{datetime.now():%H:%M:%S}] batch failed: {exc}")
            if options["once"]:
                return
            self.stdout.flush()
            time.sleep(options["interval"])
