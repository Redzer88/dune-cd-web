// A new game made by the engine (core.js newGame, the original's boot seg000:0000-0029) against new-game saves made by the original (DUNE37S0.SAV, written
// at every start). Prints each piece's differing bytes; the random number [0-1] always differs (rand at d84b / dda0), and [11CA] may (0 or 1 in the
// original's saves). usage: node tools/newgame_check.mjs SAVE... (from the repo root; needs web/assets built from your own game files, with newgame/)
import fs from 'fs';
globalThis.fetch = async u => { const b = fs.readFileSync('web/' + String(u).replace(/\?.*$/, '')); return { ok: true, json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; };
const { decodeSave, encodeSave, newGame } = await import('../web/game/core.js');
const { bookPage } = await import('../web/game/story.js');
const rd = p => new Uint8Array(fs.readFileSync(p));
const g = newGame({ ds: rd('web/assets/newgame/ds.bin'), cs: rd('web/assets/newgame/cs.bin'), dtab: rd('web/assets/newgame/dialogue.bin'),
  map: rd('web/assets/map/MAP.bin'), map2: rd('web/assets/map/MAP2.bin'), tablat: rd('web/assets/map/TABLAT.bin') }, gm => bookPage(gm.st, gm.dlg, (o, w) => gm.noteSaid(o, w)));
const mine = decodeSave(encodeSave(g).buffer);
let bad = 0;
for (const p of process.argv.slice(2)) {
  const b = fs.readFileSync(p), real = decodeSave(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  console.log('==', p, 'time', real.state[2] | real.state[3] << 8);
  for (const k of ['state', 'dlg', 'plane', 'cs', 'dsTail']) {
    const d = []; for (let i = 0; i < real[k].length; i++) if (mine[k][i] !== real[k][i]) d.push(i);
    const unexplained = k === 'state' ? d.filter(i => i > 1 && i !== 0x11ca) : d;
    if (unexplained.length) bad++;
    console.log(`  ${k.padEnd(6)} ${d.length} differ${d.length ? ': ' + d.slice(0, 12).map(i => `${i.toString(16)} ours ${mine[k][i].toString(16)} game ${real[k][i].toString(16)}`).join(', ') : ''}${unexplained.length ? '  <-- unexplained' : ''}`);
  }
}
console.log(bad ? `${bad} pieces with unexplained differences` : 'same as the original, apart from the random number (and [11CA] where marked)');
process.exit(bad ? 1 : 0);
