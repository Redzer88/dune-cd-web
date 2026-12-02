#!/bin/zsh
# dk.sh: send a sequence of keys to DOSBox in one call, with a pause after each (the game needs ~0.3 s per press).
# Usage: tools/keys/dk.sh [-d seconds] U D L R E ...
#   U/D/L/R = arrow keys (the game hops its pointer between buttons), E = Return (click at the pointer), X = Escape,
#   T = Tab. Digits after a key repeat it, e.g.  D3  = Down x3.  Example: tools/keys/dk.sh L D2 E
# DOSBox is brought to the front first (this also un-freezes screenshots).
delay=0.35
if [[ "$1" == "-d" ]]; then delay="$2"; shift 2; fi
osascript -e 'tell application "DOSBox Staging" to activate'; sleep 0.3
for k in "$@"; do
  key="${k[1]}"; n="${k[2,-1]}"; [[ -z "$n" ]] && n=1
  case "$key" in
    U) code=126;; D) code=125;; L) code=123;; R) code=124;; E) code=36;; X) code=53;; T) code=48;;
    *) echo "unknown key $k"; exit 2;;
  esac
  for ((i=0;i<n;i++)); do
    osascript -e "tell application \"System Events\" to key code $code"; sleep $delay
  done
done
