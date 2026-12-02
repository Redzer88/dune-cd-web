#!/usr/bin/env python3
"""Build a table of game-state variables: how often CONDIT uses each, and its value in each save game.

Usage: python3 -I tools/statemap.py <condit.json> <save_dir> <out.json>
"""
import collections
import glob
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import savegame  # noqa: E402


def main(condit, save_dir, out):
    conds = json.load(open(condit))
    saves = {os.path.basename(f)[-6:-4]: savegame.load(f) for f in sorted(glob.glob(os.path.join(save_dir, "*.SAV")))}
    uses = collections.defaultdict(lambda: {"count": 0, "indices": [], "width": set()})
    for c in conds:
        for m in re.finditer(r"([bw])\[0x([0-9a-f]+)\]", c["expr"]):
            u = uses[int(m.group(2), 16)]
            u["count"] += 1
            u["width"].add(m.group(1))
            if len(u["indices"]) < 5:
                u["indices"].append(c["index"])
    rows = []
    for off, u in sorted(uses.items()):
        row = {"offset": off, "hex": hex(off), "width": "".join(sorted(u["width"])), "condit_uses": u["count"],
               "example_conditions": u["indices"], "values": {}}
        for name, s in saves.items():
            st = s["state"]
            row["values"][name] = st[off] | (st[off + 1] << 8 if "w" in u["width"] else 0)
        rows.append(row)
    json.dump({"saves": {k: {"time": v["time"], "day": (v["time"] >> 4) + 1, "hour": v["time"] & 15} for k, v in saves.items()},
               "variables": rows}, open(out, "w"), indent=1)
    print(f"{len(rows)} variables used by CONDIT; {len(saves)} saves")


if __name__ == "__main__":
    main(*sys.argv[1:4])
