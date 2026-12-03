#!/usr/bin/env python3
"""Rebuild the planet's surface (360 x 180, one byte per degree: palette index 0-11 = ONMAP entries 20-31) from captures of the real
game's spinning Globe screen (source_assets/globe_caps/eq/e_NNN.png: window captures taken at tilt 0, 150 frames).

The globe is an orthographic sphere (centre 160,79.4, radii 64 x 53.5 game pixels); one turn takes 112.5 captured frames.
Writes web/assets/globe/tex.bin. Texels not seen (the poles, until the north/south spins are fitted) are filled from their neighbours.

Usage: python3 -I tools/globe_tex.py [globe_caps_dir] [web_assets_dir]
"""
import math, os, subprocess, sys

PAL = [(250, 230, 109), (255, 255, 153), (255, 246, 85), (255, 218, 109), (255, 182, 0), (218, 145, 40), (226, 97, 40), (182, 64, 0), (145, 72, 0), (109, 72, 60), (109, 56, 32), (72, 0, 60)]
GAIN, CX, CY, RX, RY, PERIOD = 1.22, 160.0, 79.4, 64.0, 53.5, 112.5


def frames(src, sub, prefix):
    r = subprocess.run(["ffmpeg", "-v", "error", "-framerate", "1", "-i", os.path.join(src, sub, prefix + "_%03d.png"), "-vf",
                        "crop=1865:1396:28:86,scale=320:200:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True)
    return r.stdout


# the three spins: folder, file prefix, view latitude (tilt), longitude at the first frame. The pole spins were fitted against the tilt-0 surface
# (north: 85 degrees, 357; south: -85, 106 - the south fit is the less certain); each is weighted by how squarely a pixel faces the viewer
SPINS = [("eq", "e", 0.0, 0.0, 1.0), ("north", "n", 85.0, 357.0, 1.0), ("south", "s", -85.0, 106.0, 0.6)]


def main(src=None, out=None):
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    src = src or os.path.join(root, "source_assets", "globe_caps"); out = out or os.path.join(root, "web", "assets")
    cache = {}

    def cls(r, g, b):
        k = (r >> 2, g >> 2, b >> 2); v = cache.get(k)
        if v is None:
            R, G, B = min(255, r * GAIN), min(255, g * GAIN), min(255, b * GAIN)
            v = -1 if (b > r - 5 or R + G + B < 200) else min(range(12), key=lambda j: (R - PAL[j][0]) ** 2 + (G - PAL[j][1]) ** 2 + (B - PAL[j][2]) ** 2)
            cache[k] = v
        return v
    spins = []   # per spin: weighted samples of each frame as (latitude row, longitude in the view, class, weight), and the frame's phase
    for sub, prefix, tilt, lam0, wt in SPINS:
        if not os.path.isdir(os.path.join(src, sub)): continue
        data = frames(src, sub, prefix); n = len(data) // 192000
        ph = math.radians(tilt); sp, cp = math.sin(ph), math.cos(ph); pix = []
        for y in range(int(CY - RY) - 1, int(CY + RY) + 2):
            for x in range(int(CX - RX) - 1, int(CX + RX) + 2):
                u = (x + .5 - CX) / RX; v = -(y + .5 - CY) / RY; q = 1 - u * u - v * v
                if q <= 0.09: continue
                z = math.sqrt(q)
                pix.append((y * 320 + x, math.degrees(math.asin(max(-1, min(1, v * cp + z * sp)))), math.degrees(math.atan2(u, z * cp - v * sp)), wt * z * z))
        fr_s = []
        for k in range(n):
            fr = data[k * 192000:(k + 1) * 192000]; smp = []
            for off, lat, lon, w in pix:
                o = off * 3; c = cls(fr[o], fr[o + 1], fr[o + 2])
                if c >= 0: smp.append((min(179, int(lat + 90)), lon, c, w))
            fr_s.append(smp)
        spins.append({"s": fr_s, "ph": [lam0 + 360.0 * k / PERIOD for k in range(n)], "tilt": tilt})

    def vote(skip=None, only=None):   # the surface: per texel the class with the most weight
        V = {}
        for si, sp_ in enumerate(spins):
            for k, smp in enumerate(sp_["s"]):
                if (si, k) == skip: continue
                lam = sp_["ph"][k]
                for la, lon, c, w in smp:
                    d = V.setdefault((la, int(lon + lam) % 360), {}); d[c] = d.get(c, 0) + w
        return {t: max(d, key=d.get) for t, d in V.items()}
    # each frame's phase is nudged (+-6 degrees, then +-1) to agree best with the surface the other frames give; five rounds
    for rnd in range(5):
        T = vote()
        for sp_ in spins:
            for k, smp in enumerate(sp_["s"]):
                sub_ = smp[::3]; best = None
                for dl in (range(-6, 7) if rnd < 3 else (-1, -.5, 0, .5, 1)):
                    lam = sp_["ph"][k] + dl; m = sum(w for la, lon, c, w in sub_ if T.get((la, int(lon + lam) % 360)) == c)
                    if best is None or m > best[0]: best = (m, dl)
                sp_["ph"][k] += best[1]
    T = vote()
    tex = bytearray([255] * (360 * 180))
    for (la, lo), c in T.items(): tex[la * 360 + lo] = c
    for _ in range(12):   # fill the gaps from the neighbours
        nxt = bytearray(tex)
        for la in range(180):
            for lo in range(360):
                if tex[la * 360 + lo] != 255: continue
                vs = [tex[la2 * 360 + lo2] for la2, lo2 in ((la, (lo - 1) % 360), (la, (lo + 1) % 360), (la - 1, lo), (la + 1, lo)) if 0 <= la2 < 180 and tex[la2 * 360 + lo2] != 255]
                if vs: nxt[la * 360 + lo] = int(round(sum(vs) / len(vs)))
        tex = nxt
    tex = bytearray(1 if v == 255 else v for v in tex)
    os.makedirs(os.path.join(out, "globe"), exist_ok=True)
    open(os.path.join(out, "globe", "tex.bin"), "wb").write(tex); print("globe texture written")


if __name__ == "__main__":
    main(*sys.argv[1:3])
