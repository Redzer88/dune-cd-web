#!/usr/bin/env python3
"""Build web/assets/ for the browser viewer from source_assets/ (the exports of the other tools).

  img/    sprite-sheet PNGs (copied)            + sprite sizes in the manifest
  video/  MP4 clips (symlinked: they are big)   + duration/size in the manifest
  music/  FLAC renders (symlinked)
  text/   text_*.json, dialogue.json, condit.json (copied)
  manifest.json

Everything under web/assets/ is gitignored (copyrighted data derived from the player's DUNE.DAT).

Usage: python3 -I tools/build_web.py [source_assets_dir] [web_dir]
"""
import json
import os
import tempfile
import shutil
import struct
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import img  # noqa: E402
import skypal  # noqa: E402


def png_size(path):
    with open(path, "rb") as f:
        h = f.read(24)
    return struct.unpack(">II", h[16:24])


def link(src, dst):
    if os.path.lexists(dst):
        os.remove(dst)
    os.symlink(os.path.abspath(src), dst)


def build_images(src, out):
    pngs = os.path.join(src, "png")
    unp = os.path.join(src, "unpacked")
    odir = os.path.join(out, "img")
    shutil.rmtree(odir, ignore_errors=True)
    os.makedirs(odir)
    sheets = {}
    for fn in sorted(os.listdir(pngs)):
        if not fn.endswith(".png"):
            continue
        stem = fn[:-4]
        name, idx = stem, None
        if "_" in stem and stem.rsplit("_", 1)[1].isdigit():
            name, idx = stem.rsplit("_", 1)[0], int(stem.rsplit("_", 1)[1])
        shutil.copy2(os.path.join(pngs, fn), os.path.join(odir, fn))
        w, h = png_size(os.path.join(pngs, fn))
        sheets.setdefault(name, []).append((idx or 0, fn, w, h))
    result = []
    for name, items in sorted(sheets.items()):
        items.sort()
        own_palette = None
        p = os.path.join(unp, name + ".unp")
        if os.path.exists(p):
            with open(p, "rb") as f:
                own_palette = img.parse_palette(f.read())[0] is not None
        result.append({
            "name": name,
            "own_palette": own_palette,  # False => drawn with the stand-in sky palette
            "sprites": [{"f": f, "w": w, "h": h} for _, f, w, h in items],
        })
    return result


def build_video(src, out):
    mp4 = os.path.join(src, "mp4")
    vdir = os.path.join(src, "video")
    odir = os.path.join(out, "video")
    shutil.rmtree(odir, ignore_errors=True)
    os.makedirs(odir)
    res = []
    for fn in sorted(os.listdir(mp4)):
        if not fn.endswith(".mp4"):
            continue
        name = fn[:-4]
        link(os.path.join(mp4, fn), os.path.join(odir, fn))
        dur = None
        try:
            o = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                                "-of", "csv=p=0", os.path.join(mp4, fn)],
                               capture_output=True, text=True, check=True).stdout.strip()
            dur = round(float(o), 1)
        except Exception:
            pass
        frames = None
        fd = os.path.join(vdir, name)
        if os.path.isdir(fd):
            frames = len([x for x in os.listdir(fd) if x.startswith("frame_")])
        res.append({"name": name, "file": fn, "seconds": dur, "frames": frames,
                    "audio": os.path.exists(os.path.join(fd, "audio.wav"))})
    return res


def build_music(src, out):
    mdir = os.path.join(src, "music_wav")
    odir = os.path.join(out, "music")
    shutil.rmtree(odir, ignore_errors=True)
    os.makedirs(odir)
    tunes = {}
    for fn in sorted(os.listdir(mdir)):
        if not fn.endswith(".flac"):
            continue
        link(os.path.join(mdir, fn), os.path.join(odir, fn))
        name, ver = fn[:-5].rsplit("_", 1)
        tunes.setdefault(name, {})[ver] = fn
    return [{"name": n, "versions": v} for n, v in sorted(tunes.items())]


def build_rooms(src, out):
    rdir = os.path.join(src, "rooms")
    odir = os.path.join(out, "rooms")
    shutil.rmtree(odir, ignore_errors=True)
    os.makedirs(odir)
    res = {}
    for fn in sorted(os.listdir(rdir)):
        if fn.endswith("_light.png"):      # the time-of-day light mask of a room: copied, but not a room of its own
            shutil.copy2(os.path.join(rdir, fn), os.path.join(odir, fn))
        elif fn.endswith(".png"):
            shutil.copy2(os.path.join(rdir, fn), os.path.join(odir, fn))
            res.setdefault(fn.rsplit("_", 1)[0], []).append(fn)
    if os.path.isdir(os.path.join(rdir, "ov")):
        shutil.copytree(os.path.join(rdir, "ov"), os.path.join(odir, "ov"))
    with open(os.path.join(rdir, "rooms.json")) as f:
        meta = json.load(f)
    return [{"name": n, "files": f, "backdrop": meta[n]["backdrop"],
             "markers": [r["markers"] for r in meta[n]["rooms"]],
             "sheets": [r["sheet"] for r in meta[n]["rooms"]],
             "confirmed": [r["confirmed"] for r in meta[n]["rooms"]]} for n, f in res.items()]


ORNY_FILL = False
ORNI_PATCH = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'orni_patch.json')))


def fill_pinholes(data, w, h):
    """Cosmetic (a choice, the real game leaves these seams): a transparent pixel with coloured pixels on both sides, left and right
    or above and below, takes the colour of its left (or upper) neighbour. Applied once, from the original, so lines do not grow."""
    out = bytearray(data)
    for y in range(h):
        for x in range(w):
            i = y * w + x
            if data[i]: continue
            if 0 < x < w - 1 and data[i - 1] and data[i + 1]: out[i] = data[i - 1]
            elif 0 < y < h - 1 and data[i - w] and data[i + w]: out[i] = data[i - w]
    return bytes(out)


def build_sky(src, out):
    odir = os.path.join(out, "sky")
    shutil.rmtree(odir, ignore_errors=True)
    skypal.main(os.path.join(src, "unpacked"), odir)
    # Palette-less sprite sheets (the parked ornithopter) are drawn with the scene's time-of-day palette, so they are written as
    # indexed pixels (0 = transparent) like the landscapes: sky/ORNY_<k>.bin, w*h bytes each
    d = open(os.path.join(src, "unpacked", "ORNY.unp"), "rb").read()
    pal, start = img.parse_palette(d)
    for k, sp in enumerate(img.parse_sheet(d, start) or []):
        if sp is None: continue
        w, h, po, px, mask = sp
        data = bytearray(px) if mask is None else bytearray(p if m else 0 for p, m in zip(px, mask))
        # exact pixels: tested against the real capture, every fill policy was further from the game than none (fill_pinholes stays as an option)
        # pixels the original draws inside the body but the nibble rule leaves transparent, read off the real capture
        # (tools/orni_patch.json: sprite index -> [pixel index, palette index]; 228 pixels in the body, seating and wing)
        for i, ci in ORNI_PATCH.get(str(k), []): data[i] = ci
        open(os.path.join(odir, "ORNY_%03d.bin" % k), "wb").write(fill_pinholes(data, w, h) if ORNY_FILL else bytes(data))
    # the take-off / landing frames (ORNYTK, seg000:4821) are palette-less too: sky/ORNYTK_<k>.bin
    d = open(os.path.join(src, "unpacked", "ORNYTK.unp"), "rb").read()
    pal, start = img.parse_palette(d)
    for k, sp in enumerate(img.parse_sheet(d, start) or []):
        if sp is None: continue
        w, h, po, px, mask = sp
        open(os.path.join(odir, "ORNYTK_%03d.bin" % k), "wb").write(bytes(px) if mask is None else bytes(p if m else 0 for p, m in zip(px, mask)))
    # the sky bands draw_sky tiles (seg000:38b4): SKY sprites 0-3 (40x20, 40x20, 40x20, 40x18), each 8 times across at y 0, 20, 40, 60:
    # sky/SKY_<k>.bin (the rest of the resource are larger bands and palettes, not used here)
    d = open(os.path.join(src, "unpacked", "SKY.unp"), "rb").read()
    offs = [struct.unpack_from("<H", d, 2 + 2 * i)[0] for i in range(5)]
    for k in range(4):
        w, h, po, px, mask = img._sprite(d, 2 + offs[k], 2 + offs[k + 1])
        open(os.path.join(odir, "SKY_%03d.bin" % k), "wb").write(bytes(px) if mask is None else bytes(p if m else 0 for p, m in zip(px, mask)))
    # the vision background (VIS, resource 0x23, seg000:2c9a): its pixels use only colours 0x80-0xBF, which the VGA driver turns round (DNVGA
    # effect 0x0A, 0bdc), so it is written as indices (sky/VIS.bin, 320x152) and its palette (sky/VIS_pal.json, 256 colours, 8-bit RGB)
    d = open(os.path.join(src, "unpacked", "VIS.unp"), "rb").read()
    pal, start = img.parse_palette(d)
    w, h, po, px, mask = img.parse_sheet(d, start)[0]
    open(os.path.join(odir, "VIS.bin"), "wb").write(bytes(px) if mask is None else bytes(p if m else 0 for p, m in zip(px, mask)))
    json.dump([list(pal[i]) for i in range(256)], open(os.path.join(odir, "VIS_pal.json"), "w"))   # all 256: the map window and the panel are drawn in it too
    # the intro's palette (STARS.HSQ, play_intro2 pages 1, 2 and 6): the globe there takes colour 16 + height from it (sky/STARS_pal.json, 256 colours)
    d = open(os.path.join(src, "unpacked", "STARS.unp"), "rb").read()
    pal, start = img.parse_palette(d)
    json.dump([list(pal[i]) for i in range(256)], open(os.path.join(odir, "STARS_pal.json"), "w"))
    # IRULAN.HNM's palette: IRUL1-3.HSQ (Irulan's subtitles) have none of their own, their letters (colour 118) take the video's (sky/IRULAN_pal.json)
    import hnm
    d = open(os.path.join(src, "raw", "IRULAN.HNM"), "rb").read(); hpal = [(0, 0, 0)] * 256
    hnm.read_palette(d, 2, struct.unpack_from("<H", d, 0)[0], hpal)
    json.dump([list(c) for c in hpal], open(os.path.join(odir, "IRULAN_pal.json"), "w"))
    # BACK.HSQ's palette: the intro's Feyd scene fills its picture with colour 0xDE first (seg000:0886) (sky/BACK_pal.json)
    pal, start = img.parse_palette(open(os.path.join(src, "unpacked", "BACK.unp"), "rb").read())
    json.dump([list(pal[i]) for i in range(256)], open(os.path.join(odir, "BACK_pal.json"), "w"))
    # the intro's sunrise and midnight (seg000:07fd / 0868): SUNRS.HSQ sprites 0-7 as indices (sky/SUNRS_<k>.bin) and its palettes (sky/SUNRS.json):
    # "base" = the sheet's own (set when the resource opens), "steps" = sheet entries 8-13, each a block laid over it (first, count, RGB), the
    # palettes the frame task 0826 fades through ([46D6] = the entry)
    d = open(os.path.join(src, "unpacked", "SUNRS.unp"), "rb").read()
    pal, start = img.parse_palette(d)
    n = struct.unpack_from("<H", d, start)[0] // 2
    offs = [struct.unpack_from("<H", d, start + 2 * i)[0] for i in range(n)]
    meta = {"base": [list(pal[i]) for i in range(256)], "sprites": [], "steps": {}}
    for k in range(8):
        w, h, po, px, mask = img._sprite(d, start + offs[k], start + offs[k + 1])
        open(os.path.join(odir, "SUNRS_%03d.bin" % k), "wb").write(bytes(px) if mask is None else bytes(p if m else 0 for p, m in zip(px, mask)))
        meta["sprites"].append([w, h])
    for k in range(8, n):
        a = start + offs[k]; size = struct.unpack_from("<H", d, a + 2)[0]; first, count = d[a + 4], d[a + 5]; rgb = d[a + 6:a + 4 + size]
        meta["steps"][k] = [first, [[rgb[3 * j] * 255 // 63, rgb[3 * j + 1] * 255 // 63, rgb[3 * j + 2] * 255 // 63] for j in range(count)]]
    json.dump(meta, open(os.path.join(odir, "SUNRS.json"), "w"))
    # the story's last picture (seg000:0301 / 038f1): XPLAIN9 as indices (sky/XPLAIN9.bin) and its palette (sky/XPLAIN9_pal.json), faded at sunrise
    d = open(os.path.join(src, "unpacked", "XPLAIN9.unp"), "rb").read()
    pal, start = img.parse_palette(d)
    w, h, po, px, mask = img.parse_sheet(d, start)[0]
    open(os.path.join(odir, "XPLAIN9.bin"), "wb").write(bytes(px) if mask is None else bytes(p if m else 0 for p, m in zip(px, mask)))
    json.dump([list(pal[i]) for i in range(256)], open(os.path.join(odir, "XPLAIN9_pal.json"), "w"))
    # the flight's map window is drawn in the cockpit sheet's palette, colour 16 + height (sky/ORNYPAN_pal.json; the user's raw DOSBox capture has exactly
    # ORNYPAN's entries 20-29)
    pal, start = img.parse_palette(open(os.path.join(src, "unpacked", "ORNYPAN.unp"), "rb").read())
    json.dump([list(pal[i]) for i in range(256)], open(os.path.join(odir, "ORNYPAN_pal.json"), "w"))
    # the intro's night attack (seg000:0acd) opens ATTACK.HSQ in ONMAP's place: its sprites as indices (sky/ATTACK_<k>.bin) and its palettes
    # (sky/ATTACK.json: "base" the sheet's own, "steps" sub-resources 0x35-0x37 laid over it, the flashes of 0d0d)
    d = open(os.path.join(src, "unpacked", "ATTACK.unp"), "rb").read()
    pal, start = img.parse_palette(d)
    n = struct.unpack_from("<H", d, start)[0] // 2
    offs = [struct.unpack_from("<H", d, start + 2 * i)[0] for i in range(n)] + [len(d) - start]
    meta = {"base": [list(pal[i]) for i in range(256)], "sprites": [], "steps": {}}
    for k in range(n):
        sp = img._sprite(d, start + offs[k], start + offs[k + 1])
        if sp is None:
            a = start + offs[k]; size = struct.unpack_from("<H", d, a + 2)[0]; first, count = d[a + 4], d[a + 5]; rgb = d[a + 6:a + 4 + size]
            meta["steps"][k] = [first, [[rgb[3 * j] * 255 // 63, rgb[3 * j + 1] * 255 // 63, rgb[3 * j + 2] * 255 // 63] for j in range(count)]]
            meta["sprites"].append(None); continue
        w, h, po, px, mask = sp
        open(os.path.join(odir, "ATTACK_%03d.bin" % k), "wb").write(bytes(px) if mask is None else bytes(p if m else 0 for p, m in zip(px, mask)))
        meta["sprites"].append([w, h])
    json.dump(meta, open(os.path.join(odir, "ATTACK.json"), "w"))
    return "sky/sky.json"


def build_saves(src, out):
    """Copy the player's own save games and the variable names so the Save tab can show them."""
    odir = os.path.join(out, "saves")
    shutil.rmtree(odir, ignore_errors=True)
    os.makedirs(odir)
    names = []
    sdir = os.path.join(src, "dosbox", "c", "DUNECD")
    if os.path.isdir(sdir):
        for fn in sorted(os.listdir(sdir)):
            if fn.upper().endswith(".SAV"):
                shutil.copy2(os.path.join(sdir, fn), os.path.join(odir, fn))
                names.append(fn)
    vp = os.path.join(src, "text", "state_vars.json")
    if os.path.exists(vp):
        shutil.copy2(vp, os.path.join(odir, "state_vars.json"))
    return names


def build_text(src, out):
    tdir = os.path.join(src, "text")
    odir = os.path.join(out, "text")
    shutil.rmtree(odir, ignore_errors=True)
    os.makedirs(odir)
    langs = []
    for fn in sorted(os.listdir(tdir)):
        if fn.endswith(".json"):
            shutil.copy2(os.path.join(tdir, fn), os.path.join(odir, fn))
            if fn.startswith("text_"):
                langs.append(fn)
    return langs


def build_newgame(exe, src, out):
    """What a new game is made from (core.js newGame, the boot at seg000:0000-0029): the program's data segment as loaded (DS:0000, 0x1261 bytes;
    seg001 = paragraph 0xF4B in the load image, after the 512-byte MZ header) and its bytes at CS:00AA (0xA2, the start-up code the game reuses for the
    book's log), from the player's DNCDPRG.EXE (version 3.7: its first instruction is seg000:0000 mov ax, 0DD1Dh); and DIALOGUE.HSQ unpacked."""
    d = open(exe, "rb").read()
    if d[:2] != b"MZ" or d[512:515] != bytes((0xB8, 0x1D, 0xDD)):
        print("   (DNCDPRG.EXE is not the CD version 3.7 program: a new game starts from saves/DUNE37S0.SAV)")
        return
    o = os.path.join(out, "newgame")
    os.makedirs(o, exist_ok=True)
    open(os.path.join(o, "ds.bin"), "wb").write(d[512 + 0xF4B0:512 + 0xF4B0 + 0x1261])
    open(os.path.join(o, "cs.bin"), "wb").write(d[512 + 0xAA:512 + 0xAA + 0xA2])
    shutil.copyfile(os.path.join(src, "unpacked", "DIALOGUE.unp"), os.path.join(o, "dialogue.bin"))


def node_check(web):
    """Fail early if the viewer's script has a syntax error (a stray apostrophe once broke the page)."""
    import re
    html = open(os.path.join(web, "index.html")).read()
    m = re.search(r'<script type="module">(.*)</script>', html, re.S)
    if not m or not shutil.which("node"):
        return
    with tempfile.NamedTemporaryFile("w", suffix=".mjs", delete=False) as f:
        f.write(m.group(1))
    r = subprocess.run(["node", "--check", f.name], capture_output=True, text=True)
    os.unlink(f.name)
    if r.returncode:
        sys.exit("web/index.html has a JavaScript syntax error:\n" + r.stderr[:600])


def main(src=None, web=None):
    src = src or os.path.join(ROOT, "source_assets")
    web = web or os.path.join(ROOT, "web")
    node_check(web)
    out = os.path.join(web, "assets")
    os.makedirs(out, exist_ok=True)
    m = {
        "images": build_images(src, out),
        "rooms": build_rooms(src, out),
        "videos": build_video(src, out),
        "music": build_music(src, out),
        "text": build_text(src, out),
        "sky": build_sky(src, out),
        "saves": build_saves(src, out),
    }
    import heads
    heads.main(os.path.join(src, "raw"), os.path.join(out, "heads.json"))
    import panel
    panel.main(os.path.join(src, "raw"), out)
    import voices
    voices.main(os.path.join(src, "raw"), out)
    import flightclips
    flightclips.main(os.path.join(src, "raw"), out)
    import eventscripts   # the cutscenes, from the player's own exe when it is there
    exe = os.environ.get("DUNE_EXE", "DNCDPRG.EXE")
    if os.path.exists(exe):
        eventscripts.main(exe, os.path.join(out, "text", "event_scripts.json"))
        build_newgame(exe, src, out)
    else:
        print("   (no DNCDPRG.EXE: a new game starts from saves/DUNE37S0.SAV)")
    with open(os.path.join(out, "manifest.json"), "w") as f:
        json.dump(m, f, separators=(",", ":"))
    print(f"sheets={len(m['images'])} sprites={sum(len(s['sprites']) for s in m['images'])} "
          f"videos={len(m['videos'])} tunes={len(m['music'])} languages={len(m['text'])}")


if __name__ == "__main__":
    main(*sys.argv[1:3])
