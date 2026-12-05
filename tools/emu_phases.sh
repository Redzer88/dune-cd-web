#!/bin/bash
# Check the story's chapter handlers (set_game_phase seg000:121f) against the game in the emulator: for each save and each chapter
# phase 4..0x6C, the phase before is staged, once as saved and once with every place the handlers reveal hidden again.
# The event scripts (1771), the screen refresh (2ffb) and the dialogue marking (b17a) are not run on either side.
# usage: tools/emu_phases.sh PYTHON OUTDIR SAVE...
PY=$1; OUT=$2; shift 2
HIDE='for (const a of [0x218,0x2dc,0x34c,0x368,0x384,0x800,0x5ec,0x5d0,0x608,0x640,0x65c,0x3d8,0x3f4,0x410,0x3bc,0x88c,0x7e4,0x790,0x7ac,0x854,0x81c]) st[a+10]|=0x80;'
runs=0; fail=0; mkdir -p "$OUT"
for s in "$@"; do for ((p = 4; p <= 0x6c; p += 4)); do for hide in 0 1; do
  ph=$(printf %x $p); d="$OUT/$(basename $s .SAV)_${ph}_$hide"; runs=$((runs + 1))
  setup="st[0x2a]=$p-4;"; [ $hide = 1 ] && setup="$setup $HIDE"
  SETUP="$setup" node tools/emu_js.mjs "$s" 121f "$d" 0 $ph > "$d.log" 2>&1 || { echo "JS failed: $d"; cat "$d.log"; fail=$((fail + 1)); continue; }
  res=$("$PY" tools/emu_check.py "$d" 121f --arg $ph --stub 1771,2ffb,b17a 2>&1)
  if ! echo "$res" | grep -q "state: 0 bytes differ; map: 0 bytes differ; seeds: same" || ! echo "$res" | grep -q "emulator: done"; then
    echo "== $d"; echo "$res" | head -12; fail=$((fail + 1)); fi
done; done; done
echo "$runs runs, $fail differ"
