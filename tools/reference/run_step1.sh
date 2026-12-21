#!/bin/bash
# Step 1: build the GolfDB reference set. From the repository root:  bash tools/reference/run_step1.sh
set -e
cd "$(dirname "$0")/../.."      # repository root
PY=$(command -v python3.12 || command -v /opt/homebrew/bin/python3.12)
[ -n "$PY" ] || { echo "Need Python 3.12: brew install python@3.12"; exit 1; }
[ -d .venv ] || "$PY" -m venv .venv
source .venv/bin/activate
pip install -q --upgrade pip
pip install -q --upgrade opencv-python mediapipe "yt-dlp[default]" scipy numpy imageio-ffmpeg
[ -d golfdb ] || git clone -q --depth 1 https://github.com/wmcnally/golfdb.git
[ -f pose_landmarker_heavy.task ] || curl -sSL -o pose_landmarker_heavy.task \
  https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task
python -m tools.reference.prep_golfdb golfdb/data/golfDB.mat data/
python -m tools.reference.extract_pose data/ pose_landmarker_heavy.task
echo "Step 1 done. Previews are in data/previews/"
