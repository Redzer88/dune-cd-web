#!/usr/bin/env python3
"""Cryo HSQ 'packer' that stores everything as literals (no compression): enough to put a changed resource into a copy of DUNE.DAT.

Format as in hsq.py: 6-byte header (u16 unpacked, u8 0, u16 packed, u8 checksum so the header sums to 0xAB), then an LZ stream whose control bits
come from 16-bit little-endian words read when needed, LSB first: bit 1 = literal byte; the stream ends with bits 0,1 then a word and a count byte 0.
"""
import struct


def pack(data: bytes) -> bytes:
    out = bytearray(6)
    state = {"pos": None, "word": 0, "n": 0}

    def put_bit(b):
        if state["n"] == 0:
            state["pos"] = len(out); out.extend(b"\0\0"); state["word"] = 0
        state["word"] |= (b & 1) << state["n"]; state["n"] += 1
        struct.pack_into("<H", out, state["pos"], state["word"])
        if state["n"] == 16: state["n"] = 0
    for byte in data:
        put_bit(1); out.append(byte)
    put_bit(0); put_bit(1); out.extend(b"\0\0"); out.append(0)
    struct.pack_into("<HBH", out, 0, len(data), 0, len(out))
    out[5] = (0xAB - sum(out[:5])) & 0xFF
    return bytes(out)


if __name__ == "__main__":
    import sys, os
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import hsq
    import random
    d = bytes(random.randrange(256) for _ in range(5000))
    assert hsq.decompress(pack(d)) == d
    print("round trip ok")
