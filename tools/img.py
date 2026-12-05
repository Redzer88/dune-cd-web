#!/usr/bin/env python3
"""Convert unpacked Dune image/sprite-sheet files (.unp) to PNG.

File layout (after HSQ decompression):
  optional palette block: u16 P (offset just past the block), then chunks of
    u8 first_index, u8 count, count*3 bytes (6-bit RGB), ended by FF FF.
  sprite sheet at P (or 0 when no palette): u16 table_bytes, so N = table_bytes/2
    u16 offsets (relative to sheet start); each sprite:
    u16 width (bit15 = RLE), u8 height, u8 mode/palette offset, then pixels.
    mode < 254: 4bpp, nibble 0 transparent; 254: 8bpp opaque; 255: 8bpp, 0 transparent.
  RLE: control c; c>=0x80 -> repeat next byte (257-c) times; else c+1 literals.

Files with no palette of their own (landscapes DN*/DF*/DH*/DP*/DS*/DV*/VIL*,
etc.) are drawn with a time-of-day palette from SKYDN.unp (33 phases, 0..32;
default 9 = blue-sky daytime). The INT* images are separate scenes with their
own palettes and are not used for this.

Usage: python3 -I tools/img.py <unpacked_dir> <out_dir> [sky_phase 0-32]
"""
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import png  # noqa: E402


class Pal(list):
    """A 256-colour palette; `defined` = the indices the file really sets. The others (e.g. 176 in the cave sheets) are the
    time-of-day entries the game fills in from the sky palette (daylight colours, lamps)."""
    defined = None
    def __init__(self, v):
        super().__init__(v); self.defined = set()


def parse_palette(d):
    """Return (palette, sheet_start) or (None, 0)."""
    if len(d) < 6:
        return None, 0
    p = struct.unpack_from("<H", d, 0)[0]
    if p == 2:  # empty palette block: sheet starts right after the u16
        return None, 2
    if not (4 <= p <= len(d)):
        return None, 0
    if d[p - 2:p] == b"\xff\xff":
        end = p - 2
    elif p >= 3 and d[p - 3:p - 1] == b"\xff\xff":  # one pad byte after terminator
        end = p - 3
    else:
        return None, 0
    pal = Pal([(0, 0, 0)] * 256)
    pos = 2
    while pos < end:
        i, c = d[pos], d[pos + 1]
        pos += 2
        if c == 0 or i + c > 256 or pos + c * 3 > end:
            return None, 0
        pal.defined.update(range(i, i + c))
        for k in range(c):
            r, g, b = d[pos:pos + 3]
            pos += 3
            pal[i + k] = (r * 255 // 63, g * 255 // 63, b * 255 // 63)
    if pos != end:
        return None, 0
    return pal, p


def unrle(d, q, end):
    """Decode RLE from d[q:end]; returns bytes or None on overrun."""
    out = bytearray()
    while q < end:
        c = d[q]
        q += 1
        if c & 0x80:
            if q >= end:
                return None
            out += bytes([d[q]]) * (257 - c)
            q += 1
        else:
            if q + c + 1 > end:
                return None
            out += d[q:q + c + 1]
            q += c + 1
    return bytes(out)


def parse_sheet(d, start, extra_bad=0):
    """Return list of (w, h, palofs, pixels8) or None if not a valid sheet.

    Pixels are either 8bpp (w*h bytes) or 4bpp (rows padded to an even number
    of bytes, low nibble first); 4bpp is expanded to 8bpp as nibble+palofs.
    """
    if start + 2 > len(d):
        return None
    tbl = struct.unpack_from("<H", d, start)[0]
    if tbl < 2 or tbl % 2 or start + tbl > len(d):
        return None
    offs = [struct.unpack_from("<H", d, start + 2 * k)[0] for k in range(tbl // 2)]
    offs.append(len(d) - start)
    sprites = []
    bad = 0
    for k in range(len(offs) - 1):
        sp = _sprite(d, start + offs[k], start + offs[k + 1])
        if sp is None:
            bad += 1
        sprites.append(sp)
    # Tolerate a stray non-sprite trailer entry, but reject non-sheets.
    if len(sprites) - bad < 1 or bad > max(1, len(sprites) // 20) + extra_bad:   # (ATTACK ends with three 90-byte entries that are not sprites)
        return None
    return sprites


def _sprite(d, off, end):
    if off + 4 > end or end > len(d):
        return None
    w, h, po = struct.unpack_from("<HBB", d, off)
    comp = bool(w & 0x8000)
    w &= 0x7FFF
    if w == 0 or h == 0:
        return None
    raw = unrle(d, off + 4, end) if comp else d[off + 4:end]
    if raw is None:
        return None
    rb = ((w + 3) // 4) * 2  # bytes per row at 4bpp
    # A 2-pixel-wide sprite has the same size at 4bpp (2 bytes per row) and at 8bpp: with a real palette offset it is 4bpp
    # (the hall's thin banners: bytes like 0x99 are two pixels of colour 9 plus the offset, not one dark pixel)
    is8 = len(raw) == w * h and not (w == 2 and po not in (0, 254, 255))
    if is8:
        mask = bytes(1 if v else 0 for v in raw) if po == 255 else None
        return (w, h, po, raw, mask)
    if len(raw) == rb * h:
        px = bytearray()
        mask = bytearray()
        for y in range(h):
            row = raw[y * rb:(y + 1) * rb]
            for x in range(w):
                b = row[x >> 1]
                n = (b & 15) if x % 2 == 0 else (b >> 4)
                px.append((n + po) & 255)
                mask.append(1 if n else 0)  # nibble 0 is transparent
        return (w, h, po, bytes(px), bytes(mask))
    return None


def load_sky_phase(in_dir, phase):
    """Palette for palette-less scenes: SKYDN.unp holds 33 time-of-day palettes
    (entries 8..40 of its sheet; each is `u16 0, u16 size, u8 first, u8 count,
    count*3 RGB`, first=73 count=167 -> colour indices 73..239). They are laid
    over a base palette (INT05) for the remaining indices."""
    with open(os.path.join(in_dir, "INT05.unp"), "rb") as f:
        pal = list(parse_palette(f.read())[0])
    with open(os.path.join(in_dir, "SKYDN.unp"), "rb") as f:
        d = f.read()
    tbl = struct.unpack_from("<H", d, 2)[0]
    offs = [struct.unpack_from("<H", d, 2 + 2 * k)[0] for k in range(tbl // 2)]
    a = 2 + offs[8 + phase]
    size = struct.unpack_from("<H", d, a + 2)[0]
    first, count = d[a + 4], d[a + 5]
    rgb = d[a + 6:a + 4 + size]
    for j in range(count):
        r, g, b = rgb[3 * j:3 * j + 3]
        pal[first + j] = (r * 255 // 63, g * 255 // 63, b * 255 // 63)
    return pal


def main(in_dir, out_dir, phase="9"):
    gray = load_sky_phase(in_dir, int(phase))
    # ICONES (the interface icons and the companion portraits) has no palette: the game draws it with colours 224-255 of the
    # shared character palette that PERS carries (ONMAP and ORNYPAN carry the same block), not with a sky palette.
    with open(os.path.join(in_dir, "PERS.unp"), "rb") as f:
        pers = parse_palette(f.read())[0]
    ui = list(gray); ui[224:256] = pers[224:256]
    # PERS sprite 32 (the third kind of Fremen chief) uses colours 216-223, which the character palette does not set: the game takes
    # them from the scene's palette, and in the caves that is SIET1's (checked: the cave palette defines exactly 216-223)
    with open(os.path.join(in_dir, "SIET1.unp"), "rb") as f:
        siet1 = parse_palette(f.read())[0]
    pers_full = list(pers); pers_full[216:224] = siet1[216:224]
    done = skipped = 0
    for fn in sorted(os.listdir(in_dir)):
        if not fn.endswith(".unp"):
            continue
        d = open(os.path.join(in_dir, fn), "rb").read()
        pal, start = parse_palette(d)
        sheet = parse_sheet(d, start, 3 if fn == 'ATTACK.unp' else 0)
        if not sheet:
            skipped += 1
            continue
        name = fn[:-4]
        os.makedirs(out_dir, exist_ok=True)
        for k, sp in enumerate(sheet):
            if sp is None:
                continue
            w, h, po, px, mask = sp
            suffix = "" if len(sheet) == 1 else f"_{k:03d}"
            path = os.path.join(out_dir, f"{name}{suffix}.png")
            colors = (pers_full if name == 'PERS' else pal) or (ui if name == 'ICONES' else gray)
            if mask is None:
                png.write_indexed(path, w, h, px, colors)
            else:
                rgba = bytearray()
                for v, m in zip(px, mask):
                    rgba += bytes(colors[v]) + (b"\xff" if m else b"\x00")
                png.write_rgba(path, w, h, bytes(rgba))
        done += 1
        print(f"{name}: {len(sheet)} sprite(s){' +palette' if pal else ''}")
    print(f"converted={done} not-images={skipped}")


if __name__ == "__main__":
    main(*sys.argv[1:4])
