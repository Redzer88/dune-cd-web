"""The original control panel (bottom 48 rows of the 320x200 screen): ICONES sprites as indexed pixels plus the panel palettes.

ICONES has no palette: its pieces use colours 239-254, which the game takes from the room's own sheet (brown POR/CORR/BUNK in the palace,
SIET1 orange-brown in the caves, ONMAP blue outdoors and on the map, VIS blue-violet in visions). Written as
panel/ICONES_<k>.bin (w*h bytes, 0 = transparent), panel/panel.json (sizes, themes) and font/*.BIN.

Usage: python3 -I tools/panel.py <raw_dir> <out_dir>
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import hsq, img

THEMES = {'palace': 'POR', 'cave': 'SIET1', 'map': 'ONMAP', 'vision': 'VIS', 'corridor': 'CORR', 'bunker': 'BUNK', 'book': 'BOOK', 'comm': 'COMM'}


def main(raw, out):
    od = os.path.join(out, 'panel'); os.makedirs(od, exist_ok=True)
    d = hsq.decompress(open(os.path.join(raw, 'ICONES.HSQ'), 'rb').read()); pal, start = img.parse_palette(d)
    sizes = []
    for k, sp in enumerate(img.parse_sheet(d, start)):
        if sp is None: sizes.append(None); continue
        w, h, po, px, mask = sp
        data = bytes(p if (mask is None and p) or (mask is not None and m) else 0 for p, m in zip(px, mask if mask is not None else px))
        open(os.path.join(od, 'ICONES_%03d.bin' % k), 'wb').write(data); sizes.append([w, h])
    themes = {}
    for name, sheet in THEMES.items():
        s = hsq.decompress(open(os.path.join(raw, sheet + '.HSQ'), 'rb').read()); p, _ = img.parse_palette(s)
        df = getattr(p, 'defined', set())
        themes[name] = [list(p[i]) if i in df else [0, 0, 0] for i in range(239, 255)]
    s = hsq.decompress(open(os.path.join(raw, 'PERS.HSQ'), 'rb').read()); p, _ = img.parse_palette(s); df = getattr(p, 'defined', set())
    pers = [list(p[i]) if i in df else [0, 0, 0] for i in range(256)]   # the character palette: the companion portraits use 223-233
    json.dump({'sizes': sizes, 'themes': themes, 'pers': pers}, open(os.path.join(od, 'panel.json'), 'w'), separators=(',', ':'))
    fd = os.path.join(out, 'font'); os.makedirs(fd, exist_ok=True)
    for f in ('DNCHAR.BIN', 'DNCHAR2.BIN'):
        open(os.path.join(fd, f), 'wb').write(open(os.path.join(raw, f), 'rb').read())
    print('panel: %d sprites, %d themes -> %s' % (len(sizes), len(themes), od))


if __name__ == '__main__':
    main(*sys.argv[1:3])
