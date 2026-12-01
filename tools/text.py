#!/usr/bin/env python3
"""Export Dune's string tables (PHRASEnm, COMMANDn) as UTF-8 JSON.

Each table: `u16` offset list (first offset / 2 = entry count), strings end 0xFF.
Plain 8-bit text; `\\r` = line break. Accents use font-specific codes per
language (mapped below). Other control bytes (variable inserts like 0x92 +
byte, colour/format codes) are kept as `{XX}` so nothing is lost.

Languages: 1 en, 2 fr, 3 de, 4 en (same text as 1), 5 it, 6 es, 7 fr (same as 2).

Usage: python3 -I tools/text.py <unpacked_dir> <out_dir>
"""
import json
import os
import struct
import sys

LANG = {1: "en", 2: "fr", 3: "de", 4: "en2", 5: "it", 6: "es", 7: "fr2"}
ACCENT = {
    2: {0x5B: "â", 0x5C: "ê", 0x5D: "î", 0x5E: "ô", 0x5F: "û",
        0x7B: "à", 0x7C: "é", 0x7D: "è", 0x7E: "ù", 0x7F: "ç"},
    3: {0x15: "ß", 0x1B: "ä", 0x1E: "ö", 0x1F: "ü", 0x16: "Ä", 0x19: "Ö", 0x1A: "Ü"},
    5: {0x11: "ò", 0x12: "ì", 0x7B: "à", 0x7C: "é", 0x7D: "è", 0x7E: "ù"},
    6: {0x09: "¡", 0x40: "¿", 0x0B: "ñ", 0x0C: "Ñ", 0x0E: "á", 0x0F: "ó",
        0x10: "ú", 0x60: "í", 0x7C: "é"},
}
ACCENT[4], ACCENT[1] = {}, {}
ACCENT[7] = ACCENT[2]


def decode(s, lang):
    acc = ACCENT[lang]
    out = []
    for b in s:
        if b == 0xFF:
            break
        if b in acc:
            out.append(acc[b])
        elif b == 0x0D:
            out.append("\n")
        elif 0x20 <= b < 0x7F:
            out.append(chr(b))
        else:
            out.append("{%02X}" % b)
    return "".join(out)


def table(path):
    d = open(path, "rb").read()
    n = struct.unpack_from("<H", d, 0)[0] // 2
    offs = [struct.unpack_from("<H", d, 2 * i)[0] for i in range(n)] + [len(d)]
    return [d[offs[i]:offs[i + 1]] for i in range(n)]


def main(in_dir, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    for lang in range(1, 8):
        out = {}
        for name in (f"PHRASE{lang}1", f"PHRASE{lang}2", f"COMMAND{lang}"):
            p = os.path.join(in_dir, name + ".unp")
            if os.path.exists(p):
                out[name] = [decode(s, lang) for s in table(p)]
        fn = os.path.join(out_dir, f"text_{lang}_{LANG[lang]}.json")
        with open(fn, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, indent=1)
        print(fn, {k: len(v) for k, v in out.items()})


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
