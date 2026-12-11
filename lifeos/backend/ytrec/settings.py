"""Django settings for ytrec. DB credentials come from ../db.ini (same file the old script used)."""
import configparser
import os
import sys
from pathlib import Path

import pymysql
pymysql.install_as_MySQLdb()

BASE_DIR = Path(__file__).resolve().parent.parent
ROOT = BASE_DIR.parent

# Mission 2026 app lives inside yt_rec/backend/mission2026/server
MISSION_ROOT = BASE_DIR / "mission2026"
MISSION_SERVER = MISSION_ROOT / "server"
if str(MISSION_SERVER) not in sys.path:
    sys.path.insert(0, str(MISSION_SERVER))


def db_from_ini():
    cp = configparser.ConfigParser()
    if not cp.read(ROOT / "db.ini"):
        raise RuntimeError(f"missing {ROOT / 'db.ini'} with [mysql] host/user/password/database")
    c = cp["mysql"]
    return {
        "ENGINE": "django.db.backends.mysql",
        "NAME": c.get("database", "ytrec"),
        "USER": c["user"],
        "PASSWORD": c["password"],
        "HOST": c.get("host", "127.0.0.1"),
        "PORT": c.get("port", "3306"),
        "OPTIONS": {"charset": "utf8mb4"},
    }


SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "dev-only-ytrec-key-change-me")
DEBUG = os.environ.get("DJANGO_DEBUG", "1") == "1"
ALLOWED_HOSTS = ["127.0.0.1", "localhost", "*"]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "corsheaders",
    "recs",
    "api",
    "syllabus",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "syllabus.middleware.ApiLoggingMiddleware",
]

ROOT_URLCONF = "ytrec.urls"

TEMPLATES = [{
    "BACKEND": "django.template.backends.django.DjangoTemplates",
    "DIRS": [],
    "APP_DIRS": True,
    "OPTIONS": {"context_processors": [
        "django.template.context_processors.request",
        "django.contrib.auth.context_processors.auth",
        "django.contrib.messages.context_processors.messages",
    ]},
}]

WSGI_APPLICATION = "ytrec.wsgi.application"
DATABASES = {"default": db_from_ini()}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
TIME_ZONE = "Asia/Kolkata"
USE_TZ = True
LOCAL_LEARNER_USERNAME = "user"
LANGUAGE_CODE = "en-us"
STATIC_URL = "static/"
STATIC_ROOT = ROOT / "staticfiles"

MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

# Mission 2026 static/web dirs
VISION_BOARD_DIR = str(MISSION_SERVER / "vision_board")
CHECKIN_BOARD_DIR = str(MISSION_SERVER / "checkin_board")
MISSION_WEB_DIR = str(MISSION_ROOT / "web" / "dist")
UPSC_WEB_DIR = str(ROOT / "upsc" / "frontend" / "dist")

REST_FRAMEWORK = {
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.AllowAny"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser", "rest_framework.parsers.FormParser"],
    "DEFAULT_PAGINATION_CLASS": None,
}
CORS_ALLOW_ALL_ORIGINS = True
CORS_ALLOW_CREDENTIALS = False
MISSION_API_KEY = os.environ.get("MISSION_API_KEY", "")
