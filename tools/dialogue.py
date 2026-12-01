#!/usr/bin/env python3
"""Export DIALOGUE.unp (136 conversation scripts) with phrase text resolved.

Layout: `u16` offset list; each script is 4-byte records ended by FF FF:
    u8 flags_a | u16 word | u8 tag
word & 0x3FFF = phrase number into PHRASE{n}1 (0..478) followed by PHRASE{n}2
(479..948); word >> 14 = two flag bits (0x4000, 0x8000). `tag` increases along a
script and looks like a game-condition/state id. Meanings of the flag bits and
`flags_a` are NOT decoded; they are exported raw.

Usage: python3 -I tools/dialogue.py <unpacked_dir> <text_json_en> <out.json>
"""
import json
import struct
import sys


def main(unp, text_json, out):
    d = open(f"{unp}/DIALOGUE.unp", "rb").read()
    n = struct.unpack_from("<H", d, 0)[0] // 2
    offs = [struct.unpack_from("<H", d, 2 * i)[0] for i in range(n)] + [len(d)]
    T = json.load(open(text_json, encoding="utf-8"))
    phrases = T["PHRASE11"] + T["PHRASE12"]
    scripts = []
    for k in range(n):
        e = d[offs[k]:offs[k + 1]]
        recs, p = [], 0
        while e[p:p + 2] != b"\xff\xff":
            a, w, tag = struct.unpack_from("<BHB", e, p)
            p += 4
            i = w & 0x3FFF
            recs.append({"flags_a": a, "word_flags": w >> 14, "phrase": i,
                         "tag": tag, "text": phrases[i] if i < len(phrases) else None})
        scripts.append(recs)
    json.dump(scripts, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    tot = sum(len(s) for s in scripts)
    bad = sum(1 for s in scripts for r in s if r["text"] is None)
    print(f"{n} scripts, {tot} records, {bad} with phrase number out of range")


if __name__ == "__main__":
    main(*sys.argv[1:4])
