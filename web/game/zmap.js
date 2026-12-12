// The Dune Map's zoomed map, ported from the game's VGA driver (DNVGA entry 29 at 1F4C, called by DNCDPRG seg000:b6c3 with [46EB] bit 0x80):
// 36 map rows from the centre row - 18 down; each row's bytes around the centre x word become levels 16 * (byte & 15) + 8 (2025), four pixels a byte
// stepping a quarter of the way to the next level; three rows are blended between each pair of map rows, the wider row's pixels skipped at the
// rate of the rows' width difference (2123 north of the equator, 2153 south: the sphere); the planet's rim near the poles comes from the driver's
// table at 8EF (22A0); every pixel is then palette entry 16 + (level >> 4) (2343), written to the rectangle (4,4)-(316,148).
// Checked byte for byte against the driver itself run in the emulator (tools/zmap_check: the same nine views).

// the driver's bytes at CS:08EF: the rim pattern (8 levels), then per pole row four (left width, interior half width) pairs: north from 08F7, south from 092F
const EDGE = [192,144,128,112,112,128,144,192,5,151,3,153,2,154,1,155,16,140,13,143,11,145,8,148,28,128,25,131,22,134,18,138,44,112,39,117,36,120,32,124,63,93,57,99,52,104,48,108,89,67,81,75,74,82,68,88,138,18,119,37,107,49,97,59,1,155,2,154,3,153,5,151,8,148,11,145,13,143,16,140,19,137,22,134,25,131,28,128,32,124,36,120,39,117,44,112,48,108,52,104,57,99,63,93,68,88,74,82,81,75,89,67,97,59,107,49,119,37,138,18];
const E0 = 0x8ef, CENTRE = 0x62fc;   // MAP offset of the equator's start ([DCFE])
const s8 = v => (v & 0x80 ? (v & 0xff) - 256 : v & 0xff);
const lvl = b => (b * 16 + 8) & 0xff;

/** map: MAP bytes; tab: DataView of TABLAT.bin (big-endian words: offset, width); row: centre row ([197E], -75..75); xw: centre x word ([197C]).
 *  Returns a 320x200 array of palette indices (0 where nothing is drawn); with `levels`, also each pixel's level (0-255) before it is cut to one. */
export function zoomedMap(map, tab, row, xw, levels = null) {   // levels (OURS, HD sprites): a 320x200 array to receive each pixel's level before 2343 cuts it to a colour
  const scr = new Uint8Array(320 * 200), B = new Uint8Array(0x1000), M = i => map[i] ?? 0;
  const off = e => tab.getUint16(e * 8), wid = e => tab.getUint16(e * 8 + 2);
  let out = 0x504, t1b9, t1bb;   // t1bb: the first pole row, as an entry number; t1b9: its table in EDGE
  // 2025: one map row into the buffer at dst (cx = the row's offset from the equator's start, signed; w = its width)
  const emit = (cx, w, dst) => {
    let si = CENTRE + cx; const bx2 = 2 * w, prod = xw * bx2, p = Math.floor(prod / 65536), frac = (prod & 0xffff) >> 14;
    let di = dst - frac, ax, cnt, rest, al;
    const put = v => { B[di++] = v & 0xff; };
    const step = dh => { const d = s8(dh - al) >> 2; if (!d) { put(al); put(al); put(al); put(al); } else { const a1 = al + d; put(al); put(a1); put(a1 + d); put(a1 + 2 * d); } al = dh; };
    if (bx2 < 0x58) { di += (0x58 - bx2) * 2; ax = p - (bx2 >> 1); if (ax < 0) ax += bx2; rest = ax + 1; cnt = bx2 - ax; }
    else { ax = p - 0x2c; if (ax < 0) ax += bx2; const bxr = bx2 - ax; const c = 0x59 - bxr;
      if (c < 0) { si += ax; al = lvl(M(si - 1)); for (let k = 0; k < c + bxr; k++) step(lvl(M(si++))); return; }
      cnt = bxr; rest = c; }
    const s0 = si; si += ax; al = lvl(M(si - 1)); for (let k = 0; k < cnt; k++) step(lvl(M(si++)));   // to the row's end, then on from its start (209e)
    si = s0; for (let k = 0; k < rest; k++) step(lvl(M(si++)));
  };
  // 2123 / 2153: the three rows between line L0 (0x13c) and L4 (0x77c), 400 bytes apart; src = the narrower row, wide = the wider
  const blend = (wNarrow, wWide, north, pole) => {
    const f = Math.floor(((wWide - wNarrow) & 0xffff) * 65536 / wNarrow) & 0xffff;
    const L = [0x13c, 0x13c + 400, 0x13c + 800, 0x13c + 1200, 0x13c + 1600];
    const src0 = north ? L[0] : L[4], wide0 = north ? L[4] : L[0], near0 = north ? L[1] : L[3], mid0 = L[2], far0 = north ? L[3] : L[1];
    const a4 = ((f >> 2) + 0x80) >> 8 & 0xff, a2 = ((f >> 1) + 0x80) >> 8 & 0xff, a34 = (((f >> 1) + (f >> 2)) + 0x80) >> 8 & 0xff;
    // right half (2183-2209), then the left half going back (2221-228c)
    for (const dir of [1, -1]) {
      let si = src0, di = wide0, bp = near0, bx = mid0, fp = far0, ch = a4, dl = a2, cl = a34, acc = f;
      if (dir < 0) { si--; di--; fp--; }
      for (let n = 0; n < 0xb0; n++) {
        let al = B[si]; si += dir; const d = s8(B[di] - al) >> 2; di += dir; al = (al + d) & 0xff;
        const w = (k, v) => { if (dir > 0) { B[k.p] = v; k.p++; } else { k.p--; B[k.p] = v; } };
        const P = { p: bp }; w(P, al); ch += a4; if (ch > 255) { ch &= 255; w(P, al); } bp = P.p;
        al = (al + d) & 0xff; const Q = { p: bx }; w(Q, al); dl += a2; if (dl > 255) { dl &= 255; w(Q, al); } bx = Q.p;
        al = (al + d) & 0xff;
        if (dir > 0) { B[fp++] = al; cl += a34; if (cl > 255) { cl &= 255; B[fp++] = al; } } else { B[fp--] = al; cl += a34; if (cl > 255) { cl &= 255; B[fp--] = al; } }
        acc += f; if (acc > 0xffff) { acc &= 0xffff; di += dir; }
      }
    }
    // 22a0: the rim near the poles
    if (pole != null) for (let sub = 0; sub < 4; sub++) {
      let di = 0xa0 + 400 * sub, si = 0; const lw = EDGE[pole + 2 * sub], half = EDGE[pole + 2 * sub + 1];
      if (lw > 4) { for (let k = 0; k < lw - 4; k++) B[di++] = 0; for (let k = 0; k < 4; k++) B[di++] = EDGE[si++]; }
      else { si += 4 - lw; for (let k = 0; k < lw; k++) B[di++] = EDGE[si++]; }
      di += 2 * half; si = 4;
      if (lw > 4) { for (let k = 0; k < 4; k++) B[di++] = EDGE[si++]; for (let k = 0; k < lw - 4; k++) B[di++] = 0; }
      else { for (let k = 0; k < lw; k++) B[di++] = EDGE[si++]; }
    }
    // 2343: four screen rows of 312 pixels: palette 16 + level / 16
    for (let sub = 0; sub < 4; sub++) for (let x = 0; x < 312; x++) scr[out + 320 * sub + x] = ((B[0xa0 + 400 * sub + x] >> 4) & 15) + 16;
    if (levels) for (let sub = 0; sub < 4; sub++) for (let x = 0; x < 312; x++) levels[out + 320 * sub + x] = B[0xa0 + 400 * sub + x];
    out += 4 * 320;
    B.copyWithin(0x8c, 0x6cc, 0x6cc + 700);   // the new row becomes the old one
  };
  const poleIdx = e => (t1bb != null && e >= t1bb) ? (t1b9 - E0) + (e - t1bb) * 8 : null;
  let top = row - 18, left = 0x24;
  if (top < 0) {   // north (1f7b)
    let e = -top; t1b9 = 0x8f7; t1bb = 0x2b0 / 8; emit(-off(e), wid(e), 0x8c);
    for (; left > 0; left--) {
      e--; if (e === 0) { t1b9 = 0x92f; t1bb = (0x2b0 + 8) / 8; emit(0, wid(0), 0x6cc); blend(wid(1), wid(0), true, poleIdx(0)); left--; break; }
      emit(-off(e), wid(e), 0x6cc); blend(wid(e + 1), wid(e), true, poleIdx(e));
    }
    if (left <= 0) return scr;
    for (let e2 = 0; left > 0; left--) { e2++; emit(off(e2), wid(e2), 0x6cc); blend(wid(e2), wid(e2 - 1), false, poleIdx(e2)); }
    return scr;
  }
  let e = top; t1b9 = 0x92f; t1bb = 0x2b8 / 8; emit(off(e), wid(e), 0x8c);   // south (1fe3)
  for (; left > 0; left--) { e++; emit(off(e), wid(e), 0x6cc); blend(wid(e), wid(e - 1), false, poleIdx(e)); }
  return scr;
}

// The map at its own scale ([46EB] bit 0x80 clear: the cockpit, the flight's small map, a vision's window), seg000:b714-b826 then the driver's [390D]
// (DNVGA entry 22, 23EB):
//  - b714: the window's centre row is ([46E9] - [46E5] - 1) / 2 down; the centre row [197E] is held within +-(0x56 - that) (b74a-b766)
//  - b776 / b7d2: each of the window's rows is the next map row, its 2 x width bytes copied from the centre x word's column less half the window,
//    wrapping round the row; a row narrower than the window is centred in it
//  - 23EB: drawn from the bottom row up, each byte as palette 0x10 + (byte & 15); 2396: a row 70 or more from the equator is rounded off by the
//    width of the table at CS:2384 (by |row| - 70): that many pixels at each side, black (0) but for the four next to the land, 0x1C 0x19 0x18 0x17
//    on the left and 0x17 0x18 0x19 0x1C on the right (23D7); with fewer than four the two inner ones only
const RIM = [2, 4, 6, 8, 11, 14, 16, 19, 22, 25, 28, 32, 36, 41, 47, 54, 65, 75];   // DNVGA CS:2384
/** Returns { idx: W x H palette indices, row: the centre row as held (the icons are placed from it) }. */
export function flatMap(map, tab, W, H, row, xw) {
  const half = (H - 1) >> 1, lim = 0x56 - half; if (Math.abs(row) >= lim) row = row < 0 ? -lim : lim;
  const idx = new Uint8Array(W * H), buf = new Uint8Array(W), off = e => tab.getUint16(e * 8), wid = e => tab.getUint16(e * 8 + 2);
  for (let wy = 0; wy < H; wy++) {
    const R = row - half + wy, e = Math.min(98, Math.abs(R)), si = CENTRE + (R < 0 ? -off(e) : off(e)), bx = 2 * wid(e);
    let di = 0, n = W; if (bx < W) { di = (W - bx) >> 1; n = bx; }
    let ax = Math.floor((xw & 0xffff) * bx / 65536) - (n >> 1); if (ax < 0) ax += bx;
    buf.fill(0); for (let k = 0; k < n; k++) buf[di + k] = map[si + (ax + k) % bx] ?? 0;
    const o = wy * W; let dx = 0; const a = Math.abs(R) - 0x46; if (a >= 0) dx = RIM[Math.min(RIM.length - 1, a)];
    if (2 * dx > W) { continue; }   // 23cc: the whole row black
    let p = o; if (dx >= 4) { p += dx - 4; idx[p++] = 0x1c; idx[p++] = 0x19; } if (dx) { idx[p++] = 0x18; idx[p++] = 0x17; }
    for (let x = dx; x < W - dx; x++) idx[o + x] = 0x10 + (buf[x] & 15);
    if (dx) { let q = o + W - dx; idx[q++] = 0x17; idx[q++] = 0x18; if (dx >= 4) { idx[q++] = 0x19; idx[q++] = 0x1c; } }
  }
  return { idx, row };
}
