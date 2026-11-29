#!/bin/sh
# take.sh L03 : move the newest Higgsfield download (~/Downloads/hf_*.png, under 5 min old) to results/L03.png
set -e
cd "$(dirname "$0")"
f=$(ls -t ~/Downloads/hf_*.png 2>/dev/null | head -1)
[ -n "$f" ] || { echo "no download"; exit 1; }
age=$(( $(date +%s) - $(stat -f %m "$f") ))
[ "$age" -lt 300 ] || { echo "newest download is ${age}s old: $f"; exit 1; }
mv "$f" "results/$1.png" && echo "$1 <- $(basename "$f")"
