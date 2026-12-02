#!/bin/zsh
# dgo.sh: make sure DOSBox has the mouse captured (re-captures only if the title lacks "mouse captured"), then run dmove with the given args.
# Usage: tools/mouse/dgo.sh aim <px> <py> | warp ... | click | <dx> <dy> [steps]
DIR="${0:A:h}"
title() { osascript -e 'tell application "System Events" to tell process "DOSBox Staging" to get title of window 1' 2>/dev/null; }
if [[ "$(title)" != *"mouse captured"* ]]; then
  osascript -e 'tell application "DOSBox Staging" to activate' -e 'delay 0.4' -e 'tell application "System Events" to key code 111 using {command down}'
  sleep 0.7
fi
"$DIR/dmove" "$@"
