#!/bin/sh
# Rebuild every generated file from the owner's source images. Safe to rerun.
# First time: /usr/bin/python3 -m venv tools/.venv && tools/.venv/bin/pip install -r tools/requirements.txt
set -e
cd "$(dirname "$0")/.."
PY=tools/.venv/bin/python
$PY tools/assets.py       # hero webp files
$PY tools/lines.py        # line segments + vanishing points (debug: tools/out/lines.png)
$PY tools/calibrate.py    # camera.json + massing.json (+ tools/out/overlay.png, residuals.txt)
