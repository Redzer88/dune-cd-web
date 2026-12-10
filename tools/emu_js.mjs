// The JS half of the emulator check (tools/emu_check.py): loads a save into core.js, optionally runs hours to reach a start point,
// dumps the start state (the state block, the map as the game holds it, the random seeds and the runtime values JS keeps in extra),
// then runs one of our routines and dumps the result.
// usage: node tools/emu_js.mjs SAVE ROUTINE OUTDIR [hours-before] [routine-arg]
import fs from 'fs';
import { decodeSave, Game, setRowWidths, setMapBytes } from '../web/game/core.js';
import * as trade from '../web/game/trade.js';

const [save, routine, out, pre = '0', arg] = process.argv.slice(2);
const tb = fs.readFileSync('web/assets/map/TABLAT.bin'), MAP = new Uint8Array(fs.readFileSync('web/assets/map/MAP.bin'));
setRowWidths(Array.from({ length: 99 }, (_, i) => tb.readUInt16BE(8 * i + 2)), Array.from({ length: 99 }, (_, i) => tb.readUInt16BE(8 * i)));
setMapBytes(MAP);
const b = fs.readFileSync(save), sv = decodeSave(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
const g = new Game(sv.state, sv.dlg, sv.plane);
if (process.env.SETUP) new Function('g', 'st', process.env.SETUP)(g, g.st);   // stage a case the saves do not hold, then run the hours from it
g.advanceHours(+pre);
if (process.env.SEEDS) { const [r, m, q] = process.env.SEEDS.split(',').map(Number); g.extra.rseed = r; g.extra.mseed = m; g.extra.qseed = q; }

// the map as the game holds it: MAP bytes, bit 0x40 on each place's own byte (seg000:01a1), bits 4-5 the land flags
const mapNow = () => { const m = Uint8Array.from(MAP); for (let i = 0; i < m.length; i++) m[i] = (m[i] & 0xcf) | g.mapFlag(i); for (let s = 0x100; g.w(s) !== 0xffff; s += 28) m[g.w(s + 6)] |= 0x40; return m; };
const ex = () => ({ rseed: g.extra.rseed ?? 0x2b1d, mseed: g.extra.mseed ?? 0x1d2b, qseed: g.extra.qseed ?? 0x3b1d, spiceFrac: g.extra.spiceFrac ?? 0, fade: g.extra.fade ?? 1,
  battleScreen: g.extra.battleScreen ?? 0, time: g.time, log: g.log.slice(-40) });
const dump = tag => { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(`${out}/${tag}_st.bin`, g.st); fs.writeFileSync(`${out}/${tag}_map.bin`, mapNow()); fs.writeFileSync(`${out}/${tag}.json`, JSON.stringify(ex())); };

dump('in');
const n0 = g.log.length;
const R = {
  '6c6f': () => g.troopHour(), '1c46': () => g.dailyUpdate(), '20a4': () => g.shipmentDay(), '1f64': () => g.raidHour(), '1dda': () => g.demandReminder(),
  '1d10': () => g.harkonnensGrow(), '63f0': () => g.mapDay(), '1d9f': () => g.releaseEvent(), '331e': () => g.place(parseInt(arg, 16)),
  '66ce': () => g.rally((parseInt(arg, 16) - 0x8aa) / 27), '7b6a': () => g.endTalk((parseInt(arg, 16) - 0x8aa) / 27),
  '121f': () => g.setPhase(parseInt(arg, 16)), '425b': () => g.reveal(parseInt(arg, 16)),
  '401f': () => g.paulArrives(parseInt(arg, 16)), '31f6': () => g.troopSummary(parseInt(arg, 16)),
  'a186': () => g.reachUp(), '9584': () => { const [pic, o] = (arg ?? '').split(':').map(v => parseInt(v, 16)); g.overpowerTry(pic, o); }, '2d2c': () => g.stilgarAttack(),
  '4057': () => { const [dx, bx] = (process.env.REGS ?? '').split(',').map(v => parseInt(v.split('=')[1], 16)); g.standAt(dx, bx); },
  '3f27': () => { const bp = parseInt(arg, 16), rt = JSON.parse(fs.readFileSync('web/assets/text/room_table.json')), A = rt.areas ?? rt, area = A[String(g.st[5])];
    const rec = (area?.rooms ?? area)?.[g.st[4] - 1], ex = rec ? rec.neighbours[['', 'up', 'right', 'down', 'left'][bp]] : 0; return g.paulWalk(bp, (g.st[6] === 0x80) ? ex : null); }, '1071': () => g.chapter15(),
  '2388': () => trade.nextOffer(g), '2239': () => { const opts = g.offers(); opts.forEach((v, k) => g.setw(0xb4 + 2 * k, v)); trade.loadOldestBill(g); },   // a132's whole action: 22b1's four loads (as ui.js stores them), then the oldest bill '23e6': () => trade.accept(g), '2318': () => trade.beginVisit(g, (parseInt(arg, 16) - 0x100) / 28),
  '2566': () => g.deliver(parseInt(arg, 16)),
  '7317': () => g.massiveAttack(), '1bec': () => g.battleCheck(),   // the battle where Paul is: MASSIVE ATTACK; the check at each hour's end (1bec -> 503c)
};
if (!R[routine]) throw new Error('unknown routine ' + routine);
R[routine]();
dump('js');
console.log(g.log.slice(n0).join('\n'));
