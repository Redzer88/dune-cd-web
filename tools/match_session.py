#!/usr/bin/env python3
"""Match the hundreds of real-game screenshots saved during the playthrough against my composed rooms (SIET_xx, PALACE_xx).

Screenshots are the computer-use captures in the session's tool-results folder (window at 0.5 or 0.6 scale). Only the sizes
whose layout I know are used: 480x374/375 (960x749 window at 0.5: title 14 px, room view = next 274 px) and 576x449 (0.6: 17 + 328).
Usage: python3 -I tools/match_session.py <tool-results dir> <rooms dir> <out.json>
"""
import json, os, subprocess, sys, tempfile, re
from concurrent.futures import ThreadPoolExecutor

CROPS = {(480, 374): "crop=480:274:0:14", (480, 375): "crop=480:274:0:14", (576, 449): "crop=576:328:0:17",
         (432, 510): "crop=400:230:16:112", (644, 470): "crop=594:340:24:18", (644, 471): "crop=594:340:24:18"}


def size(path):
    o = subprocess.run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", path], capture_output=True, text=True).stdout.split()
    return int(o[-3]), int(o[-1])


def prep(src, dst, vf):
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", src, "-vf", vf + ",scale=320:152:flags=area", dst], check=True)


def ssim(a, b):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", a, "-i", b, "-lavfi", "[0:v][1:v]ssim", "-f", "null", "-"], capture_output=True, text=True)
    m = re.search(r"All:([0-9.]+)", r.stderr)
    return float(m.group(1)) if m else -1


def main(shots, rooms, out):
    tmp = tempfile.mkdtemp()
    cands = {}
    for f in sorted(os.listdir(rooms)):
        if f.startswith(tuple(os.environ.get("CANDS", "SIET_,PALACE_").split(","))) and f.endswith(".png"):
            d = os.path.join(tmp, "c_" + f); prep(os.path.join(rooms, f), d, "crop=320:152:0:0"); cands[f[:-4]] = d
    files = []
    for f in sorted(os.listdir(shots)):
        if f.endswith(".jpg") and f.startswith("mcp-computer-use"):
            sz = size(os.path.join(shots, f))
            if sz in CROPS: files.append((f, CROPS[sz]))
    print(len(files), "screenshots,", len(cands), "candidates")

    def work(item):
        f, vf = item; d = os.path.join(tmp, "s_" + f + ".png"); prep(os.path.join(shots, f), d, vf)
        sc = {n: ssim(d, c) for n, c in cands.items()}
        return f, sorted(sc.items(), key=lambda x: -x[1])[:3]
    with ThreadPoolExecutor(8) as ex: res = list(ex.map(work, files))
    json.dump(res, open(out, "w"), indent=0)
    print("done")


if __name__ == "__main__":
    main(*sys.argv[1:4])
