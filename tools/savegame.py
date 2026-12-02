#!/usr/bin/env python3
"""Read a Dune CD save game (DUNE37S?.SAV) and expose the game-state area.

Format (from `create_save_cl` / `create_save_in_memory` / `compress_sav` in the OpenRakis listing, seg000:b389-b4ea):
  u16 game time (the word at DS:0002), then the compressed image:
  u8 marker (0xF7), u8 (unused), u16 compressed length (incl. these 4 bytes), then a stream where `marker, count, value`
  = `count` copies of `value`; other bytes are literal.
  Decompressed image (22138 bytes): [0x317F bytes: 2-bit packed map plane (bits 4-5 of a 0xC5FC-byte array)]
  [0xA2 bytes of code-segment data (CS:00AA)] [0x11F8 bytes from DS:AA76] [0x1261 bytes = the game state DS:0000-1260].
"""
import struct
import sys


def decompress(d):
    marker, _, length = struct.unpack_from("<BBH", d, 2)
    out = bytearray()
    i = 6
    end = 2 + length
    while i < end:
        b = d[i]
        if b == marker:
            out += bytes([d[i + 2]]) * d[i + 1]
            i += 3
        else:
            out.append(b)
            i += 1
    return bytes(out)


def load(path):
    d = open(path, "rb").read()
    img = decompress(d)
    return {"time": struct.unpack_from("<H", d, 0)[0], "image": img, "state": img[-0x1261:],
            "map_plane": img[:0x317F], "ds_aa76": img[0x317F + 0xA2:0x317F + 0xA2 + 0x11F8]}


if __name__ == "__main__":
    s = load(sys.argv[1])
    print(f"time {s['time']:#x} (day {(s['time'] >> 4) + 1}, hour {s['time'] & 15}); image {len(s['image'])} bytes")
