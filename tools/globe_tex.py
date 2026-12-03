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


def frames(src):
    r = subprocess.run(["ffmpeg", "-v", "error", "-framerate", "1", "-i", os.path.join(src, "eq", "e_%03d.png"), "-vf",
                        "crop=1865:1396:28:86,scale=320:200:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True)
    return r.stdout


def main(src=None, out=None):
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    src = src or os.path.join(root, "source_assets", "globe_caps"); out = out or os.path.join(root, "web", "assets")
    data = frames(src); n = len(data) // 192000; cache = {}

    def cls(r, g, b):
        k = (r >> 2, g >> 2, b >> 2); v = cache.get(k)
        if v is None:
            R, G, B = min(255, r * GAIN), min(255, g * GAIN), min(255, b * GAIN)
            v = -1 if (b > r - 5 or R + G + B < 200) else min(range(12), key=lambda j: (R - PAL[j][0]) ** 2 + (G - PAL[j][1]) ** 2 + (B - PAL[j][2]) ** 2)
            cache[k] = v
        return v
    pix = []
    for y in range(int(CY - RY) - 1, int(CY + RY) + 2):
        for x in range(int(CX - RX) - 1, int(CX + RX) + 2):
            u = (x + .5 - CX) / RX; v = -(y + .5 - CY) / RY; q = 1 - u * u - v * v
            if q <= 0.09: continue
            z = math.sqrt(q); pix.append((y * 320 + x, math.degrees(math.asin(max(-1, min(1, v)))), math.degrees(math.atan2(u, z))))
    S = {}
    for k in range(n):
        fr = data[k * 192000:(k + 1) * 192000]; lam = 360.0 * k / PERIOD
        for off, lat, lon in pix:
            o = off * 3; c = cls(fr[o], fr[o + 1], fr[o + 2])
            if c < 0: continue
            t = (int(lat + 90) % 180, int(lon + lam) % 360); a = S.setdefault(t, [0, 0]); a[0] += c; a[1] += 1
    tex = bytearray([255] * (360 * 180))
    for (la, lo), (s, m) in S.items(): tex[la * 360 + lo] = int(round(s / m))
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
    open(os.path.join(out, "globe", "tex.bin"), "wb").write(tex); print("globe texture written from", n, "frames")


if __name__ == "__main__":
    main(*sys.argv[1:3])
