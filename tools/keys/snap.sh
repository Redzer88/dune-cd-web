#!/bin/zsh
# snap.sh [out.png]: capture the DOSBox window with screencapture (works when the computer-use screenshot is stale) and print the path (half size).
out="${1:-/tmp/dosbox_snap.png}"
pos=$(osascript -e 'tell application "System Events" to tell process "DOSBox Staging" to get {position, size} of window 1' | tr -d ' ')
IFS=, read x y w h <<< "$pos"
screencapture -x -R$x,$y,$w,$h /tmp/_snap_full.png && sips -Z 640 /tmp/_snap_full.png --out "$out" >/dev/null && echo "$out"
