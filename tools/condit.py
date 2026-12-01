#!/usr/bin/env python3
"""Decode CONDIT.unp: 713 small condition expressions used by the game.

Semantics were read from the game's own evaluator in DNCDPRG.EXE (file offset
0xA50B operand reader, 0xA534 operator dispatch, 0xA5A7 loop):
  entry  := expr { COMBINE expr } 0xFF           (folded left to right)
  expr   := operand { OP operand }               (folded left to right)
  operand: 01 aa = byte at game-state offset aa   02 aa (any other <0x80) = word at aa
           80 vv = immediate byte                 81 vvvv = immediate word
  OP (even byte, & 0x1F): 00 ==  02 <  04 >  06 !=  08 <=(signed)  0A >=(signed)
           0C +  0E -  10 AND  12 OR  (others yield false)
  COMBINE: a byte with bit 7 set (0x90 = AND, 0x92 = OR) between expressions.
  Comparisons give 0xFFFF (true) or 0; the entry is true when the result != 0.
The meaning of each game-state offset (e.g. 0x2A, 0x28) is not known.

Usage: python3 -I tools/condit.py <unpacked_dir> <out.json>
"""
import json
import struct
import sys

OPS = {0x00: "==", 0x02: "<", 0x04: ">", 0x06: "!=", 0x08: "<=", 0x0A: ">=",
       0x0C: "+", 0x0E: "-", 0x10: "AND", 0x12: "OR"}


def operand(e, p):
    t = e[p]
    if t < 0x80:
        kind = "b" if t == 1 else "w"
        return f"{kind}[0x{e[p + 1]:02x}]", p + 2
    if t == 0x80:
        return str(e[p + 1]), p + 2
    return str(struct.unpack_from("<H", e, p + 1)[0]), p + 3


def decode(e):
    p, out = 0, ""
    while e[p] != 0xFF:
        s, p = operand(e, p)
        while e[p] != 0xFF and e[p] < 0x80:
            op = OPS.get(e[p] & 0x1F, f"op{e[p]:02x}")
            r, p = operand(e, p + 1)
            s = f"({s} {op} {r})"
        out += s
        if e[p] != 0xFF:  # combine byte
            out += f" {OPS.get(e[p] & 0x1F, 'op%02x' % e[p])} "
            p += 1
    return out


def main(unp, out):
    d = open(f"{unp}/CONDIT.unp", "rb").read()
    n = struct.unpack_from("<H", d, 0)[0] // 2
    offs = [struct.unpack_from("<H", d, 2 * i)[0] for i in range(n)] + [len(d)]
    res = []
    for i in range(n):
        e = d[offs[i]:offs[i + 1]]
        res.append({"index": i, "expr": decode(e), "raw": e.hex(" ")})
    json.dump(res, open(out, "w"), indent=1)
    print(n, "conditions; e.g.", res[1]["expr"], "|", res[7]["expr"])


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
