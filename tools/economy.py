#!/usr/bin/env python3
"""Economy and army summary from a save: stocks, charisma, troop jobs, Atreides troops per sietch.

Findings used (docs/STATE.md, docs/PLAYTHROUGH.md): spice stocks w[0xA0] Atreides and w[0xA8] Harkonnen in units of 10 kg;
charisma byte [0x29] (shown as byte/2); rallied troops [0x28]; troop records DS:08AA (27 bytes), job byte at +3:
0x04 = army (earlier controlled test, and troops on 4 are the already-trained ones), 0x10 = spice (after the game's own skill step), 0x00 = default
(reports as spice), 0x80 = rallied but unassigned/idle?, 0x8C/0x8D = Harkonnen troops. Usage: python3 -I tools/economy.py <save>
"""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import savegame as s


def main(path):
    sv = s.load(path)
    st = sv["state"]
    w = lambda o: st[o] | st[o + 1] << 8
    print(f"day {(sv['time'] >> 4) + 1} hour {sv['time'] & 15}  phase {st[0x2A]} (chapter {st[0x2A] // 4})")
    print(f"charisma {st[0x29] // 2} (byte {st[0x29]})  rallied troops byte[0x28]={st[0x28]}  sietches visited {st[0x25]}")
    print(f"spice stock Atreides {w(0xA0) * 10} kg   Harkonnen {w(0xA8) * 10} kg   shipment state w[0x4E]={w(0x4E)}")
    tr = s.troops(st)
    sie = s.sietches(st)
    by = {}
    for x in sie:
        t = x["housed_troop"]
        if 0 < t <= len(tr):
            by.setdefault(tr[t - 1]["job"], []).append(x["name"])
    names = {0: "default/spice", 0x10: "spice", 0x04: "army", 0x26: "army (ordered)", 0x80: "idle/unassigned"}
    for j, lst in sorted(by.items()):
        print(f"job {j:#04x} {names.get(j, '?'):16s} {len(lst):2d} sietches: {', '.join(lst[:8])}{' ...' if len(lst) > 8 else ''}")
    ev = [x for x in sie if x["inventory"] and any(x["inventory"].values())]
    tot = {k: sum(x["inventory"][k] for x in sie if x["discovered"]) for k in ("harvesters", "ornithopters", "knives", "guns", "weirding", "atomics", "bulbs")}
    print("equipment in discovered sietches:", tot)


if __name__ == "__main__":
    main(sys.argv[1])
