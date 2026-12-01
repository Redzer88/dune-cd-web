#!/usr/bin/env python3
"""Convert unpacked Dune image/sprite-sheet files (.unp) to PNG.

File layout (after HSQ decompression):
  optional palette block: u16 P (offset just past the block), then chunks of
    u8 first_index, u8 count, count*3 bytes (6-bit RGB), ended by FF FF.
  sprite sheet at P (or 0 when no palette): u16 table_bytes, so N = table_bytes/2
    u16 offsets (relative to sheet start); each sprite:
    u16 width (bit15 = RLE), u8 height, u8 palette offset, then pixels.
  RLE: control c; c>=0x80 -> repeat next byte (257-c) times; else c+1 literals.

Usage: python3 -I tools/img.py <unpacked_dir> <out_dir>
"""
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import png  # noqa: E402


def parse_palette(d):
    """Return (palette, sheet_start) or (None, 0)."""
    if len(d) < 6:
        return None, 0
    p = struct.unpack_from("<H", d, 0)[0]
    if not (4 <= p <= len(d)) or d[p - 2:p] != b"\xff\xff":
        return None, 0
    pal = [(0, 0, 0)] * 256
    pos = 2
    while pos < p - 2:
        i, c = d[pos], d[pos + 1]
        pos += 2
        if c == 0 or i + c > 256 or pos + c * 3 > p - 2:
            return None, 0
        for k in range(c):
            r, g, b = d[pos:pos + 3]
            pos += 3
            pal[i + k] = (r * 255 // 63, g * 255 // 63, b * 255 // 63)
    if pos != p - 2:
        return None, 0
    return pal, p


def unrle(d, q, total):
    out = bytearray()
    while len(out) < total:
        if q >= len(d):
            return None
        c = d[q]
        q += 1
        if c & 0x80:
            if q >= len(d):
                return None
            out += bytes([d[q]]) * (257 - c)
            q += 1
        else:
            out += d[q:q + c + 1]
            q += c + 1
    return bytes(out) if len(out) == total else None


def parse_sheet(d, start):
    """Return list of (w, h, palofs, pixels) or None if not a valid sheet."""
    if start + 2 > len(d):
        return None
    tbl = struct.unpack_from("<H", d, start)[0]
    if tbl < 2 or tbl % 2 or start + tbl > len(d):
        return None
    sprites = []
    for k in range(tbl // 2):
        off = start + struct.unpack_from("<H", d, start + 2 * k)[0]
        if off + 4 > len(d):
            return None
        w, h, po = struct.unpack_from("<HBB", d, off)
        comp = bool(w & 0x8000)
        w &= 0x7FFF
        if w == 0 or h == 0:
            return None
        px = unrle(d, off + 4, w * h) if comp else d[off + 4:off + 4 + w * h]
        if px is None or len(px) != w * h:
            return None
        sprites.append((w, h, po, px))
    return sprites


def main(in_dir, out_dir):
    gray = [(i, i, i) for i in range(256)]
    done = skipped = 0
    for fn in sorted(os.listdir(in_dir)):
        if not fn.endswith(".unp"):
            continue
        d = open(os.path.join(in_dir, fn), "rb").read()
        pal, start = parse_palette(d)
        sheet = parse_sheet(d, start)
        if not sheet:
            skipped += 1
            continue
        name = fn[:-4]
        os.makedirs(out_dir, exist_ok=True)
        for k, (w, h, po, px) in enumerate(sheet):
            suffix = "" if len(sheet) == 1 else f"_{k:03d}"
            png.write_indexed(os.path.join(out_dir, f"{name}{suffix}.png"),
                              w, h, px, pal or gray, transparent0=len(sheet) > 1)
        done += 1
        print(f"{name}: {len(sheet)} sprite(s){' +palette' if pal else ''}")
    print(f"converted={done} not-images={skipped}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
