#!/usr/bin/env python3
"""Decode the 27-byte troop records at DS:08AA of a Dune CD save (68 records, ends at DS:0FBB).

Layout, read from the game code (DNCDPRG.lst: the report builder loc_031f6 at seg000:31f6, strength loc_0342d at 342d, the
iterator loc_06639 at 663c) and checked against the in-game reports ("1340 men. Motivation 19%. Novice in army"):
  +00 id            +01 next troop in the same place        +02 ?
  +03 job/state     0x80 not rallied (waiting) / 0x40 on the move (destination in +0C) / 0x20 ? / 0x10 spice-type /
                    low nibble: job (0 spice default, 1 prospect, 4 army, 8 ecology, 6 army ordered...), 0x8C/0x8D Harkonnen
  +04 word          pointer to the sietch record (DS:0100 + 28*k) where the troop is
  +06 4 bytes       copy of that sietch's position (bytes 2-5 of its record)
  +0A word          game-time stamp of the last event
  +0C word          destination sietch pointer (used when the troop is moving)
  +0E word          accumulated output (spice mined for spice troops)
  +10 word, +12 word  equipment / state bit sets
  +14 byte          game day when the current job started ("doing X for N days" = today - this)
  +15 byte          MOTIVATION in percent
  +16,+17,+18       abilities: +16 spice, +17 army, +18 other (ecology?)  (0..255; names Novice... by thresholds)
  +19 byte          flags (0x80/0x40 ...) and low bits = equipment strength multiplier
  +1A byte          MEN / 10  (190 -> 1900 men)
Usage: python3 -I tools/troops.py <save>
"""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import savegame as s


def troops(st):
    sietches = s.sietches(st)
    out = []
    for i in range(68):
        r = st[0x8AA + 27 * i:0x8AA + 27 * (i + 1)]
        w = lambda o: r[o] | r[o + 1] << 8
        def where(p):
            k = (p - 0x100) // 28
            return sietches[k]["name"] if 0 <= k < 70 and (p - 0x100) % 28 == 0 else None
        out.append({"id": r[0], "job": r[3], "at": where(w(4)), "dest": where(w(0x0C)) if r[3] & 0x40 else None,
                    "days": None, "start_day": r[0x14], "motivation": r[0x15], "abil": (r[0x16], r[0x17], r[0x18]),
                    "flags": r[0x19], "men": r[0x1A] * 10, "output": w(0x0E), "equip": (w(0x10), w(0x12)), "raw": r.hex(" ")})
    return out


def main(path):
    sv = s.load(path)
    day = (sv["time"] >> 4) + 1
    t = troops(sv["state"])
    print(f"day {day}")
    print(" id job  at                 dest               men  mot  abil(spice,army,other)  days  output")
    for x in t:
        if x["job"] == 0 and x["men"] == 0:
            continue
        print(f"{x['id']:3d} {x['job']:#04x} {str(x['at']):18s} {str(x['dest'] or ''):18s} {x['men']:5d} {x['motivation']:3d}%  {x['abil']}  {day - x['start_day']:3d}  {x['output']}")
    atre = sum(x["men"] for x in t[:26] if x["job"] != 0x80)
    atre_all = sum(x["men"] for x in t[:26])
    har = sum(x["men"] for x in t[26:66])
    print(f"men: Atreides rallied {atre} (all 26: {atre_all}), Harkonnen troops 27-66: {har}")


if __name__ == "__main__":
    main(sys.argv[1])
