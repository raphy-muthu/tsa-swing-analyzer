#!/bin/bash
# Analyze a recorded session:  bash analyze.sh sessions/2026-11-05_driver
# Extra options pass through, e.g. --no-clap, --no-framing, --distance 3.2
set -e
cd "$(dirname "$0")"
source .venv/bin/activate
python -c "import imageio_ffmpeg" 2>/dev/null || pip install -q imageio-ffmpeg
python analyze.py "$@"
echo "Open $1/report.html in your browser."
