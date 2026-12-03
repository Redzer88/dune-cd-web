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
    # 0x31 entries (dh 0x00-0x30): 0x00-0x10 sietch cave types (0x11-0x1F alias 0x01-0x0F), 0x20 the palace,
    # 0x21-0x27 Harkonnen 'Pyons' villages, 0x28-0x30 Harkonnen-held sietches (the game sets byte 8 of a captured sietch
    # to 0x28 + (type & 7), seg000:74c0). Entries alias one another, so records are found by following the
    # neighbour links from record 1, not by the distance to the next pointer.
    ptrs = [word(0x13C4 + 2 * i) for i in range(0x31)]
    areas = {}
    for dh, p in enumerate(ptrs):
        seen, todo = set(), [1]
        while todo:
            r = todo.pop()
            if r in seen or r > 40:
                continue
            seen.add(r)
            rec = ds[p + 5 * (r - 1):p + 5 * r]
            for v in rec[1:5]:
                v &= 0x7F
                if 1 <= v < 0x7C:
                    todo.append(v)
        rooms = []
        for r in range(1, max(seen) + 1):
            rec = ds[p + 5 * (r - 1):p + 5 * r]
            n = rec[0]
            res = 0x13 + ((n - 1) >> 4) if (n - 1) >> 4 else None
            rooms.append({"number": n, "layout": (n - 1) & 15,
                          "sheet": RESOURCES.get(res) if res else None,
                          "neighbours": {"up": rec[1], "right": rec[2], "down": rec[3], "left": rec[4]}})
        areas[dh] = {"pointer": p, "rooms": rooms}
    with open(out, "w") as f:
        json.dump(areas, f, indent=1)
    print(f"{len(areas)} areas; palace area 0x20: {len(areas[0x20]['rooms'])} rooms")


if __name__ == "__main__":
    main(*sys.argv[1:3])
