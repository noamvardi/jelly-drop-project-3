#!/bin/bash
# Jelly Drop launcher (Mac): double-click to start a local web server and open the game.
# A server is needed because browsers block Phaser from loading the PNGs in assets/
# when index.html is opened directly as a file. Close this window to stop the server.

DIR="$(cd "$(dirname "$0")" && pwd -P)"

fail() {
  echo
  echo "$1"
  echo
  read -n 1 -s -r -p "Press any key to close..."
  exit 1
}

# macOS privacy protection: Terminal needs permission to read the Documents folder.
if ! ls "$DIR/index.html" >/dev/null 2>&1 || ! ls "$DIR/assets" >/dev/null 2>&1; then
  open "x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders"
  fail "macOS is blocking Terminal from reading this folder.
Turn on: System Settings > Privacy & Security > Files and Folders > Terminal > Documents Folder
(or add Terminal under Privacy & Security > Full Disk Access), then double-click run.command again."
fi

command -v python3 >/dev/null 2>&1 || fail "python3 not found. Install it from https://www.python.org/downloads/ and try again."

PORT=8080
while lsof -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; do PORT=$((PORT + 1)); done

# --directory avoids Python calling getcwd(), which macOS privacy rules can block.
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$DIR" &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT

# Only open the browser once the server is actually accepting connections.
for _ in $(seq 1 50); do
  kill -0 "$SERVER" 2>/dev/null || fail "The server failed to start (see the error above)."
  curl -s -o /dev/null "http://127.0.0.1:$PORT/" && break
  sleep 0.1
done

echo "Jelly Drop running at http://localhost:$PORT"
echo "Close this window (or press Ctrl+C) to stop."
open "http://localhost:$PORT/"
wait "$SERVER"
