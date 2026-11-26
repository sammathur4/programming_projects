from pathlib import Path

from django.core.management.base import BaseCommand

from recs.models import Topic

INTERESTS = Path(__file__).resolve().parents[4] / "interests.txt"


class Command(BaseCommand):
    help = "Seed topics from interests.txt (skips topics that already exist)"

    def handle(self, *args, **options):
        rows = []
        for line in INTERESTS.read_text().splitlines():
            line = line.split("#")[0].strip()
            if not line:
                continue
            text, _, weight = line.partition("|")
            rows.append((text.strip(), float(weight) if weight.strip() else 1.0))
        made = 0
        for text, weight in rows:
            _, created = Topic.objects.get_or_create(text=text, defaults={"weight": weight})
            made += created
        self.stdout.write(self.style.SUCCESS(
            f"{made} new topics, {Topic.objects.count()} total from {INTERESTS.name}"))
