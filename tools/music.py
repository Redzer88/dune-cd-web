#!/usr/bin/env python3
"""Convert Dune's music (HERAD format) to Standard MIDI Files + instrument JSON.

Per tune X there are three files in DUNE.DAT, each HSQ-compressed:
  X.HSQ  AdLib (OPL2)       9 tracks, one per FM voice
  X.AGD  AdLib Gold (OPL3)  up to 15 tracks
  X.M32  Roland MT-32       one track of real MIDI messages

Layout (after HSQ), per the HERAD documentation / AdPlug's player (herad.cpp):
  u16 instruments_offset | u16 track_offsets[21] (relative to byte 2, 0 ends) |
  0x2C u16 loop_start, loop_end, loop_count (measures) | 0x32 u16 speed | tracks...
  instruments: 40 bytes each from instruments_offset to end (OPL operator params).
Track events: var-length delta (7 bits, MSB = continue) then
  0x8n note off (note[,vel] - velocity byte only in "v1" files), 0x9n note on
  (note, vel), 0xCn program, 0xDn aftertouch, 0xEn pitch bend (centre 0x40),
  0xFF end. Tick rate = 200.299 Hz * 256 / speed ticks per second; 96 ticks/measure.

Usage: python3 -I tools/music.py <raw_dir> <out_dir>
"""
import json
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hsq  # noqa: E402

DIV = 24  # ticks per quarter note (4 per 96-tick measure)
INST_FIELDS = ("mode voice mod_ksl mod_mul feedback mod_A mod_S mod_eg mod_D mod_R mod_out "
               "mod_am mod_vib mod_ksr con car_ksl car_mul pan car_A car_S car_eg car_D car_R "
               "car_out car_am car_vib car_ksr mc_fb_at mod_wave car_wave mc_mod_out_vel "
               "mc_car_out_vel mc_fb_vel mc_slide_coarse mc_transpose mc_slide_dur "
               "mc_slide_range dummy mc_mod_out_at mc_car_out_at").split()


def vlq_read(d, p, end):
    v = 0
    while p < end:
        b = d[p]
        p += 1
        v = (v << 7) | (b & 0x7F)
        if not b & 0x80:
            break
    return v, p


def vlq_write(v):
    out = [v & 0x7F]
    v >>= 7
    while v:
        out.append((v & 0x7F) | 0x80)
        v >>= 7
    return bytes(reversed(out))


def parse_herad_track(t, v2):
    """Return list of (delta, bytes) MIDI-ish events, or None if invalid."""
    ev, p = [], 0
    while p < len(t):
        delta, p = vlq_read(t, p, len(t))
        if p >= len(t):
            break
        st = t[p]
        p += 1
        k = st & 0xF0
        if st == 0xFF:
            break
        if k == 0x80:
            n = 1 if v2 else 2
        elif k in (0x90, 0xA0, 0xB0):
            n = 2
        elif k in (0xC0, 0xD0, 0xE0):
            n = 1
        else:
            return None
        if p + n > len(t):
            return None
        ev.append((delta, st, t[p:p + n]))
        p += n
    return ev


def herad_to_midi_events(ev, ch):
    out = []
    for delta, st, a in ev:
        k = st & 0xF0
        if k == 0x80:
            out.append((delta, bytes([0x80 | ch, a[0], a[1] if len(a) > 1 else 0])))
        elif k == 0x90:
            out.append((delta, bytes([0x90 | ch, a[0] & 0x7F, a[1] & 0x7F])))
        elif k == 0xC0:
            out.append((delta, bytes([0xC0 | ch, a[0] & 0x7F])))
        elif k == 0xD0:
            out.append((delta, bytes([0xD0 | ch, a[0] & 0x7F])))
        elif k == 0xE0:
            v = (a[0] & 0x7F) << 7
            out.append((delta, bytes([0xE0 | ch, v & 0x7F, v >> 7])))
        else:  # unused A0/B0: keep timing only
            out.append((delta, b""))
    return out


def parse_m32(d):
    """Single track of real MIDI messages starting at 0x34."""
    ev, p = [], 0x34
    end = len(d)
    while p < end:
        delta, p = vlq_read(d, p, end)
        if p >= end:
            break
        st = d[p]
        if st == 0xFF:
            break
        p += 1
        k = st & 0xF0
        if k in (0x80, 0x90, 0xA0, 0xB0, 0xE0):
            n = 2
        elif k in (0xC0, 0xD0):
            n = 1
        elif st == 0xF0:
            q = d.find(b"\xf7", p)
            n = (q + 1 - p) if q >= 0 else end - p
        else:
            return ev, False
        ev.append((delta, bytes([st]) + d[p:p + n]))
        p += n
    return ev, True


def midi_file(tracks, tick_rate, fmt):
    uspq = int(DIV / tick_rate * 1e6)
    chunks = []
    for i, evs in enumerate(tracks):
        body = b""
        if i == 0:
            body += b"\x00\xff\x51\x03" + uspq.to_bytes(3, "big")
        for delta, msg in evs:
            if msg:
                body += vlq_write(delta) + msg
            # empty msg: drop (delta lost; only used for unused events)
        body += b"\x00\xff\x2f\x00"
        chunks.append(b"MTrk" + struct.pack(">I", len(body)) + body)
    return (b"MThd" + struct.pack(">IHHH", 6, fmt, len(tracks), DIV)) + b"".join(chunks)


def load(path):
    return hsq.decompress(open(path, "rb").read())


def convert(raw, name, out):
    info = {}
    for ext, tag in (("HSQ", "adlib"), ("AGD", "agd"), ("M32", "mt32")):
        p = os.path.join(raw, f"{name}.{ext}")
        if not os.path.exists(p):
            continue
        d = load(p)
        speed = struct.unpack_from("<H", d, 0x32)[0]
        rate = 200.299 * 256 / speed
        loop = struct.unpack_from("<HHH", d, 0x2C)
        if ext == "M32":
            ev, ok = parse_m32(d)
            data = midi_file([ev], rate, 0)
            info[tag] = {"events": len(ev), "complete": ok}
        else:
            inst_off = struct.unpack_from("<H", d, 0)[0]
            offs = []
            for i in range(21):
                v = struct.unpack_from("<H", d, 2 + 2 * i)[0]
                if v == 0:
                    break
                offs.append(v + 2)
            ends = offs[1:] + [inst_off]
            raws = [d[a:b] for a, b in zip(offs, ends)]
            v2 = any(parse_herad_track(t, False) is None for t in raws)
            tracks = []
            for i, t in enumerate(raws):
                ev = parse_herad_track(t, v2)
                tracks.append(herad_to_midi_events(ev or [], i % 16))
            data = midi_file(tracks, rate, 1)
            insts = []
            for k in range((len(d) - inst_off) // 40):
                b = d[inst_off + 40 * k:inst_off + 40 * k + 40]
                insts.append(dict(zip(INST_FIELDS, (x if x < 128 else x - 256 for x in b))))
            with open(os.path.join(out, f"{name}_{tag}_instruments.json"), "w") as f:
                json.dump(insts, f, indent=1)
            info[tag] = {"tracks": len(tracks), "instruments": len(insts), "herad_v2": v2,
                         "events": sum(len(t) for t in tracks)}
        info[tag].update(speed=speed, ticks_per_sec=round(rate, 2), loop_measures=loop)
        with open(os.path.join(out, f"{name}_{tag}.mid"), "wb") as f:
            f.write(data)
    return info


def main(raw, out):
    os.makedirs(out, exist_ok=True)
    names = sorted({os.path.splitext(f)[0] for f in os.listdir(raw) if f.upper().endswith(".M32")})
    summary = {n: convert(raw, n, out) for n in names}
    json.dump(summary, open(os.path.join(out, "summary.json"), "w"), indent=1)
    for n, s in summary.items():
        print(n, {k: (v.get("tracks"), v["events"], v.get("herad_v2")) for k, v in s.items()})


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
