#!/usr/bin/env python3
# Step 2: fit the CRT look (add 'p3' as 3rd argument to fit the raw captured values for a Display-P3 canvas) (colour matrix + per-channel curves) from crt_pairs.py output. Usage: fit_crt.py pairs.json out.json
# Fit out = T_c(M @ in + b) (per-channel piecewise-linear curves T after a 3x3 matrix) from real/mine pixel pairs.
import subprocess, json, sys, numpy as np
pairs = [p for p in json.load(open(sys.argv[1])) if 'balcony' not in p[2]]
def raw(path, vf):
    out = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(out, np.uint8).reshape(152, 320, 3).astype(np.float64) / 255
X, Y = [], []
for _, room, ref in pairs:
    m = raw('source_assets/rooms/%s.png' % room, 'crop=320:152:0:0')
    r = raw('source_assets/dosbox/capture/' + ref, 'crop=576:328:0:17,scale=320:152:flags=area')
    g = np.zeros(m.shape[:2])                      # local variation in mine: skip edges (alignment / scaling blur)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            g = np.maximum(g, np.abs(np.roll(np.roll(m, dy, 0), dx, 1) - m).max(2))
    keep = g < 0.06
    keep[:4] = keep[-14:] = False                  # top border, Paul's head at the bottom
    X.append(m[keep]); Y.append(r[keep])
X = np.concatenate(X); Y = np.concatenate(Y); print('pixels', len(X))
# The captures hold the DOSBox window's raw values on a Display-P3 screen (OpenGL output is not colour-managed), while the
# browser shows page colours as sRGB converted to P3. So the page must output the sRGB colour that the browser turns into the
# captured value: Y = P3 -> sRGB (clipped to the sRGB gamut).
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
enc = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.clip(v, 0, None) ** (1 / 2.4) - 0.055)
P3 = np.array([[0.8225, 0.1774, 0], [0.0332, 0.9669, 0], [0.0171, 0.0724, 0.9108]])
P3_OUT = len(sys.argv) > 3 and sys.argv[3] == 'p3'     # 'p3': fit straight to the captured values, for a Display-P3 canvas (no gamut clipping)
if not P3_OUT: Y = np.clip(enc(np.clip(lin(Y) @ np.linalg.inv(P3).T, 0, 1)), 0, 1)
K = 17; knots = np.linspace(0, 1, K)
def hat(v):                                       # piecewise-linear basis on [0,1]
    v = np.clip(v, 0, 1) * (K - 1); i = np.minimum(v.astype(int), K - 2); f = v - i
    B = np.zeros((len(v), K)); B[np.arange(len(v)), i] = 1 - f; B[np.arange(len(v)), i + 1] = f; return B
def tab(t, v): return hat(v) @ t
M = np.eye(3); b = np.zeros(3); T = [knots.copy() for _ in range(3)]
w = np.ones(len(X), bool)
for it in range(25):
    L = np.clip(X @ M.T + b, 0, 1)
    for c in range(3):                              # curves, kept monotone
        B = hat(L[w, c]); t = np.linalg.lstsq(B.T @ B + 1e-3 * np.eye(K), B.T @ Y[w, c], rcond=None)[0]
        T[c] = np.clip(np.maximum.accumulate(t), 0, 1)
    tgt = np.stack([np.interp(Y[:, c], T[c] + np.arange(K) * 1e-6, knots) for c in range(3)], 1)   # invert the curves
    A = np.c_[X, np.ones(len(X))]
    sol = np.linalg.lstsq(A[w], tgt[w], rcond=None)[0]; M = sol[:3].T; b = sol[3]
    P = np.stack([tab(T[c], np.clip(X @ M.T + b, 0, 1)[:, c]) for c in range(3)], 1)
    e = np.abs(P - Y).max(1); w = e < max(0.06, 2.5 * np.median(e))
    if it % 6 == 0 or it == 24: print(it, 'mean abs err %.4f (kept %d)' % (np.abs(P - Y).mean(), w.sum()))
base = [np.abs(X - Y).mean()]; print('raw VGA err %.4f' % base[0])
json.dump({'M': M.tolist(), 'b': b.tolist(), 'T': [t.tolist() for t in T]}, open(sys.argv[2], 'w'))
print(np.round(M, 3), np.round(b, 3)); [print('RGB'[c], np.round(T[c], 3)) for c in range(3)]
