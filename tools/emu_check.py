"""Run one of the game's own routines in an x86 emulator (unicorn) on the start state tools/emu_js.mjs dumped, and compare the result
byte for byte with what core.js made of the same start.

usage: python tools/emu_check.py OUTDIR ROUTINE [--exe PATH] [--arg HEX]

The game's executable is read from the player's own copy (never shipped): DNCDPRG.EXE, SHA1 c55e9e35c24941d8590c068c69cb6cee85e4afcb.
Screen, sound and file work is not run: the routines listed in STUBS return at once, and any interrupt or jump outside the game's code stops the run.
"""
import argparse, json, os, struct, sys
from unicorn import Uc, UC_ARCH_X86, UC_MODE_16, UC_HOOK_CODE, UC_HOOK_INTR, UcError
from unicorn.x86_const import *

LOAD = 0x1000                 # the segment the image is loaded at
DSEG = LOAD + 0xf4b           # the data segment (seg001)
MAPSEG = 0x9000               # where the map goes ([DD00]); its centre is at offset 62FC ([DCFE])
SSEG = DSEG                   # the game runs with SS = DS ([bp+...] reads through SS)
STACK = 0xfff0
SENT = 0xf4a0                 # a return address in the code segment that ends the run

# routines that only draw, play sound or show a dialogue: they return at once
STUBS = [0x8461, 0x846c, 0x5d50, 0x5d44, 0x5d6d, 0x0b21]   # (6144 is not one: it sets the battle's tide [FD], ported as battleTide)
SCRATCH = 0xa000              # a segment of '0' digits standing in for the text resources
# cf70 get_phrase_or_command_string_si: es:si -> the scratch text (bf26 edits the results screen's strings)
PATCHES = {0xcf70: bytes([0xb8, SCRATCH & 0xff, SCRATCH >> 8, 0x8e, 0xc0, 0xbe, 0x00, 0x80, 0xc3])}   # mov ax,SCRATCH; mov es,ax; mov si,8000h; ret

def load(exe):
    d = open(exe, 'rb').read()
    h = struct.unpack('<14H', d[:28]); hs = h[4] * 16; img = d[hs:]
    mem = bytearray(1 << 20); base = LOAD * 16; mem[base:base + len(img)] = img
    for k in range(h[3]):
        off, seg = struct.unpack_from('<HH', d, h[12] + 4 * k)
        a = base + seg * 16 + off; v = struct.unpack_from('<H', mem, a)[0]; struct.pack_into('<H', mem, a, (v + LOAD) & 0xffff)
    return mem

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('out'); ap.add_argument('routine'); ap.add_argument('--arg', default=None)
    ap.add_argument('--exe', default=os.path.expanduser('~/Downloads/dune_iso/files/DNCDPRG.EXE')); ap.add_argument('--stub', default=''); ap.add_argument('--regs', default='', help='dx=HEX,bx=HEX,... set before the run')
    ap.add_argument('--mem', default='', help='addr=word,... (hex) DS words set before the run')
    ap.add_argument('--watch', default='', help='IPs (hex, comma) at which to print the registers')
    a = ap.parse_args()
    mem = load(a.exe)
    ds = DSEG * 16
    st = open(f'{a.out}/in_st.bin', 'rb').read(); mem[ds:ds + len(st)] = st
    mp = open(f'{a.out}/in_map.bin', 'rb').read(); mem[MAPSEG * 16:MAPSEG * 16 + len(mp)] = mp
    ex = json.load(open(f'{a.out}/in.json'))
    w = lambda off, v: struct.pack_into('<H', mem, ds + off, v & 0xffff)
    b = lambda off, v: mem.__setitem__(ds + off, v & 0xff)
    w(0xdcfe, 0x62fc); w(0xdd00, MAPSEG)
    tb = open('web/assets/map/TABLAT.bin', 'rb').read()      # seg000:00d1: TABLAT at DS:4948, its words byte-swapped
    for k in range(0, len(tb), 2): mem[ds + 0x4948 + k] = tb[k + 1]; mem[ds + 0x4948 + k + 1] = tb[k]
    for k in range(0x63):                                    # seg000:00e7: the step table at DS:4880
        wd = struct.unpack_from('<H', mem, ds + 0x494a + 8 * k)[0]; q, r = divmod(0x10000, 2 * wd); w(0x4880 + 2 * k, q + (1 if wd < r else 0))
    w(0xd824, ex['mseed']); w(0xd826, ex['rseed']); w(0xd828, ex['qseed'])
    w(0x46e1, ex['spiceFrac']); b(0x46d9, ex['battleScreen'])
    t = ex['time']; b(0x46de, 0xf0 if (t & 15) == 0 else 0)  # the new-day mark the daily checks read (6e20, 63f0)
    struct.pack_into('<H', mem, LOAD * 16 + 0x65b4, ex['fade'])   # 65b6's shift register lives in the code segment
    for s in STUBS + [int(x, 16) for x in a.stub.split(',') if x]: mem[LOAD * 16 + s] = 0xc3
    for at, code in PATCHES.items(): mem[LOAD * 16 + at:LOAD * 16 + at + len(code)] = code
    mem[SCRATCH * 16:SCRATCH * 16 + 0x10000] = b'00000 ' * 10922 + b'0000'
    struct.pack_into('<H', mem, SSEG * 16 + STACK, SENT)

    for kv in [x for x in a.mem.split(',') if x]:
        k, v = kv.split('='); w(int(k, 16), int(v, 16))
    if a.arg and a.routine == '7b6a': w(0x46ef, int(a.arg, 16)); mem[LOAD * 16 + 0x7b8c] = 0xc3   # leaving a talk: the troop on screen [46EF]; the rest (lips, screen) is not run
    uc = Uc(UC_ARCH_X86, UC_MODE_16); uc.mem_map(0, 1 << 20); uc.mem_write(0, bytes(mem))
    for r, v in [(UC_X86_REG_CS, LOAD), (UC_X86_REG_DS, DSEG), (UC_X86_REG_ES, DSEG), (UC_X86_REG_SS, SSEG), (UC_X86_REG_SP, STACK)]: uc.reg_write(r, v)
    if a.arg and a.routine == '121f': uc.reg_write(UC_X86_REG_AX, int(a.arg, 16))   # set_game_phase takes the phase in al
    for kv in [x for x in a.regs.split(',') if x]:
        k, v = kv.split('='); uc.reg_write({'ax': UC_X86_REG_AX, 'bx': UC_X86_REG_BX, 'cx': UC_X86_REG_CX, 'dx': UC_X86_REG_DX, 'si': UC_X86_REG_SI, 'di': UC_X86_REG_DI}[k], int(v, 16))
    if a.arg and a.routine == '3f27': uc.reg_write(UC_X86_REG_BP, int(a.arg, 16))   # the arrows: bp 1-4
    elif a.arg and a.routine == '9584': pass   # (its inputs are DS words, --mem)
    elif a.arg and a.routine != '121f': uc.reg_write(UC_X86_REG_SI if a.routine in ('66ce', '401f', '31f6') else UC_X86_REG_DI, int(a.arg, 16))   # rally takes the troop in si
    stop = {}
    def on_intr(uc, n, _): stop['why'] = f'interrupt {n:#x} at {uc.reg_read(UC_X86_REG_CS):04x}:{uc.reg_read(UC_X86_REG_IP):04x}'; uc.emu_stop()
    def on_out(uc, addr, size, _): stop['why'] = f'left the game code at {addr:#x}'; uc.emu_stop()
    def on_sent(uc, addr, size, _): stop['why'] = 'done'; uc.emu_stop()
    uc.hook_add(UC_HOOK_INTR, on_intr)
    uc.hook_add(UC_HOOK_CODE, on_out, begin=0, end=LOAD * 16 - 1)
    uc.hook_add(UC_HOOK_CODE, on_out, begin=LOAD * 16 + 0xf4b0, end=(1 << 20) - 1)
    uc.hook_add(UC_HOOK_CODE, on_sent, begin=LOAD * 16 + SENT, end=LOAD * 16 + SENT)
    def on_watch(uc, addr, size, _):
        r = uc.reg_read; print(f'  at {addr - LOAD * 16:04x}: ax {r(UC_X86_REG_AX):04x} bx {r(UC_X86_REG_BX):04x} cx {r(UC_X86_REG_CX):04x} dx {r(UC_X86_REG_DX):04x} si {r(UC_X86_REG_SI):04x} di {r(UC_X86_REG_DI):04x} bp {r(UC_X86_REG_BP):04x} ds {r(UC_X86_REG_DS):04x}')
    for x in [int(v, 16) for v in a.watch.split(',') if v]: uc.hook_add(UC_HOOK_CODE, on_watch, begin=LOAD * 16 + x, end=LOAD * 16 + x)
    try: uc.emu_start(LOAD * 16 + int(a.routine, 16), 0, count=5_000_000)
    except UcError as e: stop['why'] = f'error {e} at {uc.reg_read(UC_X86_REG_IP):04x}'
    print('emulator:', stop.get('why', f'ran out of steps at {uc.reg_read(UC_X86_REG_CS):04x}:{uc.reg_read(UC_X86_REG_IP):04x}'))
    out = uc.mem_read(0, 1 << 20)
    est = out[ds:ds + 0x1261]; emap = out[MAPSEG * 16:MAPSEG * 16 + len(mp)]
    jst = open(f'{a.out}/js_st.bin', 'rb').read(); jmap = open(f'{a.out}/js_map.bin', 'rb').read(); jx = json.load(open(f'{a.out}/js.json'))

    def name(k):
        if k < 0x100: return 'g'
        if k < 0x8aa: return f's{(k - 0x100) // 28}+{(k - 0x100) % 28:x}'
        if k < 0xfd8: return f't{(k - 0x8aa) // 27 + 1}+{(k - 0x8aa) % 27:x}'
        if k < 0x1098: return f'p{(k - 0xfd8) >> 4}+{(k - 0xfd8) & 15:x}'
        return 'g'
    diffs = [f'{k:04x}({name(k)}) start {st[k]:02x} game {est[k]:02x} ours {jst[k]:02x}' for k in range(0x1261) if est[k] != jst[k]]
    mdiff = [k for k in range(len(mp)) if (emap[k] & 0x70) != (jmap[k] & 0x70)]
    seeds = {'mseed': struct.unpack_from('<H', out, ds + 0xd824)[0], 'rseed': struct.unpack_from('<H', out, ds + 0xd826)[0], 'qseed': struct.unpack_from('<H', out, ds + 0xd828)[0]}
    sd = [f'{k} game {v:04x} ours {jx[k]:04x}' for k, v in seeds.items() if v != jx[k]]
    print(f'state: {len(diffs)} bytes differ; map: {len(mdiff)} bytes differ; seeds: {"same" if not sd else ", ".join(sd)}')
    for l in diffs[:80]: print('  ' + l)
    if mdiff: print('  map bytes', ' '.join(f'{k:04x}:{mp[k]:02x}->{emap[k]:02x}/{jmap[k]:02x}' for k in mdiff[:20]))
    return 0 if not diffs and not mdiff and not sd else 1

if __name__ == '__main__': sys.exit(main())
