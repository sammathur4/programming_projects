#!/usr/bin/env bash
# Django API :8000 + Vite :5173 + background catalog grower
set -e
cd "$(dirname "$0")"
trap 'kill 0' EXIT INT TERM
(cd backend && python3 manage.py runserver 127.0.0.1:8000) &
(cd backend && python3 manage.py grow_catalog --interval 600) &
(cd frontend && npm run dev -- --host 127.0.0.1)
