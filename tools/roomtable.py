#!/usr/bin/env python3
"""Decode the game's room table from the data segment of DNCDPRG.EXE.

Where it lives (read from the OpenRakis annotated listing of DNCDPRG.EXE, `loc_03efe` at seg000:3efe and `draw_SAL`
at seg000:3b59): a word table at DS:13C4h indexed by the high byte (`dh`) of the location word, each entry points
to that area's room records; record `dl-1` (5 bytes each) is
    byte 0   room number n : sprite sheet = resource 0x13 + ((n-1) >> 4)  (0 = the sheet already open),
                             layout in the .SAL file = (n-1) & 0x0F
    bytes 1-4 the neighbouring record (1-based) for up / right / down / left, 0 = none (0x80 flag bit set on some)
The initial data segment is rebuilt from the `seg001` `db` lines of the listing (pass its path); a copy of the same
bytes is also inside the EXE, but the EXE is packed, so the listing is used.

Usage: python3 -I tools/roomtable.py <DNCDPRG.lst> <out.json>
"""
import json
import re
import sys

RESOURCES = {19: "GENERIC", 20: "PROUGE", 21: "COMM", 22: "EQUI", 23: "BALCON", 24: "CORR", 25: "POR",
             26: "SIET1", 27: "XPLAIN9", 29: "BUNK", 30: "FINAL", 31: "SERRE", 32: "BOTA", 33: "PALPLAN"}


def data_segment(lst):
    data = {}
    for line in open(lst):
        m = re.match(r"seg001:([0-9a-f]{4})\s+db\s+([0-9a-f]{2})h", line)
        if m:
            data[int(m.group(1), 16)] = int(m.group(2), 16)
    return bytes(data.get(i, 0) for i in range(max(data) + 1))


def main(lst, out):
    ds = data_segment(lst)
    word = lambda o: ds[o] | ds[o + 1] << 8
    ptrs = [word(0x13C4 + 2 * i) for i in range(0x24)]
    bounds = sorted(set(ptrs))
    areas = {}
    for dh, p in enumerate(ptrs):
        nxt = min([q for q in bounds if q > p] or [p + 20])
        rooms = []
        for i in range(0, nxt - p, 5):
            r = ds[p + i:p + i + 5]
            n = r[0]
            res = 0x13 + ((n - 1) >> 4) if (n - 1) >> 4 else None
            rooms.append({"number": n, "layout": (n - 1) & 15,
                          "sheet": RESOURCES.get(res) if res else None,
                          "neighbours": {"up": r[1], "right": r[2], "down": r[3], "left": r[4]}})
        areas[dh] = {"pointer": p, "rooms": rooms}
    with open(out, "w") as f:
        json.dump(areas, f, indent=1)
    print(f"{len(areas)} areas; palace area 0x20: {len(areas[0x20]['rooms'])} rooms")


if __name__ == "__main__":
    main(*sys.argv[1:3])
