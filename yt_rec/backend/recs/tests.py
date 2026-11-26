import json
import os
import tempfile
from types import SimpleNamespace

from django.core.management import call_command
from django.test import TestCase

from .models import Event, StudySubject, StudySubtask, Topic, Video
from .services import _similarity_penalty, learned_weights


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
        payload = {
            "subject": "Sociology",
            "status": "current",
            "checklist": [
                {"text": "Revise notes", "date": "2026-11-28"},
                {"text": "Watch lecture 1"},
            ],
        }
        r = self.client.post("/api/subjects/new", data=json.dumps(payload), content_type="application/json")
        self.assertEqual(r.status_code, 201)
        created = r.json()
        self.assertEqual(created["checklist"][0]["date"], "2026-11-28")

        s = StudySubject.objects.get(pk=created["id"])
        self.assertEqual(s.subtasks.count(), 2)
        self.assertEqual(s.subtasks.get(text="Revise notes").date.isoformat(), "2026-11-28")
        self.assertNotIn("checklist", s.extra)

        r = self.client.patch(
            f"/api/subjects/{s.pk}",
            data=json.dumps({"checklist": [{"text": "Solve PYQs", "done": True, "date": "2026-11-30"}]}),
            content_type="application/json",
        )
        self.assertEqual(r.status_code, 200)
        self.assertEqual(s.subtasks.count(), 1)
        row = s.subtasks.get()
        self.assertEqual(r.json()["checklist"], [
            {"id": str(row.pk), "text": "Solve PYQs", "done": True, "date": "2026-11-30"}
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
