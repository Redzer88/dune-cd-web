"""Voice lines for the web: every P?/*.VOC of the raw folder as an 8-bit WAV plus the lip-sync data the game keeps inside each file.

A voice file is a Creative Voice File of two blocks: type 5 (a text block the game uses as lip-sync data: 2 header bytes, then one mouth
shape number per 40 ms step, ended by 255; seg000:a83f voc_get_lipsync_data, a814 advance_lipsync) and type 1 (the sound, 8-bit unsigned).
File name = 'P' + letter (person, 'A' + id, 'O' for 14 and up) + 3 hex digits (phrase number minus the person's first phrase, plus one) +
'I' (inside) or 'O' (outside) (+ 'B'/'C' for alternative takes), seg000:a8bc create_voc_file_name_from_bx.

Usage: python3 -I tools/voices.py <raw_dir> <out_dir>   (writes <out_dir>/voice/*.wav and <out_dir>/voice/lip.json)
"""
import json, os, struct, sys


def wav(samples, rate):
    return b'RIFF' + struct.pack('<I', 36 + len(samples)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 1, rate, rate, 1, 8) + b'data' + struct.pack('<I', len(samples)) + samples


def pauses(pcm, rate, step=0.04, quiet=3.0, minsteps=6):
    """Silences of the sound as [first step, last step + 1] pairs (steps of 40 ms): the breaks between the pages of a long line."""
    n = int(rate * step); out = []; run = None
    for i in range(len(pcm) // n):
        seg = pcm[i * n:(i + 1) * n]; q = sum(abs(x - 128) for x in seg) / len(seg) < quiet
        if q and run is None: run = i
        if not q and run is not None:
            if i - run >= minsteps and run > 0: out.append([run, i])
            run = None
    return out


def main(raw, out):
    vd = os.path.join(out, 'voice'); os.makedirs(vd, exist_ok=True)
    lip = {}; n = 0
    for d in sorted(os.listdir(raw)):
        p = os.path.join(raw, d)
        if not (len(d) == 2 and d[0] == 'P' and d[1].isalpha() and os.path.isdir(p)): continue
        for fn in sorted(os.listdir(p)):
            if not fn.endswith('.VOC'): continue
            b = open(os.path.join(p, fn), 'rb').read()
            if not b.startswith(b'Creative Voice File'): continue
            q = struct.unpack_from('<H', b, 20)[0]; pcm = b''; rate = 22222; shapes = None
            while q < len(b) and b[q] != 0:
                t = b[q]; ln = b[q + 1] | b[q + 2] << 8 | b[q + 3] << 16; body = b[q + 4:q + 4 + ln]
                if t == 5 and shapes is None:
                    shapes = []
                    for v in body[2:]:
                        if v == 255: break
                        shapes.append(v)
                elif t == 1: rate = round(1e6 / (256 - body[0])); pcm += body[2:]
                q += 4 + ln
            if not pcm: continue
            name = fn[:-4]
            open(os.path.join(vd, name + '.wav'), 'wb').write(wav(pcm, rate))
            lip[name] = {'l': shapes or [], 'p': pauses(pcm, rate), 'q': pauses(pcm, rate, quiet=7.0, minsteps=4)}   # p = clear silences, q = looser ones (used only when p has too few)   # every voice is listed; the ones without lip data have an empty list
            n += 1
    # the sound effects (audio_start_voc al=n plays the resource SNn, resources 0xE4-0xED: SN1-4, SN6, SNA are HSQ, SN5, SN7-9 plain VOC files; both hold a
    # Creative Voice File): SFX<n>.wav (n = 1-9, 10 for SNA) is all the sound blocks joined; sfx.json keeps each file's script, because the game plays it
    # as written: SN6 (take-off) = a loop of 0.3 s of silence, a loop of the whirl, then the ending; the sound driver's function 5
    # (call_pcm_audio_vtable_func_5, seg000:ac30) breaks the loop being played at the end of its current pass. Blocks are SFX<n>_<i>.wav.
    # Used so far: 2 the page turn (b02f), 6 the ornithopter's take-off (47f4), 7 its landing (4902), 8 the flight (4924)
    base = os.path.dirname(raw.rstrip('/')); script = {}
    for k, nm in enumerate(['SN1', 'SN2', 'SN3', 'SN4', 'SN5', 'SN6', 'SN7', 'SN8', 'SN9', 'SNA'], 1):
        sp = next((c for c in (os.path.join(base, 'unpacked', nm + '.unp'), os.path.join(raw, nm + '.VOC'), os.path.join(base, 'raw', nm + '.VOC')) if os.path.exists(c)), None)
        if not sp: continue
        b = open(sp, 'rb').read()
        if b[:19] != b'Creative Voice File': continue
        q = struct.unpack_from('<H', b, 20)[0]; pcm = b''; items = []; stack = [items]; i = 0
        while q < len(b) and b[q] != 0:
            t = b[q]; ln = b[q + 1] | b[q + 2] << 8 | b[q + 3] << 16; body = b[q + 4:q + 4 + ln]
            if t == 1:
                rate = round(1e6 / (256 - body[0])); pcm += body[2:]; f = 'SFX%d_%d' % (k, i); i += 1
                open(os.path.join(vd, f + '.wav'), 'wb').write(wav(body[2:], rate)); stack[-1].append({'k': 'data', 'f': f})
            elif t == 3: stack[-1].append({'k': 'sil', 's': struct.unpack_from('<H', body)[0] + 1, 'r': round(1e6 / (256 - body[2]))})
            elif t == 6: rep = {'k': 'rep', 'n': struct.unpack_from('<H', body)[0] + 1, 'body': []}; stack[-1].append(rep); stack.append(rep['body'])
            elif t == 7 and len(stack) > 1: stack.pop()
            q += 4 + ln
        if pcm: open(os.path.join(vd, 'SFX%d.wav' % k), 'wb').write(wav(pcm, rate))
        script[k] = items
    json.dump(script, open(os.path.join(vd, 'sfx.json'), 'w'), separators=(',', ':'))
    json.dump(lip, open(os.path.join(vd, 'lip.json'), 'w'), separators=(',', ':'))
    print(f'voices: {n} files, {sum(1 for v in lip.values() if v["l"])} with lip data -> {vd}')


if __name__ == '__main__':
    main(*sys.argv[1:3])
