#!/usr/bin/env python3
"""Full sietch map from a save: every discovered sietch with its map offset from the palace and its troop.

Position formula (verified on the day-15 save, see docs/PLAYBOOK.md D3): x = byte3 (east, ~6.25 cockpit-map px per unit),
y = signed byte4 (south, 5 px per unit), both read from the 28-byte record at DS:0100+28k. Offsets are given in "units"
(1 unit = 1 byte step) and in Dune Map scroll steps (one scroll press is about 32 units east/west, 25 units north/south,
measured on the real game: one east press moved the palace ~190 px, one north press ~120 px at 6 px per unit).
Usage: python3 -I tools/sietchmap.py <save> [out.svg]
"""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import savegame as s

JOBS = {0: "spice", 4: "?4", 16: "?16", 38: "?38 (armed)", 128: "?128", 140: "?140"}
STEP_X, STEP_Y = 32.0, 25.0


def load(path):
    st = s.load(path)["state"]
    tr = s.troops(st)
    rows = []
    for k, x in enumerate(s.sietches(st)):
        r = st[0x100 + 28 * k:0x100 + 28 * (k + 1)]
        y = r[4] - 256 if r[4] > 127 else r[4]
        t = x["housed_troop"]
        rows.append({"k": k, "name": x["name"], "x": r[3], "y": y, "disc": x["discovered"], "visited": x["visited"],
                     "troop": t, "job": tr[t - 1]["job"] if 0 < t <= len(tr) else None, "inv": x["inventory"]})
    return rows


def main(path, out=None):
    rows = load(path)
    pal = rows[0]
    print(f"{'sietch':20s} {'dx':>5s} {'dy':>5s}  steps east/south  troop job   discovered")
    for r in sorted(rows, key=lambda r: abs(r["x"] - pal["x"]) + abs(r["y"] - pal["y"])):
        if not r["disc"]:
            continue
        dx, dy = r["x"] - pal["x"], r["y"] - pal["y"]
        print(f"{r['name']:20s} {dx:5d} {dy:5d}  {dx / STEP_X:6.1f} / {dy / STEP_Y:5.1f}   {str(r['troop']):>3s} {str(JOBS.get(r['job'], r['job'])):12s}")
    if out:
        xs = [r["x"] for r in rows]; ys = [r["y"] for r in rows]
        sx, sy = 4, 4
        w, h = (max(xs) - min(xs) + 20) * sx, (max(ys) - min(ys) + 20) * sy
        el = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" style="background:#f5d17a">']
        for r in rows:
            cx, cy = (r["x"] - min(xs) + 10) * sx, (r["y"] - min(ys) + 10) * sy
            col = "#a0107c" if r["k"] == 0 else ("#c00" if r["job"] not in (None, 0) else "#444" if r["troop"] else "#999")
            el.append(f'<circle cx="{cx}" cy="{cy}" r="5" fill="{col}" opacity="{1 if r["disc"] else 0.3}"/>')
            if r["disc"]:
                el.append(f'<text x="{cx + 7}" y="{cy + 3}" font-size="9">{r["name"]}</text>')
        el.append("</svg>")
        open(out, "w").write("\n".join(el))


if __name__ == "__main__":
    main(*sys.argv[1:3])
