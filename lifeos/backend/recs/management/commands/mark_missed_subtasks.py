import time
from datetime import datetime

from django.core.management.base import BaseCommand

from recs import services


class Command(BaseCommand):
    help = "Mark overdue, unchecked study subtasks as Skipped on a schedule."

    def add_arguments(self, parser):
        parser.add_argument("--interval", type=int, default=300, help="seconds between sweeps")
        parser.add_argument("--once", action="store_true", help="one sweep then exit")

    def handle(self, *args, **options):
        while True:
            try:
                changed = services.mark_missed_subtasks()
                self.stdout.write(f"[{datetime.now():%H:%M:%S}] subtasks marked Skipped: {changed}")
            except Exception as exc:
                self.stderr.write(f"[{datetime.now():%H:%M:%S}] sweep failed: {exc}")
            if options["once"]:
                return
            self.stdout.flush()
            time.sleep(options["interval"])
