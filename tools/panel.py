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
    # the palace plan (PALPLAN: walls, marks, the red dot, OUT) uses the same panel colours
    pd = hsq.decompress(open(os.path.join(raw, 'PALPLAN.HSQ'), 'rb').read()); pp, pstart = img.parse_palette(pd); plan = []
    for k, sp in enumerate(img.parse_sheet(pd, pstart)):
        if sp is None: plan.append(None); continue
        w, h, po, px, mask = sp
        open(os.path.join(od, 'PALPLAN_%03d.bin' % k), 'wb').write(bytes(p if (mask is None and p) or (mask is not None and m) else 0 for p, m in zip(px, mask if mask is not None else px))); plan.append([w, h])
    # the Mixer Panel sheet (MIXR): same panel colours (240-255 of the room's palette)
    md = hsq.decompress(open(os.path.join(raw, 'MIXR.HSQ'), 'rb').read()); mp, mstart = img.parse_palette(md); mixr = []
    for k, sp in enumerate(img.parse_sheet(md, mstart)):
        if sp is None: mixr.append(None); continue
        w, h, po, px, mask = sp
        open(os.path.join(od, 'MIXR_%03d.bin' % k), 'wb').write(bytes(p if (mask is None and p) or (mask is not None and m) else 0 for p, m in zip(px, mask if mask is not None else px))); mixr.append([w, h])
    themes = {}
    # every sheet that defines the panel colours (240-254) is a candidate: the game takes them from the room's own sheet
    allsheets = {}
    for fn in sorted(os.listdir(raw)):
        if not fn.endswith('.HSQ'): continue
        try:
            sd = hsq.decompress(open(os.path.join(raw, fn), 'rb').read()); sp, _ = img.parse_palette(sd)
        except Exception: continue
        df = getattr(sp, 'defined', set()) if sp else set()
        if sp and all(i in df for i in range(241, 254)): allsheets[fn[:-4]] = [list(sp[i]) if i in df else ([0, 0, 0] if i < 255 else list(sp[254])) for i in range(239, 256)]
    for name, sheet in THEMES.items():
        s = hsq.decompress(open(os.path.join(raw, sheet + '.HSQ'), 'rb').read()); p, _ = img.parse_palette(s)
        df = getattr(p, 'defined', set())
        themes[name] = [list(p[i]) if i in df else ([0, 0, 0] if i < 255 else list(p[254]) if 254 in df else [0, 0, 0]) for i in range(239, 256)]
    s = hsq.decompress(open(os.path.join(raw, 'PERS.HSQ'), 'rb').read()); p, _ = img.parse_palette(s); df = getattr(p, 'defined', set())
    pers = [list(p[i]) if i in df else [0, 0, 0] for i in range(256)]   # the character palette: the companion portraits use 223-233
    json.dump({'sizes': sizes, 'plan': plan, 'mixr': mixr, 'themes': themes, 'sheets': allsheets, 'pers': pers}, open(os.path.join(od, 'panel.json'), 'w'), separators=(',', ':'))
    fd = os.path.join(out, 'font'); os.makedirs(fd, exist_ok=True)
    for f in ('DNCHAR.BIN', 'DNCHAR2.BIN'):
        open(os.path.join(fd, f), 'wb').write(open(os.path.join(raw, f), 'rb').read())
    # the Dune Map's ground: the globe texture (MAP) and its row table (TABLAT: 99 rows of 8 bytes, big-endian words offset, width, ...)
    md2 = os.path.join(out, 'map'); os.makedirs(md2, exist_ok=True)
    open(os.path.join(md2, 'MAP.bin'), 'wb').write(hsq.decompress(open(os.path.join(raw, 'MAP.HSQ'), 'rb').read()))
    open(os.path.join(md2, 'MAP2.bin'), 'wb').write(hsq.decompress(open(os.path.join(raw, 'MAP2.HSQ'), 'rb').read()))   # the spice-field region map (field id per byte)
    open(os.path.join(md2, 'TABLAT.bin'), 'wb').write(open(os.path.join(raw, 'TABLAT.BIN'), 'rb').read())
    # the globe's projection tables (loaded at DS:4C60 by setup_globe_draw; read by the VGA driver's globe routine): a stream of row codes per screen line, then 64 x 200 bytes of (row, longitude) per pixel step
    open(os.path.join(md2, 'GLOBDATA.bin'), 'wb').write(hsq.decompress(open(os.path.join(raw, 'GLOBDATA.HSQ'), 'rb').read()))
    print('panel: %d sprites, %d themes -> %s' % (len(sizes), len(themes), od))


if __name__ == '__main__':
    main(*sys.argv[1:3])
