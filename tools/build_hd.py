#!/usr/bin/env python3
"""The remaster's HD sprites (option, docs/REMASTER_PLAN.md): the map sprites (ONMAP) and the talking heads' pieces redrawn at 4x by the hqx pixel-art filter, from the
pictures already exported from the player's own game files (web/assets/img). The originals stay as they are; the 4x versions go to
web/assets/img/hd/ under the same names. Needs ffmpeg (its hqx filter).

usage: python3 tools/build_hd.py [--prefix ONMAP ...]   (default: the map sprites and every head sheet)
"""
import argparse, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# the web folder, like the other build tools: WEB in the environment when the launcher builds somewhere else (a test copy)
SRC = os.path.join(os.environ.get('WEB') or os.path.join(ROOT, 'web'), 'assets', 'img')
OUT = os.path.join(SRC, 'hd')
# the ornithopter's instrument panel (ORNYPAN), the Dune Map's sprites, the people standing in the rooms (PERS), and the talking heads' sheets (ui.js HEADSHEET, the Fremen troop leaders FRM1-3, the Harkonnen captain HARK)
SHEETS = ['ONMAP', 'PERS', 'ORNYPAN', 'PAUL', 'LETO', 'JESS', 'HAWA', 'IDAH', 'GURN', 'STIL', 'KYNE', 'CHAN', 'HARA', 'BARO', 'FEYD', 'EMPR', 'SMUG', 'FRM1', 'FRM2', 'FRM3', 'HARK']

XBR_PICTURES = ['ORNYCAB']


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--prefix', nargs='*', default=SHEETS, help='which sprite sheets to redraw (default: the map sprites, the room people and the head sheets)')
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    names = sorted(n for n in os.listdir(SRC) if n.endswith('.png') and n.rsplit('_', 1)[0] in a.prefix)
    if not names:
        sys.exit(f'no {a.prefix} pictures in {SRC}: build the web assets first')
    done = 0
    for n in names:
        src, dst = os.path.join(SRC, n), os.path.join(OUT, n)
        if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src):
            continue
        # hqx works on 32-bit pixels and keeps the transparency
        r = subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-vf', 'format=rgb32,hqx=n=4,format=rgba', '-frames:v', '1', dst], capture_output=True, text=True)
        if r.returncode:
            print(f'{n}: {r.stderr.strip()[:200]}')
            continue
        done += 1
    # single pictures with large flat shapes, where xBR draws cleaner edges than hqx (the user's choice): the ornithopter's cabin. xBR in ffmpeg
    # drops the transparency, so the colours and the alpha are scaled apart and put back together
    for n in XBR_PICTURES:
        src, dst = os.path.join(SRC, n + '.png'), os.path.join(OUT, n + '.png')
        if not os.path.exists(src) or (os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src)):
            continue
        r = subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-filter_complex', '[0]format=rgba,split[a][b];[a]format=rgb32,xbr=n=4,format=rgb24[c];[b]alphaextract,format=rgb32,xbr=n=4,format=gray[al];[c][al]alphamerge', '-frames:v', '1', dst], capture_output=True, text=True)
        if r.returncode:
            print(f'{n}: {r.stderr.strip()[:200]}')
        else:
            done += 1
    print(f'{done} pictures redrawn at 4x in {OUT}')


if __name__ == '__main__':
    main()
