#!/bin/zsh
# snap.sh [out.png]: capture the DOSBox game window (960x749) with screencapture and shrink it to 640 px wide.
# Robust: finds the window whose size is >= 800 wide (ignores tiny helper windows System Events sometimes lists first).
out="${1:-/tmp/dosbox_snap.png}"
pos=$(osascript <<'AS'
tell application "System Events" to tell process "DOSBox Staging"
  repeat with w in windows
    set s to size of w
    if (item 1 of s) > 800 then
      set p to position of w
      return ((item 1 of p) as string) & "," & ((item 2 of p) as string) & "," & ((item 1 of s) as string) & "," & ((item 2 of s) as string)
    end if
  end repeat
end tell
AS
)
IFS=, read x y w h <<< "$pos"
screencapture -x -R$x,$y,$w,$h /tmp/_snap_full.png && sips -Z 640 /tmp/_snap_full.png --out "$out" >/dev/null && echo "$out"
