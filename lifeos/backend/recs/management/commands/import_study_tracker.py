import csv
from datetime import datetime

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from recs.models import StudySubject, StudySubtask

ALIASES = {
    "Aptitude": "CSAT",
    "Current Affairs/Newspaper + PYQs": "Current Affairs",
    "Full csat mocks": "CSAT",
    "Full prelims mocks + mains tests": "Prelims PYQ Practice",
    "Revision": "Notes & PYQ Revision",
    "Geography: Maps + Mapping": "National Parks & Mapping",
    "Post Independence": "Post-Independence India",
}
SKIP = {"exam day"}


class Command(BaseCommand):
    help = "Import daily tasks from the Mission 2026 tracker CSV into study subjects."

    def add_arguments(self, parser):
        parser.add_argument("csv_path")

    @transaction.atomic
    def handle(self, *args, **opts):
        with open(opts["csv_path"], newline="", encoding="utf-8-sig") as f:
            rows = list(csv.reader(f))
        header = next((i for i, r in enumerate(rows) if r and r[0] == "Weeks"), None)
        if header is None:
            raise CommandError("no 'Weeks' header row found")

        subjects, created = {}, 0

        def subject_for(name):
            nonlocal created
            if name not in subjects:
                target = ALIASES.get(name, name)
                s = StudySubject.objects.filter(subject__iexact=target).first()
                if not s:
                    s = StudySubject.objects.create(subject=target, status="pending", tags=["tracker"])
                    created += 1
                subjects[name] = s
            return subjects[name]

        StudySubtask.objects.filter(source="tracker").delete()
        imported = 0
        for row in rows[header + 1:]:
            if len(row) < 13 or not row[1].strip():
                continue
            try:
                day = datetime.strptime(row[1].strip(), "%d-%b-%Y").date()
            except ValueError:
                continue
            for i, col in enumerate((5, 7, 9, 11)):
                name = row[col].strip()
                if not name or name.lower() in SKIP:
                    continue
                s = subject_for(name)
                label = name if name.lower() != s.subject.lower() else "Daily study"
                done = row[col + 1].strip().lower() == "done"
                StudySubtask.objects.update_or_create(
                    subject=s, date=day, text=label, source="tracker",
                    defaults={"done": done, "position": i},
                )
                imported += 1
        self.stdout.write(f"Imported {imported} daily tasks into {len(subjects)} subjects ({created} new).")
