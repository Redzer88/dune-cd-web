// The original control panel (the bottom 48 rows of the game's 320x200 screen), drawn from the game's own ICONES pieces and DNCHAR font.
// Pieces and palettes come from tools/panel.py. Layout: seg000:1797 (ui_draw_head_and_shoulders), seg000:d12f (small font glyphs: 7 rows, 9 bytes apart,
// width table in the first 256 bytes) and the real screenshots. Coordinates are game pixels inside the 320x48 panel (the ornament rises above it).
import { crtCanvas, P3_OK } from './crt.js';

const asset = u => u + '?v=' + Date.now().toString(36);
const P = await fetch('assets/panel/panel.json').then(r => r.json());
const FONT = new Uint8Array(await (await fetch('assets/font/DNCHAR.BIN')).arrayBuffer());
const sprites = {};
for (let k = 0; k < P.sizes.length; k++) if (P.sizes[k]) sprites[k] = new Uint8Array(await (await fetch(asset(`assets/panel/ICONES_${String(k).padStart(3, '0')}.bin`))).arrayBuffer());

const TOP = 16;   // rows above the panel that the ornament may use
export const PANEL = { w: 320, h: 48 + TOP, top: TOP };

function put(ctx, k, x, y, pal, off = 239) {
  const [w, h] = P.sizes[k], px = sprites[k], im = new ImageData(w, h);
  for (let i = 0; i < px.length; i++) { const v = px[i]; if (!v) continue; const c = pal[v - off] || [255, 0, 255]; im.data[i * 4] = c[0]; im.data[i * 4 + 1] = c[1]; im.data[i * 4 + 2] = c[2]; im.data[i * 4 + 3] = 255; }
  const t = document.createElement('canvas'); t.width = w; t.height = h; t.getContext('2d').putImageData(im, 0, 0); ctx.drawImage(t, x, y);
}
const width = s => { let n = 0; for (const ch of s) n += FONT[ch.charCodeAt(0)] || 4; return n; };
function text(ctx, s, x, y, col) {
  ctx.fillStyle = col;
  for (const ch of s) { const c = ch.charCodeAt(0); for (let r = 0; r < 7; r++) { const b = FONT[256 + c * 9 + r]; for (let k = 0; k < 8; k++) if (b & (0x80 >> k)) ctx.fillRect(x + k, y + r, 1, 1); } x += FONT[c] || 4; }
}
const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;

/** Draws the panel into a 320x64 canvas (48 rows of panel + 16 above for the ornament).
 *  o = { theme, rows: [labels], sel, day, icons: [portrait sprite numbers or null], bust: 0..10 }. Returns the row rectangles in panel pixels. */
export function drawPanel(cv, o) {
  const p3 = o.crt && P3_OK, src = document.createElement('canvas'); src.width = PANEL.w; src.height = PANEL.h;
  const x = src.getContext('2d'); x.imageSmoothingEnabled = false;
  const th = P.themes[o.theme] || P.themes.map, y0 = TOP;
  put(x, 1, 92, y0, th); put(x, 2, 136, y0, th); put(x, 0, 0, y0, th); put(x, 3, 228, y0, th);
  put(x, 15, 126, y0 - 4, th);
  put(x, 16 + (o.bust ?? 0), 150, y0 - 15, th);                                                       // the head-and-shoulders ornament (seg000:1797)
  // the menu: five rows of eight pixels in the dark box
  x.fillStyle = rgb(th[2]); x.fillRect(93, y0 + 7, 134, 40);
  const rows = [];
  for (let i = 0; i < 5; i++) {
    const ry = y0 + 7 + i * 8, sel = o.sel === i && o.rows[i] != null;
    if (sel) { x.fillStyle = rgb(th[9]); x.fillRect(93, ry, 134, 8); }
    if (i > 0 && !sel && o.sel !== i - 1) { x.fillStyle = rgb(th[3]); x.fillRect(93, ry, 134, 1); }   // thin line between rows
    if (o.rows[i] != null) text(x, o.rows[i].toUpperCase(), 96, ry + 1, rgb(sel ? th[1] : o.off?.[i] ? th[6] : th[14]));
    rows.push([93, ry - y0, 134, 8]);
  }
  // portraits (companions): the empty frame is sprite 64, the faces 65 + picture number, drawn with the character palette
  (o.icons || []).forEach((ic, i) => { const px = 34 + i * 25; put(x, ic == null ? 64 : 65 + ic, px, y0 + 29, ic == null ? th : P.pers, ic == null ? 239 : 0); });
  // the dial and the day
  const d = String(o.day ?? ''); text(x, d, 5 + 15 - Math.floor(width(d) / 2), y0 + 37, rgb(th[15]));
  // the compass: window with the four arrows
  put(x, 33, 250, y0 + 7, th);
  [[29, 265, 8, 'up'], [30, 281, 18, 'right'], [31, 265, 29, 'down'], [32, 249, 18, 'left']].forEach(([k, ax, ay, dir]) => { if (o.exits?.[dir]) put(x, k, ax, y0 + ay, th); });   // open ways light up
  cv.width = PANEL.w; cv.height = PANEL.h;
  const dx = cv.getContext('2d', p3 ? { colorSpace: 'display-p3' } : undefined); dx.clearRect(0, 0, PANEL.w, PANEL.h); dx.drawImage(p3 ? crtCanvas(src) : src, 0, 0);
  return rows;
}
