#!/usr/bin/env python3
# Step 1 of the CRT-look fit: match each 576x449 DOSBox capture to its room render. Usage: crt_pairs.py out.json (needs numpy)
# Build (mine, real) pixel pairs: each 576x449 real capture is matched to the best indoor room render.
import subprocess, sys, os, numpy as np, glob, json
CAP = 'source_assets/dosbox/capture'; ROOMS = 'source_assets/rooms'
def raw(path, vf):
    out = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(out, np.uint8).reshape(152, 320, 3).astype(np.float32) / 255
cands = {os.path.basename(f)[:-4]: raw(f, 'crop=320:152:0:0') for f in sorted(glob.glob(ROOMS + '/*.png')) if os.path.basename(f).startswith(('PALACE_', 'SIET_'))}
def z(a):
    g = a.mean(2); g = g - g.mean(); return g / (g.std() + 1e-6)
res = []
for f in sorted(glob.glob(CAP + '/*.jpg')):
    try: r = raw(f, 'crop=576:328:0:17,scale=320:152:flags=area')
    except Exception: continue
    zr = z(r); best = max(((float((zr * z(c)).mean()), n) for n, c in cands.items()))
    res.append((best[0], best[1], os.path.basename(f)))
res.sort(reverse=True)
for x in res[:20]: print('%.3f %s %s' % x)
json.dump([x for x in res if x[0] > 0.55], open(sys.argv[1], 'w'))
