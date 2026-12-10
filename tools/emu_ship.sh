#!/bin/bash
# The Emperor's shipment (2566: the state part, up to 25dd) against the game in the emulator: loads x demands x stocks x [BF] / [BE] / [C3] states.
# usage: tools/emu_ship.sh PYTHON OUTDIR SAVE
PY=$1; OUT=$2; SAVE=$3; mkdir -p "$OUT"; runs=0; fail=0
for dem in 100 260 777; do for load in 20 100 150 260 390 520 777 1200; do for bf in 0 8 0x81; do for c3 in 0 2 4 6; do
  d="$OUT/s$runs"; runs=$((runs+1))
  SETUP="g.setw(0xbc,$dem); g.setw(0xa0,3000); st[0xbf]=$bf; st[0xbe]=100; st[0xc3]=$c3; g.setw(0x118d,70);" node tools/emu_js.mjs "$SAVE" 2566 "$d" 0 $(printf %x $load) > "$d.log" 2>&1 || { echo "JS failed"; tail -3 "$d.log"; fail=$((fail+1)); continue; }
  res=$("$PY" tools/emu_check.py "$d" 2566 --stub 25dd --regs ax=$(printf %x $load) 2>&1)
  if ! echo "$res" | grep -q "state: 0 bytes differ; map: 0 bytes differ; seeds: same"; then echo "== dem=$dem load=$load bf=$bf c3=$c3"; echo "$res" | head -8; fail=$((fail+1)); fi
done; done; done; done
echo "$runs runs, $fail differ"
