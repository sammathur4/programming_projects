#!/usr/bin/env bash
# Django API :8000 + Vite :5173 + background catalog grower
set -e
cd "$(dirname "$0")"
PY="$(cd .. && pwd)/.venv/bin/python"
[ -x "$PY" ] || PY=python3
trap 'kill 0' EXIT INT TERM
(cd backend && "$PY" manage.py runserver 127.0.0.1:8000) &
(cd backend && "$PY" manage.py grow_catalog --interval 600) &
(cd backend && "$PY" manage.py mark_missed_subtasks --interval 300) &
(cd frontend && npm run dev -- --host 127.0.0.1)
