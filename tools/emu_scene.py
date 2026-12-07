"""Run a scene of the original game in the x86 emulator and write down everything it does, in order: the routines that draw, play sound,
wait, set menus or pick dialogue lines (each logged with its arguments, most of them not run), and every write to the game's state.

The point is to compare a scene of ours with the game's own code step by step (docs/ENGINE.md): the order of events and the gates
between them come out of the code itself instead of being read and rebuilt by hand.

usage: python tools/emu_scene.py INDIR SAVE STEP [STEP ...] [--exe PATH] [--quiet-writes]
  INDIR   a start state dumped by tools/emu_js.mjs (in_st.bin, in_map.bin, in.json) from SAVE
  SAVE    the same save (its dialogue table, DS:AA76, is loaded from it)
  STEP    a routine to run, in hex, with registers or DS words to set first, e.g.  3f27:bp=4   9472   d454:cx=1   mem:47c4=3
          (one after the other on the same memory: a click is the handler the menu row or arrow calls)

Not run: the screen, the sound, the mouse and the timer. The routines in STUBS return at once and are logged. A transition (c108)
and gfx_call_bp (c097) still call their redraw routine (bp), since game logic runs inside it (2dd3 -> 35ad: the arrival reactions).
The flip (d280) is logged with its flag [DCE6] and not played. Texts come from a scratch buffer (cf70 patched), so lines are logged by
their place in the dialogue table, not their words.
"""
import argparse, json, os, struct, sys
sys.path.insert(0, os.path.dirname(__file__))
from emu_check import load, LOAD, DSEG, MAPSEG, SSEG, STACK, SENT, SCRATCH
from unicorn import Uc, UC_ARCH_X86, UC_MODE_16, UC_HOOK_CODE, UC_HOOK_INTR, UC_HOOK_MEM_WRITE, UC_HOOK_BLOCK, UcError
from unicorn.x86_const import *

CONDSEG = 0xb000          # CONDIT (the dialogue conditions), reached through the far pointer [AA72]
RET = 0xc3

# Leaf routines that only draw, play sound, wait or read input: they return at once and are logged (address: name, registers to log).
STUBS = {
    0x1797: ('head_and_shoulders', ''), 0x17e6: ('head_up', ''), 0x1803: ('head_down', ''), 0x181e: ('head_down2', ''),
    0x18ee: ('palace_plan_draw', ''), 0x1a34: ('date_time_draw', ''), 0x274e: ('comm_panels', ''), 0x275f: ('comm_glow', 'ax'),
    0x27c9: ('comm_flicker', ''), 0x2d74: ('open_SAL', ''), 0x388d: ('sky_palette', ''), 0x38b4: ('draw_sky', ''),
    0x3a7c: ('room_frame_task', ''), 0x3b59: ('draw_SAL', 'ax'), 0x5a3d: ('to_map', ''),
    0x8f28: ('speech_bubble', ''), 0x9197: ('lipsync_setup', 'ax'), 0x91a0: ('lipsync_sheet', 'ax'), 0x920f: ('talking_head_res', 'ax'),
    0x9d2d: ('draw_talking_head', ''), 0xa6cc: ('load_voc_lipsync', 'ax'), 0xa7a5: ('lipsync_stop', ''),
    0xab15: ('voc', 'ax'), 0xaba3: ('voc_check', ''), 0xabe9: ('play_pcm', 'ax'), 0xad57: ('music', 'ax'), 0xad95: ('play_music', 'ax'),
    0xc07c: ('fb1', ''), 0xc085: ('backbuffer', ''), 0xc08e: ('screen', ''), 0xc0ad: ('clear_fb', ''), 0xc0f4: ('palette', ''),
    0xc102: ('copy_pal_transition', ''), 0xc13b: ('open_onmap', ''), 0xc13e: ('open_res', 'ax'), 0xc1aa: ('sheet_palette', ''),
    0xc1ba: ('apply_palette', ''), 0xc22f: ('draw_icons', 'si'), 0xc2a1: ('sprite', 'ax,dx,bx'), 0xc305: ('sprite', 'ax,dx,bx'),
    0xc30d: ('sprite_clip', 'ax,dx,bx'), 0xc32f: ('sprite_clip', 'ax,dx,bx'), 0xc370: ('sprite_list', 'si'), 0xc412: ('copy_fb2', ''),
    0xc432: ('clear_game_area', ''), 0xc43e: ('copy_game_fb2_fb1', ''), 0xc443: ('copy_clip_rect', ''), 0xc446: ('copy_rect', ''),
    0xc474: ('copy_game_rect', ''), 0xc477: ('copy_rect_fb1_fb2', ''), 0xc49a: ('to_screen', ''), 0xc4aa: ('rect_to_screen', ''),
    0xc4cd: ('whole_to_screen', ''), 0xc4ed: ('update_head_rect', ''), 0xc4f0: ('head_rect', ''), 0xc4fb: ('head_rect2', ''),
    0xc51e: ('particles', ''), 0xc0b6: ('room_frame', ''), 0x5ba0: ('copy_game_area', ''), 0x5ba8: ('copy_clip', ''),
    0xc4dd: ('c4dd', ''),
    0xcf1b: ('irul', ''), 0xd19b: ('font_phrase', 'si'), 0xd1a6: ('font_phrase_list', ''), 0xd1bb: ('font_string', ''),
    0xd05f: ('font_pos', ''), 0xd068: ('tall_font', ''), 0xd075: ('small_font', ''), 0xd1ef: ('ui_elements', ''), 0xd1f2: ('ui_list', ''),
    0xd200: ('ui_element', ''), 0xd48a: ('menu_row', 'ax,cx'), 0xd50f: ('menu_lit', ''), 0xd763: ('panel_d763', ''), 0xd717: ('panel_d717', ''),
    0xd95b: ('d95b', ''), 0xd95e: ('d95e', ''), 0xd741: ('d741', ''),
    0xd792: ('frieze_map', ''), 0xd795: ('frieze_sides', ''),
    0xda25: ('add_frame_task', 'si,bp'), 0xda53: ('clear_frame_tasks', ''), 0xda5f: ('remove_frame_task', 'si'),
    0xdbb2: ('restore_cursor', ''), 0xdbec: ('draw_mouse', ''), 0xdc20: ('redraw_mouse', ''), 0xdaa3: ('mouse_rect', ''), 0xdaaa: ('mouse_rect2', ''),
    0xdd63: ('user_input?', ''), 0xddb0: ('wait_int', 'ax'), 0xddf0: ('wait_voice', ''), 0xe353: ('wait_tasks_int', 'ax'),
    0xe387: ('wait_a_bit', 'ax'), 0xe3a0: ('wait_tasks', 'ax'), 0xc93c: ('hnm_open', 'ax'), 0xca60: ('hnm_first_frame', 'ax'),
    0xab45: ('voice', 'ax'),
    0x88f1: ('text_layout', ''), 0x8944: ('format_text', ''), 0x8b11: ('balloon_text', ''), 0x88af: ('text_88af', ''), 0x88d2: ('text_page', ''),   # 0ab45: a voice (PZ / PC files) by number
}
# Routines that are run and logged on entry (the scene's own steps).
TRACE = {
    0x96f1: 'speak(96f1)', 0x93aa: 'talk_start', 0x9472: 'talk_to_me', 0x9f9e: 'pick_line', 0x97cf: 'talk_end(97cf)', 0x3520: 'react(3520)',
    0x36ee: 'each_person(36ee)', 0x35ad: 'arrival(35ad)', 0x2566: 'shipment(2566)', 0x25dd: 'ship_scene(25dd)', 0x2db1: 'room_redraw(2db1)',
    0x2dbf: 'room_draw(2dbf)', 0x2dd3: 'picture(2dd3)', 0x2eb2: 'room_menu(2eb2)', 0x121f: 'set_phase', 0x1771: 'event_script',
    0xd323: 'menu+flip(d323)', 0xd32f: 'menu+flip(d32f)', 0xd338: 'menu(d338)', 0xd33a: 'menu(d33a)', 0xd2e2: 'menu_back+flip(d2e2)',
    0xd316: 'arm_flip(d316)', 0xd2bd: 'menus_redraw(d2bd)', 0x4057: 'paul_moves(4057)', 0xa1c4: 'ask_start(a1c4)', 0xa1e2: 'answer?(a1e2)',
    0x2806: 'incoming_call(2806)', 0x2773: 'glow_out', 0x2795: 'glow_in', 0x283a: 'view_new', 0x290b: 'msg_pick',
}
ACTIONS = 0xa107   # the line actions' table (1-based)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('indir'); ap.add_argument('save'); ap.add_argument('steps', nargs='+')
    ap.add_argument('--exe', default=os.path.expanduser('~/Downloads/dune_iso/files/DNCDPRG.EXE')); ap.add_argument('--quiet-writes', action='store_true')
    ap.add_argument('--max', type=int, default=20_000_000)
    a = ap.parse_args()
    import savegame
    mem = load(a.exe); ds = DSEG * 16; cs = LOAD * 16
    st = open(f'{a.indir}/in_st.bin', 'rb').read(); mem[ds:ds + len(st)] = st
    mp = open(f'{a.indir}/in_map.bin', 'rb').read(); mem[MAPSEG * 16:MAPSEG * 16 + len(mp)] = mp
    ex = json.load(open(f'{a.indir}/in.json'))
    sv = savegame.load(a.save); mem[ds + 0xaa76:ds + 0xaa76 + len(sv['ds_aa76'])] = sv['ds_aa76']
    cond = open('source_assets/unpacked/CONDIT.unp', 'rb').read(); mem[CONDSEG * 16:CONDSEG * 16 + len(cond)] = cond
    w = lambda off, v: struct.pack_into('<H', mem, ds + off, v & 0xffff)
    b = lambda off, v: mem.__setitem__(ds + off, v & 0xff)
    w(0xaa72, 0); w(0xaa74, CONDSEG)
    w(0xdcfe, 0x62fc); w(0xdd00, MAPSEG)
    tb = open('web/assets/map/TABLAT.bin', 'rb').read()
    for k in range(0, len(tb), 2): mem[ds + 0x4948 + k] = tb[k + 1]; mem[ds + 0x4948 + k + 1] = tb[k]
    for k in range(0x63):
        wd = struct.unpack_from('<H', mem, ds + 0x494a + 8 * k)[0]; q, r = divmod(0x10000, 2 * wd); w(0x4880 + 2 * k, q + (1 if wd < r else 0))
    w(0xd824, ex['mseed']); w(0xd826, ex['rseed']); w(0xd828, ex['qseed']); w(0x46e1, ex['spiceFrac']); b(0x46d9, ex['battleScreen'])
    struct.pack_into('<H', mem, cs + 0x65b4, ex['fade'])
    w(0x21da, 0x21be); w(0x21be, 0x1f0e); w(0x21c0, 0x0f66)   # the menu stack: the room's menu at the bottom
    for s in STUBS: mem[cs + s] = RET
    mem[cs + 0xd280] = RET   # the flip: logged below, not played (it waits on the timer)
    mem[cs + 0xc108:cs + 0xc10b] = bytes([0xff, 0xd5, RET])   # transition: call bp (its redraw), ret
    mem[cs + 0xc097:cs + 0xc09a] = bytes([0xff, 0xd5, RET])   # gfx_call_bp_with_front_buffer_as_screen: call bp, ret
    mem[cs + 0xcf70:cs + 0xcf79] = bytes([0xb8, SCRATCH & 0xff, SCRATCH >> 8, 0x8e, 0xc0, 0xbe, 0x00, 0x80, RET])
    mem[SCRATCH * 16:SCRATCH * 16 + 0x10000] = b'00000 ' * 10922 + b'0000'

    uc = Uc(UC_ARCH_X86, UC_MODE_16); uc.mem_map(0, 1 << 20); uc.mem_write(0, bytes(mem))
    R = {'ax': UC_X86_REG_AX, 'bx': UC_X86_REG_BX, 'cx': UC_X86_REG_CX, 'dx': UC_X86_REG_DX, 'si': UC_X86_REG_SI, 'di': UC_X86_REG_DI, 'bp': UC_X86_REG_BP}
    rd = lambda n: uc.reg_read(R[n])
    dsw = lambda off: struct.unpack('<H', uc.mem_read(ds + off, 2))[0]
    dsb = lambda off: uc.mem_read(ds + off, 1)[0]
    out = []; ctx = {'n': 0}
    rep = {'s': None, 'n': 0}
    def log(s):
        if s == rep['s']: rep['n'] += 1; return
        if rep['n']: print(f'    (x{rep["n"] + 1})')
        rep['s'] = s; rep['n'] = 0; out.append(s); print(s)
    def on_stub(uc, addr, size, _):
        ip = addr - cs; name, regs = STUBS[ip]
        args = ' '.join(f'{r}={rd(r):x}' for r in regs.split(',') if r)
        log(f'  - {name} {args}'.rstrip())
    for s in STUBS: uc.hook_add(UC_HOOK_CODE, on_stub, begin=cs + s, end=cs + s)
    def on_flip(uc, addr, size, _):
        f = dsb(0xdce6); log(f'  FLIP (d280) [DCE6]={f:02x} -> {"plays" if 0 < f < 0x80 else "no flip"}'); uc.mem_write(ds + 0xdce6, bytes([0 if 0 < f < 0x80 else f]))
    uc.hook_add(UC_HOOK_CODE, on_flip, begin=cs + 0xd280, end=cs + 0xd280)
    def on_trace(uc, addr, size, _):
        ip = addr - cs; extra = ''
        if ip in (0xd323, 0xd32f, 0xd338, 0xd33a): extra = f' menu {rd("bp"):04x} exit {rd("bx"):04x}'
        elif ip == 0x96f1: extra = f' person {rd("ax"):x}'
        elif ip == 0x9f9e: extra = f' list at {rd("si") - 0xaa76:#x} speaker {dsw(0x47c4):x} mask {dsb(0x47c2):02x}'
        elif ip == 0x121f: extra = f' phase {rd("ax") & 0xff:02x}'
        elif ip == 0x3520: extra = f' person {dsb(rd("si") + 0xe) if rd("si") else 0:x} [23]={dsb(0x23):x}'
        log(f'> {TRACE[ip]}{extra}')
    for t in TRACE: uc.hook_add(UC_HOOK_CODE, on_trace, begin=cs + t, end=cs + t)
    def on_line(uc, addr, size, _):   # 9ff7: the line found (si), before its text and action
        si = rd('si'); fl = dsb(si); log(f'  LINE {si - 0xaa76:#06x} (record {si:04x}) flags {fl:02x} {dsb(si + 1):02x} {dsb(si + 2):02x} {dsb(si + 3):02x} action {fl & 15}')
    uc.hook_add(UC_HOOK_CODE, on_line, begin=cs + 0x9ff7, end=cs + 0x9ff7)
    def on_action(uc, addr, size, _):   # a05a: call cs:[bx] (the line's action)
        bx = rd('bx'); log(f'  ACTION {(bx - ACTIONS) // 2 + 1} -> {struct.unpack("<H", uc.mem_read(cs + bx, 2))[0]:04x}')
    uc.hook_add(UC_HOOK_CODE, on_action, begin=cs + 0xa05a, end=cs + 0xa05a)
    def on_none(uc, addr, size, _): log('  (no line: 9f9c)')
    uc.hook_add(UC_HOOK_CODE, on_none, begin=cs + 0x9f9c, end=cs + 0x9f9c)
    WATCH = [(0, 0x1600), (0xaa76, 0xaa76 + 0x11f8), (0x4700, 0x4800), (0xdce4, 0xdcf0), (0x21be, 0x21dc), (0x1f0e, 0x1f40)]
    def on_write(uc, access, addr, size, value, _):
        off = addr - ds
        if not any(lo <= off < hi for lo, hi in WATCH) or a.quiet_writes: return
        old = uc.mem_read(addr, size); old = int.from_bytes(old, 'little'); value &= (1 << (8 * size)) - 1
        if old != value: log(f'    [{off:04X}] {old:0{2 * size}x} -> {value:0{2 * size}x}   at {uc.reg_read(UC_X86_REG_IP):04x}')
    uc.hook_add(UC_HOOK_MEM_WRITE, on_write, begin=ds, end=ds + 0x10000)
    def on_intr(uc, n, _): log(f'  ! interrupt {n:#x} at {uc.reg_read(UC_X86_REG_IP):04x} (skipped)')
    uc.hook_add(UC_HOOK_INTR, on_intr)
    stop = {}
    def on_sent(uc, addr, size, _): stop['why'] = 'done'; uc.emu_stop()
    uc.hook_add(UC_HOOK_CODE, on_sent, begin=cs + SENT, end=cs + SENT)
    last = [0, 0]
    def on_block(uc, addr, size, _): last[0] = last[1]; last[1] = addr - cs
    uc.hook_add(UC_HOOK_BLOCK, on_block, begin=cs, end=cs + 0xf4b0)
    def on_out(uc, addr, size, _):   # a driver's table entry (sound, video, the mouse) not loaded: return to the caller, near or far
        sp = uc.reg_read(UC_X86_REG_SP); ss = uc.reg_read(UC_X86_REG_SS) * 16
        ip, seg = struct.unpack('<HH', uc.mem_read(ss + sp, 4))
        if seg == LOAD and ip < 0xf4b0: sp += 4
        elif ip < 0xf4b0 and last[1]: sp += 2
        else: stop['why'] = f'left the game code at {addr:#x} (last blocks {last[0]:04x}, {last[1]:04x})'; uc.emu_stop(); return
        log(f'  ~ driver call from {last[1]:04x} skipped'); uc.reg_write(UC_X86_REG_SP, sp); uc.reg_write(UC_X86_REG_CS, LOAD); uc.reg_write(UC_X86_REG_IP, ip)
    uc.hook_add(UC_HOOK_CODE, on_out, begin=0, end=cs - 1)
    uc.hook_add(UC_HOOK_CODE, on_out, begin=cs + 0xf4b0, end=(1 << 20) - 1)

    for step in a.steps:
        name, *kv = step.split(':')
        if name == 'mem':
            for x in kv:
                k, v = x.split('='); uc.mem_write(ds + int(k, 16), struct.pack('<H', int(v, 16)))
            continue
        for r_, v in [(UC_X86_REG_CS, LOAD), (UC_X86_REG_DS, DSEG), (UC_X86_REG_ES, DSEG), (UC_X86_REG_SS, SSEG), (UC_X86_REG_SP, STACK)]: uc.reg_write(r_, v)
        uc.mem_write(SSEG * 16 + STACK, struct.pack('<H', SENT))
        for x in kv:
            k, v = x.split('='); uc.reg_write(R[k], int(v, 16))
        log(f'== step {step}'); stop.clear()
        try: uc.emu_start(cs + int(name, 16), 0, count=a.max)
        except UcError as e: stop['why'] = f'error {e} at {uc.reg_read(UC_X86_REG_IP):04x}'
        log(f'== end: {stop.get("why", "ran out of steps at %04x" % uc.reg_read(UC_X86_REG_IP))}')
    return 0

if __name__ == '__main__': sys.exit(main())
