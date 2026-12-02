#!/usr/bin/env python3
"""Match real-game screenshots (DOSBox window captures) to my composed rooms with ffmpeg SSIM.

A capture is a scaled JPEG of the whole DOSBox window (0.6 scale: 576x449; title bar 17 px;
game area = top 328 rows = the 152-row room view). Both images are cropped to the room view and
scaled to 320x152 before comparing, so people (not drawn in my rooms) lower the score a little.

Usage: python3 -I tools/match_refs.py <capture_dir> <rooms_dir> [prefix=ALL] [only_capture_file]
"""
import os
import re
import subprocess
import sys


def ssim(real, mine):
    # real: window capture; mine: 320x200 room png (top 152 rows are the room view)
    graph = ("[0:v]crop=576:328:0:17,scale=320:152:flags=area[a];"
             "[1:v]crop=320:152:0:0,format=rgb24[b];[a]format=rgb24[a2];[a2][b]ssim")
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", real, "-i", mine, "-lavfi", graph, "-f", "null", "-"],
                       capture_output=True, text=True)
    m = re.search(r"All:([0-9.]+)", r.stderr)
    return float(m.group(1)) if m else -1.0


def main(cap_dir, rooms_dir, prefix="ALL", only=None):
    """prefix: SIET / PALACE / HARK / VILG, or ALL. only: restrict to one capture file name."""
    rooms = sorted(f for f in os.listdir(rooms_dir) if f.endswith(".png") and (prefix == "ALL" or f.startswith(prefix + "_")))
    for ref in sorted(os.listdir(cap_dir)):
        if not ref.startswith("ref_") or not ref.endswith(".jpg") or (only and ref != only):
            continue
        scores = sorted(((ssim(os.path.join(cap_dir, ref), os.path.join(rooms_dir, r)), r) for r in rooms), reverse=True)
        top = ", ".join(f"{r[:-4]}={s:.3f}" for s, r in scores[:3])
        print(f"{ref}: best {top}")


if __name__ == "__main__":
    main(*sys.argv[1:4])
