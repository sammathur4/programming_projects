#!/usr/bin/env bash
# Start Mission 2026 — Django serves the API and web app on one origin.
#
#   ./run_server.sh              # http://localhost:8000/
#   ./run_server.sh 9000         # http://localhost:9000/
set -e
cd "$(dirname "$0")/server"
PORT="${1:-8000}"
ROOT="$(cd .. && pwd)"
REACT_DIR="$ROOT/web/dist"
FLUTTER_DIR="$ROOT/mission_app/build/web"
if [ -f "$REACT_DIR/index.html" ]; then
  WEB_DIR="$REACT_DIR"; WEB_KIND="react build"
elif [ -f "$FLUTTER_DIR/index.html" ]; then
  WEB_DIR="$FLUTTER_DIR"; WEB_KIND="flutter build"
else
  WEB_DIR=""
fi

if [ -n "$WEB_DIR" ]; then
  echo "Mission 2026"
  echo "  app  → http://localhost:${PORT}/"
  echo "  api  → http://localhost:${PORT}/api/"
  echo "  admin→ http://localhost:${PORT}/admin/"
  echo "  ($WEB_KIND: $WEB_DIR)"
else
  echo "Mission 2026 API only — no web build found"
  echo "  react:   cd web && npm run build"
  echo "  flutter: cd mission_app && flutter build web --release"
  echo "  api  → http://localhost:${PORT}/api/"
fi

exec ../.venv/bin/python manage.py runserver "0.0.0.0:${PORT}"
