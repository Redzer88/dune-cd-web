#!/usr/bin/env python3
"""Which lines would each person say, per topic, in a given save? (the game's rule: first true line of script 8*person+topic)

Usage: python3 -I tools/lines_for.py <save.SAV> [person ...]
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import savegame as sg  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAMES = ['Leto', 'Jessica', 'Thufir', 'Duncan', 'Gurney', 'Stilgar', 'Kynes', 'Chani', 'Harah', 'Baron', 'Feyd', 'Emperor']


def make_eval(st):
    def ev(raw):
        p = [0]

        def operand():
            t = raw[p[0]]
            if t < 0x80:
                a = raw[p[0] + 1]; p[0] += 2
                return st[a] if t == 1 else st[a] | st[a + 1] << 8
            if t == 0x80:
                v = raw[p[0] + 1]; p[0] += 2; return v
            v = raw[p[0] + 1] | raw[p[0] + 2] << 8; p[0] += 3; return v

        s16 = lambda v: (v & 0xffff) - 0x10000 if v & 0x8000 else v

        def op(o, a, b):
            o &= 0x1f
            f = {0: lambda: 0xffff * (a == b), 2: lambda: 0xffff * (a < b), 4: lambda: 0xffff * (a > b), 6: lambda: 0xffff * (a != b),
                 8: lambda: 0xffff * (s16(a) <= s16(b)), 0xa: lambda: 0xffff * (s16(a) >= s16(b)), 0xc: lambda: (a + b) & 0xffff,
                 0xe: lambda: (a - b) & 0xffff, 0x10: lambda: a & b, 0x12: lambda: a | b}
            return f.get(o, lambda: 0)()

        def expr():
            v = operand()
            while raw[p[0]] != 0xff and raw[p[0]] < 0x80:
                o = raw[p[0]]; p[0] += 1; v = op(o, v, operand())
            return v
        v = expr()
        while raw[p[0]] != 0xff:
            o = raw[p[0]]; p[0] += 1; v = op(o, v, expr())
        return v != 0
    return ev


def main(save, people):
    st = sg.load(save)['state']
    d = json.load(open(os.path.join(ROOT, 'source_assets/text/dialogue.json')))
    c = json.load(open(os.path.join(ROOT, 'source_assets/text/condit.json')))
    conds = [bytes(int(x, 16) for x in e['raw'].split()) for e in c]
    ev = make_eval(st)
    print(f"{os.path.basename(save)}: day {(sg.load(save)['time'] >> 4) + 1}, phase {st[0x2a]}")
    for k in (people or range(len(NAMES))):
        r = st[0xfd8 + 16 * k:0xfd8 + 16 * k + 16]
        print(f"{k} {NAMES[k]}: area {r[1]:#x} room {r[0]} byte3 {r[3]:#x}")
        for t in range(8):
            recs = d[8 * k + t] if 8 * k + t < len(d) else []
            hit = next((x for x in recs if (x['text'] or x['phrase'] > 948) and ev(conds[x['cond']])), None)
            if hit:
                print(f"   topic {t}: [{hit['flags_a'] & 15}] {(hit['text'] or 'special')[:80]}")


if __name__ == '__main__':
    main(sys.argv[1], [int(x) for x in sys.argv[2:]])
