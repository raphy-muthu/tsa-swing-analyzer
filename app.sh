#!/bin/bash
# Start Swing Analyzer:  bash app.sh   (Control-C to stop)
# Prints the address for this Mac and the https address for your phone (same Wi-Fi).
set -e
cd "$(dirname "$0")"
source .venv/bin/activate
python -c "import fastapi, uvicorn, multipart, imageio_ffmpeg" 2>/dev/null || pip install -q fastapi uvicorn python-multipart imageio-ffmpeg
# Lighter pose model for the live camera check (the heavy one is slow on a phone). Best effort.
[ -f pose_landmarker_full.task ] || curl -sfL -o pose_landmarker_full.task \
  https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task || rm -f pose_landmarker_full.task
# Heavy model for swing analysis (not in git, ~30 MB).
[ -f pose_landmarker_heavy.task ] || curl -sfL -o pose_landmarker_heavy.task \
  https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task || rm -f pose_landmarker_heavy.task
if [ ! -f web/dist/index.html ]; then
  (cd web && npm install --silent && npm run build)
fi
( sleep 2; open "http://localhost:5050" ) &
python server.py
