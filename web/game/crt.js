// CRT look on a Display-P3 canvas: colour matrix + per-channel curves fitted straight to the DOSBox captures' raw values
// (tools/fit_crt.py ... p3; mean error under 4/255 on 18 captures). The captures hold raw values shown on a Display-P3 screen, so
// writing the fitted values into a display-p3 canvas reproduces them exactly, with no sRGB gamut clipping.
// Output is scaled by 1.05 (the captures average 5 percent above the fit). There is no scanline overlay: the real DOSBox picture has none at this window size.
export const CRTFIT = {
  M: [[0.851, 0.0669, 0.0293], [0.0089, 0.8851, 0.0753], [-0.0673, 0.0133, 0.96]],
  b: [0.0194, 0.0226, 0.0204],
  T: [[0.0, 0.0421, 0.0717, 0.1102, 0.1261, 0.21, 0.2593, 0.352, 0.3908, 0.4806, 0.5378, 0.6052, 0.6798, 0.7072, 0.803, 0.8599, 0.9778], [0.0, 0.042, 0.0778, 0.1052, 0.1585, 0.214, 0.2783, 0.3468, 0.4113, 0.4506, 0.5384, 0.6057, 0.6381, 0.6905, 0.8106, 0.839, 0.9597], [0.0, 0.03, 0.071, 0.133, 0.1745, 0.2522, 0.331, 0.4177, 0.4724, 0.5701, 0.6172, 0.6955, 0.7532, 0.8474, 0.8474, 1.0, 1.0]],
  gain: 1.05 };
const mkImageData = (w, h) => new ImageData(w, h, { colorSpace: 'display-p3' });
// the override (localStorage dune.p3 = 1, or ?p3 in the address) is for browsers that do not report their gamut
const forced = (() => { try { return localStorage.getItem('dune.p3') === '1' || /[?&]p3\b/.test(location.search); } catch { return false; } })();
export const P3_OK = (() => { try { return (forced || matchMedia('(color-gamut: p3)').matches) && !!mkImageData(1, 1) && document.createElement('canvas').getContext('2d', { colorSpace: 'display-p3' })?.getContextAttributes?.().colorSpace === 'display-p3'; } catch { return false; } })();
const memo = new Map();
function mapColour(r, g, b) {
  const key = r << 16 | g << 8 | b; let o = memo.get(key); if (o) return o;
  const { M, b: B, T, gain } = CRTFIT, v = [r / 255, g / 255, b / 255]; o = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const x = Math.max(0, Math.min(1, M[c][0] * v[0] + M[c][1] * v[1] + M[c][2] * v[2] + B[c])), p = x * 16, i = Math.min(15, Math.floor(p));
    o[c] = Math.min(255, Math.round(255 * gain * (T[c][i] + (T[c][i + 1] - T[c][i]) * (p - i))));
  }
  memo.set(key, o); return o;
}
/** A display-p3 canvas holding the CRT-mapped picture (source = image or canvas; its raw pixel values are read as is). */
export function crtCanvas(src) {
  const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
  const rd = document.createElement('canvas'); rd.width = w; rd.height = h;
  const rx = rd.getContext('2d', { colorSpace: 'srgb', willReadFrequently: true }); rx.drawImage(src, 0, 0);
  const A = rx.getImageData(0, 0, w, h).data, out = mkImageData(w, h), D = out.data;
  for (let i = 0; i < A.length; i += 4) { const m = mapColour(A[i], A[i + 1], A[i + 2]); D[i] = m[0]; D[i + 1] = m[1]; D[i + 2] = m[2]; D[i + 3] = A[i + 3]; }
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  cv.getContext('2d', { colorSpace: 'display-p3' }).putImageData(out, 0, 0); return cv;
}
