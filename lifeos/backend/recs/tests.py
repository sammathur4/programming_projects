import json
import os
import tempfile
from datetime import timedelta
from types import SimpleNamespace

from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone

from .models import Event, StudySubject, StudySubtask, Topic, Video
from .services import _similarity_penalty, learned_weights, mark_missed_subtasks


class RecommendationFeedbackTests(TestCase):
    def test_clicks_feed_learned_weights(self):
        before_t, before_w = learned_weights()
        topic = Topic.objects.create(text="quantum mechanics", weight=2)
        video = Video.objects.create(id="clicktest1", title="Quantum mechanics explained", topic=topic)
        Event.objects.create(kind=Event.CLICK, video=video)
        after_t, after_w = learned_weights()
        self.assertEqual(round(after_t[topic.text] - before_t[topic.text], 3), 0.5)
        self.assertEqual(round(after_w["quantum"] - before_w["quantum"], 3), 0.5)

    def test_similarity_penalty_detects_repeats(self):
        video = SimpleNamespace(channel="A", topic_id=1, title="Quantum mechanics explained")
        picked = SimpleNamespace(channel="A", topic_id=1, title="Quantum mechanics basics")
        self.assertEqual(_similarity_penalty(video, [picked]), 4)


class SubjectSubtaskTests(TestCase):
    def test_subtasks_are_rows_not_json(self):
        future = (timezone.localdate() + timedelta(days=2)).isoformat()
        payload = {
            "subject": "Sociology",
            "status": "current",
            "checklist": [
                {"text": "Revise notes", "date": future},
                {"text": "Watch lecture 1"},
            ],
        }
        r = self.client.post("/api/subjects/new", data=json.dumps(payload), content_type="application/json")
        self.assertEqual(r.status_code, 201)
        created = r.json()
        self.assertEqual(created["checklist"][0]["date"], future)
        self.assertEqual(created["checklist"][0]["status"], StudySubtask.PENDING)

        s = StudySubject.objects.get(pk=created["id"])
        self.assertEqual(s.subtasks.count(), 2)
        self.assertEqual(s.subtasks.get(text="Revise notes").date.isoformat(), future)
        self.assertNotIn("checklist", s.extra)

        r = self.client.patch(
            f"/api/subjects/{s.pk}",
            data=json.dumps({"checklist": [{"text": "Solve PYQs", "done": True, "date": future}]}),
            content_type="application/json",
        )
        self.assertEqual(r.status_code, 200)
        self.assertEqual(s.subtasks.count(), 1)
        row = s.subtasks.get()
        self.assertEqual(r.json()["checklist"], [
            {"id": str(row.pk), "text": "Solve PYQs", "done": True, "status": StudySubtask.DONE, "date": future}
        ])

    def test_overdue_undone_subtasks_are_marked_skipped(self):
        today = timezone.localdate()
        s = StudySubject.objects.create(subject="Polity")
        missed = StudySubtask.objects.create(subject=s, text="Old notes", date=today - timedelta(days=1))
        pending = StudySubtask.objects.create(subject=s, text="Today", date=today)
        skipped = StudySubtask.objects.create(
            subject=s, text="Skipped yesterday", date=today - timedelta(days=1), status=StudySubtask.SKIPPED)
        stale_done = StudySubtask.objects.create(
            subject=s, text="Finished late", date=today - timedelta(days=2),
            done=True, status=StudySubtask.PENDING)
        not_done = StudySubtask.objects.create(
            subject=s, text="Old not done", date=today - timedelta(days=1),
            status=StudySubtask.NOT_DONE)

        self.assertEqual(mark_missed_subtasks(today), 2)
        missed.refresh_from_db()
        pending.refresh_from_db()
        skipped.refresh_from_db()
        stale_done.refresh_from_db()
        not_done.refresh_from_db()
        self.assertEqual(missed.status, StudySubtask.SKIPPED)
        self.assertEqual(not_done.status, StudySubtask.SKIPPED)
        self.assertEqual(pending.status, StudySubtask.PENDING)
        self.assertEqual(skipped.status, StudySubtask.SKIPPED)
        self.assertEqual(stale_done.status, StudySubtask.DONE)
        self.assertEqual(mark_missed_subtasks(today), 0)

    def test_subtask_status_is_saved_explicitly(self):
        future = (timezone.localdate() + timedelta(days=1)).isoformat()
        r = self.client.post("/api/subjects/new", data=json.dumps({
            "subject": "Polity",
            "checklist": [
                {"text": "Done", "status": "done", "done": False, "date": future},
                {"text": "Skipped", "status": "skipped", "done": False, "date": future},
                {"text": "Not done", "status": "not_done", "done": False, "date": future},
                {"text": "Pending", "status": "pending", "done": False, "date": future},
            ],
        }), content_type="application/json")
        self.assertEqual(r.status_code, 201)
        rows = {t.text: t for t in StudySubtask.objects.filter(subject_id=r.json()["id"])}
        self.assertEqual([(rows[t].status, rows[t].done) for t in ("Done", "Skipped", "Not done", "Pending")], [
            (StudySubtask.DONE, True), (StudySubtask.SKIPPED, False),
            (StudySubtask.NOT_DONE, False), (StudySubtask.PENDING, False),
        ])

    def test_tracker_csv_import_links_tasks_to_subjects(self):
        row = ",".join(["Week 0", "31-Aug-2026", "Mon", "Bangalore", "WFO",
                        "Sociology", "Skipped", "Aptitude", "Done", "", "", "", "", ""])
        with tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False) as f:
            f.write("Weeks,Date,Day,Location,Mode,Subject 1,Status,Subject 2,Status,Subject 3,Status,Subject 4,Status,Notes\n")
            f.write(row + "\n")
            path = f.name
        try:
            call_command("import_study_tracker", path)
        finally:
            os.unlink(path)
        rows = list(StudySubtask.objects.filter(source="tracker").order_by("subject__subject"))
        self.assertEqual([(t.subject.subject, t.text, t.done, str(t.date)) for t in rows], [
            ("CSAT", "Aptitude", True, "2026-08-31"),
            ("Sociology", "Daily study", False, "2026-08-31"),
        ])
