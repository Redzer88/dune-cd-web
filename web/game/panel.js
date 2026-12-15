// The original control panel (the bottom 48 rows of the game's 320x200 screen), drawn from the game's own ICONES pieces and DNCHAR font.
// Pieces and palettes come from tools/panel.py. Layout: seg000:1797 (ui_draw_head_and_shoulders), seg000:d12f (small font glyphs: 7 rows, 9 bytes apart,
// width table in the first 256 bytes) and the real screenshots. Coordinates are game pixels inside the 320x48 panel (the ornament rises above it).
import { crtCanvas, P3_OK } from './crt.js';

const asset = u => u + '?v=' + Date.now().toString(36);
const P = await fetch('assets/panel/panel.json').then(r => r.json());
const FONT = new Uint8Array(await (await fetch('assets/font/DNCHAR.BIN')).arrayBuffer());
const sprites = {};
for (let k = 0; k < P.sizes.length; k++) if (P.sizes[k]) sprites[k] = new Uint8Array(await (await fetch(asset(`assets/panel/ICONES_${String(k).padStart(3, '0')}.bin`))).arrayBuffer());

// sun x, y, moon x, y (screen coordinates; 0 = not drawn) for each of the 16 times of day (seg000:1a34 ui_draw_date_and_time_indicator, table at DS:1E7E)
const SUNMOON = [[6, 187, 25, 186], [6, 186, 26, 188], [6, 185, 0, 0], [7, 183, 0, 0], [9, 182, 0, 0], [10, 181, 0, 0], [13, 181, 0, 0], [16, 181, 0, 0], [18, 182, 0, 0], [20, 183, 0, 0], [20, 185, 0, 0], [20, 186, 8, 188], [20, 187, 9, 186], [0, 0, 12, 183], [0, 0, 17, 182], [0, 0, 23, 183]];
const planSprites = {};
for (let k = 0; k < (P.plan || []).length; k++) if (P.plan[k]) planSprites[k] = new Uint8Array(await (await fetch(asset(`assets/panel/PALPLAN_${String(k).padStart(3, '0')}.bin`))).arrayBuffer());
const mixr = {};
for (let k = 0; k < (P.mixr || []).length; k++) if (P.mixr[k]) mixr[k] = new Uint8Array(await (await fetch(asset(`assets/panel/MIXR_${String(k).padStart(3, '0')}.bin`))).arrayBuffer());
const TOP = 16;   // rows above the panel that the ornament may use
const MAP_COMPASS = {"x":253,"y":161,"rows":["zznnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnzz","znnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnz","nnnnnnnnnnnnnnnnnnnnnniknnnnnnnnnnnnnnnnnnnn","nnnnnnnnnnnnnnnnnnnnnigiknnnnnnnnnnnnnnnnnnn","nnnnnnnnnnnnnnnnnnnnigfgiknnnnnnnnnnnnnnnnnn","nnnnnnnnnnnnnnnnnnnkgdddfjknnnnnnnnnnnnnnnnn","nnnnnnnnnnnnnnnnnnkgdbbbdfkknnnnnnnnnnnnnnnn","nnnnnnnnnnnnnnnnnkgffdddffgkknnnnnnnnnnnnnnn","nnnnnnnnnnnnnnnniggggfffgggginnnnnnnnnnnnnnn","nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn","nnnnnnnnnnnnnfffffddddaababbbbbbjnnnnnnnnnnn","nnnnnnnnnnnknfbbbbbbbbbbbbbbbbbbjkknnnnnnnnn","nnnnnnnnnnkgnfbbbbbbbbbbbbbbbbbbjgkknnnnnnnn","nnnnnnnnnkggnfbbbbbbbbbbbbbbbbbbjggkknnnnnnn","nnnnnnnnkgfgnfbbbbffffffffjffjbbjgfgiknnnnnn","nnnnnnnkgfdfnfbfffinnhhiiknikdbbjgddginnnnnn","nnnnnnkgfaafnfbghiinnhhiknkkdbbbjgaadginnnnn","nnnnnnkifddfnfbgknikkhiknkkdbbbbjgddfgknnnnn","nnnnnnnkiffgnfbgddkiiiknkkdbbbbbjgffgknnnnnn","nnnnnnnnkifgnfbdbbdddknkkdbbbbbbjgfiknnnnnnn","nnnnnnnnnkignfbbbbbbbadkdbbbbbbbjgiknnnnnnnn","nnnnnnnnnnkhnfbbbbbbbbbdbbbbbbbbjiknnnnnnnnn","nnnnnnnnnnnnnfdddddddddddddbbbbbjnnnnnnnnnnn","nnnnnnnnnnnnnjjjjjjjjjjjjjjjjjjjnnnnnnnnnnnn","nnnnnnnnnnnnnnnnkjjjjjjjjjjjknnnnnnnnnnnnnnn","nnnnnnnnnnnnnnnnkigfffddffgiknnnnnnnnnnnnnnn","nnnnnnnnnnnnnnnnnkifdaaadfiknnnnnnnnnnnnnnnn","nnnnnnnnnnnnnnnnnnkjfdddfiknnnnnnnnnnnnnnnnn","nnnnnnnnnnnnnnnnnnnkifffgknnnnnnnnnnnnnnnnnn","nnnnnnnnnnnnnnnnnnnnkhfgknnnnnnnnnnnnnnnnnnn","nnnnnnnnnnnnnnnnnnnnnkhknnnnnnnnnnnnnnnnnnnn","znnnnnnnnnnnnnnnnnnnnnknnnnnnnnnnnnnnnnnnnnz","zznnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnzz"]};
const MAP_PLANET = {"x":26,"y":163,"rows":["bzzzzmmmmmmmmmmmmmmmmmmmmmmmmmmmzzzz","zzzmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmzz","zzmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmz","zmmmmmmmmmmmmmkiggffffjmmmmmmmmmmmmm","mmmmmmmmmmmmjkigffdbbbbafjmmmmmmmmmm","mmmmmmmmmmkkjggffddbbbbbbbammmmmmmmm","mmmmmmmmmkjkgfffddddbbbbbbbbjmmmmmmm","mmmmmmmkjkjgfffddbbbbbbbbbbbbfmmmmmm","mmmmmmmkkiggffdddbdbbbbbbbbbbbjmmmmm","mmmmmmkjkhgffffddbdbbbbbbbbbbbakmmmm","mmmmmmkkigfffdddddbbbbbbbbbbbbbfmmmm","mmmmmkjkhffffffddddbbbbbbbbbbbbbjmmm","mmmmmjkkhfffddddddbbbbbbbbbbbbbbfmmm","mmmmmkkkigffdddddbbbbbbbbbbbbbbbdmmm","mmmmmjkkhgfffddddbbbbbbbbbbbbbbbbmmm","mmmmmkkkhgffddddaddbbbbbbbbbbbbbbmmm","mmmmmjkihfffddddddbbbbbbbbbbbbbbbmmm","mmmmmjkiggfffddddbbbbbbbbbbbbbbbfmmm","mmmmmkkkgffffddddddbbbbbbbbbbbbbjmmm","mmmmmmjkhfffffddddbbbbbbbbbbbbbbmmmm","mmmmmmkkigfffdddddddbbbbbbbbbbbjmmmm","mmmmmmkjkhfffffdddbbbbbbbbbbbbdmmmmm","mmmmmmmkjigfffddddbbbbbbbbbbbbkmmmmm","mmmmmmmmkkiffffdddbbbbbbbbbbdjmmmmmm","mmmmmmmmmkjigffffdbabbbbbbbjmmmmmmmm","mmmmmmmmmmkjiffffddbbbbbbdjmmmmmmmmm","mmmmmmmmmmmmkiifffddbbdjjmmmmmmmmmmm","zmmmmmmmmmmmmmmjjjjjjjmmmmmmmmmmmmmm","zzmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmz"]};
// the same planet as the Globe screen shows it (its palette is brighter): each pixel's colour from a capture of the real Globe screen (brightest scanline), '------' = not planet
const GLOBE_PLANET = {"x":26,"y":163,"rows":["b0c7e6------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------","------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------","------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------","------------------------------------------------------------------------------------6a3f28a35526d67b44d9e4f9e4eefeafc5e4536284e2a4536a4e46------------------------------------------------------------------------------","------------------------------------------------------------------------6a4e468b5424ae5528dd7645dbac52d9e5f9f0f9fec2daf05e6887f7f399feffd3f8ee9edaab52684d46------------------------------------------------------------","------------------------------------------------------------653e288a54248c5525d67a43d67c44d4b451dbac52f0f9fef0f9fed8e4f65a7087fefb96feffd3fefc92feffd3feffd2f7f89b------------------------------------------------------","------------------------------------------------------6a3b296a4e468a5425d67c43dbac52dbac52d4b451f2d85bf0f9fef0f9fee4ecfd606b86fefc96fefc90fefc91feffd3feffd2feffddfeffd36a4e46------------------------------------------","------------------------------------------653e286a4e459151258a5424d67b43dbac52dbac52dbae52f1e25bf2d85bf0f9fef0f9fee4ecfd606b86fdfd8cfefc91fefc91feffd2fefd93feffddfeffd3f8f4a1dbac52------------------------------------","------------------------------------------663f288a5424915125d67a43d67b43dbac52dcae52f2d85af1e25bf2d85af8ed9ef2d85df8ee9efdfc90fdfd8cfefc91fefc91feffd3feffd3feffddfeffd3f8f4a1feffd3694e46------------------------------","------------------------------------653e286a4e468b5424b45028d67a43dbac52dbac52dcae52f2d85af1e25bf2d85af8ee9ef2d85df8ee9efefc91fdfd8cfefc91fefc91feffd3feffd3feffddfeffd3f8f4a1feffd3f7f4a0643d27------------------------","------------------------------------663e288b5425ae5429ce7f41d67a43dbac52dcad52f2d85af2d85af1e25bf2d85af8ee9ef8ee9ef8ee9ef8ee9ef8e8a4f8ee9efefc90fefc92feffd3feffddfeffd3feffd3f8f4a1f7f4a0dbad5f------------------------","------------------------------653e286a4e468b5425ae5429dd7645dbac52dbac52dcad52f2d85af2d85af1e25bf2d85af2d85bf8ee9ef8ee9ef8ee9ef8e8a4f8ee9efefc90fefc92feffd3feffddfeffd3feffd3feffd3f8f4a1f6f4a0bfe7ed------------------","------------------------------6a4e468a54248b5425ae5429dd7645dbac52dbac52f2d85af2d85af2d85af1e25bf2d85af2d85bf8ee9ef8ee9ef8ee9ef8e8a4fefc91fefc90fefc90fefc92feffddfeffd3feffd3feffd3f8f4a2fefed1d4b451------------------","------------------------------6a4e468a54248b5425ae5429ce7f41dbac52dbac52f2d85af2d85af2d85af2cd5af2d85af2d85bf8ee9ef8ee9ef8ee9ef7f399fdfc90fdfc90fdfc90fdfc92feffddfeffd3feffd3feffd3f8f4a2feffd2f9f0a7------------------","------------------------------8ba4ce8ca4ce9fb8dca4b6d9ce7f41dbac52dbac52f2d85af2d85af1d559ab341eb23920ce4326ce4326ce4326b23920ab341ea2341d742413b23920a1341dfdfb96feffd3feffd3feffd3f8f4a2feffd2f9f0a7------------------","------------------------------8ba4ce8ca4ce9fb8dca4b6d9dd7645dbac52dbac52ce4326ce4326b23920ab341e521a0d742413ce4326b23920a2341d99341c742413b23920b23920feffd2fefc96feffd39fb8dc9fb8dc8ba4ce8ba3ce7e89c6------------------","------------------------------8ba4ce8ca4ce9fb8dca4b6d9dd7645dbac52dbac52ce4326b23920a2341dab341ea2341da2341dce4326a2341da1341d7a2414b23920b23920fdfc90feffd2fefc96feffd39fb8dc9fb8dc8ba4ce8ba3ce7e89c6------------------","------------------------------8ba4ce8ca4ce9fb8dca4b6d9dd7645dbac52dbac52a3371fdbad52f1d459ab341ea2341da2341da2341da1341d722413bc3922b23920fdfc90fefc90fefd93feffc9feffd39fb8dc9fb8dc8ba4ce8ba3ce7e89c6------------------","------------------------------8ba4ce8ba4ce9fb8dca1b5d8dd7645dbac52dbac52dcad52f2d85af2d85af2cd5af2d85af2d75aa2341d732413b03820bc3922f8ee9efefc91feffd2fefd93feffddfeffd3feffd3f8f4a2feffd2f8f2a07e89c6------------------","------------------------------------8a54248b5425ae5429dd7645dbac52dbac52dcad52f2d85af2d85af1e25bf2d85af2d85bf8ee9ef6ed9eb03820f8e8a4fefc91fefc91feffd2feffd3feffddfeffd3feffd3feffd3feffd3f6f4a0------------------------","------------------------------------6a4e468b5424ae5528dd7645dbac52dbac52dcad52f2d85af0d65af1e25bf2d85af2d85bf8ee9ef6ed9ef8ee9ef8e8a4fefc91fefc90fefc92feffd3feffddfeffd3feffd3feffd3feffd3f6f4a0------------------------","------------------------------------663e288a54248c5425b45028d67a43dbac52dcad52f2d85af0d65af1e25bf2d85af2d85bf8ee9ef8ee9ef8ee9ef8e8a4fefc91fefc90fefc92feffd3feffddfeffd3f8f4a1feffd3fefed2------------------------------","------------------------------------------6a4e468b5424b45028d67a43dbac52dbac52dcae52f0d65af1e25bf2d85af2d85bf8ee9ef8ee9ef8ee9efdfd8cfefc90fefc90fefc90fefc92feffddfeffd3f8f4a1feffd3daab52------------------------------","------------------------------------------------6c4e45915125d67a43dbac52dbac52dcae52f0d65af1e25bf2d85af0f9fef0f9fee3eefd5a7087fefc96fefc90fefc90fefc92feffd2feffddfeffd3f8f4a1f8f4a1------------------------------------","------------------------------------------------------9151258a5424d67a43d67c43dbac52dbae52f1e25bdbac52f0f9fef0f9fee3eefd5a7087fefb96fefc91feffd3feffd3feffd2f9f0a7f8f4a1------------------------------------------------","------------------------------------------------------------6a4e468a5425d67c43dbac52dbac52e2a453dbac52f0f9fef0f9fed6e2f85a7087fefb96fefc91feffd3feffd3feffd2f9f0a7------------------------------------------------------","------------------------------------------------------------------------8c5525d67a43d67c44d4b451dbac52d9e5f9f0f9fec2d9ee5a7087fefb96fdfc90feffd3f8f3a0------------------------------------------------------------------","------------------------------------------------------------------------------------------dd7645dbac52d9e5f8e4edfeaec6e65e6887f7f399------------------------------------------------------------------------------------","------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------"]};
// letters a-l = the map screen's palette entries 20-31 (yellow to dark purple), m black, n navy / dark outline, z = frame (not drawn); the grids are the real capture's pixels matched to those entries
const MAP_PAL = [[250, 230, 109], [255, 255, 153], [255, 246, 85], [255, 218, 109], [255, 182, 0], [218, 145, 40], [226, 97, 40], [182, 64, 0], [145, 72, 0], [109, 72, 60], [109, 56, 32], [72, 0, 60]];
export const PANELDATA = P;
export const PANEL = { w: 320, h: 48 + TOP, top: TOP };

function put(ctx, k, x, y, pal, off = 239, idx = null) {
  const [w, h] = P.sizes[k], px = sprites[k], im = new ImageData(w, h);
  for (let i = 0; i < px.length; i++) { const v = px[i]; if (!v) continue; if (idx) { const X = x + i % w, Y = y + Math.floor(i / w); if (X >= 0 && X < 320 && Y >= 0 && Y < idx.h) idx[Y * 320 + X] = v; } const c = pal[v - off] || [255, 0, 255]; im.data[i * 4] = c[0]; im.data[i * 4 + 1] = c[1]; im.data[i * 4 + 2] = c[2]; im.data[i * 4 + 3] = 255; }
  const t = document.createElement('canvas'); t.width = w; t.height = h; t.getContext('2d').putImageData(im, 0, 0); ctx.drawImage(t, x, y);
}
const width = s => { let n = 0; for (const ch of s) n += FONT[ch.charCodeAt(0)] || 4; return n; };
// DNCHAR.BIN = 256 width bytes, then the tall font (128 glyphs x 9 bytes, at 256) and then the compact menu font (128 glyphs x 7 bytes, at 1408:
// a blank row, five rows of letter, a blank row). The menu draws the compact one (seg000:d12f: glyph = 7 * char). Found by matching the real panel's pixels.
// advance of a compact glyph = its widest column + 1 (the table in the file is the tall font's: its 'm' and 'w' are 8 wide)
const GW = Array.from({ length: 128 }, (_, c) => { let cols = 0; for (let r = 0; r < 7; r++) { const b = FONT[1408 + c * 7 + r]; for (let k = 0; k < 8; k++) if (b & (0x80 >> k)) cols = Math.max(cols, k + 1); } return cols ? cols + 1 : null; });
function text(ctx, s, x, y, col, bg = null) {
  ctx.fillStyle = col;
  for (const ch of s) { const c = ch.charCodeAt(0) & 127;
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(x, y, GW[c] ?? (FONT[c] || 4), 7); ctx.fillStyle = col; }   // DNVGA 1bf5: with a background colour (bh != 0) the whole glyph cell is painted
    for (let r = 0; r < 7; r++) { const b = FONT[1408 + c * 7 + r]; for (let k = 0; k < 8; k++) if (b & (0x80 >> k)) ctx.fillRect(x + k, y + r, 1, 1); } x += GW[c] ?? (FONT[c] || 4); }
}
/** The compact font the menu and the results screen use (7 rows: a blank row, five rows of letter, a blank row). */
export const smallText = (ctx, s, x, y, col, bg) => text(ctx, s, x, y, col, bg);
/** The width of s in that compact font (the glyph advances GW). */
export const smallWidth = s => { let n = 0; for (const ch of s) { const c = ch.charCodeAt(0) & 127; n += GW[c] ?? (FONT[c] || 4); } return n; };
const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;

/** Where the four compass arrows (11x11 sprites 29-32) go, as [x, y] in panel pixels. Outdoors the dotted ring (sprite 34: its dots are at x 7-31, y 9-20 of the sprite) is drawn
 *  at (254, 11), centred in the window, and the arrows are placed round it; in rooms the solid ring (sprite 33) carries its own arrows at fixed places. */
export function compassArrows(room) {
  return room ? { up: [269, 10], right: [283, 20], down: [269, 29], left: [254, 20] }
              : { up: [269, 11], right: [283, 20], down: [269, 29], left: [254, 20] };   // from the real outdoor compass: the ring is centred in the window, the up arrow ends at its top edge, the down arrow starts just inside its lower half
}

/** Draws the panel into a 320x64 canvas (48 rows of panel + 16 above for the ornament).
 *  o = { theme, rows: [labels], sel, day, icons: [portrait sprite numbers or null], bust: 0..10 }. Returns the row rectangles in panel pixels. */
/** OURS: panel sprite k (ICONES) drawn in a theme's colours on its own canvas - the remaster's map buttons take their metal texture from it. */
export function panelSprite(k, theme = 'map') { const [w, h] = P.sizes[k]; const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; put(x, k, 0, 0, P.themes[theme] || P.themes.map, 239); return c; }
export function drawPanel(cv, o) {
  const p3 = o.crt && P3_OK, src = document.createElement('canvas'); src.width = PANEL.w; src.height = PANEL.h;
  const x = src.getContext('2d'); x.imageSmoothingEnabled = false;
  const th = o.pal || P.themes[o.theme] || P.themes.map, y0 = TOP;
  put(x, 1, 92, y0, th, 239, o.idx); put(x, 2, 136, y0, th, 239, o.idx); put(x, o.left ?? 0, 0, y0, th, 239, o.idx); if (o.curl) put(x, o.curl, 27, y0 + 6, th); put(x, 3, 228, y0, th, 239, o.idx);
  const L = Object.assign({ s14: [92, 0], s15: [126, -3], head: [150, -14], s27: null }, o.layout);   // positions found by matching five captures with the same panel over different scenery (error 96 -> 24)
  if (L.s14) put(x, 14, L.s14[0], y0 + L.s14[1], th);
  if (L.s27) put(x, 27, L.s27[0], y0 + L.s27[1], th);
  if (L.s15) put(x, 15, L.s15[0], y0 + L.s15[1], th);
  put(x, 16 + (o.bust ?? 10), L.head[0], y0 + L.head[1], th);                                                       // the head-and-shoulders ornament (seg000:1797)
  // the menu: five rows of eight pixels in the dark box
  x.fillStyle = rgb(th[1]); x.fillRect(92, y0 + 6, 136, 42);   // the box's dark frame (the original has one; without it the page's black showed through at its edges)
  x.fillStyle = rgb(th[3]); x.fillRect(93, y0 + 7, 134, 40);   // between the lines: colour 242 (the raw capture's thin lines)
  const rows = [];
  for (let i = 0; i < 5; i++) {
    const ry = y0 + 7 + i * 8, sel = (o.sel === i || (o.sel == null && o.mark === i)) && o.rows[i] != null;   // mark = the row for the current setting (the Mixer's music mode)
    x.fillStyle = sel ? (o.left === 9 ? 'rgb(218,124,52)' : rgb(th[11])) : rgb(th[4]); x.fillRect(93, ry + (i > 0 ? 1 : 0), 134, i > 0 ? 7 : 8);   // d4b4: each line filled with 0xF3; a highlighted one inverted (d4d6: 0xFA)
    
    if (o.rows[i] != null) text(x, o.rows[i], 98, ry + 1, o.left === 9 && !sel && !o.off?.[i] ? 'rgb(218,124,52)' : rgb(sel ? th[4] : o.off?.[i] ? th[6] : th[11]));   // d4c5-d4d6: 0xFA, greyed 0xF5, highlighted 0xF3 on 0xFA   // (the book's colour fix darkens the text, so its colour is chosen to come out as the original's)
    rows.push([93, ry - y0, 134, 8]);
  }
  // portraits (companions): the empty frame is sprite 64, the faces 65 + picture number, drawn with the character palette
  (o.left === 9 || o.left === 6 ? [] : o.icons || []).forEach((ic, i) => { const px = 35 + i * 23; put(x, 64, px, y0 + 30, th, 239); if (ic != null) put(x, 65 + ic, px, y0 + 30, P.pers, 0); });   // d763: the empty box (sprite 0x40) in both slots first, then the companion's portrait (0x41 + picture) over it
  // the dial and the day
  const d = String(o.day ?? '');   // (drawn after the sun and moon, below)
  // the compass: window with the four arrows
  if (o.left === 9) { const wi = x.getImageData(254, y0 + 9, 42, 33), wd = wi.data; for (let i = 0; i < wd.length; i += 4) if (!wd[i + 3]) wd[i + 3] = 255; x.putImageData(wi, 254, y0 + 9); }   // the window is dark, not see-through (the book's colour fix then makes it the original's brown-black)
  if (o.left === 9) { const t = document.createElement('canvas'); t.width = 320; t.height = PANEL.h; const tx = t.getContext('2d'); put(tx, 33, 255, y0 + 11, th); const id = tx.getImageData(0, 0, 320, PANEL.h), d = id.data; for (let yy = 0; yy < 30; yy++) for (let xx = 0; xx < 40; xx++) if (xx < 7 || xx > 32 || yy < 8 || yy > 21) { const i = ((y0 + 11 + yy) * 320 + 255 + xx) * 4; d[i] *= .62; d[i + 1] *= .62; d[i + 2] *= .62; } tx.putImageData(id, 0, 0); x.drawImage(t, 0, 0); }   // the four arrows are much darker in the original   // in the book the compass ring is drawn a pixel right and a row lower (measured against the original)
  else if (o.fly) { if (o.fly === 'steer') { put(x, 42, 258, y0 + 20, th); put(x, 43, 270, y0 + 18, th); put(x, 44, 283, y0 + 20, th); } }   // in flight (DS:1D1E / 1D72): nothing toward a place; over the desert the arrows ICONES 0x2A-0x2C at (258,172), (270,170), (283,172)
  else { const k = x.getImageData(253, y0 + 9, 44, 33), kd = k.data, c = th[1] || [16, 26, 56]; for (let i = 0; i < kd.length; i += 4) if (!kd[i + 3]) { kd[i] = c[0]; kd[i + 1] = c[1]; kd[i + 2] = c[2]; kd[i + 3] = 255; } x.putImageData(k, 253, y0 + 9);   // the window: what lies under the panel there is colour 240 (dark navy; light in a vision's palette, the user's capture)
    if (o.dot) put(x, 33, 254, y0 + 10, th); else put(x, o.open ? 35 : 34, 254, y0 + 11, th); }   // 3020-3073: rooms 33, a place's outside 34 (the bar along the top), the open desert 35 (dotted all round)                          // the compass window's ring: solid with a red dot in rooms, dotted outdoors
  if (o.dot && !o.noRed) {   // where you are: MODEL from the real capture (the dot's draw, DS:1BDC, is not decoded): an octagon 6 x 5 (the capture's ring is 5.5 px per game pixel across, the dot 35 px wide) near the ring's centre - bright red (255,42,18) edge, darker (209,33,15) inside, corners cut
    const G = ['.AAAA.', 'ABBBBA', 'ABBBBA', 'ABBBBA', '.AAAA.'], C = { A: 'rgb(255,42,18)', B: 'rgb(209,33,15)' };
    G.forEach((row, yy) => [...row].forEach((ch, xx) => { if (ch !== '.') { x.fillStyle = C[ch]; x.fillRect(270 + xx, y0 + 22 + yy, 1, 1); } })); }
  if (o.left !== 9 && o.left !== 6) { x.save(); x.beginPath(); x.rect(0, y0 + 20, 60, 16); x.clip();   // the sun and moon stay above the date and the dome's horizon
    const [sx, sy, mx, my] = SUNMOON[(o.hour ?? 4) & 15]; if (sx) put(x, 74, sx, y0 + sy - 152, th); if (mx) put(x, 75, mx, y0 + my - 152, th); x.restore(); }   // the sun and the moon cross the dial (seg000:1a34, table at DS:1e7e)
  if (o.left !== 9 && o.left !== 6) { let w = -1; for (const ch of d) w += GW[ch.charCodeAt(0)] ?? 5; text(x, d, Math.round(18 - w / 2), y0 + 38, rgb(th[15])); }   // centred under the dome (x = 18 in the real recording)
  if (o.left === 6) {   // the map's planet and compass, taken pixel for pixel from a capture of the real game (game pixel = (capture - 28) / 5.83 across, (capture - 86) / 6.98 down), quantised to a few colours
    x.fillStyle = '#000'; x.beginPath(); x.ellipse(44, y0 + 25.5, 23.5, 18.5, 0, 0, 7); x.fill();   // the black socket: measured on the capture, 21 to 67 across, centred at x=44 (the piece's own hole is a pixel left and two narrower)
    // (the map panel's colour filter in game.html maps ours to the capture's colours, so the capture's colours are put through its inverse here)
    const grid = (G, navy) => { G.rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) { const ch = row[i]; if (ch === 'z') continue;
        const inBox = G === MAP_COMPASS && i > 12 && i < 32 && j > 9 && j < 22, EAGLE = { h: [203, 64, 37], i: [172, 55, 32], k: [150, 42, 26] };
        const base = ch === 'm' ? [0, 0, 0] : ch === 'n' ? navy(i, j) : MAP_PAL[ch.charCodeAt(0) - 97], capt = inBox && EAGLE[ch];   // (the eagle is a deep red in the capture: its measured colours are used as they are)
        const p = capt || base;   // the capture's colours (the shader dims the palette), put through the inverse of the map panel filter
        x.fillStyle = `rgb(${p[0]},${p[1]},${p[2]})`; x.fillRect(G.x + i, y0 + G.y - 152 + j, 1, 1); } }); };
    grid(MAP_PLANET, () => [0, 0, 0]);
    if (o.globe) {   // the Globe screen: the compass arrows sit round the planet (left), the red eagle on it, and the compass window holds just the yellow rectangle (it puts the globe back in the middle)
      const cap = base => base;
      // the Globe screen's own panel elements (DS:1dc6, seg000:b844): the metal arrows ICONES 49-52 (up, right, down, left) and the red eagle 53 on the planet
      GLOBE_PLANET.rows.forEach((row, j) => { for (let i = 0; i < row.length / 6; i++) { const hx = row.slice(i * 6, i * 6 + 6); if (hx[0] === '-') continue;
        const c = [0, 2, 4].map(o => parseInt(hx.slice(o, o + 2), 16)); x.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; x.fillRect(GLOBE_PLANET.x + i, y0 + GLOBE_PLANET.y - 152 + j, 1, 1); } });
      for (const [k, ax, ay] of [[49, 38, 159], [50, 54, 168], [51, 38, 183], [52, 20, 168]]) put(x, k, ax, y0 + ay - 152, th);
      { const R = [], E = { 12: [203, 64, 37], 10: [172, 55, 32], 11: [150, 42, 26], 4: [112, 32, 20], 6: [84, 22, 14] }; for (const v in E) R[v] = E[v]; put(x, 53, 36, y0 + 172 - 152, R, 0); }   // the eagle in the capture's reds
      x.fillStyle = 'rgb(16,26,56)'; x.fillRect(253, y0 + 9, 44, 33);
      const box = (gx, gy, w, h, col) => { const c = cap(col); x.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; x.fillRect(gx, y0 + gy - 152, w, h); };
      put(x, 41, 266, y0 + 171 - 152, MAP_PAL.map(cap), 20);   // the yellow rectangle is ICONES 41 (the map colours 20-25)
    } else { x.fillStyle = 'rgb(16,26,56)'; x.fillRect(253, y0 + 9, 44, 33); grid(MAP_COMPASS, (i, j) => (i > 12 && i < 32 && j > 9 && j < 22) ? [60, 18, 8] : [16, 26, 56]);
      const ex = o.exits || {}, off = (gx, gy, w, h) => { x.fillStyle = 'rgb(16,26,56)'; x.fillRect(gx, y0 + gy - 152, w, h); };   // a way that is not open (the map's edge) has its triangle blanked
      if (!ex.up) off(266, 162, 19, 8); if (!ex.down) off(266, 184, 19, 9); if (!ex.left) off(257, 171, 8, 13); if (!ex.right) off(285, 171, 8, 13); } }
  if (o.orniCompass) {   // the cockpit (seg000:42e9) keeps the plain panel (book, date) but its compass window holds the map's red ornithopter and orange triangles: the map's compass in the capture's own colours
    const EAGLE = { h: [203, 64, 37], i: [172, 55, 32], k: [150, 42, 26] }; x.fillStyle = 'rgb(16,26,56)'; x.fillRect(253, y0 + 9, 44, 33);
    MAP_COMPASS.rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) { const ch = row[i]; if (ch === 'z') continue; const inBox = i > 12 && i < 32 && j > 9 && j < 22;
      const p = inBox && EAGLE[ch] ? EAGLE[ch] : ch === 'm' ? [0, 0, 0] : ch === 'n' ? (inBox ? [60, 18, 8] : [16, 26, 56]) : MAP_PAL[ch.charCodeAt(0) - 97];
      x.fillStyle = `rgb(${p[0]},${p[1]},${p[2]})`; x.fillRect(MAP_COMPASS.x + i, y0 + MAP_COMPASS.y - 152 + j, 1, 1); } }); }
  const AR = compassArrows(!!o.dot); [[29, 'up'], [30, 'right'], [31, 'down'], [32, 'left']].forEach(([k, dir]) => { if (o.exits?.[dir] && o.left !== 9 && o.left !== 6 && !o.orniCompass && !o.fly) put(x, k, AR[dir][0], y0 + AR[dir][1], th); });   // open ways light up
  { // pin-holes in the frame (the page's black showed through, as with the ornithopter): each takes its left or right neighbour's colour; the compass window is left alone
    const im = x.getImageData(0, y0 + 1, 320, 47), dd = im.data;
    for (let yy = 0; yy < 47; yy++) for (let xx = 0; xx < 320; xx++) { if (xx >= 252 && xx <= 297 && yy >= 8) continue; const i = (yy * 320 + xx) * 4; if (dd[i + 3]) continue; const j = xx > 0 && dd[i - 1] ? i - 4 : xx < 319 && dd[i + 7] ? i + 4 : -1; if (j >= 0) { dd[i] = dd[j]; dd[i + 1] = dd[j + 1]; dd[i + 2] = dd[j + 2]; dd[i + 3] = 255; } }
    x.putImageData(im, 0, y0 + 1); }
  // drawn at 3x across and 3.6x down (the DOS 4:3 shape) with plain pixel replication here, so the browser has nothing left to smooth
  const S = o.scale || 1, ow = PANEL.w * S, oh = Math.round(PANEL.h * S * 1.2);
  const big = document.createElement('canvas'); big.width = ow; big.height = oh; const bx = big.getContext('2d'); bx.imageSmoothingEnabled = false; bx.drawImage(src, 0, 0, ow, oh);
  cv.width = ow; cv.height = oh;
  const dx = cv.getContext('2d', p3 ? { colorSpace: 'display-p3' } : undefined); dx.imageSmoothingEnabled = false; dx.clearRect(0, 0, ow, oh); dx.drawImage(p3 ? crtCanvas(big) : big, 0, 0);
  return rows;
}

// The palace plan (seg000:18ee ui_draw_palace_plan, 1948): a window over the right half of the picture (x 160-319, y 0-115) with the plan (PALPLAN sprite 0)
// at (182, 12). Eleven rooms (rooms 2-12) each have a place for little crosses: people (sprite 2, up to 5) and, on a second row, your companions; your own room
// gets the red dot (sprite 1). Offsets of the rooms from the plan's corner, from the table at DS:1426.
const PLAN_ROOMS = [[29, 65], [85, 49], [29, 33], [57, 17], [57, 65], [29, 49], [1, 49], [29, 1], [29, 17], [57, 49], [1, 65]];
/** counts[r] = { people, companions } for room r (2..12); here = your room number. Returns a 320x152 canvas (transparent outside the window). */
export function drawPlan(pal, counts, here, crt) {
  const src = document.createElement('canvas'); src.width = 320; src.height = 152; const x = src.getContext('2d'); x.imageSmoothingEnabled = false;
  x.fillStyle = rgb(pal[2]); x.fillRect(160, 0, 160, 116); x.strokeStyle = rgb(pal[8]); x.lineWidth = 1; x.strokeRect(160.5, 0.5, 159, 115);
  const draw = (k, dx, dy, colour) => { const [w, h] = P.plan[k], px = planSprites[k], im = new ImageData(w, h); for (let i = 0; i < px.length; i++) { if (!px[i]) continue; const c = colour || pal[px[i] - 239] || [255, 0, 255]; im.data.set([c[0], c[1], c[2], 255], i * 4); } const t = document.createElement('canvas'); t.width = w; t.height = h; t.getContext('2d').putImageData(im, 0, 0); x.drawImage(t, dx, dy); };
  const ox = 182, oy = 12; draw(0, ox, oy);
  PLAN_ROOMS.forEach(([tx, ty], i) => {
    const r = i + 2, c = counts[r] || { people: 0, companions: 0 };
    for (let k = 0; k < Math.min(5, c.people); k++) draw(2, ox + tx + 3 + 4 * k, oy + ty + 2);
    for (let k = 0; k < Math.min(5, c.companions); k++) draw(2, ox + tx + 3 + 4 * k, oy + ty + 9);
    if (r === here) draw(1, ox + tx + 12, oy + ty + 5, [200, 20, 20]);
  });
  const cv = document.createElement('canvas'); cv.width = 320; cv.height = 152; cv.className = 'pic';
  cv.getContext('2d').drawImage(src, 0, 0); return cv;
}

// The book page (seg000:b039): parchment tile (BOOK sprite 3) with the speaker's film strip, a drop cap (sprites 5-13 = A D E L O P S T U) beginning the text,
// the text in the tall font justified between x 60 and 268 in lines 10 rows apart, an ornament (sprite 4) and the page number. Measured on a real capture.
const bookImg = {};
export async function loadBookArt() {
  for (let k = 3; k <= 25; k++) if (!bookImg[k]) { const im = new Image(); im.src = asset(`assets/img/BOOK_${String(k).padStart(3, '0')}.png`); try { await im.decode(); bookImg[k] = im; } catch {} }
}
const tall = (x, ch, px, py, col) => { const c = ch.charCodeAt(0) & 127; x.fillStyle = col; for (let r = 0; r < 9; r++) { const b = FONT[256 + c * 9 + r]; for (let k = 0; k < 8; k++) if (b & (0x80 >> k)) x.fillRect(px + k, py + r, 1, 1); } };
const tw = ch => FONT[ch.charCodeAt(0) & 127] || 4;
const CAPS = 'ADELOPSTU';
export function drawBookPage(text, strip, page, crt, title = '') {
  const cv = document.createElement('canvas'); cv.width = 320; cv.height = 152; cv.className = 'pic'; const x = cv.getContext('2d'); x.imageSmoothingEnabled = false;
  const t = bookImg[3]; if (t) for (let yy = 0; yy < 152; yy += t.height) for (let xx = 0; xx < 320; xx += t.width) x.drawImage(t, xx, yy);
  const sp = strip >= 0 ? bookImg[14 + strip] : null; if (sp) for (let k = 0; k < 3; k++) x.drawImage(sp, 5, 4 + 12 * k);   // the film strip only on pages with a clip
  let body = text.trim(), capK = CAPS.indexOf(body[0].toUpperCase()), left = 60, right = 268, y0 = 31;
  const lines = []; let cur = [], w = 0, first = true;
  if (capK >= 0 && bookImg[5 + capK]) body = body.slice(1);
  let capW = 38; if (capK >= 0 && bookImg[5 + capK]) { const im = bookImg[5 + capK], t = document.createElement('canvas'); t.width = im.width; t.height = im.height; const tc = t.getContext('2d'); tc.drawImage(im, 0, 0); const d = tc.getImageData(0, 0, im.width, im.height).data; capW = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) capW = Math.max(capW, (i >> 2) % im.width + 1); capW += 2; }   // the text starts just after the letter's drawn part
  let lineStart = capK >= 0 ? left + capW : left, avail = right - lineStart, line = []; const flush = (last) => { lines.push({ words: line, last, x: lineStart, avail }); line = []; w = 0; lineStart = left; avail = right - left; };
  const paras = body.split('\n').map(q => q.split(/\s+/).filter(Boolean)).filter(q => q.length);
  paras.forEach((pw, pi) => { if (pi && line.length) flush(true); for (const wd of pw) { const wl = [...wd].reduce((a, c) => a + tw(c), 0), sp = 5; if (line.length && w + sp + wl > avail) flush(false); w += (line.length ? sp : 0) + wl; line.push(wd); } });
  if (line.length) flush(true);
  y0 = 31 + 5 * (9 - lines.length);   // the text block is centred: five rows per line fewer (measured on the real recording)
  const col = 'rgb(24,12,4)';
  if (capK >= 0 && bookImg[5 + capK]) { const im = bookImg[5 + capK], t = document.createElement('canvas'); t.width = im.width; t.height = im.height; const tc = t.getContext('2d'); tc.drawImage(im, 0, 0); const d = tc.getImageData(0, 0, im.width, im.height).data; let bot = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) bot = Math.max(bot, Math.floor((i >> 2) / im.width)); x.drawImage(im, left, y0 + 8 - bot); }   // the letter's lowest row sits on the first line's bottom row
  lines.forEach((ln, i) => {
    const wl = ln.words.map(wd => [...wd].reduce((a, c) => a + tw(c), 0)), tot = wl.reduce((a, b) => a + b, 0), gap = !ln.last && ln.words.length > 1 ? (ln.avail - tot) / (ln.words.length - 1) : 5;
    let px = ln.x; ln.words.forEach((wd, k) => { let cx = px; for (const c of wd) { tall(x, c, Math.round(cx), y0 + 10 * i, col); cx += tw(c); } px += wl[k] + gap; });
  });
  if (bookImg[4]) x.drawImage(bookImg[4], 146, Math.round(131 - 2.5 * (9 - lines.length)));
  if (title) { let tx = 306 - [...title].reduce((a, c) => a + tw(c), 0); for (const c of title) { tall(x, c, tx, 139, col); tx += tw(c); } }   // the topic, bottom right
  const pn = String(page); let px = 316 - pn.length * 6; for (const c of pn) { tall(x, c, px, 2, col); px += 6; }
  x.fillStyle = 'rgb(78,28,16)'; x.fillRect(0, 151, 320, 1);   // the page's last row is dark red, then the panel's own black row (measured on the real capture: tan, one dark red row, one black row, golden frame)
  return cv;
}

/** The page being turned (seg000:b1af): ICONES sprite 10 or 11 (31x29) drawn at (158, 27) of the picture; forward shows 10 then 11, back 11 then 10, 10 ticks each. */
export function pageCurl(k, pal) { const cv = document.createElement('canvas'); cv.width = 320; cv.height = 152; cv.className = 'pic'; put(cv.getContext('2d'), k, 158, 27, pal); return cv; }

/** One frame of the page peel (the original's page-turn transition): the page A being lifted from the bottom-right, B coming up under it, and A's back folded over
 *  along the 45-degree (on screen) diagonal x + 1.2 y = c. c runs about 500 (nothing lifted) to 0 (all lifted). Drawn at the game's own 320x152 so nothing is resampled
 *  except the mirrored flap. The flap is the parchment greyed (measured on the real recording: about 0.91, 0.95, 1.13 of the page colour). */
let parch = null;
function parchment() {
  if (parch) return parch; const t = bookImg[3]; if (!t) return [187, 160, 98];
  const c = document.createElement('canvas'); c.width = t.width; c.height = t.height; const x = c.getContext('2d'); x.drawImage(t, 0, 0); const d = x.getImageData(0, 0, t.width, t.height).data; let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } return parch = [r / n, g / n, b / n];
}
export function peelFrame(A, B, c) {
  const o = document.createElement('canvas'); o.width = 320; o.height = 152; o.className = 'pic'; const x = o.getContext('2d'); x.imageSmoothingEnabled = false;
  x.drawImage(A, 0, 0);
  const K = 1.2, W = 320, H = 152;
  x.save(); x.beginPath(); x.moveTo(c, 0); x.lineTo(W, 0); x.lineTo(W, H); x.lineTo(0, H); x.lineTo(0, c / K); x.closePath(); x.clip(); x.drawImage(B, 0, 0); x.restore();   // the vacated side: x + 1.2 y > c
  x.save(); x.beginPath(); x.moveTo(0, 0); x.lineTo(c, 0); x.lineTo(0, c / K); x.closePath(); x.clip();
  const [pr, pg, pb] = parchment();
  x.setTransform(0, -1 / K, -K, 0, c, c / K); x.fillStyle = `rgb(${Math.round(pr * .91)},${Math.round(pg * .95)},${Math.min(255, Math.round(pb * 1.13))})`; x.fillRect(0, 0, W, H);
  if (A.dataset?.cover) x.drawImage(A, 0, 0); else { x.globalCompositeOperation = 'darken'; x.drawImage(A, 0, 0); } x.restore();   // the old page's back, mirrored across the fold
  return o;
}

// The Mixer Panel (seg000 mixer screen; MIXR sprites in the room's panel colours): the big panel (sprite 0, 210x142) at (40, 2) of the picture; on top the three slider handles
// (sprite 2), the knobs under them (sprites 3-27 by value), and the selected language and subtitle labels (even sprites 28-52; the panel itself already shows all as plain text).
// Positions found by matching the label sprites inside sprite 0 (exact) and the user's capture (sliders, knobs).
export const MIXER = { x: 40, y: 2, tracks: [11, 49, 87], top: 28, span: 62,
  langs: [[28, 29, 39], [34, 35, 46], [30, 31, 53], [32, 33, 60], [36, 37, 67], [38, 39, 74], [40, 41, 81]], subs: [[44, 45, 109], [46, 47, 116], [48, 49, 123]], labelX: 134, test: [43, 119, 52, 11] };
export function drawMixer(pal, st) {
  const cv = document.createElement('canvas'); cv.width = 320; cv.height = 152; cv.className = 'pic'; const x = cv.getContext('2d'); x.imageSmoothingEnabled = false;
  const putM = (k, px, py) => { const [w, h] = P.mixr[k], b = mixr[k], im = new ImageData(w, h); for (let i = 0; i < b.length; i++) { const v = b[i]; if (!v) continue; const c = pal[v - 239] || pal[pal.length - 1]; im.data[i * 4] = c[0]; im.data[i * 4 + 1] = c[1]; im.data[i * 4 + 2] = c[2]; im.data[i * 4 + 3] = 255; } const t = document.createElement('canvas'); t.width = w; t.height = h; t.getContext('2d').putImageData(im, 0, 0); x.drawImage(t, MIXER.x + px, MIXER.y + py); };
  putM(0, 0, 0);
  MIXER.tracks.forEach((tx, i) => { const t = st.vol[i]; putM(2, tx, Math.round(MIXER.top + (1 - t) * MIXER.span)); putM(3 + Math.round((1 - t) * 24), tx + 5, 102); });
  const [sl, , ly] = MIXER.langs[st.lang]; putM(sl, MIXER.labelX, ly);
  const [ss, , sy] = MIXER.subs[st.sub]; putM(ss, MIXER.labelX, sy);
  return cv;
}

/** The tall menu font (the one the book and the map's boxes use): draw a string, return its width. */
export function tallText(ctx, s, px, py, col) { let cx = px; for (const ch of s) { tall(ctx, ch, Math.round(cx), py, col); cx += tw(ch); } return cx - px; }
export const tallWidth = s => [...s].reduce((a, c) => a + tw(c), 0);
