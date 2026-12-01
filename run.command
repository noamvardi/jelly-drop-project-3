#!/bin/bash
# Jelly Drop launcher (Mac): double-click to start a local web server and open the game.
# A server is needed because browsers block Phaser from loading the PNGs in assets/
# when index.html is opened directly as a file. Close this window to stop the server.
cd "$(dirname "$0")" || exit 1

PORT=8080
while lsof -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; do PORT=$((PORT + 1)); done

echo "Jelly Drop running at http://localhost:$PORT"
echo "Close this window (or press Ctrl+C) to stop."
(sleep 1; open "http://localhost:$PORT/") &
exec python3 -m http.server "$PORT" --bind 127.0.0.1
