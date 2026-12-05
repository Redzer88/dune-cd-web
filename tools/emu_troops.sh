#!/bin/bash
# Check the troop summary (seg000:31f6, the figures a troop leader's lines read: job, hours and days on it, output, skills and their names,
# motivation, equipment, men, and its place via 331e) against the game in the emulator, for every troop in use in each save.
# usage: tools/emu_troops.sh PYTHON OUTDIR SAVE...
PY=$1; OUT=$2; shift 2
runs=0; fail=0; mkdir -p "$OUT"
for s in "$@"; do
  for i in $(node -e "
    import('./web/game/core.js').then(({ decodeSave, Game }) => { const fs = require('fs'); const b = fs.readFileSync('$s');
      const sv = decodeSave(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), g = new Game(sv.state, sv.dlg, sv.plane), out = [];
      for (let i = 0; i < 68; i++) { const o = 0x8aa + 27 * i, d = g.w(o + 4); if (d >= 0x100 && d < 0x100 + 28 * 70 && (d - 0x100) % 28 === 0) out.push(o.toString(16)); }
      console.log(out.join(' ')); });"); do
    d="$OUT/$(basename $s .SAV)_$i"; runs=$((runs + 1))
    node tools/emu_js.mjs "$s" 31f6 "$d" 0 $i > "$d.log" 2>&1 || { echo "JS failed: $d"; cat "$d.log"; fail=$((fail + 1)); continue; }
    res=$("$PY" tools/emu_check.py "$d" 31f6 --arg $i 2>&1)
    if ! echo "$res" | grep -q "state: 0 bytes differ; map: 0 bytes differ; seeds: same" || ! echo "$res" | grep -q "emulator: done"; then
      echo "== $d"; echo "$res" | head -14; fail=$((fail + 1)); fi
  done
done
echo "$runs runs, $fail differ"
