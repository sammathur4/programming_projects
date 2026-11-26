from django.core.management.base import BaseCommand

from recs import services
from recs.models import Topic, Video


class Command(BaseCommand):
    help = "Search every topic with yt-dlp and store the best videos"

    def add_arguments(self, parser):
        parser.add_argument("--per-topic", type=int, default=15)
        parser.add_argument("--workers", type=int, default=4)
        parser.add_argument("--topic", help="only this topic text")

    def handle(self, *args, **options):
        topics = Topic.objects.all()
        if options["topic"]:
            topics = topics.filter(text=options["topic"])
        if not topics:
            return self.stderr.write("no topics - run `manage.py seed_topics` first")
        self.stdout.write(f"searching {topics.count()} topics...")
        created, seen = services.fetch_into_db(topics, options["per_topic"], options["workers"])
        self.stdout.write(self.style.SUCCESS(
            f"{seen} videos found, {created} new, {Video.objects.count()} in pool"))
