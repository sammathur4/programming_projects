"""Stage everything, commit as "update", push."""
import subprocess
import sys
from pathlib import Path

for cmd in (["add", "."], ["commit", "-m", "update"], ["push"]):
    if subprocess.run(["git", *cmd], cwd=Path(__file__).parent).returncode:
        sys.exit(f"failed: git {' '.join(cmd)}")
