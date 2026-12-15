// OURS (HD sprites): the xBR pixel-art scaler, used to draw the Dune Map's ground at 4x (ui.js renderMap). A port to JavaScript of
// Hyllian's xBR-lv2 shader (libretro glsl-shaders, xbr/shaders/xbr-lv2.glsl, the CORNER_C rule with smooth tips), whose licence follows.
//
//   Hyllian's xBR-lv2 Shader
//   Copyright (C) 2011-2016 Hyllian - sergiogdb@gmail.com
//
//   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the
//   "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish,
//   distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to
//   the following conditions:
//
//   The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
//
//   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
//   MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR
//   ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH
//   THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
//
//   Incorporates some of the ideas from SABR shader. Thanks to Joshua Street.
//
// The shader's tests that depend only on the source pixel and its neighbours are worked out once per source pixel; only the straight-line
// tests depend on the position inside it, so each of the S x S output pixels repeats just those.

const EQ = 15, LV2 = 2;                         // XBR_EQ_THRESHOLD, XBR_LV2_COEFFICIENT
const RW = 14.352 / 255, GW = 28.176 / 255, BW = 5.472 / 255;   // rgbw, for colours 0-255
const Ao = [1, -1, -1, 1], Bo = [1, 1, -1, -1], Co = [1.5, 0.5, -0.5, 0.5];
const Ax = [1, -1, -1, 1], Bx = [0.5, 2, -0.5, -2], Cx = [1, 1, -0.5, 0];
const Ay = [1, -1, -1, 1], By = [2, 0.5, -2, -0.5], Cy = [2, 0, -1, 0.5];
const DL = 1 / 3, DLL = [0.5 / 3, 1 / 3, 0.5 / 3, 1 / 3], DLU = [1 / 3, 0.5 / 3, 1 / 3, 0.5 / 3];   // delta, delta_l, delta_u (XBR_SCALE 3)
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;

/** Scale an ImageData by S (2-4) with xBR; the result is opaque. */
export function xbrScale(src, S = 4) {
  const W = src.width, H = src.height, sd = src.data, out = typeof ImageData !== 'undefined' ? new ImageData(W * S, H * S) : { width: W * S, height: H * S, data: new Uint8ClampedArray(W * S * H * S * 4) }, od = out.data, OW = W * S;
  const lum = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) lum[i] = sd[4 * i] * RW + sd[4 * i + 1] * GW + sd[4 * i + 2] * BW;
  const at = (x, y) => (y < 0 ? 0 : y >= H ? H - 1 : y) * W + (x < 0 ? 0 : x >= W ? W - 1 : x);
  const df = (a, b) => Math.abs(a - b), eq = (a, b) => df(a, b) <= EQ ? 1 : 0, neq = (a, b) => 1 - eq(a, b), dif = (a, b) => a !== b ? 1 : 0;
  // the sub-pixel line tests, the same for every source pixel: [sub][k] for fx45i, fx45, fx30, fx60
  const subs = [];
  for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
    const fx = (sx + 0.5) / S, fy = (sy + 0.5) / S, t = { a: [], b: [], l: [], u: [] };
    for (let k = 0; k < 4; k++) {
      const f = Ao[k] * fy + Bo[k] * fx, fl = Ax[k] * fy + Bx[k] * fx, fu = Ay[k] * fy + By[k] * fx;
      t.a[k] = clamp01((f + DL - Co[k] - 0.25) / (2 * DL)); t.b[k] = clamp01((f + DL - Co[k]) / (2 * DL));
      t.l[k] = clamp01((fl + DLL[k] - Cx[k]) / (2 * DLL[k])); t.u[k] = clamp01((fu + DLU[k] - Cy[k]) / (2 * DLU[k]));
    }
    subs.push(t);
  }
  const col = (i, c) => sd[4 * i + c];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const pA1 = at(x - 1, y - 2), pB1 = at(x, y - 2), pC1 = at(x + 1, y - 2), pA = at(x - 1, y - 1), pB = at(x, y - 1), pC = at(x + 1, y - 1);
    const pD = at(x - 1, y), pE = at(x, y), pF = at(x + 1, y), pG = at(x - 1, y + 1), pH = at(x, y + 1), pI = at(x + 1, y + 1);
    const pG5 = at(x - 1, y + 2), pH5 = at(x, y + 2), pI5 = at(x + 1, y + 2), pA0 = at(x - 2, y - 1), pD0 = at(x - 2, y), pG0 = at(x - 2, y + 1);
    const pC4 = at(x + 2, y - 1), pF4 = at(x + 2, y), pI4 = at(x + 2, y + 1);
    const L = p => lum[p];
    const b = [L(pB), L(pD), L(pH), L(pF)], c = [L(pC), L(pA), L(pG), L(pI)], e = L(pE);
    const d = [b[1], b[2], b[3], b[0]], f = [b[3], b[0], b[1], b[2]], g = [c[2], c[3], c[0], c[1]], h = [b[2], b[3], b[0], b[1]], i = [c[3], c[0], c[1], c[2]];
    const i4 = [L(pI4), L(pC1), L(pA0), L(pG5)], i5 = [L(pI5), L(pC4), L(pA1), L(pG0)], h5 = [L(pH5), L(pF4), L(pB1), L(pD0)], f4 = [h5[1], h5[2], h5[3], h5[0]];
    const edri = [], edr = [], edrl = [], edru = [], px = [];
    let any = false;
    for (let k = 0; k < 4; k++) {
      const irlv0 = dif(e, f[k]) * dif(e, h[k]);
      const irlv1 = irlv0 * (neq(f[k], b[k]) * neq(f[k], c[k]) + neq(h[k], d[k]) * neq(h[k], g[k]) + eq(e, i[k]) * (neq(f[k], f4[k]) * neq(f[k], i4[k]) + neq(h[k], h5[k]) * neq(h[k], i5[k])) + eq(e, g[k]) + eq(e, c[k]));
      const irlv2l = dif(e, g[k]) * dif(d[k], g[k]), irlv2u = dif(e, c[k]) * dif(b[k], c[k]);
      const wd1 = df(e, c[k]) + df(e, g[k]) + df(i[k], h5[k]) + df(i[k], f4[k]) + 4 * df(h[k], f[k]);
      const wd2 = df(h[k], d[k]) + df(h[k], i5[k]) + df(f[k], i4[k]) + df(f[k], b[k]) + 4 * df(e, i[k]);
      edri[k] = wd2 >= wd1 ? irlv0 : 0;
      edr[k] = wd2 >= wd1 + 0.1 && irlv1 >= 0.5 ? 1 : 0;
      edrl[k] = df(h[k], c[k]) >= LV2 * df(f[k], g[k]) ? irlv2l * edr[k] : 0;
      edru[k] = df(f[k], g[k]) >= LV2 * df(h[k], c[k]) ? irlv2u * edr[k] : 0;
      px[k] = df(e, h[k]) >= df(e, f[k]) ? 1 : 0;
      if (edri[k] || edr[k]) any = true;
    }
    const E = [col(pE, 0), col(pE, 1), col(pE, 2)];
    if (!any) {   // no edge here: the source pixel as it is
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) { const o = 4 * ((y * S + sy) * OW + x * S + sx); od[o] = E[0]; od[o + 1] = E[1]; od[o + 2] = E[2]; od[o + 3] = 255; }
      continue;
    }
    // the four blends the shader can pick: mix(H, F, px.x), mix(B, D, px.z), mix(F, B, px.y), mix(D, H, px.w) (px is 0 or 1)
    const pick = (p0, p1, t) => t ? p1 : p0, P0 = pick(pH, pF, px[0]), P2 = pick(pB, pD, px[2]), P1 = pick(pF, pB, px[1]), P3 = pick(pD, pH, px[3]);
    for (let s = 0; s < S * S; s++) {
      const t = subs[s], m = [];
      for (let k = 0; k < 4; k++) m[k] = Math.max(edrl[k] * t.l[k], edru[k] * t.u[k], edr[k] * t.b[k], edri[k] * t.a[k]);   // maximos (SMOOTH_TIPS)
      const r1 = [], r2 = [];
      for (let ch = 0; ch < 3; ch++) {
        let v = E[ch]; v += (col(P0, ch) - v) * m[0]; v += (col(P2, ch) - v) * m[2]; r1[ch] = v;
        let w = E[ch]; w += (col(P1, ch) - w) * m[1]; w += (col(P3, ch) - w) * m[3]; r2[ch] = w;
      }
      const d1 = Math.abs(E[0] - r1[0]) + Math.abs(E[1] - r1[1]) + Math.abs(E[2] - r1[2]), d2 = Math.abs(E[0] - r2[0]) + Math.abs(E[1] - r2[1]) + Math.abs(E[2] - r2[2]);
      const r = d2 >= d1 ? r2 : r1, sy = (s / S) | 0, sx = s % S, o = 4 * ((y * S + sy) * OW + x * S + sx);
      od[o] = r[0] + 0.5; od[o + 1] = r[1] + 0.5; od[o + 2] = r[2] + 0.5; od[o + 3] = 255;
    }
  }
  return out;
}

/** Scale an ImageData with transparency by S with xBR: the colours (spread into the clear pixels first, so no dark fringe comes in at the edges)
 *  and the alpha (as a grey picture) are scaled apart and put back together, the alpha grown by `grow` output pixels. Only the box holding the
 *  visible pixels is worked on. */
export function xbrScaleAlpha(src, S = 4, grow = 1) {
  const W = src.width, H = src.height, d = src.data, mk = (w, h) => typeof ImageData !== 'undefined' ? new ImageData(w, h) : { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[4 * (y * W + x) + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const out = mk(W * S, H * S); if (x1 < 0) return out;
  x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2); x1 = Math.min(W - 1, x1 + 2); y1 = Math.min(H - 1, y1 + 2);
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, col = mk(bw, bh), al = mk(bw, bh), c = col.data, a = al.data;
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = 4 * ((y + y0) * W + x + x0), o = 4 * (y * bw + x); c[o] = d[i]; c[o + 1] = d[i + 1]; c[o + 2] = d[i + 2]; c[o + 3] = d[i + 3]; a[o] = a[o + 1] = a[o + 2] = d[i + 3]; a[o + 3] = 255; }
  // spread the visible colours into the clear pixels around them, three passes
  for (let pass = 0; pass < 3; pass++) { const prev = c.slice();
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const o = 4 * (y * bw + x); if (prev[o + 3]) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= bw || Y >= bh) continue; const p = 4 * (Y * bw + X); if (prev[p + 3]) { c[o] = prev[p]; c[o + 1] = prev[p + 1]; c[o + 2] = prev[p + 2]; c[o + 3] = 255; break; } } } }
  const C = xbrScale(col, S).data, A0 = xbrScale(al, S).data, OW = W * S, o = out.data, BW = bw * S, BH = bh * S;
  // the alpha grown by `grow` output pixels (each pixel the most opaque around it): smoothing leaves the edges of a line one source pixel wide
  // partly clear, so thin parts (the ornithopter's struts) came out thinner than drawn; a quarter of a source pixel brings them back (the user's choice)
  let A = A0;
  for (let k = 0; k < grow; k++) { const P = A, N = new Uint8ClampedArray(P.length);
    for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) { let m = 0; for (let dy = -1; dy <= 1; dy++) { const Y = y + dy; if (Y < 0 || Y >= BH) continue; for (let dx = -1; dx <= 1; dx++) { const X = x + dx; if (X < 0 || X >= BW) continue; const v = P[4 * (Y * BW + X)]; if (v > m) m = v; } } N[4 * (y * BW + x)] = m; }
    A = N; }
  for (let y = 0; y < bh * S; y++) for (let x = 0; x < bw * S; x++) { const i = 4 * (y * bw * S + x), j = 4 * ((y + y0 * S) * OW + x + x0 * S); o[j] = C[i]; o[j + 1] = C[i + 1]; o[j + 2] = C[i + 2]; o[j + 3] = A[i]; }
  return out;
}
