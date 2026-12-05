#!/usr/bin/env python3
"""Export the flight footage (DFL2, MNT1-4, SIET, PALACE .HNM) as palette indices, for the web player to colour with the
time-of-day palette as the game does (seg000:380c sets [22E3] = 1, so set_sky_palette loads SKYDN by the hour; 39b9 / 3916).

Out: <out>/flight/<NAME>.idx = zlib of n frames of 320x152 bytes (the picture area), and flight.json {name: frames}.
Usage: python3 -I tools/flightclips.py <raw_dir> <web_assets_dir>
"""
import json
import os
import struct
import sys
import zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hsq  # noqa: E402
from hnm import W, blit  # noqa: E402

NAMES = ["DFL2", "MNT1", "MNT2", "MNT3", "MNT4", "SIET", "PALACE"]


def frames(path):
    d = open(path, "rb").read()
    hs = struct.unpack_from("<H", d, 0)[0]
    pos = 2
    while pos + 2 <= hs:   # skip the header palette blocks
        i, c = d[pos], d[pos + 1]
        pos += 2
        if i == 0xFF and c == 0xFF:
            break
        pos += 3 * c
    while d[pos] == 0xFF:
        pos += 1
    n = (hs - pos) // 4 - 1
    offs = struct.unpack_from("<%dI" % (n + 1), d, pos)
    fb = bytearray(W * 200)
    out = []
    for k in range(n):
        p, end = hs + offs[k] + 2, hs + offs[k + 1]
        while p + 2 <= end:
            tag = struct.unpack_from("<H", d, p)[0]
            if tag in (0x6C70, 0x6473, 0x6D6D):
                p += struct.unpack_from("<H", d, p + 2)[0]
                continue
            b = d[p:p + 4]
            w, flags, h, mode = ((b[1] & 1) << 8) | b[0], b[1] & 0xFE, b[2], b[3]
            q = p + 4
            if not flags & 4 and w == 0:
                break
            buf = d[q:end] if not flags & 4 and not flags & 2 else hsq.decompress(d[q:q + struct.unpack_from("<H", d, q + 3)[0]])
            x0 = y0 = off = 0
            if not flags & 4:
                x0, y0 = struct.unpack_from("<HH", buf, 0)
                off = 4
            blit(fb, buf[off:], x0, y0, w, h, flags, mode)
            break
        out.append(bytes(fb[:W * 152]))
    return out


def worm(raw):
    """The worm drawn over DFL2 (its HNM table entry has flag 0x20: hnm_decode_video_frame ccae -> 4aeb -> 4d6c, once a picture).
    VER.BIN is loaded at cs:015F (4285): its first 8 bytes go to DS:AA66 (x, y, then the clip width and height), the word at 0167 + 0167 points
    at a word giving the frame list (P + [P]); a frame is a list of group numbers (1 n = 0x100 + n) ended by 0, the list ends with FF (back to
    the start); group g's entries (sprite, dx, dy; sprite 0 ends) are at 0169 + [0169 + 2 (g - 2)], each sprite of VER.HSQ drawn at x + dx, y + dy."""
    b = open(os.path.join(raw, "VER.BIN"), "rb").read()
    A = lambda a: a - 0x15F
    w = lambda a: struct.unpack_from("<H", b, A(a))[0]
    x0, y0, cw, ch = struct.unpack_from("<4h", b, 0)
    P = 0x167 + w(0x167); a = P + w(P)
    def group(g):
        q = 0x169 + w(0x169 + 2 * (g - 2)); out = []
        while b[A(q)]:
            out.append(list(b[A(q):A(q) + 3])); q += 3
        return out
    frames_ = []
    while b[A(a)] != 0xFF:
        fr = []
        while True:
            g = b[A(a)]; a += 1
            if g == 0:
                break
            if g == 1:
                g = 0x100 | b[A(a)]; a += 1
            fr += group(g)
        frames_.append(fr)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import img
    d = hsq.decompress(open(os.path.join(raw, "VER.HSQ"), "rb").read())
    pal, start = img.parse_palette(d)
    sheet = img.parse_sheet(d, start)
    sprites = [{"w": sp[0], "h": sp[1], "px": zlib.compress(bytes(v if m else 0 for v, m in zip(sp[3], sp[4] or bytes(1 if v else 0 for v in sp[3])))).hex()} for sp in sheet]
    pd = {str(i): pal[i] for i in sorted(pal.defined)} if pal else {}
    return {"x": x0, "y": y0, "w": cw, "h": ch, "frames": frames_, "sprites": sprites, "pal": pd}


def main(raw, out):
    od = os.path.join(out, "flight")
    os.makedirs(od, exist_ok=True)
    info = {}
    for name in NAMES:
        fr = frames(os.path.join(raw, name + ".HNM"))
        open(os.path.join(od, name + ".idx"), "wb").write(zlib.compress(b"".join(fr), 9))
        info[name] = len(fr)
        print(name, len(fr), "frames", os.path.getsize(os.path.join(od, name + ".idx")) // 1024, "KB")
    json.dump(info, open(os.path.join(od, "flight.json"), "w"))
    wm = worm(raw)
    json.dump(wm, open(os.path.join(od, "worm.json"), "w"))
    print("worm:", len(wm["frames"]), "frames,", len(wm["sprites"]), "sprites, palette entries", len(wm["pal"]))


if __name__ == "__main__":
    main(*sys.argv[1:3])
