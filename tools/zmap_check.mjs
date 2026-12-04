import fs from 'fs';
import { zoomedMap } from '../web/game/zmap.js';
const R = process.cwd() + '/', D = '' + (process.argv[2] || 'zmap_out') + '/';
const map = new Uint8Array(fs.readFileSync(R + 'web/assets/map/MAP.bin')), tb = fs.readFileSync(R + 'web/assets/map/TABLAT.bin'), tab = new DataView(tb.buffer, tb.byteOffset, tb.length);
for (const f of fs.readdirSync(D).filter(f => f.startsWith('drv_') && f.endsWith('.bin'))) {
  const [, row, xw] = f.match(/drv_(-?\d+)_(\d+)/).map(Number); const ref = fs.readFileSync(D + f), ours = zoomedMap(map, tab, row, xw);
  let diff = 0, first = null; for (let i = 0; i < 64000; i++) if (ref[i] !== ours[i]) { diff++; if (!first) first = [i % 320, Math.floor(i / 320), ref[i], ours[i]]; }
  console.log(f, 'differ', diff, first ? 'first at x,y ' + first.join(',') : '');
}
