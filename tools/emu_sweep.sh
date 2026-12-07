#!/bin/bash
# Sweep the emulator check (tools/emu_check.py) over saves and hours: at each hour the routines the game runs at that hour.
# usage: tools/emu_sweep.sh PYTHON OUTDIR HOURS SAVE...
PY=$1; OUT=$2; HOURS=$3; shift 3
fail=0; runs=0; mkdir -p "$OUT"
for save in "$@"; do
  for ((p = 0; p < HOURS; p++)); do
    # the hour the routines will see is the one after p hours (tick has already advanced [2] when they run)
    h=$(node --input-type=module -e "
      import fs from 'fs'; import { decodeSave } from './web/game/core.js';
      const b = fs.readFileSync('$save'); const t = decodeSave(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)).time; console.log((t + $p) & 15)")
    list="1d9f 6c6f 1bec"; [ "$h" = 0 ] && list="1c46 1d9f 6c6f 63f0 1bec"
    [ "$h" = 3 ] && list="$list 20a4"; [ "$h" = 4 ] && list="$list 1f64"; [ "$h" = 8 ] && list="$list 1dda"; [ "$h" = 15 ] && list="$list 1d10"
    for r in $list; do
      d="$OUT/$(basename $save .SAV)_${p}_${r}"; runs=$((runs + 1))
      node tools/emu_js.mjs "$save" $r "$d" $p > "$d.log" 2>&1 || { echo "JS failed: $save +$p $r"; cat "$d.log"; fail=$((fail + 1)); continue; }
      res=$("$PY" tools/emu_check.py "$d" $r 2>&1)
      if ! echo "$res" | grep -q "state: 0 bytes differ; map: 0 bytes differ; seeds: same" || ! echo "$res" | grep -q "emulator: done"; then
        echo "== $(basename $save) +$p hours (hour $h) $r"; echo "$res" | head -25; fail=$((fail + 1)); fi
    done
  done
done
echo "$runs runs, $fail differ"
