#!/usr/bin/env python3
"""Spice fields from a save: one field per sietch (its Voronoi-like region on the density map).

Sietch record (28 bytes at DS:0100+28k), fields found by comparing saves from day 15 to day 29 and the in-game density map:
  +0A status: 0x40 PROSPECTED (the map shows the field in colour only when this is set), 0x20 wind-trap built, 0x10 visited,
              0x80 not discovered, 0x01 vegetation.   (Sihaya-Tuek went 0x30 -> 0x70 when the prospectors arrived.)
  +10 field id    +11 ?    +12 density = the REAL spice density (0-255, depletes while mined: Carthag-Tuek 52 -> 37 -> 34 over
  14 days under one miner), hidden until prospected    +13 counter that grows with mining (meaning not decoded)
Usage: python3 -I tools/spicefields.py <save>   (lists prospected fields, and the best unprospected ones)
"""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import savegame as s


def fields(st):
    sie = s.sietches(st)
    troops = {}
    for i in range(26):
        r = st[0x8AA + 27 * i:0x8AA + 27 * (i + 1)]
        k = ((r[4] | r[5] << 8) - 0x100) // 28
        troops.setdefault(k, []).append((r[0], r[3]))
    pal = st[0x100 + 3], (st[0x100 + 4] - 256 if st[0x100 + 4] > 127 else st[0x100 + 4])
    out = []
    for k, x in enumerate(sie):
        r = st[0x100 + 28 * k:0x100 + 28 * (k + 1)]
        y = r[4] - 256 if r[4] > 127 else r[4]
        out.append({"k": k, "name": x["name"], "status": r[10], "prospected": bool(r[10] & 0x40), "density": r[18],
                    "dx": r[3] - pal[0], "dy": y - pal[1], "troops": troops.get(k, []), "discovered": not r[10] & 0x80})
    return out


def main(path):
    sv = s.load(path)
    f = fields(sv["state"])
    print(f"day {(sv['time'] >> 4) + 1}")
    print("PROSPECTED fields (best first): name, density, troops [id, job]")
    for x in sorted((x for x in f if x["prospected"]), key=lambda x: -x["density"]):
        print(f"  {x['name']:16s} {x['density']:3d} ({x['density'] / 2.55:3.0f}%)  {x['troops']}  ({x['dx']:+d},{x['dy']:+d})")
    print("UNPROSPECTED discovered fields worth prospecting (density >= 100):")
    for x in sorted((x for x in f if not x["prospected"] and x["discovered"] and x["density"] >= 100), key=lambda x: -x["density"]):
        print(f"  {x['name']:16s} {x['density']:3d}  {x['troops']}  ({x['dx']:+d},{x['dy']:+d})")


if __name__ == "__main__":
    main(sys.argv[1])
