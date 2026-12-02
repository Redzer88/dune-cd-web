#!/usr/bin/env python3
"""Find which (SAL layout, sprite sheet) pair a real-game screenshot shows.

Renders every layout of PALACE.SAL / SIET.SAL with every candidate sheet (no people, no sky
backdrop) and ranks them against a capture by ffmpeg SSIM (see match_refs.py for the capture format).

Usage: python3 -I tools/match_combos.py <capture.jpg> [top_n=5]
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import img  # noqa: E402
import match_refs  # noqa: E402
import png  # noqa: E402
import sal  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# resource indices 19.. from the open-source resource list (see docs/FORMATS.md)
SHEETS = ["GENERIC", "PROUGE", "COMM", "EQUI", "BALCON", "CORR", "POR", "SIET1", "XPLAIN9", "BUNK", "FINAL",
          "SERRE", "BOTA", "PALPLAN"]


def main(capture, top=5):
    unp = os.path.join(ROOT, "source_assets", "unpacked")
    raw = os.path.join(ROOT, "source_assets", "raw")
    sheets = {}
    for n in SHEETS:
        p = os.path.join(unp, n + ".unp")
        if not os.path.exists(p):
            continue
        d = open(p, "rb").read()
        pal, st = img.parse_palette(d)
        sh = img.parse_sheet(d, st)
        if sh and pal:
            sheets[n] = (pal, sh)
    results = []
    with tempfile.TemporaryDirectory() as tmp:
        for sal_name in ("PALACE", "SIET"):
            rooms = sal.parse(open(os.path.join(raw, sal_name + ".SAL"), "rb").read())
            for i, room in enumerate(rooms):
                mx = max([it["n"] for it in room["items"] if it["t"] == "sprite"], default=0)
                for n, (pal, sh) in sheets.items():
                    if len(sh) < mx - 1:
                        continue
                    mask = bytearray(320 * 200)
                    fb = sal.compose(room, sh, mask_out=mask)
                    rgba = bytearray()
                    for k in range(320 * 200):
                        rgba += bytes(pal[fb[k]] if mask[k] else (0, 0, 0)) + b"\xff"
                    path = os.path.join(tmp, "x.png")
                    png.write_rgba(path, 320, 200, bytes(rgba))
                    results.append((match_refs.ssim(capture, path), f"{sal_name}_{i:02d} + {n}"))
    for s, name in sorted(results, reverse=True)[:top]:
        print(f"{s:.3f}  {name}")


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 5)
