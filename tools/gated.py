#!/usr/bin/env python3
"""List the dialogue lines gated by a state variable (DIALOGUE tag -> CONDIT expression), to help name variables.

Usage: python3 -I tools/gated.py <text_dir> <offset-hex> [max_lines=4]
"""
import collections
import json
import os
import re
import sys


def main(tdir, off, n=4):
    off = int(off, 16)
    d = json.load(open(os.path.join(tdir, "dialogue.json")))
    c = {e["index"]: e["expr"] for e in json.load(open(os.path.join(tdir, "condit.json")))}
    pat = re.compile(r"([bw])\[0x0?%x\]" % off, re.I)
    hits = []
    for sc, recs in enumerate(d):
        for r in recs:
            e = c.get(r["tag"])
            if e and pat.search(e):
                hits.append((sc, e, r["text"]))
    vals = collections.Counter()
    for e in c.values():
        if pat.search(e):
            for m in re.finditer(r"\[0x%x\]\)?\s*(==|!=|<|>|<=|>=|AND)\s*\(?(\d+)" % off, e, re.I):
                vals[m.group(1) + m.group(2)] += 1
    print(f"== {hex(off)}: used in {sum(1 for e in c.values() if pat.search(e))} conditions, {len(hits)} dialogue lines; comparisons {dict(vals.most_common(8))}")
    shown = [h for h in hits if h[2]]
    step = max(1, len(shown) // n)
    for sc, e, t in shown[::step][:n]:
        print(f"   [{sc}] {e[:72]}  =>  {t[:70]}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 4)
