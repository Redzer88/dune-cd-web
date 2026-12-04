"""Run DNVGA entry 29 (the Dune Map's zoomed map, called from DNCDPRG seg000:b6c3) in unicorn on the real MAP and TABLAT, as the game sets it up:
ax = centre row - 18, dx = centre x word, es:di = MAP centre (offset 0x62FC), ds = ss = the game's data (TABLAT byte-swapped at 4948), bp = 4948,
si = 4c60 (work buffer), bx = the screen segment. Writes the 320x200 screen indices."""
import struct, sys
from unicorn import Uc, UC_ARCH_X86, UC_MODE_16, UcError
from unicorn.x86_const import *
root = ''
drv = open(root + 'source_assets/unpacked/DNVGA.unp', 'rb').read()
MAP = open(root + 'web/assets/map/MAP.bin', 'rb').read(); TAB = open(root + 'web/assets/map/TABLAT.bin', 'rb').read()
CS, DS, MS, SCR = 0x2000, 0x3000, 0x5000, 0x7000
def run(row, xw):
    uc = Uc(UC_ARCH_X86, UC_MODE_16); uc.mem_map(0, 1 << 20)
    uc.mem_write(CS * 16 + 0x100, drv)
    uc.mem_write(DS * 16 + 0x4948, bytes(TAB[k + 1 - 2 * (k & 1)] for k in range(len(TAB))))   # byte-swapped words (seg000:00e1)
    uc.mem_write(MS * 16, MAP)
    uc.mem_write(CS * 16 + 0x10, b'\xf4')
    sp = 0xfff0; uc.mem_write(DS * 16 + sp, struct.pack('<HH', 0x10, CS))   # retf -> CS:0010 (hlt)
    for r, v in [(UC_X86_REG_CS, CS), (UC_X86_REG_DS, DS), (UC_X86_REG_SS, DS), (UC_X86_REG_SP, sp), (UC_X86_REG_ES, MS), (UC_X86_REG_DI, 0x62fc),
                 (UC_X86_REG_AX, (row - 18) & 0xffff), (UC_X86_REG_DX, xw & 0xffff), (UC_X86_REG_BP, 0x4948), (UC_X86_REG_SI, 0x4c60), (UC_X86_REG_BX, SCR)]: uc.reg_write(r, v)
    uc.emu_start(CS * 16 + 0x1f4c, CS * 16 + 0x10, count=20_000_000)
    return bytes(uc.mem_read(SCR * 16, 64000))
if __name__ == '__main__':
    out = sys.argv[1]
    for row, xw in [(0, 0), (-4, 6421), (10, 9813), (-30, 40000), (40, 55555), (75, 12345), (-75, 30000), (60, 2000), (-60, 64000)]:
        open(f'{out}/drv_{row}_{xw}.bin', 'wb').write(run(row, xw)); print('done', row, xw)
