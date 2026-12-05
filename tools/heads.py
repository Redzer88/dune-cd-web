"""Talking-head data (the dialogue close-ups), read from the end of each person's sprite sheet.

After the sprites of a person's sheet (SMUG, IDAH, LETO, ...) the game keeps (seg000:9197 setup_lip_sync_data_from_sprite_sheet):
  4 bytes, then 4 words (x, y, x2, y2 of the head's rectangle), then
  a frame table: u16 size, then offsets (relative to the table) to frames; a frame = entries (u8 sprite+1, u8 x, u8 y) ended by 0;
  then a sequence table: u16 offsets to sequences; a sequence = many zero-ended lists of frame ids (id - 2 = frame), the game picks one
  list at random every 8 ticks (seg000:9a7b), 255 ends. Entries of ids 1..5 inside a frame are digit slots (the price card).
Writes web/assets/heads.json: {sheet: {rect, frames, seqs, nspr}} with seqs as lists of lists.

Usage: python3 -I tools/heads.py <raw_dir> <out_json>
"""
import json, os, struct, sys
sys.path.insert(0, os.path.dirname(__file__))
import hsq, img

w = lambda d, o: struct.unpack_from('<H', d, o)[0]


def head(d):
    pal, start = img.parse_palette(d)
    if start + 2 > len(d): return None
    tbl = w(d, start)
    if tbl < 2 or tbl % 2 or start + tbl > len(d): return None
    T = start + w(d, start + tbl - 2)
    if T + 16 > len(d): return None
    rect = [w(d, T + 4 + 2 * i) for i in range(4)]
    s = T + 12; base = s + 2; nxt = s + w(d, s)
    if nxt + 2 > len(d): return None
    n = w(d, base) // 2
    if n < 1 or n > 400: return None
    frames = []
    for k in range(n):
        p = base + w(d, base + 2 * k); fr = []
        while p + 2 < len(d) and d[p] != 0 and len(fr) < 40: fr.append([d[p], d[p + 1], d[p + 2]]); p += 3
        frames.append(fr)
    m = w(d, nxt) // 2; offs = [w(d, nxt + 2 * i) for i in range(m)] + [len(d) - nxt]; seqs = []
    for i in range(m):
        blk = d[nxt + offs[i]:nxt + offs[i + 1]]
        lists = [list(p) for p in blk.split(b'\x00') if p and p != b'\xff']
        seqs.append(lists)
    # the sheet's own palette (6-bit DAC values scaled to 8 bits; null where the file sets none): the card text colours index it (9afb)
    pals = [list(pal[i]) if pal and i in pal.defined else None for i in range(256)]
    return dict(rect=rect, frames=frames, seqs=seqs, nspr=tbl // 2 - 1, pal=pals)


def main(raw, out):
    res = {}
    for fn in sorted(os.listdir(raw)):
        if not fn.endswith('.HSQ'): continue
        try: h = head(hsq.decompress(open(os.path.join(raw, fn), 'rb').read()))
        except Exception: h = None
        if not h or not (20 < h['rect'][2] <= 320 and 20 < h['rect'][3] <= 200): continue
        if max((s for f in h['frames'] for s, _, _ in f), default=0) > h['nspr'] + 1: continue
        res[fn[:-4]] = h
    json.dump(res, open(out, 'w'), separators=(',', ':'))
    print(f'heads: {len(res)} sheets -> {out}')


if __name__ == '__main__':
    main(*sys.argv[1:3])
