#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
LOG="$DIR/.autostart.log"
URL="http://127.0.0.1:5173"

pgrep -f "manage.py runserver 127.0.0.1:8000" >/dev/null || (cd "$DIR/backend" && nohup python3 manage.py runserver 127.0.0.1:8000 >>"$LOG" 2>&1 &)
pgrep -f "manage.py grow_catalog --interval 600" >/dev/null || (cd "$DIR/backend" && nohup python3 manage.py grow_catalog --interval 600 >>"$LOG" 2>&1 &)
pgrep -f "vite.*5173|npm run dev -- --host 127.0.0.1" >/dev/null || (cd "$DIR/frontend" && nohup npm run dev -- --host 127.0.0.1 >>"$LOG" 2>&1 &)

for _ in $(seq 1 40); do curl -sf "$URL" >/dev/null && break; sleep 1; done
xdg-open "$URL" >/dev/null 2>&1 &
