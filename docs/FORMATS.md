# Dune (1992, CD) file formats — working notes

Status: **confirmed** = decoded and checked; **likely** = inferred from structure; **unknown** = not yet examined.

## Container: `DUNE.DAT` (confirmed)
`u16 count`, then `count` × 25-byte entries: `char name[16]` (NUL padded, `\` = directory), `u32 size`, `u32 offset`, `u8 flag` (always 0). 72 entries are blank. `VG01.HSQ` appears 3 times (identical). `tools/extract_dat.py`.

## `.HSQ` compression (confirmed)
6-byte header (`u16 unpacked`, `u8 0`, `u16 packed`, `u8 checksum`; header bytes sum to 0xAB). LZ stream with control bits from LE 16-bit words, LSB first. All 188 files decode with exact sizes. `tools/hsq.py`.

## Images / sprite sheets (confirmed) — `tools/img.py`
- Optional palette block: `u16 P` (sheet start, 2 = none), chunks `u8 first, u8 count, count×3` 6-bit RGB, terminator `FF FF` (+ optionally one pad byte).
- Sheet at P: `u16 table_bytes`, offset table (relative to P), sprites: `u16 width|0x8000=RLE, u8 height, u8 palette_offset`, pixels.
- RLE: `c>=0x80` → repeat next byte `257-c` times; else `c+1` literals.
- Pixels are 8bpp (`w*h`) or 4bpp (rows padded to even byte count, **low nibble first**, index = nibble + palette_offset).
- Palette-less landscapes (`DN* DF* DH* DP* DS* DV* VIL*`) use a time-of-day palette from `SKYDN`: its sheet entries 8..40 are 33 palettes, each `u16 0, u16 size, u8 first=73, u8 count=167, count×3` 6-bit RGB, covering indices 73..239. They lay over a base palette for other indices (INT05 used). Rendering DN20 and VIL1 under these gives coherent skies and ground (dawn, noon, sunset, night). The phase index probably maps to time/weather in-game: not yet mapped. `SKY` entries 8..40 are the same idea for indices 128..222 (first=0x80, count=95). The `INT*` images are 12 separate scenes with their own palettes, not time-of-day.
- Some sheets end with non-sprite entries (`SKY`, `SKYDN`, `SUNRS`, `ATTACK`): likely animation/frame records, not yet decoded.

## Text (likely)
- `COMMAND1..7`: UI string tables, one per language (1 EN, 2 FR, 3 DE, 5 IT; 4 = same as EN, 6/7 unchecked). `u16` offset table, strings end `0xFF`; `0x92`+byte = variable insert, `\r` = newline; accented chars use remapped codes (e.g. `|`=é, `\x1f`=ü). 333 strings each.
- `DIALOGUE`: 136 conversation scripts; records of `u8 flags, u16 phrase-id…` ended by `FF FF`. Not decoded.
- `PHRASE{n}{1,2}`: ~470 entries each, compressed text (not plain). Compression not decoded. `PHRASE21=71`, `22=72` byte-identical.
- `CONDIT`, `GLOBDATA`, `MAP`, `MAP2`: game data tables / maps; unknown. `FREQ`: sound-frequency test blob.

## Audio
- `.VOC` in `DUNE.DAT` and `SN*`: Creative Voice File (standard) — confirmed header.
- Music: per tune `X.HSQ` (AdLib), `X.M32` (Roland MT-32), `X.AGD` (AdLib Gold). Same layout: `u16 size, …, FF FF`, then `u16 ?, u16 0x32` header and sequence data. Drivers in `DN*` are x86 code: `DNADL` AdLib, `DNADP`/`DNADG` AdLib variants, `DNMID` MIDI, `DNPCS` speaker, `DNSBP`/`DNSDB` Sound Blaster, `DNVGA`/`DN386` video. `CRYOMUS`, `WARSONG`, `SEKENCE`… are tunes. Sequence format undecoded.

## Video: `.HNM` (structure known; pixel decoding NOT done)
37 files, 128 MB. Checked on CRYO, CRYO2, VER, TITLE:
- Header: `u16 header_size`, then palette chunks like the image format (`u8 first, u8 count, count×3` 6-bit RGB; CRYO2 and VER have two chunks, CRYO/TITLE one with first=1), `FF FF`, possibly one pad byte, then a `u32` table of `frames+1` offsets (first 0) relative to `header_size`.
- Frames start at `header_size` and are contiguous: `u16 frame_size`, then 7 bytes that are constant across a file (`40 07 xx FE C0 yy 00`; VER: `40 07 98 FE 00 BE 00`), then `u16 frame_size-6`, then payload. Walking `frame_size` lands exactly on end-of-file.
- Payload is compressed with an unknown scheme: byte patterns like `F8 FF FF` repeated and `55 55` appearing about every 25 bytes (maybe row markers) in CRYO2 frame 0. Plain sprite RLE does not fit.
- No sound found in the frame headers yet.
- Frame payload starts 11 bytes into a frame (u16 size, 7 constant bytes, u16 inner size). Its first byte varies per frame; the same long prefix (`55 55 00 F8 FF FF F8 FF FF ...`) recurs at the start of frames within CRYO2, so the stream looks like opcodes (`F6`/`F8`) followed by operands plus literal pairs (`55 55`, `AD AD`).
- Disassembly attempt (capstone, 16-bit): the `0xDF71` lead in `DNCDPRG.EXE` is mouse-handling code, not video. `DNVGA` has no obvious `0xF6`/`0xF8` opcode tests. The decoder has not been located yet.
- Next step options: disassemble the decoder in `DNCDPRG.EXE` (an `0xF6` compare at file offset 0xDF71 and `55 55` at 0x56B1/0x83C7 are leads; needs an x86-16 disassembler, none installed), or use a published HNM description.

## Visual checks
The floppy release uses a different palette from the CD release, and web screenshots are mostly floppy. Only the CD version (the files in this project) is the reference: palettes must come from these files, and web screenshots must not be used to pick colours. For layout and composition only, they are fine. To judge colours, capture the CD version itself in DOSBox. The lavender `INT02` fallback is therefore not necessarily wrong for the CD.
