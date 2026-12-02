#!/bin/zsh
# goto.sh X Y [click]: ABSOLUTE pointer move. X,Y are pixel coordinates in a tools/keys/snap.sh image (640 px wide).
# It captures the mouse if needed, homes the game pointer into the top-left corner (the game clamps it at 0,0), then moves by an
# exact count. No screenshot feedback needed. Add "click" to press Return afterwards (game click at the pointer).
DIR="${0:A:h}"; X=$1; Y=$2
# game area origin in snap coordinates and counts per snap px (calibrated)
OX=${GOTO_OX:-12}; OY=${GOTO_OY:-28}; KX=${GOTO_KX:-1.02}; KY=${GOTO_KY:-0.855}
cx=$(python3 -c "print(round(($X-$OX)*$KX))"); cy=$(python3 -c "print(round(($Y-$OY)*$KY))")
osascript -e 'tell application "DOSBox Staging" to activate'; sleep 0.25
t=$(osascript -e 'tell application "System Events" to tell process "DOSBox Staging" to get title of window 1')
if [[ "$t" != *"mouse captured"* ]]; then osascript -e 'tell application "System Events" to key code 111 using {command down}'; sleep 0.6; fi
"$DIR/dmove" -2500 -2500 120 2 >/dev/null; sleep 0.15
"$DIR/dmove" $cx $cy 40 6 >/dev/null
if [[ "$3" == "click" ]]; then sleep 0.3; osascript -e 'tell application "System Events" to key code 36'; fi
