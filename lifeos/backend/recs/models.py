from django.db import models
from django.utils import timezone


class Topic(models.Model):
    """One interest: what to search for, how much you care, and whether it's on."""

    MANUAL, SEED, AI = "manual", "seed", "ai"

    text = models.CharField(max_length=200, unique=True)
    weight = models.FloatField(default=1.0)
    active = models.BooleanField(default=True)                   # off = stop searching/serving
    source = models.CharField(max_length=10, default=MANUAL)
    last_fetched = models.DateTimeField(null=True, blank=True)   # for rotating searches
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-weight", "text"]

    def __str__(self):
        return f"{self.text} ({self.weight:g})"


class Video(models.Model):
    id = models.CharField(max_length=16, primary_key=True)   # YouTube video id
    url = models.CharField(max_length=512, blank=True)
    title = models.TextField(blank=True)
    channel = models.CharField(max_length=255, blank=True)
    duration = models.IntegerField(default=0)
    views = models.BigIntegerField(default=0)
    topic = models.ForeignKey(Topic, null=True, blank=True, on_delete=models.SET_NULL,
                              related_name="videos")
    score = models.FloatField(default=0, db_index=True)
    # filled in by `manage.py enrich`
    description = models.TextField(blank=True)
    tags = models.JSONField(default=list, blank=True)
    categories = models.JSONField(default=list, blank=True)
    likes = models.BigIntegerField(default=0)
    followers = models.BigIntegerField(default=0)
    uploaded = models.CharField(max_length=8, blank=True)
    first_seen = models.DateTimeField(default=timezone.now)
    last_seen = models.DateTimeField(default=timezone.now)
    enriched_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return self.title[:60] or self.id


class Vote(models.Model):
    video = models.OneToOneField(Video, on_delete=models.CASCADE, primary_key=True,
                                 related_name="vote")
    value = models.SmallIntegerField()          # 1 = more like this, -1 = never again
    updated_at = models.DateTimeField(auto_now=True)


class Event(models.Model):
    IMPRESSION, CLICK = "impression", "click"
    KINDS = [(IMPRESSION, "Impression"), (CLICK, "Click")]

    t = models.DateTimeField(default=timezone.now, db_index=True)
    kind = models.CharField(max_length=12, choices=KINDS, db_index=True)
    video = models.ForeignKey(Video, on_delete=models.CASCADE, related_name="events")
    pos = models.PositiveIntegerField(default=0)
    score = models.FloatField(null=True, blank=True)
    variant = models.CharField(max_length=20, blank=True)   # ranking version, for CTR comparisons

    class Meta:
        indexes = [models.Index(fields=["kind", "video"])]


class TopicSuggestion(models.Model):
    """A topic the miner thinks you'd like, with the evidence that produced it."""

    NEW, ACCEPTED, DISMISSED = "new", "accepted", "dismissed"

    text = models.CharField(max_length=200, unique=True)
    score = models.FloatField(default=0)
    evidence = models.CharField(max_length=255, blank=True)
    status = models.CharField(max_length=10, default=NEW)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-score"]


class Playlist(models.Model):
    id = models.CharField(max_length=64, primary_key=True)   # YouTube playlist id (PL...)
    url = models.CharField(max_length=512, blank=True)
    title = models.TextField(blank=True)
    channel = models.CharField(max_length=255, blank=True)
    video_count = models.IntegerField(default=0)
    thumb = models.CharField(max_length=512, blank=True)
    topic = models.ForeignKey(Topic, null=True, blank=True, on_delete=models.SET_NULL,
                              related_name="playlists")
    score = models.FloatField(default=0, db_index=True)
    first_seen = models.DateTimeField(default=timezone.now)
    last_seen = models.DateTimeField(default=timezone.now)

    def __str__(self):
        return self.title[:60] or self.id


class PlaylistVote(models.Model):
    playlist = models.OneToOneField(Playlist, on_delete=models.CASCADE, primary_key=True,
                                    related_name="vote")
    value = models.SmallIntegerField()          # 1 = more like this, -1 = never again
    updated_at = models.DateTimeField(auto_now=True)


class LocalFolder(models.Model):
    path = models.CharField(max_length=768, unique=True)
    label = models.CharField(max_length=255, blank=True)
    enabled = models.BooleanField(default=True)
    recursive = models.BooleanField(default=True)
    last_scanned = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["path"]

    def __str__(self):
        return self.label or self.path


class LocalVideo(models.Model):
    id = models.CharField(max_length=64, primary_key=True)  # sha1 of path
    folder = models.ForeignKey(LocalFolder, on_delete=models.CASCADE, related_name="videos")
    path = models.TextField()
    name = models.CharField(max_length=512)
    subfolder = models.CharField(max_length=512, blank=True, db_index=True)
    size = models.BigIntegerField(default=0)
    mtime = models.DateTimeField(null=True, blank=True)
    duration = models.IntegerField(default=0)
    width = models.IntegerField(default=0)
    height = models.IntegerField(default=0)
    thumb = models.CharField(max_length=512, blank=True)  # relative to media/cache
    missing = models.BooleanField(default=False)
    last_seen = models.DateTimeField(default=timezone.now)
    watched_at = models.DateTimeField(null=True, blank=True)
    note = models.TextField(blank=True, default="")
    tags = models.CharField(max_length=512, blank=True, default="")
    pinned = models.BooleanField(default=False)

    class Meta:
        ordering = ["-mtime"]

    def __str__(self):
        return self.name


class PdfFolder(models.Model):
    path = models.CharField(max_length=768, unique=True)
    label = models.CharField(max_length=255, blank=True)
    enabled = models.BooleanField(default=True)
    recursive = models.BooleanField(default=True)
    position = models.IntegerField(default=0, db_index=True)
    last_scanned = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["position", "path"]

    def __str__(self):
        return self.label or self.path


class PdfDocument(models.Model):
    id = models.CharField(max_length=64, primary_key=True)
    folder = models.ForeignKey(PdfFolder, on_delete=models.CASCADE, related_name="documents")
    path = models.TextField()
    name = models.CharField(max_length=512)
    subfolder = models.CharField(max_length=512, blank=True, db_index=True)
    size = models.BigIntegerField(default=0)
    mtime = models.DateTimeField(null=True, blank=True)
    pages = models.IntegerField(default=0)
    thumb = models.CharField(max_length=512, blank=True)
    missing = models.BooleanField(default=False)
    last_seen = models.DateTimeField(default=timezone.now)
    watched_at = models.DateTimeField(null=True, blank=True)  # "read"
    note = models.TextField(blank=True, default="")
    tags = models.CharField(max_length=512, blank=True, default="")
    pinned = models.BooleanField(default=False)

    class Meta:
        ordering = ["name", "path"]

    def __str__(self):
        return self.name


class StudySubject(models.Model):
    CURRENT, PENDING, COMPLETED, SKIPPED = "current", "pending", "completed", "skipped"
    STATUS_CHOICES = [(CURRENT, "Current"), (PENDING, "Pending"), (COMPLETED, "Completed"), (SKIPPED, "Skipped")]

    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default=PENDING, db_index=True)
    position = models.IntegerField(default=0)
    months = models.CharField(max_length=255, blank=True)
    exam = models.CharField(max_length=255, blank=True)
    paper = models.CharField(max_length=255, blank=True)
    priority = models.CharField(max_length=32, blank=True)
    subject = models.CharField(max_length=512, blank=True)
    playlist_name = models.CharField(max_length=512, blank=True)
    playlist_url = models.TextField(blank=True)
    time_info = models.CharField(max_length=255, blank=True)
    notes = models.TextField(blank=True)
    tags = models.JSONField(default=list, blank=True)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    extra = models.JSONField(default=dict, blank=True)
    # First-class identity fields (previously crammed into `extra`)
    icon = models.CharField(max_length=8, blank=True, default="")
    cover_url = models.URLField(max_length=500, blank=True, default="")
    syllabus_prelims = models.TextField(blank=True, default="")
    syllabus_mains = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self):
        return f"{self.subject or self.playlist_name} ({self.status})"


class StudySubtask(models.Model):
    """One scheduled step of a study subject (revise notes, lecture 1, PYQs...)."""

    PENDING, DONE, SKIPPED, NOT_DONE = "pending", "done", "skipped", "not_done"
    STATUS_CHOICES = [(PENDING, "Pending"), (DONE, "Done"), (SKIPPED, "Skipped"), (NOT_DONE, "Not done")]

    subject = models.ForeignKey(StudySubject, on_delete=models.CASCADE, related_name="subtasks")
    text = models.CharField(max_length=255)
    done = models.BooleanField(default=False)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=PENDING, db_index=True)
    date = models.DateField(null=True, blank=True, db_index=True)
    source = models.CharField(max_length=16, default="manual", db_index=True)
    position = models.IntegerField(default=0)
    # Recurrence support
    RECUR_NONE = "none"
    RECUR_DAILY = "daily"
    RECUR_WEEKLY = "weekly"
    RECUR_X_PER_WEEK = "x_per_week"
    RECUR_X_OF_N = "x_of_n"
    RECUR_CHOICES = [
        (RECUR_NONE, "Once"), (RECUR_DAILY, "Daily"), (RECUR_WEEKLY, "Weekly"),
        (RECUR_X_PER_WEEK, "X per week"), (RECUR_X_OF_N, "X out of N days"),
    ]
    recurrence = models.CharField(max_length=16, choices=RECUR_CHOICES, default=RECUR_NONE, db_index=True)
    recur_days = models.JSONField(default=list, blank=True)  # weekday ints 0=Mon..6=Sun
    recur_count = models.PositiveIntegerField(null=True, blank=True)  # for x_per_week / x_of_n
    recur_total = models.PositiveIntegerField(null=True, blank=True)  # N for x_of_n
    recur_until = models.DateField(null=True, blank=True)
    is_template = models.BooleanField(default=False, db_index=True)
    template = models.ForeignKey("self", null=True, blank=True, on_delete=models.CASCADE, related_name="instances")
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self):
        return self.text


class SubjectTopic(models.Model):
    """A node in a subject's syllabus tree: paper / unit / topic / subtopic."""

    TYPE_PAPER = "paper"
    TYPE_UNIT = "unit"
    TYPE_TOPIC = "topic"
    TYPE_SUBTOPIC = "subtopic"
    TYPE_CHOICES = [(TYPE_PAPER, "Paper"), (TYPE_UNIT, "Unit"), (TYPE_TOPIC, "Topic"), (TYPE_SUBTOPIC, "Subtopic")]

    STATUS_PENDING = "pending"
    STATUS_IN_PROGRESS = "in_progress"
    STATUS_COMPLETED = "completed"
    STATUS_SKIPPED = "skipped"
    STATUS_REVISION = "revision_due"
    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending"), (STATUS_IN_PROGRESS, "In progress"),
        (STATUS_COMPLETED, "Completed"), (STATUS_SKIPPED, "Skipped"),
        (STATUS_REVISION, "Revision due"),
    ]

    subject = models.ForeignKey(StudySubject, on_delete=models.CASCADE, related_name="topics")
    parent = models.ForeignKey("self", null=True, blank=True, on_delete=models.CASCADE, related_name="children")
    title = models.CharField(max_length=255)
    node_type = models.CharField(max_length=16, choices=TYPE_CHOICES, default=TYPE_TOPIC)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default=STATUS_PENDING, db_index=True)
    priority = models.CharField(max_length=8, blank=True, default="")
    planned_date = models.DateField(null=True, blank=True)
    est_minutes = models.PositiveIntegerField(null=True, blank=True)
    notes = models.TextField(blank=True, default="")
    position = models.IntegerField(default=0)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self):
        return f"{self.title} ({self.status})"


class MutedChannel(models.Model):
    name = models.CharField(max_length=255, unique=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class ContentLanguage(models.Model):
    code = models.CharField(max_length=16, unique=True)  # e.g. en, hi, fr
    name = models.CharField(max_length=64)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.code})"


class ContentRegion(models.Model):
    code = models.CharField(max_length=16, unique=True)  # e.g. IN, US, FR
    name = models.CharField(max_length=64)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.code})"


class Download(models.Model):
    QUEUED, RUNNING, PAUSED, COMPLETED, FAILED, CANCELLED = (
        "queued", "running", "paused", "completed", "failed", "cancelled")
    STATUS_CHOICES = [
        (QUEUED, "Queued"), (RUNNING, "Running"), (PAUSED, "Paused"),
        (COMPLETED, "Completed"), (FAILED, "Failed"), (CANCELLED, "Cancelled"),
    ]

    url = models.TextField()
    yt_id = models.CharField(max_length=64, blank=True, db_index=True)
    title = models.CharField(max_length=512, blank=True)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default=QUEUED, db_index=True)
    progress = models.FloatField(default=0)
    speed = models.CharField(max_length=64, blank=True)
    eta = models.CharField(max_length=64, blank=True)
    filename = models.CharField(max_length=1024, blank=True)
    error = models.TextField(blank=True)
    pid = models.IntegerField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.title or self.url[:60]
