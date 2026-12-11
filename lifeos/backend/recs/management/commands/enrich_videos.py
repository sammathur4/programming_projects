from django.core.management.base import BaseCommand

from recs import services
from recs.models import Video


class Command(BaseCommand):
    help = "Fetch description/tags/likes for videos that don't have them yet"

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=None)
        parser.add_argument("--workers", type=int, default=4)
        parser.add_argument("--batch", type=int, default=40)

    def handle(self, *args, **options):
        done, failed = services.enrich(options["batch"], options["workers"], options["limit"])
        left = Video.objects.filter(enriched_at__isnull=True).count()
        self.stdout.write(self.style.SUCCESS(
            f"enriched {done}, failed {failed}, {left} still missing (rerun to retry)"))
