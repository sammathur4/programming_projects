import json
import os
from datetime import datetime

from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST, require_http_methods

from . import services
from .models import (ContentLanguage, ContentRegion, Event, LocalFolder, LocalVideo, MutedChannel, PdfDocument, PdfFolder, Playlist, PlaylistVote, StudySubject, StudySubtask, Topic, TopicSuggestion, Video, Vote)


@never_cache
@require_GET
def feed(request):
    try:
        n = max(1, min(int(request.GET.get("n", 30)), 100))
        topic_id = request.GET.get("topic_id")
        topic_id = int(topic_id) if topic_id else None
        min_duration = max(0, int(request.GET.get("min_duration", 0) or 0))
    except ValueError:
        return JsonResponse({"error": "bad params"}, status=400)
    channel = str(request.GET.get("channel", "")).strip()
    return JsonResponse(services.feed(n, topic_id=topic_id, min_duration=min_duration, channel=channel))


@csrf_exempt
@require_POST
def vote(request, video_id):
    video = get_object_or_404(Video, pk=video_id)
    try:
        value = int(json.loads(request.body or b"{}").get("value"))
    except (ValueError, TypeError, json.JSONDecodeError):
        return JsonResponse({"error": "want {\"value\": -1|0|1}"}, status=400)
    if value not in (-1, 0, 1):
        return JsonResponse({"error": "value must be -1, 0 or 1"}, status=400)
    if value:
        Vote.objects.update_or_create(video=video, defaults={"value": value})
    else:
        Vote.objects.filter(video=video).delete()
    return JsonResponse({"ok": True, "voted": value,
                         "up": Vote.objects.filter(value=1).count(),
                         "down": Vote.objects.filter(value=-1).count()})


@csrf_exempt
@require_POST
def click(request, video_id):
    video = get_object_or_404(Video, pk=video_id)
    try:
        pos = int(json.loads(request.body or b"{}").get("pos") or 0)
    except (ValueError, TypeError, json.JSONDecodeError):
        pos = 0
    Event.objects.create(kind=Event.CLICK, video=video, pos=max(pos, 0),
                         variant=services.VARIANT)
    return JsonResponse({"ok": True})


@never_cache
@require_GET
def history(request):
    try:
        limit = max(1, min(int(request.GET.get("limit", 24)), 100))
        offset = max(0, int(request.GET.get("offset", 0)))
    except ValueError:
        return JsonResponse({"error": "limit/offset must be integers"}, status=400)
    return JsonResponse(services.history(limit, offset))


@never_cache
@require_GET
def stats(request):
    return JsonResponse(services.stats())


@never_cache
@require_GET
def youtube_search(request):
    q = str(request.GET.get("q", "")).strip()
    if len(q) < 2:
        return JsonResponse({"error": "q must be at least 2 characters"}, status=400)
    try:
        n = max(1, min(int(request.GET.get("n", 24)), 50))
    except ValueError:
        n = 24
    videos = []
    for v in services.search(q, n):
        vid = v.get("id")
        if not vid:
            continue
        thumbs = v.get("thumbnails") or []
        videos.append({
            "id": vid,
            "url": v.get("url") or f"https://www.youtube.com/watch?v={vid}",
            "title": v.get("title") or "",
            "channel": v.get("channel") or "",
            "duration": int(v.get("duration") or 0),
            "views": int(v.get("view_count") or 0),
            "thumb": (thumbs[-1].get("url") if thumbs else None)
                     or f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
        })
    return JsonResponse({"query": q, "videos": videos})


@never_cache
@require_GET
def topics(request):
    return JsonResponse(services.topic_stats())


def _topic_payload(topic):
    return {"id": topic.id, "text": topic.text, "weight": topic.weight,
            "active": topic.active, "source": topic.source}


@csrf_exempt
@require_POST
def topic_create(request):
    try:
        body = json.loads(request.body or b"{}")
        text = services.short_interest(str(body.get("text", "")))
    except (TypeError, ValueError, json.JSONDecodeError):
        return JsonResponse({"error": 'want {"text": "..."}'}, status=400)
    if not 2 <= len(text) <= 200:
        return JsonResponse({"error": "text must be 2-200 characters"}, status=400)
    if Topic.objects.filter(text__iexact=text).exists():
        return JsonResponse({"error": "topic already exists"}, status=409)
    topic = Topic.objects.create(
        text=text, weight=float(body.get("weight") or 2.0),
        active=bool(body.get("active", True)), source=Topic.MANUAL)
    return JsonResponse(_topic_payload(topic), status=201)


@csrf_exempt
@require_http_methods(["PATCH", "DELETE"])
def topic_detail(request, topic_id):
    topic = get_object_or_404(Topic, pk=topic_id)
    if request.method == "DELETE":
        topic.delete()
        return JsonResponse({"ok": True})
    try:
        body = json.loads(request.body or b"{}")
    except json.JSONDecodeError:
        return JsonResponse({"error": "bad json"}, status=400)
    if "text" in body:
        text = str(body["text"]).strip()
        if not 2 <= len(text) <= 200:
            return JsonResponse({"error": "text must be 2-200 characters"}, status=400)
        topic.text = text
    if "weight" in body:
        try:
            topic.weight = max(0.0, min(float(body["weight"]), 10.0))
        except (TypeError, ValueError):
            return JsonResponse({"error": "weight must be a number"}, status=400)
    if "active" in body:
        topic.active = bool(body["active"])
    topic.updated_at = datetime.now()
    topic.save()
    return JsonResponse(_topic_payload(topic))


@never_cache
@require_GET
def suggestions(request):
    rows = TopicSuggestion.objects.exclude(status=TopicSuggestion.DISMISSED)
    if request.GET.get("status") == TopicSuggestion.NEW:
        rows = rows.filter(status=TopicSuggestion.NEW)
    rows = rows.order_by("-score", "-updated_at")
    try:
        limit = max(1, min(int(request.GET.get("limit", 24)), 100))
        offset = max(0, int(request.GET.get("offset", 0)))
    except ValueError:
        return JsonResponse({"error": "limit/offset must be integers"}, status=400)
    total = rows.count()
    page = rows[offset:offset + limit]
    return JsonResponse({"suggestions": [
        {"id": s.id, "text": s.text, "score": s.score, "evidence": s.evidence,
         "status": s.status} for s in page], "total": total, "next": offset + len(page)})


@csrf_exempt
@require_POST
def suggestions_refresh(request):
    return JsonResponse(services.mine_suggestions())


@csrf_exempt
@require_POST
def suggestion_action(request, suggestion_id, action):
    suggestion = get_object_or_404(TopicSuggestion, pk=suggestion_id)
    if action == "accept":
        topic = services.accept_suggestion(suggestion)
        return JsonResponse({"ok": True, "topic": _topic_payload(topic)})
    if action == "dismiss":
        services.dismiss_suggestion(suggestion)
        return JsonResponse({"ok": True})
    return JsonResponse({"error": "unknown action"}, status=404)


@never_cache
@require_GET
def playlists(request):
    try:
        limit = max(1, min(int(request.GET.get("limit", 24)), 100))
        offset = max(0, int(request.GET.get("offset", 0)))
    except ValueError:
        return JsonResponse({"error": "limit/offset must be integers"}, status=400)
    return JsonResponse(services.playlist_feed(limit, offset))


@csrf_exempt
@require_POST
def playlists_fetch(request):
    try:
        per_topic = max(1, min(int(json.loads(request.body or b"{}").get("per_topic", 6)), 15))
    except Exception:
        per_topic = 6
    created, scanned = services.fetch_playlists(per_topic=per_topic)
    return JsonResponse({"created": created, "scanned": scanned})


@csrf_exempt
@require_POST
def playlist_vote(request, playlist_id):
    playlist = get_object_or_404(Playlist, pk=playlist_id)
    try:
        value = int(json.loads(request.body or b"{}").get("value"))
    except (ValueError, TypeError, json.JSONDecodeError):
        return JsonResponse({"error": 'want {"value": -1|0|1}'}, status=400)
    if value not in (-1, 0, 1):
        return JsonResponse({"error": "value must be -1, 0 or 1"}, status=400)
    if value:
        PlaylistVote.objects.update_or_create(playlist=playlist, defaults={"value": value})
    else:
        PlaylistVote.objects.filter(playlist=playlist).delete()
    return JsonResponse({"ok": True, "voted": value,
                         "up": PlaylistVote.objects.filter(value=1).count(),
                         "down": PlaylistVote.objects.filter(value=-1).count()})


# --- local files -----------------------------------------------------------

def _folder_payload(f):
    return {
        'id': f.id, 'path': f.path, 'label': f.label or f.path.rsplit('/', 1)[-1],
        'enabled': f.enabled, 'recursive': f.recursive,
        'last_scanned': f.last_scanned.isoformat() if f.last_scanned else None,
        'videos': f.videos.filter(missing=False).count(),
    }


@never_cache
@require_GET
def local_folders(request):
    folders = LocalFolder.objects.all()
    return JsonResponse({'folders': [_folder_payload(f) for f in folders]})


@csrf_exempt
@require_POST
def local_folder_create(request):
    try:
        body = json.loads(request.body or b'{}')
        path = str(body.get('path', '')).strip()
    except Exception:
        return JsonResponse({'error': 'bad json'}, status=400)
    if not path:
        return JsonResponse({'error': 'path required'}, status=400)
    p = os.path.abspath(os.path.expanduser(path))
    if not os.path.isdir(p):
        return JsonResponse({'error': 'folder not found'}, status=400)
    label = str(body.get('label', '')).strip() or services.local_folder_label(p)
    obj, created = LocalFolder.objects.get_or_create(
        path=p, defaults={'label': label, 'recursive': bool(body.get('recursive', True))})
    if not created:
        return JsonResponse({'error': 'folder already exists', 'folder': _folder_payload(obj)}, status=409)
    scan = services.scan_local_folder(obj)
    return JsonResponse({'folder': _folder_payload(obj), 'scan': scan}, status=201)


@csrf_exempt
@require_http_methods(['PATCH', 'DELETE'])
def local_folder_detail(request, folder_id):
    folder = get_object_or_404(LocalFolder, pk=folder_id)
    base = folder.path.rstrip('/') + '/'
    children = LocalFolder.objects.filter(path__startswith=base)
    if request.method == 'DELETE':
        children.delete(); folder.delete()
        return JsonResponse({'ok': True})
    try:
        body = json.loads(request.body or b'{}')
    except Exception:
        return JsonResponse({'error': 'bad json'}, status=400)
    if 'enabled' in body:
        folder.enabled = bool(body['enabled'])
        children.update(enabled=folder.enabled)
    if 'recursive' in body: folder.recursive = bool(body['recursive'])
    if 'label' in body: folder.label = str(body['label']).strip()
    folder.save()
    return JsonResponse(_folder_payload(folder))


@csrf_exempt
@require_POST
def local_folder_scan(request, folder_id):
    folder = get_object_or_404(LocalFolder, pk=folder_id)
    return JsonResponse({'folder': _folder_payload(folder), 'scan': services.scan_local_folder(folder)})


@csrf_exempt
@require_POST
def local_scan_all(request):
    return JsonResponse(services.scan_all_local_folders())


@never_cache
@require_GET
def local_videos(request):
    try:
        limit = max(1, min(int(request.GET.get('limit', 24)), 100))
        offset = max(0, int(request.GET.get('offset', 0)))
        folder_id = request.GET.get('folder_id')
        folder_id = int(folder_id) if folder_id else None
    except ValueError:
        return JsonResponse({'error': 'bad params'}, status=400)
    q = str(request.GET.get('q', '')).strip()
    subfolder = str(request.GET.get('subfolder', '')).strip()
    watched = request.GET.get('watched') in ('1', 'true', 'True')
    return JsonResponse(services.local_videos_feed(limit, offset, folder_id, q, watched=watched, subfolder=subfolder))


@csrf_exempt
@require_POST
def local_video_play(request, video_id):
    video = get_object_or_404(LocalVideo, pk=video_id)
    result = services.play_local_video(video)
    status = 200 if result.get('ok') else 400
    return JsonResponse(result, status=status)


@csrf_exempt
@require_POST
def local_video_watch(request, video_id):
    video = get_object_or_404(LocalVideo, pk=video_id)
    try:
        body = json.loads(request.body or b'{}')
    except Exception:
        body = {}
    watched = body.get('watched', True)
    video.watched_at = timezone.now() if watched else None
    video.save(update_fields=['watched_at'])
    return JsonResponse({'ok': True, 'watched': bool(video.watched_at), 'watched_at': video.watched_at.isoformat() if video.watched_at else None})


@csrf_exempt
@require_POST
def local_video_reveal(request, video_id):
    video = get_object_or_404(LocalVideo, pk=video_id)
    result = services.reveal_file(video.path)
    return JsonResponse(result, status=200 if result.get('ok') else 400)


@never_cache
@require_GET
def local_stats_view(request):
    folder_id = request.GET.get('folder_id')
    folder_id = int(folder_id) if folder_id else None
    return JsonResponse(services.local_stats(folder_id))


# --- pdf files -------------------------------------------------------------

def _pdf_folder_payload(f):
    return {'id':f.id,'path':f.path,'label':f.label or f.path.rsplit('/',1)[-1],
            'enabled':f.enabled,'recursive':f.recursive,'position':f.position,
            'last_scanned':f.last_scanned.isoformat() if f.last_scanned else None,
            'documents':f.documents.filter(missing=False).count()}

@never_cache
@require_GET
def pdf_folders(request):
    return JsonResponse({'folders': [_pdf_folder_payload(f) for f in PdfFolder.objects.all()]})

@csrf_exempt
@require_POST
def pdf_folder_create(request):
    try: body=json.loads(request.body or b'{}')
    except Exception: return JsonResponse({'error':'bad json'}, status=400)
    path=str(body.get('path','')).strip()
    if not path: return JsonResponse({'error':'path required'}, status=400)
    p=os.path.abspath(os.path.expanduser(path))
    if not os.path.isdir(p): return JsonResponse({'error':'folder not found'}, status=400)
    label=str(body.get('label','')).strip() or services.local_folder_label(p)
    obj, created = PdfFolder.objects.get_or_create(path=p, defaults={'label':label,'recursive':bool(body.get('recursive',True))})
    if not created: return JsonResponse({'error':'folder already exists','folder':_pdf_folder_payload(obj)}, status=409)
    return JsonResponse({'folder':_pdf_folder_payload(obj),'scan':services.scan_pdf_folder(obj)}, status=201)

@csrf_exempt
@require_http_methods(['PATCH','DELETE'])
def pdf_folder_detail(request, folder_id):
    folder=get_object_or_404(PdfFolder, pk=folder_id)
    base = folder.path.rstrip('/') + '/'
    children = PdfFolder.objects.filter(path__startswith=base)
    if request.method=='DELETE':
        children.delete(); folder.delete()
        return JsonResponse({'ok':True})
    try: body=json.loads(request.body or b'{}')
    except Exception: return JsonResponse({'error':'bad json'}, status=400)
    if 'enabled' in body:
        folder.enabled=bool(body['enabled'])
        children.update(enabled=folder.enabled)
    if 'recursive' in body: folder.recursive=bool(body['recursive'])
    if 'label' in body: folder.label=str(body['label']).strip()
    if 'position' in body:
        try: folder.position=int(body['position'])
        except Exception: return JsonResponse({'error':'bad position'}, status=400)
    folder.save(); return JsonResponse(_pdf_folder_payload(folder))

@csrf_exempt
@require_POST
def pdf_folder_scan(request, folder_id):
    folder=get_object_or_404(PdfFolder, pk=folder_id)
    return JsonResponse({'folder':_pdf_folder_payload(folder),'scan':services.scan_pdf_folder(folder)})


@csrf_exempt
@require_POST
def pdf_scan_all(request):
    return JsonResponse(services.scan_all_pdf_folders())


@csrf_exempt
@require_POST
def pdf_folders_reorder(request):
    try: body = json.loads(request.body or b'{}')
    except Exception: return JsonResponse({'error':'bad json'}, status=400)
    ids = body.get('ids')
    if not isinstance(ids, list): return JsonResponse({'error':'ids required'}, status=400)
    for i, fid in enumerate(ids):
        try: PdfFolder.objects.filter(pk=int(fid)).update(position=i)
        except Exception: pass
    return JsonResponse({'ok': True})

@never_cache
@require_GET
def pdf_documents(request):
    try:
        limit=max(1,min(int(request.GET.get('limit',24)),100))
        offset=max(0,int(request.GET.get('offset',0)))
        folder_id=request.GET.get('folder_id'); folder_id=int(folder_id) if folder_id else None
    except ValueError: return JsonResponse({'error':'bad params'}, status=400)
    q=str(request.GET.get('q','')).strip()
    subfolder=str(request.GET.get('subfolder','')).strip()
    watched=request.GET.get('watched') in ('1','true','True')
    return JsonResponse(services.pdf_feed(limit,offset,folder_id,q,watched=watched, subfolder=subfolder))

@csrf_exempt
@require_POST
def pdf_document_open(request, doc_id):
    doc=get_object_or_404(PdfDocument, pk=doc_id)
    result=services.open_pdf(doc)
    return JsonResponse(result, status=200 if result.get('ok') else 400)

@csrf_exempt
@require_POST
def pdf_document_watch(request, doc_id):
    doc=get_object_or_404(PdfDocument, pk=doc_id)
    try: body=json.loads(request.body or b'{}')
    except Exception: body={}
    watched=body.get('watched', True)
    doc.watched_at=timezone.now() if watched else None
    doc.save(update_fields=['watched_at'])
    return JsonResponse({'ok':True,'watched':bool(doc.watched_at),'watched_at':doc.watched_at.isoformat() if doc.watched_at else None})


@csrf_exempt
@require_POST
def pdf_document_reveal(request, doc_id):
    doc=get_object_or_404(PdfDocument, pk=doc_id)
    result=services.reveal_file(doc.path)
    return JsonResponse(result, status=200 if result.get('ok') else 400)

@never_cache
@require_GET
def pdf_stats_view(request):
    folder_id=request.GET.get('folder_id'); folder_id=int(folder_id) if folder_id else None
    return JsonResponse(services.pdf_stats(folder_id))


@never_cache
@require_GET
def local_subfolders_view(request):
    folder_id=request.GET.get('folder_id'); folder_id=int(folder_id) if folder_id else None
    watched=request.GET.get('watched') in ('1','true','True')
    return JsonResponse({'subfolders': services.local_subfolders(folder_id, watched)})

@never_cache
@require_GET
def pdf_subfolders_view(request):
    folder_id=request.GET.get('folder_id'); folder_id=int(folder_id) if folder_id else None
    watched=request.GET.get('watched') in ('1','true','True')
    return JsonResponse({'subfolders': services.pdf_subfolders(folder_id, watched)})


# --- study subjects --------------------------------------------------------

def _subject_tags(raw):
    if isinstance(raw, list):
        items = raw
    elif isinstance(raw, str):
        items = raw.replace(',', ' ').split()
    else:
        items = []
    out, seen = [], set()
    for t in items:
        tag = str(t).strip().lower()
        if tag and tag not in seen:
            seen.add(tag)
            out.append(tag[:32])
    return out[:12]


def _subject_date(raw):
    raw = str(raw or '').strip()
    if not raw:
        return None
    try:
        from datetime import date
        return date.fromisoformat(raw[:10])
    except Exception:
        return None


def _subject_checklist_get(s):
    return [{'id': str(t.id), 'text': t.text, 'done': t.done,
             'date': t.date.isoformat() if t.date else ''} for t in s.subtasks.all()]


def _sync_subtasks(s, raw):
    existing = {str(t.id): t for t in s.subtasks.all()}
    if not isinstance(raw, list):
        s.subtasks.all().delete()
        return
    keep = set()
    for i, item in enumerate(raw[:5000]):
        if isinstance(item, dict):
            text = str(item.get('text') or '').strip()[:255]
            done, when = bool(item.get('done')), _subject_date(item.get('date'))
            ident = str(item.get('id') or '')
        else:
            text, done, when, ident = str(item or '').strip()[:255], False, None, ''
        if not text:
            continue
        t = existing.get(ident) if ident.isdigit() else None
        if t:
            t.text, t.done, t.date, t.position = text, done, when, i
            t.save(update_fields=['text', 'done', 'date', 'position'])
        else:
            t = StudySubtask.objects.create(subject=s, text=text, done=done, date=when, position=i)
        keep.add(t.id)
    s.subtasks.exclude(id__in=keep).delete()


def _subject_payload(s):
    return {
        'id': s.id, 'status': s.status, 'position': s.position,
        'months': s.months, 'exam': s.exam, 'paper': s.paper, 'priority': s.priority,
        'subject': s.subject, 'playlist_name': s.playlist_name, 'playlist_url': s.playlist_url,
        'time_info': s.time_info, 'notes': s.notes, 'tags': s.tags or [],
        'start_date': s.start_date.isoformat() if s.start_date else '',
        'end_date': s.end_date.isoformat() if s.end_date else '',
        'checklist': _subject_checklist_get(s),
        'extra': s.extra or {},
        'created_at': s.created_at.isoformat() if s.created_at else None,
        'updated_at': s.updated_at.isoformat() if s.updated_at else None,
    }


@never_cache
@require_GET
def subjects(request):
    status = request.GET.get('status', '').strip()
    q = request.GET.get('q', '').strip()
    sort = request.GET.get('sort', 'position').strip()
    tag = request.GET.get('tag', '').strip().lower()
    exam = request.GET.get('exam', '').strip()
    priority = request.GET.get('priority', '').strip()
    qs = StudySubject.objects.prefetch_related('subtasks')
    if status in ('current', 'pending', 'completed'):
        qs = qs.filter(status=status)
    if exam:
        qs = qs.filter(exam__iexact=exam)
    if priority:
        qs = qs.filter(priority__iexact=priority)
    if tag:
        qs = qs.filter(tags__contains=[tag])
    if q:
        from django.db.models import Q as DQ
        qs = qs.filter(DQ(subject__icontains=q) | DQ(playlist_name__icontains=q) | DQ(exam__icontains=q) | DQ(paper__icontains=q) | DQ(notes__icontains=q) | DQ(priority__icontains=q) | DQ(months__icontains=q) | DQ(tags__icontains=q))
    if sort == 'subject': qs = qs.order_by('subject', 'playlist_name', 'id')
    elif sort == 'priority': qs = qs.order_by('priority', 'position', 'id')
    elif sort == 'exam': qs = qs.order_by('exam', 'paper', 'id')
    elif sort == 'recent': qs = qs.order_by('-updated_at', '-id')
    else: qs = qs.order_by('position', 'id')
    return JsonResponse({'subjects': [_subject_payload(s) for s in qs]})


@csrf_exempt
@require_POST
def subject_create(request):
    try: body = json.loads(request.body or b'{}')
    except Exception: return JsonResponse({'error': 'bad json'}, status=400)
    status = str(body.get('status', 'pending')).strip()
    if status not in ('current', 'pending', 'completed'): status = 'pending'
    extra = body.get('extra') if isinstance(body.get('extra'), dict) else {}
    s = StudySubject.objects.create(
        extra=dict(extra),
        status=status,
        position=int(body.get('position', 0) or 0),
        months=str(body.get('months', '')).strip()[:255],
        exam=str(body.get('exam', '')).strip()[:255],
        paper=str(body.get('paper', '')).strip()[:255],
        priority=str(body.get('priority', '')).strip()[:32],
        subject=str(body.get('subject', '')).strip()[:512],
        playlist_name=str(body.get('playlist_name', '')).strip()[:512],
        playlist_url=str(body.get('playlist_url', '')).strip(),
        time_info=str(body.get('time_info', '')).strip()[:255],
        notes=str(body.get('notes', '')).strip(),
        tags=_subject_tags(body.get('tags', [])),
        start_date=_subject_date(body.get('start_date')),
        end_date=_subject_date(body.get('end_date')),
    )
    _sync_subtasks(s, body.get('checklist', []))
    return JsonResponse(_subject_payload(s), status=201)


@csrf_exempt
@require_http_methods(['PATCH', 'DELETE'])
def subject_detail(request, subject_id):
    s = get_object_or_404(StudySubject, pk=subject_id)
    if request.method == 'DELETE':
        s.delete()
        return JsonResponse({'ok': True})
    try: body = json.loads(request.body or b'{}')
    except Exception: return JsonResponse({'error': 'bad json'}, status=400)
    for field, limit in [('months',255),('exam',255),('paper',255),('priority',32),('subject',512),('playlist_name',512),('time_info',255)]:
        if field in body: setattr(s, field, str(body[field] or '').strip()[:limit])
    for field in ['playlist_url','notes']:
        if field in body: setattr(s, field, str(body[field] or '').strip())
    if 'tags' in body:
        s.tags = _subject_tags(body['tags'])
    if 'start_date' in body:
        s.start_date = _subject_date(body['start_date'])
    if 'end_date' in body:
        s.end_date = _subject_date(body['end_date'])
    if 'checklist' in body:
        _sync_subtasks(s, body['checklist'])
    if 'status' in body and str(body['status']) in ('current','pending','completed'):
        s.status = str(body['status'])
    if 'position' in body:
        try: s.position = int(body['position'])
        except Exception: pass
    s.updated_at = timezone.now()
    s.save()
    return JsonResponse(_subject_payload(s))


@csrf_exempt
@require_http_methods(['PATCH'])
def local_video_detail(request, video_id):
    v = get_object_or_404(LocalVideo, pk=video_id)
    try: body = json.loads(request.body or b'{}')
    except Exception: return JsonResponse({'error': 'bad json'}, status=400)
    if 'note' in body: v.note = str(body['note'] or '')
    if 'tags' in body: v.tags = str(body['tags'] or '')[:512]
    if 'pinned' in body: v.pinned = bool(body['pinned'])
    v.save()
    return JsonResponse(services.serialize_local_video(v))


@csrf_exempt
@require_http_methods(['PATCH'])
def pdf_document_detail(request, doc_id):
    d = get_object_or_404(PdfDocument, pk=doc_id)
    try: body = json.loads(request.body or b'{}')
    except Exception: return JsonResponse({'error': 'bad json'}, status=400)
    if 'note' in body: d.note = str(body['note'] or '')
    if 'tags' in body: d.tags = str(body['tags'] or '')[:512]
    if 'pinned' in body: d.pinned = bool(body['pinned'])
    d.save()
    return JsonResponse(services.serialize_pdf(d))


@csrf_exempt
@require_POST
def subjects_bulk(request):
    try: body = json.loads(request.body or b'{}')
    except Exception: return JsonResponse({'error': 'bad json'}, status=400)
    ids = body.get('ids') or []
    status = str(body.get('status', '')).strip()
    if status not in ('current', 'pending', 'completed'): return JsonResponse({'error': 'bad status'}, status=400)
    qs = StudySubject.objects.filter(id__in=ids)
    n = qs.update(status=status, updated_at=timezone.now())
    return JsonResponse({'ok': True, 'updated': n})


@csrf_exempt
@require_POST
def subjects_dedupe(request):
    from django.db.models import Count
    status = str((json.loads(request.body or b'{}') or {}).get('status', '')).strip()
    qs = StudySubject.objects.all()
    if status in ('current', 'pending', 'completed'): qs = qs.filter(status=status)
    seen = {}
    removed = 0
    for s in qs.order_by('id'):
        key = (s.status, (s.subject or '').strip().lower(), (s.playlist_name or '').strip().lower())
        if not key[1] and not key[2]: continue
        if key in seen:
            s.delete(); removed += 1
        else:
            seen[key] = s.id
    return JsonResponse({'ok': True, 'removed': removed})


@never_cache
@require_GET
def health_status(request):
    import shutil, subprocess
    db = {
        'videos': Video.objects.count(), 'topics': Topic.objects.count(),
        'playlists': Playlist.objects.count(), 'local_videos': LocalVideo.objects.filter(missing=False).count(),
        'pdfs': PdfDocument.objects.filter(missing=False).count(), 'subjects': StudySubject.objects.count(),
    }
    scans = {
        'local_last': LocalFolder.objects.order_by('-last_scanned').values_list('last_scanned', flat=True).first(),
        'pdf_last': PdfFolder.objects.order_by('-last_scanned').values_list('last_scanned', flat=True).first(),
    }
    for k,v in scans.items(): scans[k] = v.isoformat() if v else None
    gc_log = '/tmp/ytrec_grow.log'
    log_tail = ''
    try:
        if os.path.exists(gc_log):
            with open(gc_log, 'rb') as f:
                f.seek(0, os.SEEK_END); size = f.tell(); f.seek(max(0, size-2000))
                log_tail = f.read().decode('utf-8', errors='ignore')[-1200:]
    except Exception: pass
    return JsonResponse({'db': db, 'scans': scans, 'grow_log_tail': log_tail})


@never_cache
@require_GET
def search_all(request):
    q = str(request.GET.get('q', '')).strip()
    if len(q) < 2: return JsonResponse({'results': []})
    lim = 6
    results = []
    for v in Video.objects.filter(title__icontains=q).order_by('-score')[:lim]:
        results.append({'type':'video','id':v.id,'title':v.title,'sub':v.channel,'url':f'https://www.youtube.com/watch?v={v.id}'})
    for p in Playlist.objects.filter(title__icontains=q).order_by('-score')[:lim]:
        results.append({'type':'playlist','id':p.id,'title':p.title,'sub':p.channel,'url':p.url or f'https://www.youtube.com/playlist?list={p.id}'})
    for v in LocalVideo.objects.filter(missing=False, name__icontains=q)[:lim]:
        results.append({'type':'local','id':v.id,'title':v.name,'sub':v.subfolder or 'Local video','path':v.path})
    for d in PdfDocument.objects.filter(missing=False, name__icontains=q)[:lim]:
        results.append({'type':'document','id':d.id,'title':d.name,'sub':d.subfolder or 'Document','path':d.path})
    for s in StudySubject.objects.filter(subject__icontains=q)[:lim]:
        results.append({'type':'subject','id':s.id,'title':s.subject or s.playlist_name,'sub':s.status,'status':s.status})
    return JsonResponse({'results': results})


@never_cache
@require_GET
def muted_channels(request):
    return JsonResponse({'channels': list(MutedChannel.objects.values_list('name', flat=True))})


@csrf_exempt
@require_POST
def muted_channel_add(request):
    try: body = json.loads(request.body or b'{}')
    except Exception: return JsonResponse({'error':'bad json'}, status=400)
    name = str(body.get('name','')).strip()[:255]
    if not name: return JsonResponse({'error':'name required'}, status=400)
    MutedChannel.objects.get_or_create(name=name)
    return JsonResponse({'ok':True})


@csrf_exempt
@require_POST
def muted_channel_remove(request):
    try: body = json.loads(request.body or b'{}')
    except Exception: return JsonResponse({'error':'bad json'}, status=400)
    name = str(body.get('name','')).strip()
    MutedChannel.objects.filter(name=name).delete()
    return JsonResponse({'ok':True})


# --- content language / region --------------------------------------------

def _lang_payload(x):
    return {'id': x.id, 'code': x.code, 'name': x.name, 'active': x.active}

def _region_payload(x):
    return {'id': x.id, 'code': x.code, 'name': x.name, 'active': x.active}

@never_cache
@require_GET
def content_languages(request):
    return JsonResponse({'languages': [_lang_payload(x) for x in ContentLanguage.objects.all()]})

@csrf_exempt
@require_POST
def content_language_create(request):
    try: body = json.loads(request.body or b'{}')
    except Exception: return JsonResponse({'error':'bad json'}, status=400)
    code = str(body.get('code','')).strip().lower()[:16]
    name = str(body.get('name','')).strip()[:64]
    if not code or not name: return JsonResponse({'error':'code and name required'}, status=400)
    obj, _ = ContentLanguage.objects.get_or_create(code=code, defaults={'name':name, 'active':bool(body.get('active',True))})
    obj.name = name; obj.active = bool(body.get('active', obj.active)); obj.save()
    return JsonResponse(_lang_payload(obj), status=201)

@csrf_exempt
@require_http_methods(['PATCH','DELETE'])
def content_language_detail(request, lang_id):
    obj = get_object_or_404(ContentLanguage, pk=lang_id)
    if request.method == 'DELETE': obj.delete(); return JsonResponse({'ok':True})
    try: body = json.loads(request.body or b'{}')
    except Exception: return JsonResponse({'error':'bad json'}, status=400)
    if 'name' in body: obj.name = str(body['name']).strip()[:64]
    if 'code' in body: obj.code = str(body['code']).strip().lower()[:16]
    if 'active' in body: obj.active = bool(body['active'])
    obj.save()
    return JsonResponse(_lang_payload(obj))

@never_cache
@require_GET
def content_regions(request):
    return JsonResponse({'regions': [_region_payload(x) for x in ContentRegion.objects.all()]})

@csrf_exempt
@require_POST
def content_region_create(request):
    try: body = json.loads(request.body or b'{}')
    except Exception: return JsonResponse({'error':'bad json'}, status=400)
    code = str(body.get('code','')).strip().upper()[:16]
    name = str(body.get('name','')).strip()[:64]
    if not code or not name: return JsonResponse({'error':'code and name required'}, status=400)
    obj, _ = ContentRegion.objects.get_or_create(code=code, defaults={'name':name, 'active':bool(body.get('active',True))})
    obj.name = name; obj.active = bool(body.get('active', obj.active)); obj.save()
    return JsonResponse(_region_payload(obj), status=201)

@csrf_exempt
@require_http_methods(['PATCH','DELETE'])
def content_region_detail(request, region_id):
    obj = get_object_or_404(ContentRegion, pk=region_id)
    if request.method == 'DELETE': obj.delete(); return JsonResponse({'ok':True})
    try: body = json.loads(request.body or b'{}')
    except Exception: return JsonResponse({'error':'bad json'}, status=400)
    if 'name' in body: obj.name = str(body['name']).strip()[:64]
    if 'code' in body: obj.code = str(body['code']).strip().upper()[:16]
    if 'active' in body: obj.active = bool(body['active'])
    obj.save()
    return JsonResponse(_region_payload(obj))
