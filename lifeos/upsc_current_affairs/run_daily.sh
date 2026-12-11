#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
LOG="$DIR/run_daily.log"
LOCK="$DIR/.run.lock"
UPSC="/home/saksham/Desktop/upsc/09_Current_Affairs"
exec 9>"$LOCK"
if ! flock -n 9; then echo "$(date -Iseconds) another run active" >> "$LOG"; exit 0; fi
{
  echo "=== $(date -Iseconds) start ==="
  /usr/bin/python3 "$DIR/build_pib.py" --out "$UPSC/PIB (2023-2027)" --days 14 --sleep 0.2 --forward-limit 5000
  /usr/bin/python3 "$DIR/build_rbi.py" --out "$UPSC/RBI (2023-2027)" --days 14 --sleep 0.2 --forward-limit 3000
  echo "=== $(date -Iseconds) done ==="
} >> "$LOG" 2>&1
