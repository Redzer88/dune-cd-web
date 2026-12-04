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


if __name__ == "__main__":
    main(*sys.argv[1:3])
