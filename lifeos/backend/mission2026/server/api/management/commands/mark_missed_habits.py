"""Mark past habit days left pending as skipped.

    python manage.py mark_missed_habits

Run daily from cron; only yesterday and older are touched.
"""
import datetime as dt

from django.core.management.base import BaseCommand
from django.db import transaction
from django.db.models import Min
from django.utils import timezone

from api.models import Habit, HabitLog


class Command(BaseCommand):
    help = "Mark yesterday-and-older pending habit days as skipped."

    def handle(self, *args, **options):
        today = timezone.localdate()
        yesterday = today - dt.timedelta(days=1)
        updated = created = 0
        with transaction.atomic():
            for habit in Habit.objects.filter(active=True).annotate(first=Min("logs__date")):
                start = habit.first
                if not start or start > yesterday:
                    continue
                days = [start + dt.timedelta(days=n) for n in range((yesterday - start).days + 1)]
                updated += HabitLog.objects.filter(
                    habit=habit, date__range=(start, yesterday), done=False,
                    status__in=["", HabitLog.STATUS_PENDING],
                ).update(status=HabitLog.STATUS_SKIPPED, updated_at=timezone.now())
                # all_objects: soft-deleted rows still occupy the unique (habit, date) key
                existing = set(HabitLog.all_objects.filter(
                    habit=habit, date__range=(start, yesterday)
                ).values_list("date", flat=True))
                missing = [HabitLog(habit=habit, date=d, status=HabitLog.STATUS_SKIPPED)
                           for d in days if d not in existing]
                if missing:
                    HabitLog.objects.bulk_create(missing)
                    created += len(missing)
        self.stdout.write(f"past pending habits skipped: {updated} updated, {created} created")
