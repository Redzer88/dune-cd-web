#!/usr/bin/env python3
"""Cryo HSQ decompressor (Dune 1992).

Header (6 bytes): u16 unpacked size, u8 0, u16 packed size, u8 checksum
(all 6 header bytes sum to 0xAB mod 256). Then an LZ stream whose control
bits come from 16-bit little-endian words, consumed LSB first.

Usage: python3 -I tools/hsq.py <in_dir> <out_dir>   # decompress every *.HSQ
"""
import os
import struct
import sys


class HsqError(Exception):
    pass


def decompress(data: bytes) -> bytes:
    if len(data) < 6:
        raise HsqError("too short")
    unpacked, zero, packed = struct.unpack("<HBH", data[:5])
    if sum(data[:6]) & 0xFF != 0xAB:
        raise HsqError("bad header checksum")
    if packed != len(data):
        raise HsqError(f"packed size {packed} != file size {len(data)}")

    pos = 6
    queue = 1  # sentinel: forces a refill on first bit

    def getbit():
        nonlocal queue, pos
        if queue == 1:
            queue = struct.unpack_from("<H", data, pos)[0] | 0x10000
            pos += 2
        bit = queue & 1
        queue >>= 1
        return bit

    out = bytearray()
    try:
        while True:
            if getbit():
                out.append(data[pos])
                pos += 1
                continue
            if getbit():
                w = struct.unpack_from("<H", data, pos)[0]
                pos += 2
                count = w & 7
                offset = (w >> 3) - 0x2000
                if count == 0:
                    count = data[pos]
                    pos += 1
                    if count == 0:
                        break
            else:
                count = getbit() << 1
                count |= getbit()
                offset = data[pos] - 256
                pos += 1
            count += 2
            start = len(out) + offset
            if start < 0:
                raise HsqError("back-reference before start")
            for k in range(count):
                out.append(out[start + k])
    except (IndexError, struct.error):
        raise HsqError("ran off end of input")
    if len(out) != unpacked:
        raise HsqError(f"unpacked {len(out)} != header {unpacked}")
    return bytes(out)


def main(in_dir, out_dir):
    ok = bad = 0
    for root, _, files in os.walk(in_dir):
        for fn in sorted(files):
            if not fn.upper().endswith(".HSQ"):
                continue
            src = os.path.join(root, fn)
            rel = os.path.relpath(src, in_dir)
            try:
                with open(src, "rb") as f:
                    raw = decompress(f.read())
            except HsqError as e:
                print(f"FAIL {rel}: {e}")
                bad += 1
                continue
            dst = os.path.join(out_dir, os.path.splitext(rel)[0] + ".unp")
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            with open(dst, "wb") as o:
                o.write(raw)
            ok += 1
    print(f"ok={ok} failed={bad}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
