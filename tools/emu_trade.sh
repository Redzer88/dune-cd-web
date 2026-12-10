#!/bin/bash
# The smugglers' trade routines against the game in the emulator, on staged vendors (tools/emu_js.mjs SETUP, tools/emu_check.py):
#   2388 next offer (every current item x every stock combination x two [9F] values), 23e6 accept, 2318 visit, 2239 Duncan's bill.
# usage: tools/emu_trade.sh PYTHON OUTDIR SAVE [ROUTINES]
PY=$1; OUT=$2; SAVE=$3; ROUTINES=${4:-"2388 23e6 2318 2239"}; mkdir -p "$OUT"; fail=0; runs=0
STAGE='const v=0x10d8; g.setw(0x10b4,v); g.setw(0x11f1,0xe8+CUR); st[0x1141]=5; st[0x9f]=F9; st[v+1]=2; for(let i=0;i<5;i++){ st[v+4+i]=(MASK>>i)&1; st[v+9+i]=0x40+i*3; } g.setw(0x114e,0x100+28*3); g.setw(v+0xe,BILL);'
run() { # routine setup arg label
  local d="$OUT/$1_$runs"; runs=$((runs+1))
  SETUP="$2" node tools/emu_js.mjs "$SAVE" "$1" "$d" 0 $3 > "$d.log" 2>&1 || { echo "JS failed $1 $4"; tail -3 "$d.log"; fail=$((fail+1)); return; }
  local res; res=$("$PY" tools/emu_check.py "$d" "$1" ${3:+--arg $3} 2>&1)
  if ! echo "$res" | grep -q "state: 0 bytes differ; map: 0 bytes differ; seeds: same"; then echo "== $1 $4"; echo "$res" | head -8; fail=$((fail+1)); fi
}
for r in $ROUTINES; do
  for cur in 0 1 2 3 4; do for mask in $(seq 0 31); do for f9 in 0 1 2; do
    s=${STAGE//CUR/$cur}; s=${s//MASK/$mask}; s=${s//F9/$f9}
    case $r in
      2388) run 2388 "${s//BILL/0}" "" "cur=$cur stock=$mask f9=$f9" ;;
      23e6) [ $mask -lt 2 ] || [ $((mask & (1 << cur))) -eq 0 ] || run 23e6 "${s//BILL/0}; st[0x9d]=0x30" 10d8 "cur=$cur stock=$mask" ;;
      2318) [ $f9 = 0 ] && run 2318 "${s//BILL/0}" $(printf %x $((0x100 + 28 * 3))) "cur=$cur stock=$mask" ;;
      2239) [ $f9 = 0 ] && [ $cur -lt 2 ] && [ $mask -lt 8 ] && run 2239 "${s//BILL/0x$((mask * 70))}; g.setw(0xa0,${mask}00*3+${cur}0); g.setw(0xbc,260)" "" "bill=$mask" ;;
    esac
  done; done; done
done
echo "$runs runs, $fail differ"
