#!/usr/bin/env bash
# supervise.sh — keep LifeOS and the WhatsApp bot running, and give you one
# place to stop them.
#
#   ./supervise.sh start  [lifeos|whatsapp_bot|all]   start app + watcher
#   ./supervise.sh stop   [lifeos|whatsapp_bot|all]   kill app + watcher
#   ./supervise.sh stop-job [lifeos|whatsapp_bot|all] kill watcher only
#   ./supervise.sh status                              what is up right now
#   ./supervise.sh logs   <lifeos|whatsapp_bot>        follow a watcher log
#
# Watcher loop: every SUPERVISE_INTERVAL seconds (default 60), if the app is
# down it starts it (via the project's own start script) and waits 3 min
# before trying again, so a slow boot is not restarted over itself.
set -uo pipefail

ROOT="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
RUN_DIR="$ROOT/.supervise"
mkdir -p "$RUN_DIR"
export PATH="/usr/local/bin:/usr/bin:/bin:$HOME/.local/bin:$HOME/.opencode/bin:${PATH:-}"

ALL=(lifeos whatsapp_bot)
project_dir() {
  case "$1" in
    lifeos)       echo "$ROOT/lifeos" ;;
    whatsapp_bot) echo "$ROOT/whatsapp_bot" ;;
    *) return 1 ;;
  esac
}

is_up() {
  case "$1" in
    lifeos)
      curl -sf -o /dev/null --max-time 5 http://127.0.0.1:8000/api/topics &&
      curl -sf -o /dev/null --max-time 5 http://127.0.0.1:5173/ ;;
    whatsapp_bot)
      pgrep -f "node .*index\.js" >/dev/null ;;
    *) return 1 ;;
  esac
}

start_app() {
  local name="$1" dir
  dir="$(project_dir "$name")" || return 2
  echo "$(date -Is) starting app: $name"
  case "$name" in
    lifeos)
      ( cd "$dir" && NO_BROWSER=1 nohup bash autostart.sh >>"$RUN_DIR/$name.log" 2>&1 & ) ;;
    whatsapp_bot)
      ( cd "$dir" && nohup bash run.sh bg >>"$RUN_DIR/$name.log" 2>&1 & ) ;;
  esac
}

stop_app() {
  local name="$1" dir p
  dir="$(project_dir "$name")" || return 2
  echo "$(date -Is) stopping app: $name"
  case "$name" in
    lifeos)
      pkill -f "manage.py runserver 127.0.0.1:8000" 2>/dev/null
      pkill -f "manage.py grow_catalog" 2>/dev/null
      pkill -f "manage.py mark_missed_subtasks" 2>/dev/null
      for p in $(lsof -ti tcp:5173 2>/dev/null); do kill "$p" 2>/dev/null; done
      ;;
    whatsapp_bot)
      ( cd "$dir" && bash run.sh stop >/dev/null 2>&1 ) ;;
  esac
}

watcher_pid() { cat "$RUN_DIR/$1.pid" 2>/dev/null; }
watcher_alive() {
  local p; p="$(watcher_pid "$1")"
  [ -n "$p" ] && kill -0 "$p" 2>/dev/null
}

run_loop() {
  local name="$1" next=0 now state=""
  echo $$ > "$RUN_DIR/$name.pid"
  trap 'rm -f "$RUN_DIR/$name.pid"' EXIT
  trap 'exit 143' INT TERM
  echo "$(date -Is) watcher started (interval ${SUPERVISE_INTERVAL:-60}s)"
  while :; do
    if is_up "$name"; then
      if [ "$state" != up ]; then echo "$(date -Is) app up: $name"; state=up; fi
    else
      state=down
      now=$(date +%s)
      if [ "$now" -ge "$next" ]; then
        echo "$(date -Is) app down: $name"
        start_app "$name"
        next=$((now + 180))
      fi
    fi
    sleep "${SUPERVISE_INTERVAL:-60}"
  done
}

start_watcher() {
  local name="$1"
  if watcher_alive "$name"; then
    echo "$name: watcher already running (pid $(watcher_pid "$name"))"
  else
    nohup bash "$ROOT/supervise.sh" run "$name" >>"$RUN_DIR/$name.log" 2>&1 </dev/null &
    echo $! > "$RUN_DIR/$name.pid"
    echo "$name: watcher started (pid $(cat "$RUN_DIR/$name.pid"))"
  fi
}

stop_watcher() {
  local name="$1" p
  p="$(watcher_pid "$name")"
  if [ -n "$p" ] && kill -0 "$p" 2>/dev/null; then
    kill "$p" 2>/dev/null
    sleep 1
    kill -9 "$p" 2>/dev/null
    rm -f "$RUN_DIR/$name.pid"
    echo "$name: watcher stopped"
  else
    rm -f "$RUN_DIR/$name.pid"
    echo "$name: watcher was not running"
  fi
}

targets() {
  if [ $# -eq 0 ] || [ "$1" = all ]; then printf '%s\n' "${ALL[@]}"; else printf '%s\n' "$@"; fi
}

case "${1:-status}" in
  run)
    run_loop "${2:?usage: supervise.sh run <name>}" ;;
  start)
    shift || true
    while read -r n; do start_watcher "$n"; done < <(targets "$@") ;;
  stop)
    shift || true
    while read -r n; do stop_watcher "$n"; stop_app "$n"; done < <(targets "$@") ;;
  stop-job)
    shift || true
    while read -r n; do stop_watcher "$n"; done < <(targets "$@") ;;
  status)
    for n in "${ALL[@]}"; do
      if is_up "$n"; then s="UP  "; else s="DOWN"; fi
      if watcher_alive "$n"; then w="watcher pid $(watcher_pid "$n")"; else w="watcher OFF"; fi
      printf '%-13s app=%s  %s\n' "$n" "$s" "$w"
    done ;;
  logs)
    n="${2:?usage: supervise.sh logs <lifeos|whatsapp_bot>}"
    touch "$RUN_DIR/$n.log"; tail -n 60 -f "$RUN_DIR/$n.log" ;;
  *)
    sed -n '2,14p' "$0"; exit 2 ;;
esac
