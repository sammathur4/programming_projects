from django.contrib import admin

from .models import ContentLanguage, ContentRegion, Event, LocalFolder, LocalVideo, PdfDocument, PdfFolder, Playlist, PlaylistVote, StudySubject, Topic, TopicSuggestion, Video, Vote


@admin.register(Topic)
class TopicAdmin(admin.ModelAdmin):
    list_display = ("text", "weight")
    list_editable = ("weight",)
    search_fields = ("text",)


@admin.register(Video)
class VideoAdmin(admin.ModelAdmin):
    list_display = ("title", "channel", "topic", "score", "views", "enriched_at")
    list_filter = ("topic",)
    search_fields = ("title", "channel", "id")


@admin.register(Vote)
class VoteAdmin(admin.ModelAdmin):
    list_display = ("video", "value", "updated_at")
    list_filter = ("value",)


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ("t", "kind", "video", "pos", "score", "variant")
    list_filter = ("kind", "variant")
    date_hierarchy = "t"


@admin.register(Playlist)
class PlaylistAdmin(admin.ModelAdmin):
    list_display = ("title", "channel", "topic", "video_count", "score", "last_seen")
    list_filter = ("topic",)
    search_fields = ("title", "channel", "id")


@admin.register(TopicSuggestion)
class TopicSuggestionAdmin(admin.ModelAdmin):
    list_display = ("text", "score", "status", "evidence", "updated_at")
    list_filter = ("status",)


@admin.register(PlaylistVote)
class PlaylistVoteAdmin(admin.ModelAdmin):
    list_display = ("playlist", "value", "updated_at")
    list_filter = ("value",)


@admin.register(LocalFolder)
class LocalFolderAdmin(admin.ModelAdmin):
    list_display = ("path", "enabled", "recursive", "last_scanned")
    list_filter = ("enabled", "recursive")


@admin.register(LocalVideo)
class LocalVideoAdmin(admin.ModelAdmin):
    list_display = ("name", "folder", "size", "duration", "missing", "mtime")
    list_filter = ("folder", "missing")
    search_fields = ("name", "path")


@admin.register(PdfFolder)
class PdfFolderAdmin(admin.ModelAdmin):
    list_display = ("path", "enabled", "recursive", "last_scanned")
    list_filter = ("enabled", "recursive")


@admin.register(PdfDocument)
class PdfDocumentAdmin(admin.ModelAdmin):
    list_display = ("name", "folder", "size", "pages", "missing", "watched_at")
    list_filter = ("folder", "missing")
    search_fields = ("name", "path")


@admin.register(StudySubject)
class StudySubjectAdmin(admin.ModelAdmin):
    list_display = ("subject", "status", "priority", "exam", "months", "position")
    list_filter = ("status", "priority", "exam")
    search_fields = ("subject", "playlist_name", "notes")
