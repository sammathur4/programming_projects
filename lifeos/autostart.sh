#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
LOG="$DIR/.autostart.log"
URL="http://127.0.0.1:5173"
PY="$(cd "$DIR/.." && pwd)/.venv/bin/python"
[ -x "$PY" ] || PY=python3
export PATH="/usr/local/bin:/usr/bin:/bin:$HOME/.local/bin:$PATH"

pgrep -f "manage.py runserver 127.0.0.1:8000" >/dev/null || (cd "$DIR/backend" && nohup "$PY" manage.py runserver 127.0.0.1:8000 >>"$LOG" 2>&1 &)
pgrep -f "manage.py grow_catalog --interval 600" >/dev/null || (cd "$DIR/backend" && nohup "$PY" manage.py grow_catalog --interval 600 >>"$LOG" 2>&1 &)
pgrep -f "manage.py mark_missed_subtasks" >/dev/null || (cd "$DIR/backend" && nohup "$PY" manage.py mark_missed_subtasks --interval 300 >>"$LOG" 2>&1 &)
lsof -ti tcp:5173 >/dev/null 2>&1 || (cd "$DIR/frontend" && nohup npm run dev -- --host 127.0.0.1 >>"$LOG" 2>&1 &)

for _ in $(seq 1 40); do curl -sf "$URL" >/dev/null && break; sleep 1; done
[ -n "${NO_BROWSER:-}" ] || xdg-open "$URL" >/dev/null 2>&1 &
