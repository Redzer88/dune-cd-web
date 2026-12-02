#!/usr/bin/env python3
"""Parse Dune room scripts (*.SAL: PALACE, SIET, VILG, HARK) and compose rooms.

Layout (after the open-source decoder at github.com/madmoose/dune, re-implemented):
  u16 offsets[n] (first offset = 2n), one per room. Not HSQ-compressed.
  room: u8 position_marker_count, then commands (u16 cmd) until 0xFFFF:
    cmd bit15 = 0 : sprite   -> u8 x_lo, u8 y, u8 pal_offset
        sprite number = cmd & 0x1FF (1 = a position marker, not drawn; n>1 -> sheet sprite n-1, 0-based; the game's draw_SAL does `dec ax`)
        x = x_lo + 256 if cmd & 0x200; flags = cmd >> 9 (0x20 bit of the byte = flip x)
    cmd 10xxxxxx   : shaded polygon (u8 h_grad, u8 v_grad, u16 x,y start; vertices
                     u16 x,u16 y with bit14 / bit15 marking the end of each side)
    cmd 11xxxxxx   : line (4 x u16)
"""
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


def parse(d):
    """Return list of rooms; each {'markers': n, 'items': [...]}."""
    cnt = struct.unpack_from("<H", d, 0)[0] // 2
    offs = list(struct.unpack_from("<%dH" % cnt, d, 0))
    rooms = []
    for r in range(cnt):
        p = offs[r]
        room = {"markers": d[p], "items": []}
        p += 1
        while True:
            cmd = struct.unpack_from("<H", d, p)[0]
            p += 2
            if cmd == 0xFFFF:
                break
            if not cmd & 0x8000:
                x = d[p] + (256 if cmd & 0x200 else 0)
                y, pal = d[p + 1], d[p + 2]
                p += 3
                room["items"].append({"t": "sprite", "n": cmd & 0x1FF, "x": x, "y": y,
                                      "flags": cmd >> 9, "pal": pal})
            elif not cmd & 0x4000:
                hg, vg = struct.unpack_from("<bb", d, p)
                sx, sy = struct.unpack_from("<HH", d, p + 2)
                p += 6
                side1, side2 = [], []
                while True:
                    x, y = struct.unpack_from("<HH", d, p)
                    p += 4
                    side1.append((x & 0x3FFF, y))
                    if x & 0x4000:
                        break
                if not x & 0x8000:
                    while True:
                        x, y = struct.unpack_from("<HH", d, p)
                        p += 4
                        side2.append((x & 0x3FFF, y))
                        if x & 0x8000:
                            break
                room["items"].append({"t": "poly", "cmd": cmd, "hg": hg, "vg": vg,
                                      "start": (sx & 0x3FFF, sy), "a": side1, "b": side2})
            else:
                room["items"].append({"t": "line", "cmd": cmd, "v": struct.unpack_from("<4H", d, p)})
                p += 8
        rooms.append(room)
    return rooms


SCALE = (0x100, 0x120, 0x140, 0x160, 0x180, 0x1C0, 0x200, 0x280)  # 8.8 fixed point divisors


def _poly(fb, it, W=320, H=200, gradient=False, mask=None, noise=True):
    """Fill (base colour = cmd & 0xFF). With gradient=True the colour changes by hg/16 per pixel across
    and vg/16 per row down from the polygon's start (8.8 fixed point, my reading of the open-source
    decoder's TODO notes); noise is not done."""
    pts = [it["start"]] + it["a"] + list(reversed(it["b"]))
    col = it["cmd"] & 0xFF
    noisy = bool(((it["cmd"] >> 8) & 0x3E)) and noise
    state = 0x1D3
    ys = [y for _, y in pts]
    for y in range(max(0, min(ys)), min(H - 1, max(ys)) + 1):
        xs = []
        for k in range(len(pts)):
            (x0, y0), (x1, y1) = pts[k], pts[(k + 1) % len(pts)]
            if y0 == y1:
                continue
            if min(y0, y1) <= y < max(y0, y1):
                xs.append(x0 + (x1 - x0) * (y - y0) / (y1 - y0))
        xs.sort()
        for a, b in zip(xs[::2], xs[1::2]):
            for x in range(max(0, int(round(a))), min(W, int(round(b)))):
                if gradient:
                    c = (col * 256 + it["vg"] * 16 * (y - it["start"][1]) + it["hg"] * 16 * (x - int(round(a)))) >> 8
                    if noisy:
                        # dither: colour += (state & 3) - 1 with a tiny xor-shift register (the game's routine
                        # does this when (cmd >> 8) & 0x3E is non-zero; seed and exact pattern are my guess)
                        sh = state & 1
                        state >>= 1
                        if sh:
                            state ^= 0x0B00 | 2
                        c += (state & 3) - 1
                    fb[y * W + x] = c & 255
                else:
                    fb[y * W + x] = col
                if mask is not None:
                    mask[y * W + x] = 1


def compose(room, sheet, fb=None, W=320, H=200, polygons=True, use_pal=True, gradient=True, mask_out=None):
    """Draw a room into an indexed 320x200 buffer, in script order.
    Sprites: draw flags = cmd >> 9: 0x20 flip x, bits 2-4 scale level (SCALE table).
    use_pal: a non-zero per-item palette byte replaces the sprite's own palette offset (4bpp sprites). The
    open-source decoder ignores that byte, but SIET needs it: without it the rocks have no depth shading."""
    fb = fb if fb is not None else bytearray(W * H)
    for it in room["items"]:
        if it["t"] == "poly":
            if polygons:
                _poly(fb, it, W, H, gradient, mask_out)
            continue
        if it["t"] != "sprite" or it["n"] <= 1:
            continue
        k = it["n"] - 1
        if k >= len(sheet) or sheet[k] is None:
            continue
        w, h, po, px, mask = sheet[k]
        flip = bool(it["flags"] & 0x20)
        f = SCALE[(it["flags"] & 0x1C) >> 2]
        dw, dh = (w << 8) // f, (h << 8) // f
        for dy in range(dh):
            sy = (dy * f) >> 8
            for dx in range(dw):
                sx = (dx * f) >> 8
                i = sy * w + sx
                if mask is not None and not mask[i]:
                    continue
                X = it["x"] + (dw - 1 - dx if flip else dx)
                Y = it["y"] + dy
                if 0 <= X < W and 0 <= Y < H:
                    v = px[i]
                    if use_pal and it["pal"] and po < 254:
                        v = ((v - po) + it["pal"]) & 255
                    fb[Y * W + X] = v
                    if mask_out is not None:
                        mask_out[Y * W + X] = 1
    return fb


# Which sprite sheet each room script draws from, and which landscape image (if any) the game draws first.
# PALACE->POR is the pairing the open-source decoder uses. SIET->SIET1 and HARK->HARK are my guesses from
# sprite counts (largest sprite index fits); with the sprite index fixed (n-1) PALACE and SIET compose into
# recognisable rooms. Outdoor scenes (HARK, VILG) are drawn by the game over a full-screen landscape
# (DH0-3 / VIL1-6 are 320x152 images, chosen from game state), so a stand-in is used: DH0 and VIL1.
# VILG: no matching sprite sheet found (its rooms mostly hold position markers).
PAIRS = {"PALACE": ("POR", None), "SIET": ("SIET1", None), "HARK": ("HARK", "DH0"), "VILG": (None, "VIL1")}


def main(raw_dir, unp_dir, out_dir):
    import json
    import img
    import png
    os.makedirs(out_dir, exist_ok=True)
    sky = img.load_sky_phase(unp_dir, 9)
    meta = {}
    for sal_name, (sheet_name, back_name) in PAIRS.items():
        pal, sheet = None, []
        if sheet_name:
            with open(os.path.join(unp_dir, sheet_name + ".unp"), "rb") as f:
                d = f.read()
            pal, st = img.parse_palette(d)
            sheet = img.parse_sheet(d, st)
        back = None
        if back_name:
            with open(os.path.join(unp_dir, back_name + ".unp"), "rb") as f:
                bd = f.read()
            bpal, bst = img.parse_palette(bd)
            bw, bh, _, bpx, _ = img.parse_sheet(bd, bst)[0]
            back = (bpal or sky, bpx, bw, bh)
        with open(os.path.join(raw_dir, sal_name + ".SAL"), "rb") as f:
            rooms = parse(f.read())
        meta[sal_name] = {"sheet": sheet_name, "backdrop": back_name, "rooms": []}
        for i, room in enumerate(rooms):
            mask = bytearray(320 * 200)
            fb = compose(room, sheet, mask_out=mask)
            rgba = bytearray(320 * 200 * 4)
            if back:
                bp, bpx, bw, bh = back
                for k in range(min(len(bpx), 320 * 200)):
                    rgba[k * 4:k * 4 + 3] = bytes(bp[bpx[k]])
                    rgba[k * 4 + 3] = 255
            for k in range(320 * 200):
                if mask[k]:
                    c = (pal or sky)[fb[k]]
                    rgba[k * 4:k * 4 + 4] = bytes(c) + b"\xff"
                elif not back:
                    rgba[k * 4:k * 4 + 4] = b"\x00\x00\x00\xff"
            png.write_rgba(os.path.join(out_dir, f"{sal_name}_{i:02d}.png"), 320, 200, bytes(rgba))
            meta[sal_name]["rooms"].append({"markers": [{"x": it["x"], "y": it["y"], "f": it["flags"]} for it in room["items"]
                                                         if it["t"] == "sprite" and it["n"] == 1]})
        print(f"{sal_name} (sheet {sheet_name}, backdrop {back_name}): {len(rooms)} rooms")
    with open(os.path.join(out_dir, "rooms.json"), "w") as f:
        json.dump(meta, f, separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:4])
