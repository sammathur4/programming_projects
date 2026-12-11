#!/usr/bin/env python3
"""Build the three-module subliminal audio (fat loss included).

Frozen defaults for scripts/manifests/manifest_2_dec_2026_three_modules.txt; every
extra argument is passed straight through to sub_builder.py, so you can
override anything:

    python3 sub_gen.py --dry-run
    python3 sub_gen.py --minutes 40 --layers 4 --reps 5
    python3 sub_gen.py --engine espeak --voice en-us

Output: sub_gen/output/manifest_2_dec_2026_three_modules.mp3
Requires: ffmpeg, ffprobe, and the piper venv + voice in sub_gen/.
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[2]
MANIFEST = PROJECT / "scripts" / "manifests" / "manifest_2_dec_2026_three_modules.txt"

command = [
    sys.executable, str(PROJECT / "sub_builder.py"), str(MANIFEST),
    "--out-dir", str(PROJECT / "output"),
    "--chunk-sentences", "0",
    "--engine", "piper",
    "--piper-voice", "en_US-ryan-high",
    "--layers", "3",
    "--reps", "3",
    "--minutes", "0",
    "--tail", "15",
] + sys.argv[1:]

raise SystemExit(subprocess.call(command))
