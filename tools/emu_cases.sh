#!/bin/bash
# Staged cases the saves do not hold, each checked hour by hour against the game in the emulator (tools/emu_sweep.sh with SETUP).
# usage: tools/emu_cases.sh PYTHON OUTDIR SAVE [HOURS]
PY=$1; OUT=$2; SAVE=$3; H=${4:-24}
# helpers inside SETUP: g (the Game), st (its state block)
FIND_FORT='const forts=[]; for (let s=0x100; g.w(s)!==0xffff; s+=28) if (st[s+8]>=0x28 && !(st[s+10]&8) && g.fighters(s)[0]) forts.push(s);'
FREE='const free=[]; for (let i=0;i<67;i++){const o=0x8aa+27*i; if (st[o+3]<0x10 && !(st[o+0x10]&0x80) && st[o+0x1a]>=20) free.push(i);}'
case_raid='st[0x11bc]=0; g.setw(0,0xffff); g.setw(0x1154,0);'
case_spies="$FIND_FORT $FREE const i=free[0], o=0x8aa+27*i, d=forts[0]; st[o+0x17]=60; g.setJobCode(o,5); g.depart(i,{k:(d-0x100)/28,o:d});"
case_attack="$FIND_FORT $FREE for (const i of free.slice(0,3)) { const o=0x8aa+27*i, d=forts[1]; st[o+0x19]|=0x30; st[o+0x17]=80; g.setJobCode(o,6); g.depart(i,{k:(d-0x100)/28,o:d}); }"
case_plants="$FREE let n=0; for (const i of free) { const o=0x8aa+27*i, d=g.w(o+4); if (st[d+8]>=0x20) continue; st[d+10]|=0x20; st[d+0x1b]=200; st[o+0x19]|=2; g.setJobCode(o,8); if (++n===2) break; }"
case_windtrap="$FREE let n=0; for (const i of free) { const o=0x8aa+27*i, d=g.w(o+4); if (st[d+8]>=0x20 || (st[d+10]&0x20)) continue; g.setJobCode(o,9); if (++n===2) break; }"
case_kit="$FREE let n=0; for (const i of free) { const o=0x8aa+27*i; st[o+0x19]=0; if (g.searchKit(i)==='trip' && ++n===3) break; } if (!n) throw new Error('no trip');"
case_merge="$FREE for (const i of free.slice(0,3)) st[0x8aa+27*i+0x1a]=15;"
for c in ${CASES:-raid spies attack plants windtrap merge kit}; do
  v=case_$c; echo "##### case $c"
  SETUP="${!v}" tools/emu_sweep.sh "$PY" "$OUT/$c" "$H" "$SAVE" | tail -40
done
