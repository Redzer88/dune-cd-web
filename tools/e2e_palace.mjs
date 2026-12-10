// Staged run of the final stretch on a save: the three Arrakeen forts (DS:0138 / 0154 / 0170) taken, six army troops with kit there, Stilgar's attack order (2d2c),
// then hours until the palace falls (73bf). usage: node tools/e2e_palace.mjs SAVE_NUMBER   (run from the repo root; needs web/assets built from your own game files)
import fs from 'fs';
import { decodeSave, Game, setRowWidths, setMapBytes } from '../web/game/core.js';
const tb=fs.readFileSync('web/assets/map/TABLAT.bin'); setRowWidths(Array.from({length:99},(_,i)=>tb.readUInt16BE(8*i+2)),Array.from({length:99},(_,i)=>tb.readUInt16BE(8*i))); setMapBytes(new Uint8Array(fs.readFileSync('web/assets/map/MAP.bin')));
const f=process.argv[2]||'3'; const b=fs.readFileSync(`web/assets/saves/DUNE37S${f}.SAV`); const sv=decodeSave(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)); const g=new Game(sv.state,sv.dlg,sv.plane); const st=g.st;
const hk=()=>{let n=0;for(let i=0;i<0xc5f9;i++) if(g.mapFlag(i)===0x30) n++; return n;};
console.log('phase',st[0x2a],'C2',st[0xc2],'harkonnen cells',hk());
for (const di of [0x138,0x154,0x170]) { const r=g.rallied(di); console.log('place',di.toString(16),g.sietchByPtr?.(di)?.name,'troops',r.map(o=>`job${st[o+3]} kit${st[o+0x19]} men${st[o+0x1a]}`).join('; ')); }
// stage: 6 Atreides troops (rallied, army) go to the three Arrakeen places, military with kit 6 and 80 men each
for (const di of [0x138,0x154,0x170]) { st[di+10]&=0x7f; g.attackWon(di); console.log('fort',di.toString(16),'taken: flags',st[di+10].toString(16)); }
const mine=[]; for (let o=0x8aa;o<0xfa0 && mine.length<6;o+=27) if (st[o+3]<0x80 && !(st[o+0x10]&0x80) && st[o+0x1a]>0 && st[o+4]!==0) mine.push(o);
console.log('movers',mine.length);
mine.forEach((o,j)=>{ const di=[0x138,0x154,0x170][j%3]; st[o+3]=4; st[o+0x19]|=6; st[o+0x1a]=Math.max(st[o+0x1a],80); g.depart((o-0x8aa)/27,{k:(di-0x100)/28,o:di}); });
mine.forEach(o=>{ const i=(o-0x8aa)/27; g.walk(i,100000); });
for (const di of [0x138,0x154,0x170]) console.log('place',di.toString(16),'army kit troops',g.rallied(di).filter(o=>st[o+3]===4&&(st[o+0x19]&4)).length);
st[0xc2]=5; g.stilgarAttack(); console.log('after order C2',st[0xc2],g.log.slice(-2));
let day0=g.time; let fell=false;
for (let h=0;h<24*20;h++){ g.tick(); if (st[0xc2]>6 || hk()===0 || g.log.some(l=>/palace has fallen/.test(l))) { fell=true; console.log('palace fell after',h+1,'hours; C2',st[0xc2],'harkonnen cells',hk()); break; } }
if(!fell) console.log('not fallen after 480h; C2',st[0xc2],'harkonnen cells',hk(),'log',g.log.slice(-4));
console.log('phase now',st[0x2a], 'over',g.extra.gameOverEv);
