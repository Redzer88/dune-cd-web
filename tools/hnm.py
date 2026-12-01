#!/usr/bin/env python3
"""Decode Dune (CD) .HNM videos to PNG frames + WAV audio.

Format, as described by the open-source ScummVM-based decoder at
github.com/madmoose/dune (re-implemented here, not copied):

File:   u16 header_size | palette block | 0xFF filler | u32 frame_offsets[n+1]
        (offsets relative to header_size; n = (header_size - pos)/4 - 1)
Frame:  u16 frame_size, then chunks until the next frame:
        'pl' (0x6c70) u16 size, palette block (size-4 bytes)
        'sd' (0x6473) u16 size, size-4 bytes of unsigned 8-bit mono PCM, 11111 Hz
        'mm' (0x6d6d) u16 size, skipped
        anything else is the video chunk; its u16 "tag" plus u16 are a header:
            w = ((b1 & 1) << 8) | b0, flags = b1 & 0xFE, h = b2, mode = b3
            flags & 0x04 : whole-image block (no x/y offset prefix)
            flags & 0x02 : payload is HSQ-compressed (6-byte HSQ header + stream)
            flags & 0x20 : flip x     flags & 0x80 : RLE
            if not flags&4: decoded data starts with u16 x_offset, u16 y_offset
        mode < 254: 4bpp pixels (low nibble first, nibble 0 transparent, +mode);
        mode 254: 8bpp opaque; mode 255: 8bpp with 0 transparent.
Palette block: repeat (u8 first, u8 count, count*3 6-bit RGB) until FF FF.

Clips with an all-black header palette (DFL2, FORT, MNT1-4, PALACE, SIET) use the
game's sky/landscape palette (SKYDN phase 9 over INT05), taken from <unpacked_dir>.

Usage: python3 -I tools/hnm.py <file.HNM> <out_dir> [max_frames|-] [unpacked_dir]
"""
import os
import struct
import sys
import wave

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hsq  # noqa: E402
import png  # noqa: E402

W, H = 320, 200


def read_palette(d, pos, end, pal):
    """Apply a palette block starting at pos; return position after it."""
    while pos + 2 <= end:
        i, c = d[pos], d[pos + 1]
        pos += 2
        if i == 0xFF and c == 0xFF:
            break
        for k in range(c):
            r, g, b = d[pos:pos + 3]
            pos += 3
            pal[(i + k) & 255] = (r * 255 // 63, g * 255 // 63, b * 255 // 63)
    return pos


def blit(fb, buf, x0, y0, w, h, flags, mode):
    flip_x = bool(flags & 0x20)
    rle = bool(flags & 0x80)
    four = mode < 254
    p = 0
    # 4bpp rows are padded to a multiple of 4 pixels; 8bpp rows are exactly w
    # (padding them garbles the delta frames: checked on CREDITS and TITLE).
    stride = (4 * ((w + 3) // 4)) if four else w

    def put(y, x, v):
        if 0 <= x < W and 0 <= y < H:
            fb[y * W + x] = v

    for y in range(h):
        x = (x0 + w - 1) if flip_x else x0
        step = -1 if flip_x else 1
        remain = stride
        if not four and not rle and mode == 254:
            row = buf[p:p + w]
            p += w
            for v in row:
                put(y0 + y, x, v)
                x += step
            continue
        while remain > 0:
            if p >= len(buf):
                return
            if rle:
                cmd = buf[p]
                p += 1
                if cmd & 0x80:
                    count = 257 - cmd
                    vals = [buf[p]] * count
                    p += 1
                else:
                    count = cmd + 1
                    vals = list(buf[p:p + count])
                    p += count
            else:
                count = remain // (2 if four else 1)
                vals = list(buf[p:p + count])
                p += count
            if four:
                for v in vals:
                    for n in (v & 15, v >> 4):
                        if n:
                            put(y0 + y, x, (n + mode) & 255)
                        x += step
                remain -= 2 * len(vals)
            else:
                for v in vals:
                    if not (mode == 255 and v == 0):
                        put(y0 + y, x, v)
                    x += step
                remain -= len(vals)


def decode(path, out_dir, max_frames=None, sky=None):
    d = open(path, "rb").read()
    hs = struct.unpack_from("<H", d, 0)[0]
    pal = [(0, 0, 0)] * 256
    pos = read_palette(d, 2, hs, pal)
    if sky and not any(any(c) for c in pal):
        pal = list(sky)  # landscape clips ship no palette; use the SKYDN daytime palette
    while d[pos] == 0xFF:
        pos += 1
    n = (hs - pos) // 4 - 1
    offs = struct.unpack_from("<%dI" % (n + 1), d, pos)
    os.makedirs(out_dir, exist_ok=True)
    fb = bytearray(W * H)
    audio = bytearray()
    frames = 0
    shots = []
    ext_x = ext_y = 0
    for k in range(n if max_frames is None else min(n, max_frames)):
        start = hs + offs[k]
        end = hs + offs[k + 1]
        p = start + 2
        buf = None
        hdr = None
        while p + 2 <= end:
            tag = struct.unpack_from("<H", d, p)[0]
            if tag == 0x6C70:
                size = struct.unpack_from("<H", d, p + 2)[0]
                read_palette(d, p + 4, p + size, pal)
                p += size
            elif tag == 0x6473:
                size = struct.unpack_from("<H", d, p + 2)[0]
                audio += d[p + 4:p + size]
                p += size
            elif tag == 0x6D6D:
                p += struct.unpack_from("<H", d, p + 2)[0]
            else:
                b = d[p:p + 4]
                w = ((b[1] & 1) << 8) | b[0]
                flags, h, mode = b[1] & 0xFE, b[2], b[3]
                hdr = (w, h, flags, mode)
                q = p + 4
                if not flags & 4:
                    if w == 0:
                        break
                if not flags & 4 and not flags & 2:
                    buf = d[q:end]
                else:
                    packed = struct.unpack_from("<H", d, q + 3)[0]
                    buf = hsq.decompress(d[q:q + packed])
                break
        if buf is not None and hdr:
            w, h, flags, mode = hdr
            x0 = y0 = off = 0
            if not flags & 4:
                x0, y0 = struct.unpack_from("<HH", buf, 0)
                off = 4
            blit(fb, buf[off:], x0, y0, w, h, flags, mode)
            ext_x = max(ext_x, x0 + w)
            ext_y = max(ext_y, y0 + h)
        shots.append((bytes(fb), list(pal)))
        frames += 1
    # Live-action clips are stored at <=160x100 in the top-left; the game
    # shows them doubled. Detect that and write the doubled 320x200 image.
    double = 0 < ext_x <= 160 and 0 < ext_y <= 100
    for k, (img, pl) in enumerate(shots):
        if double:
            rows = []
            for y in range(100):
                row = bytes(v for x in range(160) for v in (img[y * W + x],) * 2)
                rows += [row, row]
            img = b"".join(rows)
        png.write_indexed(os.path.join(out_dir, "frame_%04d.png" % k), W, H, img, pl)
    if audio:
        with wave.open(os.path.join(out_dir, "audio.wav"), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(1)
            wf.setframerate(11111)
            wf.writeframes(bytes(audio))
    print(f"{os.path.basename(path)}: {frames}/{n} frames, {len(audio)} audio bytes{', doubled' if double else ''}")


if __name__ == "__main__":
    import img
    mf = int(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3] != "-" else None
    sky = img.load_sky_phase(sys.argv[4], 9) if len(sys.argv) > 4 else None
    decode(sys.argv[1], sys.argv[2], mf, sky)
