#!/usr/bin/env python3
"""The remaster's HD sprites (option, docs/REMASTER_PLAN.md): each map sprite (ONMAP) redrawn at 4x by the hqx pixel-art filter, from the
pictures already exported from the player's own game files (web/assets/img). The originals stay as they are; the 4x versions go to
web/assets/img/hd/ under the same names. Needs ffmpeg (its hqx filter).

usage: python3 tools/build_hd.py [--prefix ONMAP]
"""
import argparse, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'web', 'assets', 'img')
OUT = os.path.join(SRC, 'hd')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--prefix', default='ONMAP', help='which sprite sheet to redraw (default ONMAP, the Dune Map)')
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    names = sorted(n for n in os.listdir(SRC) if n.startswith(a.prefix + '_') and n.endswith('.png'))
    if not names:
        sys.exit(f'no {a.prefix}_*.png in {SRC}: build the web assets first')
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
    print(f'{done} of {len(names)} {a.prefix} sprites redrawn at 4x in {OUT}')


if __name__ == '__main__':
    main()
