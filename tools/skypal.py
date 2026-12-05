#!/usr/bin/env python3
"""Export the time-of-day palettes and palette-less pictures for the viewer's Sky tab.

Clock -> palette (read from `get_sky_palette_id_from_game_time_in_bl`, seg000:395c in the OpenRakis listing):
    t = word at DS:0002 (game time; starts at 2; `inc` once per game hour)
    hour = t & 15                       (16 hours a day)
    day variant k = (t >> 4) & 7        (day number - 1, mod 8)
    sub = TABLE[hour] - 8,  TABLE = [8,8,9,9,9,9,9,9,9,9,9,10,10,11,11,11]  (DS:2280)
          -> hours 0-1 dawn (0), 2-10 day (1), 11-12 dusk (2), 13-15 night (3)
    palette entry = TABLE[hour] + 4*k   -> SKYDN sheet entry 8..39  (= phase 0..31; phase 32 is never reached by the clock)
Daytime (sub 1) is the same blue palette for every k; dawn, dusk and night differ per k.

Usage: python3 -I tools/skypal.py <unpacked_dir> <out_dir>
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import img  # noqa: E402

TABLE = [8, 8, 9, 9, 9, 9, 9, 9, 9, 9, 9, 10, 10, 11, 11, 11]
PREFIXES = ("DF", "DH", "DN", "DP", "DS", "DV", "VIL", "SUN")   # SUN: the sun of a long walk in the open (seg000:37ad, resource 0x22)


def main(unp_dir, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    palettes = []
    for ph in range(33):
        pal = img.load_sky_phase(unp_dir, ph)
        palettes.append([c for rgb in pal for c in rgb])
    pics = []
    for fn in sorted(os.listdir(unp_dir)):
        name = fn[:-4]
        if not fn.endswith(".unp") or not (name.startswith(PREFIXES) or name == "BALCON"):
            continue
        d = open(os.path.join(unp_dir, fn), "rb").read()
        pal, st = img.parse_palette(d)
        sheet = img.parse_sheet(d, st)
        if pal or not sheet:
            continue
        k = 2 if name == "BALCON" else 0  # BALCON sprite 2 is the 320x152 picture
        w, h, po, px, mask = sheet[k]
        if (w, h) != (320, 152):
            continue
        with open(os.path.join(out_dir, name + ".bin"), "wb") as f:
            f.write(bytes(px))
        pics.append({"name": name, "file": name + ".bin", "w": w, "h": h})
    with open(os.path.join(out_dir, "sky.json"), "w") as f:
        json.dump({"table": TABLE, "palettes": palettes, "pictures": pics}, f, separators=(",", ":"))
    print(f"{len(pics)} pictures, 33 palettes")


if __name__ == "__main__":
    main(*sys.argv[1:3])
