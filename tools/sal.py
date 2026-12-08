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


FILL_GAPS = os.environ.get('SAL_FILL', '0') == '1'   # cosmetic gap filling, see fill_gaps; SAL_FILL=0 gives the game's own pixels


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
            if NOISE_ROW_RESET: state = 0x1D3   # the dither sequence restarts on every scanline (the real floor shows vertical streaks)
            for x in range(max(0, int(round(a))), min(W, int(round(b)))):
                if gradient:
                    c = (col * 256 + it["vg"] * 16 * (y - it["start"][1]) + it["hg"] * 16 * (POLY_X(x, a, b, it))) >> 8
                    if noisy:
                        # dither: colour += (state & 3) - 1 with a tiny xor-shift register (the game's routine
                        # does this when (cmd >> 8) & 0x3E is non-zero; seed and exact pattern are my guess)
                        sh = state & 1
                        state >>= 1
                        if sh:
                            state ^= 0x0B00 | 2
                        c += {'a': (state & 3) - 1, 'b': state & 1, 'c': ((state & 3) - 1) // 2, 'd': 0}[NOISE_AMP]
                    fb[y * W + x] = c & 255
                else:
                    fb[y * W + x] = col
                if mask is not None:
                    mask[y * W + x] = 1


def fill_gaps(sp, maxgap=2, tol=4):
    """Cosmetic choice (the game leaves these gaps): in a 4bpp sprite a transparent run of at most `maxgap` pixels with coloured pixels
    of nearly the same colour index (within `tol`) on both sides, or one pixel with such pixels above and below, takes the colour of the
    pixel on its left (or above). Computed from the original, so lines do not grow."""
    if sp is None or sp[4] is None: return sp
    w, h, po, px, mask = sp
    px2, mask2 = bytearray(px), bytearray(mask)
    for y in range(h):
        x = 0
        while x < w:
            if mask[y * w + x] or x == 0:
                x += 1; continue
            x1 = x
            while x1 < w and not mask[y * w + x1]: x1 += 1
            if x1 < w and x1 - x <= maxgap and mask[y * w + x - 1] and abs(px[y * w + x - 1] - px[y * w + x1]) <= tol:
                for xx in range(x, x1): px2[y * w + xx] = px[y * w + x - 1]; mask2[y * w + xx] = 1
            x = x1 + 1
    for y in range(1, h - 1):
        for x in range(w):
            i = y * w + x
            if not mask[i] and not mask2[i] and mask[i - w] and mask[i + w] and abs(px[i - w] - px[i + w]) <= tol:
                px2[i] = px[i - w]; mask2[i] = 1
    return (w, h, po, bytes(px2), bytes(mask2))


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
        flipy = bool(it["flags"] & 0x10)   # cmd bit 13: or'd into the sprite size word by the game (my reading: vertical flip)
        f = SCALE[(it["flags"] >> 1) & 7]   # cmd bits 10-12 (the game: ax & 1c00h)
        dw, dh = (w << 8) // f, (h << 8) // f
        for dy in range(dh):
            sy = (dy * f) >> 8
            for dx in range(dw):
                sx = (dx * f) >> 8
                i = sy * w + sx
                if mask is not None and not mask[i]:
                    continue
                X = it["x"] + (dw - 1 - dx if flip else dx)
                Y = it["y"] + (dh - 1 - dy if flipy else dy)
                if 0 <= X < W and 0 <= Y < H:
                    v = px[i]
                    if use_pal and it["pal"] and po < 254:
                        v = ((v - po) + it["pal"]) & 255
                    fb[Y * W + X] = v
                    if mask_out is not None:
                        mask_out[Y * W + X] = 1
    return fb


# Which sprite sheet each room layout is drawn with (the game picks it from the room number, see docs/FORMATS.md).
# SHEETS[sal][layout] = sheet name; CONFIRMED = layouts matched to a real-game capture (tools/match_combos.py).
# Unconfirmed layouts use a guess (flagged in the viewer).
SHEETS = {
    "PALACE": {0: "POR", 1: "POR", 2: "POR", 3: "POR", 4: "PROUGE", 5: "COMM", 6: "COMM", 7: "COMM",
               8: "EQUI", 9: "EQUI", 10: "BALCON", 11: "BALCON", 12: "CORR", 13: "CORR", 14: "SERRE"},
    "SIET": {**{i: "SIET1" for i in range(13)}, 13: "BOTA"},   # the room table: sietch rooms 114-125 -> resource 0x13 + 7 = SIET1; 222 (area 16, Sihaya's greenhouse) -> 0x13 + 13 = 0x20 BOTA, layout 13
    "HARK": {i: ("BUNK" if i in (5, 6, 7) else "HARK") for i in range(8)},   # fortress interiors: room numbers 166-168 -> resource 0x13 + (n - 1) / 16 = 29 BUNK, layouts 5-7 (168: the Harkonnen capital's throne room, area 0x30 record 2); 1-16 keep the place's own sheet
    "VILG": {i: None for i in range(11)},
}
CONFIRMED = {
    "PALACE": {0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13, 14},  # real captures and/or the game's room table; 6-7: COMM by capture only
    "SIET": set(range(1, 14)),  # the game's room table gives SIET1 for layouts 1-12 and BOTA for 13 (room 222; tools/roomtable.py)
    "HARK": set(),
    "VILG": set(),
}
# Landscape drawn first for outdoor scenes. The game chooses it from game state; these are stand-ins
# (DH0 for Harkonnen; VIL3 is the smuggler village seen in the real game).
# Rooms the game draws over the sky (seg000:39ec: draw_sky for [4] = 0x1005, Sihaya's greenhouse, room 222 -> SIET layout 13): left transparent
# where the room draws nothing, so the page can put the time of day's sky under them
SKY_ROOMS = {("SIET", 13)}
BACKDROPS = {"HARK": "DH0", "VILG": "VIL3"}


def fill_cave(rgba, mask, W=320, H=152, shade=0.55, sky=True):
    """The real cave pictures (ref_sietch_entrance_fremen) are dark brown wherever no sprite is drawn (the bright openings are
    sprites, drawn by the script); the script leaves those spots empty, so uncovered pixels get a very dark brown gradient (a stand-in for the polygons I do not draw correctly yet). sky=False: nearest-colour fill (fort rooms)."""
    HOR = 100
    for y in range(H):
        row = [x for x in range(W) if mask[y * W + x]] if not sky else None
        for x in range(W):
            if mask[y * W + x]:
                continue
            if sky:
                if y < HOR:
                    t = (y / HOR) ** 1.6
                    c = (int(34 + 40 * t), int(20 + 26 * t), int(13 + 18 * t))
                else:
                    c = (74, 48, 33)
            else:
                left = [a for a in row if a < x]; right = [a for a in row if a > x]
                if left or right:
                    a = left[-1] if left and (not right or x - left[-1] <= right[0] - x) else right[0]
                    c = rgba[(y * W + a) * 4:(y * W + a) * 4 + 3]
                elif y > 0:
                    c = rgba[((y - 1) * W + x) * 4:((y - 1) * W + x) * 4 + 3]
                else:
                    continue
                c = tuple(int(v * shade) for v in c)
            rgba[(y * W + x) * 4:(y * W + x) * 4 + 4] = bytes(c) + b"\xff"


LIGHT_SLOT = 176
NOISE_ROW_RESET = os.environ.get('SAL_NOISE_ROW', '0') == '1'   # tried: gives curtain-like stripes the real floor does not have
NOISE_AMP = os.environ.get('SAL_NOISE_AMP', 'c')   # a: (state & 3) - 1, b: state & 1, c: ((state & 3) - 1) // 2 (rounds toward -inf), d: 0 (no dither)
POLY_MODE = os.environ.get('SAL_POLY_X', 'opposite')   # where the horizontal gradient is measured from: left end of the scanline, polygon start, or right end


def POLY_X(x, a, b, it):
    if POLY_MODE == 'start': return x - it["start"][0]
    if POLY_MODE == 'right': return int(round(b)) - 1 - x
    if POLY_MODE == 'negleft': return -(x - int(round(a)))
    if POLY_MODE == 'opposite':
        pts = [it["start"]] + it["a"] + list(reversed(it["b"])); xs = [q[0] for q in pts]
        if it["start"][0] < (min(xs) + max(xs)) / 2: return int(round(b)) - 1 - x    # starts on the left: measured from the right end
        return x - int(round(a))                                                     # starts on the right: from the left end
    return x - int(round(a))


def room_colour(pal, sky, day, v):
    """Colour of palette index v: the sheet's own palette where it defines the index, else the time-of-day palette at full daylight
    (cave light patches use such an index; the real game takes it from the current sky palette)."""
    return (pal or sky)[v]


def main(raw_dir, unp_dir, out_dir):
    import json
    import img
    import png
    os.makedirs(out_dir, exist_ok=True)
    sky = img.load_sky_phase(unp_dir, 9)
    day = img.load_sky_phase(unp_dir, 32)   # full daylight, for palette indices a sheet leaves to the sky palette
    cache = {}

    def load(name):
        if name not in cache:
            with open(os.path.join(unp_dir, name + ".unp"), "rb") as f:
                d = f.read()
            pal, st = img.parse_palette(d)
            cache[name] = (pal, [fill_gaps(sp) if FILL_GAPS else sp for sp in img.parse_sheet(d, st)])
        return cache[name]

    meta = {}
    for sal_name in SHEETS:
        back_name = BACKDROPS.get(sal_name)
        back = None
        if back_name:
            bpal, bsheet = load(back_name)
            bw, bh, _, bpx, _ = bsheet[0]
            back = (bpal or sky, bpx)
        with open(os.path.join(raw_dir, sal_name + ".SAL"), "rb") as f:
            rooms = parse(f.read())
        meta[sal_name] = {"backdrop": back_name, "rooms": []}
        for i, room in enumerate(rooms):
            sheet_name = SHEETS[sal_name].get(i)
            pal, sheet = load(sheet_name) if sheet_name else (None, [])
            mask = bytearray(320 * 200)
            fb = compose(room, sheet, mask_out=mask)
            # With a backdrop the room is exported on its own (transparent elsewhere); the viewer draws the
            # landscape underneath with the palette for the chosen day and hour.
            rgba = bytearray(320 * 200 * 4)
            for k in range(320 * 200):
                if mask[k]:
                    rgba[k * 4:k * 4 + 4] = bytes(room_colour(pal, sky, day, fb[k])) + b"\xff"
                elif not back_name and (sal_name, i) not in SKY_ROOMS:
                    rgba[k * 4:k * 4 + 4] = b"\x00\x00\x00\xff"
            # (no fill: with the flips and scale bits right, the gaps that remain are black in the real game too)
            if sal_name == "HARK" and i in (5, 6, 7):
                fill_cave(rgba, mask, shade=1.0, sky=False)
            png.write_rgba(os.path.join(out_dir, f"{sal_name}_{i:02d}.png"), 320, 200, bytes(rgba))
            # Palette index LIGHT_SLOT (176 in the cave sheets) is black in the sheet's palette but the game paints it with the
            # time-of-day light colour (sun patches in the caves: pale yellow at noon, dark at night). Exported as a white mask the page
            # tints with the current sky palette entry; always written (blank when unused) so the page can load it without checking.
            lm = bytearray(320 * 200 * 4)
            if pal is not None and pal[LIGHT_SLOT] == (0, 0, 0):
                for k in range(320 * 200):
                    if mask[k] and fb[k] == LIGHT_SLOT: lm[k * 4:k * 4 + 4] = b"\xff\xff\xff\xff"
            png.write_rgba(os.path.join(out_dir, f"{sal_name}_{i:02d}_light.png"), 320, 200, bytes(lm))
            # People are drawn where the position marker (sprite 1) sits in the script, so everything AFTER the marker
            # covers them (pillars, tables, railings). For each marker export those later items as a transparent overlay.
            markers = []
            os.makedirs(os.path.join(out_dir, "ov"), exist_ok=True)
            for idx, it in enumerate(room["items"]):
                if not (it["t"] == "sprite" and it["n"] == 1):
                    continue
                m = {"x": it["x"], "y": it["y"], "f": it["flags"], "ov": None}
                later = {"items": room["items"][idx + 1:]}
                omask = bytearray(320 * 200)
                ofb = compose(later, sheet, mask_out=omask)
                if any(omask):
                    orgba = bytearray(320 * 200 * 4)
                    for k in range(320 * 200):
                        if omask[k]:
                            orgba[k * 4:k * 4 + 4] = bytes(room_colour(pal, sky, day, ofb[k])) + b"\xff"
                    name = f"{sal_name}_{i:02d}_{len(markers)}.png"
                    png.write_rgba(os.path.join(out_dir, "ov", name), 320, 200, bytes(orgba))
                    m["ov"] = "ov/" + name
                markers.append(m)
            meta[sal_name]["rooms"].append({"sheet": sheet_name, "confirmed": i in CONFIRMED[sal_name], "markers": markers})
        print(f"{sal_name}: {len(rooms)} rooms, backdrop {back_name}")
    with open(os.path.join(out_dir, "rooms.json"), "w") as f:
        json.dump(meta, f, separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:4])
