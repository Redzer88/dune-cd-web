#!/usr/bin/env python3
"""Which routines of the original program does the port (web/game/*.js, tools/*.py, docs/*.md) mention?

A routine counts as MENTIONED when its address (exact start, or any 'seg000:xxxx' / hex-with-letters token inside its span) appears in
the sources. That is a map of where nobody has looked yet, NOT proof that a mentioned routine is ported right (see docs/TESTING.md).

Usage: python3 -I tools/coverage.py DNCDPRG.EXE [out.json [COMMAND1.json]]
(third argument: web/assets/text/text_1_en.json on the Mac; its COMMAND1 list names the menu ids.)
"""
import json, re, struct, sys, os

exe = open(sys.argv[1], 'rb').read()
hdr = struct.unpack('<H', exe[8:10])[0] * 16
img = exe[hdr:]
DS = 0xf4b0                       # the data segment starts here in the image (found from the menu tables); code is below it
CODE = DS
DATA = [(0x0337, 0x0580)]          # tables kept inside the code segment (CS:0337 the intro script): call-like bytes there are not routines
w = lambda a: int.from_bytes(img[a:a + 2], 'little')

# 1. routine starts: targets of near calls, plus handlers in the tables
starts, calls = {}, {}
for o in range(CODE - 3):
    if img[o] == 0xE8:
        t = (o + 3 + int.from_bytes(img[o + 1:o + 3], 'little', signed=True)) & 0xffff
        if 0 <= t < CODE and not any(a <= t < b or a <= o < b for a, b in DATA): calls.setdefault(t, []).append(o)
for t in calls: starts[t] = 'call'
tables = {}
for a in range(0x20d8, 0x2220, 2):                       # menu tables DS:20D8-221E: pairs id, handler
    h = w(DS + a)
    if 0x100 < h < CODE and h in calls or (0x100 < h < CODE and img[h] in (0x55, 0x50, 0x51, 0x52, 0x53, 0x56, 0x57, 0xe8, 0xb8, 0xbe, 0xbf, 0x80, 0x8b, 0xc6, 0xc7, 0x33, 0x32, 0xa0, 0xa1, 0x83, 0x81, 0xf6, 0xf7, 0xff, 0xfe, 0xeb, 0xe9)):
        tables.setdefault(h, set()).add('menu DS:%04X (id %02X)' % (DS and a, w(DS + a - 2) & 0xff))
for base, n, name in ((0x6c26, 16, 'job handlers CS:6C26'), (0x1db3, 16, 'hour handlers CS:1DB3'), (0x116c0 - 0x36, 0, '')):
    for i in range(n):
        h = w(base + 2 * i)
        if 0x100 < h < CODE: tables.setdefault(h, set()).add('%s [%d]' % (name, i))
for h in tables: starts.setdefault(h, 'table')
S = sorted(starts)
span = {s: (S[i + 1] if i + 1 < len(S) else CODE) for i, s in enumerate(S)}

# 2. addresses the sources mention
files = []
for d, pat in (('web/game', r'\.js$'), ('tools', r'\.(py|mjs|sh)$'), ('docs', r'\.md$')):
    for f in sorted(os.listdir(d)):
        if re.search(pat, f) and not f.startswith('BASELINE') and f != 'coverage.py': files.append(os.path.join(d, f))   # not its own output, nor the audit's own lists (BASELINE*.md): a routine listed there as a gap is not thereby mentioned
txt = {f: open(f, errors='replace').read() for f in files}
strong, weak = {}, {}
for f, t in txt.items():
    for m in re.finditer(r'seg000:([0-9A-Fa-f]{3,4})(?:-([0-9A-Fa-f]{3,4}))?|\b(?=[0-9A-Fa-f]*[A-Fa-f])(?=[0-9A-Fa-f]*[0-9])([0-9A-Fa-f]{4})\b', t):
        a = m.group(1) or m.group(3); a = int(a, 16); strong.setdefault(a, set()).add(f)
        if m.group(2):
            for x in range(a, int(m.group(2), 16) + 1, 1): strong.setdefault(x, set()).add(f)
    for m in re.finditer(r'(?<![0-9A-Za-z.:#$-])([0-9]{4})(?![0-9A-Za-z.])', t):
        tok = m.group(1)
        if tok.endswith('000') or tok.endswith('500') or tok in ('1992', '1993') or 2024 <= int(tok) <= 2030: continue      # 'men', years, round numbers: not addresses
        weak.setdefault(int(tok, 16), set()).add(f)

rows = []
for s in S:
    e = span[s]; hits = set()
    if s in strong: hits |= strong[s]
    if s in weak: hits |= weak[s]
    for a in strong:
        if s < a < e: hits |= strong[a]
    cmd = None
    rows.append({'start': s, 'size': e - s, 'via': starts[s], 'callers': len(calls.get(s, [])), 'tables': sorted(tables.get(s, [])), 'mentioned_in': sorted(hits)})
out = {'routines': len(rows), 'mentioned': sum(1 for r in rows if r['mentioned_in']), 'bytes_total': sum(r['size'] for r in rows),
       'bytes_mentioned': sum(r['size'] for r in rows if r['mentioned_in']), 'rows': rows}
if len(sys.argv) > 3:
    C = json.load(open(sys.argv[3])); C = C['COMMAND1'] if isinstance(C, dict) else C
    for r in rows:
        r['commands'] = sorted({C[int(t.split('id ')[1].rstrip(')'), 16) - 1] for t in r['tables'] if t.startswith('menu') and int(t.split('id ')[1].rstrip(')'), 16) - 1 < len(C)})
if len(sys.argv) > 2: json.dump(out, open(sys.argv[2], 'w'), indent=1)
print('routines %d, mentioned %d (%.0f%%); bytes %d, mentioned %d (%.0f%%)' % (out['routines'], out['mentioned'], 100 * out['mentioned'] / out['routines'], out['bytes_total'], out['bytes_mentioned'], 100 * out['bytes_mentioned'] / out['bytes_total']))
