#!/usr/bin/env python3
"""Export DIALOGUE.unp (136 conversation scripts) with phrase text resolved.

Layout: `u16` offset list; each script is 4-byte records ended by FF FF: b0 b1 b2 b3.
Read from the game's own code (seg000:9fab-9fcd, `evaluate_condition_ax`; CORRECTED: my first version had the
fields swapped):
    b0 = flags (low nibble = ACTION run when the line is spoken, see dialogue_actions.py; 0x80/0x40/0x20/0x10 bits
         control repeats and who says it)
    condition number = b1 | ((b2 >> 6) & 3) << 8   -> entry of CONDIT; the line can only be said when it holds
    phrase number    = b3 | (b2 & 0x03) << 8        -> PHRASE{n}1 (0..478) followed by PHRASE{n}2 (479..948)
                       (seg000:9ffc: `and ax, 3FFh`); b2 bits 2-3 (`note`) are a separate flag: a spoken line with them set
                       is logged (seg000:a05e). CORRECTED: reading 6 bits made 38 lines look like text-less "special events".
                       b2 bit 4 (`always`): with the Mixer on No Subtitles the line is still shown, in a balloon (seg000:a0f1).
    `off` = the record's byte offset in the table; the game marks a spoken line by setting b0 bit 0x80 there, and the
    table (with those marks) is saved 4600 bytes before the 0x1261-byte state block of a save.
`tag` is kept as an alias of the condition number so older tools keep working.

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
    P1, P2 = T["PHRASE11"], T["PHRASE12"]   # persons 0-5 (scripts 0-47: Leto..Stilgar) read PHRASE11, persons 6 and up (Kynes..) read PHRASE12 (checked by content: Kynes talks of bulbs, the Emperor of shipments)
    scripts = []
    for k in range(n):
        e = d[offs[k]:offs[k + 1]]
        recs, p = [], 0
        while e[p:p + 2] != b"\xff\xff":
            b0, b1, b2, b3 = e[p:p + 4]
            p += 4
            # both numbers are ONE-BASED (checked against the real game's saved "said" marks: Leto's first meeting speaks record 0, whose
            # phrase number 1 is PHRASE[0] "I am the Duke Leto Atreides, your father." and whose condition number 1 is CONDIT[0], the
            # start-of-game flag b[0xFC]; the evaluator reads the table at [si-2] and the speaker adds 800h to the number minus one)
            cond = (b1 | ((b2 >> 6) & 3) << 8) - 1
            i = (b3 | (b2 & 0x03) << 8) - 1
            recs.append({"flags_a": b0, "cond": cond, "tag": cond, "phrase": i, "phrase_field": i + 1, "note": (b2 >> 2) & 3, "always": (b2 >> 4) & 1, "off": offs[k] + p - 4,
                         "text": (P1 if k < 48 else P2)[i] if 0 <= i < len((P1 if k < 48 else P2)) else None})
        scripts.append(recs)
    json.dump(scripts, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    tot = sum(len(s) for s in scripts)
    bad = sum(1 for s in scripts for r in s if r["text"] is None)
    print(f"{n} scripts, {tot} records, {bad} with phrase number out of range")


if __name__ == "__main__":
    main(*sys.argv[1:4])
