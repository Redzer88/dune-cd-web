#!/usr/bin/env python3
"""Export the game's event scripts (the palace cutscenes) from the player's own DNCDPRG.EXE (never shipped).

The scripts are byte code in the code segment, cs:128F-1391, started by seg000:1771 (ax = the script's address) and stepped by
171a: an opcode byte (0xFF ends), dispatched through the word table at cs:1475 by its value:
  00 room, n, n bytes  the room ([4]) and its cast, copied as is into the room's person slots ([47F6], 3d9c)   (13c8)
  02 p                 person p says the next line of script 8p+7 (9761 -> 9f9e, lines said once are passed over)
  04                   redraw the room (13db)          06 p   person p is shown, without a line (140b)
  08                   wait for a click (1474)         0A     time passes to hour 13, then a picture (1422)
  0C                   a picture (1442, Chani)         0E/10  a troop leader (0x0F) speaks (13a0 / 13aa)
  12 room, n, bytes    a transition, then as 00, Paul's companions leave ([E8] = 0, [1152] = FFFF) (148d)
  14 / 16             the ending (14c9 / 167c)
Writes {"base": 0x128F, "bytes": [...]} for web/game to run.

Usage: python3 -I tools/eventscripts.py <DNCDPRG.EXE> <out.json>
"""
import hashlib
import json
import sys

SHA1 = "c55e9e35c24941d8590c068c69cb6cee85e4afcb"
BASE, END = 0x128F, 0x1392
FILE_OFF = 21299 - 0x5133     # file offset of seg000:0000


def main(exe, out):
    d = open(exe, "rb").read()
    if hashlib.sha1(d).hexdigest() != SHA1:
        print("eventscripts: not the CD version's DNCDPRG.EXE, skipped"); return
    json.dump({"base": BASE, "bytes": list(d[FILE_OFF + BASE:FILE_OFF + END])}, open(out, "w"))
    print("event scripts:", END - BASE, "bytes")


if __name__ == "__main__":
    main(*sys.argv[1:3])
