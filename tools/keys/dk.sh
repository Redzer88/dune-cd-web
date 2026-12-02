#!/bin/zsh
# dk.sh [-d seconds] KEY...  : send a whole key sequence to DOSBox in ONE osascript call (fast).
# Keys: U D L R (arrows) E (Return) X (Escape) T (Tab); a trailing number repeats (D3). W<sec> waits (W1.5).
# Default pause between keys 0.18 s (use -d 0.3 if presses get dropped). Example: tools/keys/dk.sh L D2 E W2 D E
delay=0.18
if [[ "$1" == "-d" ]]; then delay="$2"; shift 2; fi
script='tell application "DOSBox Staging" to activate
delay 0.25
tell application "System Events"
'
for k in "$@"; do
  key="${k[1]}"; n="${k[2,-1]}"
  if [[ "$key" == "W" ]]; then script+="delay ${n:-1}
"; continue; fi
  [[ -z "$n" ]] && n=1
  case "$key" in
    U) code=126;; D) code=125;; L) code=123;; R) code=124;; E) code=36;; X) code=53;; T) code=48;;
    *) echo "unknown key $k"; exit 2;;
  esac
  for ((i=0;i<n;i++)); do script+="key code $code
delay $delay
"; done
done
script+="end tell"
osascript -e "$script"
