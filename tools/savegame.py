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


# --- record tables inside the state area (layout from the community "Dune Editor" savegame notes, checked on our saves) ---
FIRST = ["", "Arrakeen", "Carthag", "Tuono", "Habbanya", "Oxtyn", "Tsympo", "Bledan", "Ergsun", "Haga", "Cielago", "Sihaya", "Celimyn"]
LAST = ["", "Atreides", "Harkonnen", "Tabr", "Timin", "Tuek", "Harg", "Clam", "Tsymyn", "Siet", "Pyons", "Pyort"]


def sietches(state):
    """70 records of 28 bytes at DS:0100: name pair, GPS(6), appearance, housed troop, status, ..., spice, inventory, water."""
    out = []
    for k in range(70):
        r = state[0x100 + 28 * k:0x100 + 28 * (k + 1)]
        out.append({"index": k, "name": f"{FIRST[r[0]] if r[0] < 13 else r[0]}-{LAST[r[1]] if r[1] < 12 else r[1]}",
                    "status": r[10], "discovered": not r[10] & 0x80, "visited": bool(r[10] & 0x10),
                    "prospected": bool(r[10] & 0x40), "windtrap": bool(r[10] & 0x20),
                    "housed_troop": r[9], "spice_field": r[16], "spice_density": r[18],
                    "inventory": {"harvesters": r[20], "ornithopters": r[21], "knives": r[22], "guns": r[23],
                                  "weirding": r[24], "atomics": r[25], "bulbs": r[26]}, "water": r[27]})
    return out


def troops(state, n=68):
    """27-byte records at DS:08AA: id, next-in-place, ?, job (D), 2-byte position, ..."""
    out = []
    for k in range(n):
        r = state[0x8AA + 27 * k:0x8AA + 27 * (k + 1)]
        out.append({"id": r[0], "next": r[1], "job": r[3], "raw": r.hex()})
    return out
