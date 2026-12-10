// Checks core.encodeSave against the original's own save files: decode each .SAV and write it again; every file must come back byte for byte.
// usage (from the repo root): node tools/save_roundtrip.mjs   (reads source_assets/dosbox/c/DUNECD and saves_backup: your own DOSBox saves)
import fs from 'fs';
import { decodeSave, encodeSave, Game } from '../web/game/core.js';
const hex=u=>[...u].map(x=>x.toString(16).padStart(2,'0')).join('');
let ok=0,bad=0;
for (const dir of ['source_assets/dosbox/c/DUNECD','source_assets/dosbox/saves_backup']) for (const f of fs.readdirSync(dir).filter(x=>/\.sav$/i.test(x))) {
  const b=fs.readFileSync(dir+'/'+f); const sv=decodeSave(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));
  const g=new Game(sv.state,sv.dlg,sv.plane); g.extra.savCs=hex(sv.cs); g.extra.savTail=hex(sv.dsTail);
  const e=encodeSave(g); const same=e.length===b.length && e.every((x,i)=>x===b[i]);
  if (same) ok++; else { bad++; let k=0; while(k<Math.min(e.length,b.length)&&e[k]===b[k]) k++; console.log('DIFF',dir.split('/').pop(),f,'len',e.length,b.length,'first diff at',k); }
}
console.log('identical',ok,'different',bad);
