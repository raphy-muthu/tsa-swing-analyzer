#!/bin/bash
# Double-click to restart Swing Analyzer: stops the running server, then starts the new version.
cd "$(dirname "$0")"
for port in 5050 5443; do
  pids=$(lsof -ti tcp:$port 2>/dev/null)
  [ -n "$pids" ] && kill $pids 2>/dev/null
done
sleep 1
bash app.sh
