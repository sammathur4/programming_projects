import os
from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.http import FileResponse, Http404
from django.urls import include, path, re_path
from django.views.static import serve as static_serve

urlpatterns = [
    path("admin/", admin.site.urls),
    path("mission-api/", include("api.urls")),
    path("api/upsc/", include("syllabus.urls")),
    path("", include("recs.urls")),
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

# Mission 2026 boards
if os.path.isdir(getattr(settings, "VISION_BOARD_DIR", "")):
    urlpatterns += [
        re_path(r"^vision-board/(?P<path>.*)$", static_serve, {"document_root": settings.VISION_BOARD_DIR}, name="vision-board"),
    ]
if os.path.isdir(getattr(settings, "CHECKIN_BOARD_DIR", "")):
    urlpatterns += [
        re_path(r"^checkin/$", static_serve, {"document_root": settings.CHECKIN_BOARD_DIR, "path": "index.html"}, name="checkin"),
        re_path(r"^checkin/(?P<path>.*)$", static_serve, {"document_root": settings.CHECKIN_BOARD_DIR}, name="checkin-asset"),
    ]

# Mission 2026 React SPA served under /mission/
WEB_DIR = getattr(settings, "MISSION_WEB_DIR", "")
INDEX = os.path.join(WEB_DIR, "index.html")
if WEB_DIR and os.path.isfile(INDEX):
    def mission_spa(request, path=""):
        target = os.path.normpath(os.path.join(WEB_DIR, path))
        if not target.startswith(os.path.abspath(WEB_DIR)):
            raise Http404("bad path")
        if path and os.path.isfile(target):
            return static_serve(request, path, document_root=WEB_DIR)
        return FileResponse(open(INDEX, "rb"), content_type="text/html")

    urlpatterns += [
        re_path(r"^mission/(?P<path>.*)$", mission_spa, name="mission-web"),
    ]

# UPSC app SPA served under /upsc/
UPSC_DIR = getattr(settings, "UPSC_WEB_DIR", "")
UPSC_INDEX = os.path.join(UPSC_DIR, "index.html")
if UPSC_DIR and os.path.isfile(UPSC_INDEX):
    def upsc_spa(request, path=""):
        target = os.path.normpath(os.path.join(UPSC_DIR, path))
        if not target.startswith(os.path.abspath(UPSC_DIR)):
            raise Http404("bad path")
        if path and os.path.isfile(target):
            return static_serve(request, path, document_root=UPSC_DIR)
        return FileResponse(open(UPSC_INDEX, "rb"), content_type="text/html")

    urlpatterns += [
        re_path(r"^upsc/(?P<path>.*)$", upsc_spa, name="upsc-web"),
    ]
