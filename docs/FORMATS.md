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
- Transparency (confirmed against the HNM decoder spec): 4bpp nibble 0 is transparent; 8bpp is transparent at 0 only when the mode byte is 255 (254 = opaque). `tools/img.py` writes RGBA PNGs for those.
- Pixels are 8bpp (`w*h`) or 4bpp (rows padded to even byte count, **low nibble first**, index = nibble + palette_offset).
- Palette-less landscapes (`DN* DF* DH* DP* DS* DV* VIL*`) use a time-of-day palette from `SKYDN`: its sheet entries 8..40 are 33 palettes, each `u16 0, u16 size, u8 first=73, u8 count=167, count×3` 6-bit RGB, covering indices 73..239. They lay over a base palette for other indices (INT05 used). Rendering DN20 and VIL1 under these gives coherent skies and ground (dawn, noon, sunset, night). The phase index probably maps to time/weather in-game: not yet mapped. `SKY` entries 8..40 are the same idea for indices 128..222 (first=0x80, count=95). The `INT*` images are 12 separate scenes with their own palettes, not time-of-day.
- Some sheets end with non-sprite entries (`SKY`, `SKYDN`, `SUNRS`, `ATTACK`): likely animation/frame records, not yet decoded.

## Text (confirmed) — `tools/text.py`
- `PHRASE{n}{1,2}` (479 + 470 entries) and `COMMAND{n}` (333 UI strings): after HSQ decompression they are plain 8-bit text, not compressed (my earlier "compressed" guess was wrong). `u16` offset list, entries end `0xFF`, `\r` = line break. Entry `i` is the same line in every language, so the languages line up one-to-one.
- Languages: 1 en, 2 fr, 3 de, 4 en (same as 1), 5 it, 6 es, 7 fr (`PHRASE21/22` byte-identical to `71/72`).
- Accents use custom codes per language (FR `{`=à `|`=é `}`=è `\`=ê `_`=û …; DE 0x1B=ä 0x1E=ö 0x1F=ü 0x15=ß; IT 0x11=ò 0x12=ì; ES 0x09=¡ `@`=¿ 0x0B=ñ 0x0E=á 0x0F=ó 0x10=ú `` ` ``=í). Mapped by reading word contexts; a few rare codes may be unmapped and appear as `{XX}`.
- Other control bytes (`0x91`, `0x92`+byte inserts, `0xFE`, …) are kept as `{XX}`; their meanings (name/number inserts, colours) are not decoded.
- `DIALOGUE` (136 scripts, 988 records; `tools/dialogue.py`): `u16` offset list, each script = 4-byte records `u8 flags_a, u16 word, u8 tag` ended by `FF FF`. `word & 0x3FFF` is a phrase number into `PHRASE{n}1` (0-478) then `PHRASE{n}2` (479-948): resolved lines read correctly (Leto, Jessica, Duncan, Kynes…). `word >> 14` is a 2-bit flag, `flags_a` is a byte of flags (0x40 most common), `tag` rises along a script and looks like a game-state/condition id (likely indexes `CONDIT`). 38 records have a phrase number >= 949 (e.g. 0x805), so some word bits above 0x3FF are probably extra flags, not part of the number. What the flags/tag mean is not decoded.
- `CONDIT` (confirmed by reading the game's evaluator at `DNCDPRG.EXE` file offsets 0xA50B/0xA534/0xA5A7; `tools/condit.py`): 713 boolean expressions, each ended by `FF`. Operands: `01 aa` = byte at game-state offset `aa`, `02 aa` (any other <0x80) = word at `aa`, `80 vv` = immediate byte, `81 vvvv` = immediate word. Operators (even byte, `& 0x1F`): 00 `==`, 02 `<`, 04 `>`, 06 `!=`, 08 `<=`, 0A `>=`, 0C `+`, 0E `-`, 10 AND, 12 OR; evaluated strictly left to right. A byte with bit 7 set between expressions (0x90 = AND, 0x92 = OR) joins them. Example: entry 1 = `(b[0x2a] == 1) AND (((w[0x10] OR w[0x12]) AND 16) == 0)`. What each game-state offset (0x2A, 0x28, 0x10...) means is still unknown. Whether `DIALOGUE` tags index `CONDIT` is a guess.
- Text control codes (read from the string printer around file offset 0x8B53, partly interpreted): bytes < 0x80 are characters; 0x80 + u16 = insert another string by offset; 0x81-0x8F = insert string from a table; 0x90/0x91 + u8 = print a byte variable, 0x92 + u8 = print a word variable; 0xA0-0xCF and 0xD0+ are formatting/escape bytes copied through; 0xF0+ ends or returns. Not fully verified.
- `GLOBDATA`, `MAP`, `MAP2`: game data tables / maps; unknown. `FREQ`: sound-frequency test blob.

## Audio
- `.VOC` in `DUNE.DAT` and `SN*`: Creative Voice File (standard) — confirmed header.
- Music (confirmed structure, `tools/music.py`): the format is Cryo's HERAD (documented by the AdPlug project). Ten tunes: ARRAKIS, BAGDAD, CRYOMUS, MORNING, SEKENCE, SIETCHM, WARSONG, WATER, WORMINTR, WORMSUIT. Each has `X.HSQ` (AdLib OPL2, 9 tracks, one per FM voice), `X.AGD` (AdLib Gold OPL3, 9-15 tracks) and `X.M32` (Roland MT-32, one track of real MIDI messages), all HSQ-compressed.
  - Header: `u16 instruments_offset`, `u16 track_offsets[]` (relative to byte 2, zero-terminated, max 21; 0x32 for AdLib, 0x52 for AGD), loop `u16 start,end,count` at 0x2C (in 96-tick measures), `u16 speed` at 0x32. Tick rate = 200.299 Hz x 256 / speed (about 38-56 ticks/s here).
  - Tracks: var-length delta + MIDI-like events (note on/off, program, aftertouch, pitch bend, 0xFF end); instruments are 40-byte OPL operator definitions (+ macros) after the tracks, exported as JSON.
  - Check: parsed independently, the AdLib, AdLib Gold and MT-32 versions of most tunes give the same length (e.g. ARRAKIS 190/190/189 s, SEKENCE 212/212/212 s). MORNING, WATER and WORMSUIT differ between the MT-32 and AdLib versions, probably different arrangements/loops.
  - Rendered: `tools/render_music.sh` plays the original `.HSQ`/`.AGD` files through AdPlug 2.4's `adplay` (Nuked OPL) to FLAC; adplay identifies them as "HERAD System SDB (version 1, HSQ packed)", matching my parse, and lengths agree with the MIDI timing (WARSONG 65.9 s vs 64 s, ARRAKIS 189.8 s vs 190 s). I have not listened to the audio.
  - Not done: the MIDI files can't be auditioned on this Mac (no General MIDI synth available to me) and the AdLib sound itself (FM synthesis from the instrument definitions) is not rendered. The 0x91.. macros (slide, transpose, velocity scaling) in the instruments are exported raw.
- Drivers in `DN*` are x86 code: `DNADL` AdLib, `DNADP`/`DNADG` AdLib variants, `DNMID` MIDI, `DNPCS` speaker, `DNSBP`/`DNSDB` Sound Blaster, `DNVGA`/`DN386` video.

## Video: `.HNM` (confirmed: all 37 files decode) — `tools/hnm.py`
Format learned from the open-source decoder at github.com/madmoose/dune and re-implemented; my earlier "constant 7 bytes" guess was wrong.
- File: `u16 header_size`, palette block (chunks `u8 first, u8 count, count×3`, ended by `FF FF`), `FF` filler, then `u32` frame offsets (`frames+1`, relative to `header_size`).
- Frame: `u16 frame_size`, then chunks: `pl` (0x6C70) palette update; `sd` (0x6473) audio, unsigned 8-bit mono PCM at 11111 Hz; `mm` (0x6D6D) skipped; anything else is the video chunk.
- Video chunk: 4-byte header `w = ((b1&1)<<8)|b0, flags = b1&0xFE, h = b2, mode = b3`. `flags&4`: whole image; else decoded data starts with `u16 x, u16 y`. `flags&2`: HSQ-compressed (the normal 6-byte HSQ header + stream, same codec as `.HSQ`), otherwise raw. `flags&0x20` flip x, `flags&0x80` RLE. `mode<254`: 4bpp (low nibble first, nibble 0 transparent, index = nibble+mode); `254`: 8bpp opaque; `255`: 8bpp, 0 transparent. Frames are drawn over the previous frame (delta updates).
- Fix found by testing: 8bpp RLE rows are exactly `w` bytes long, not padded to a multiple of 4 (padding them garbled delta frames in TITLE and CREDITS). 4bpp rows are padded. Clips whose header palette is all black (DFL2, FORT, MNT1-4, PALACE, SIET: the landscape fly-overs) take the game's SKYDN palette (phase 9 over INT05), so their sky colour is a stand-in. Checked the two odd-looking clips across 12 frames each: SEQA's striped frame is a shot with deliberate scan lines and a yellow grid overlay (the same grid appears on its neighbouring frames), and SEQL's blank beige frame is a white flash inside a sandstorm sequence. Both look intentional, not decoding faults.
- This confirms the sprite format too: 4bpp low-nibble-first, nibble 0 = transparent, palette offset added.
- Live-action clips (`SEQ*`, `IRULAN`, …) are stored at <=160x100 and doubled for display; the decoder writes 320x200.
- Results: CRYO logo, VER desert, SEQK and IRULAN portraits checked by eye. Audio is in `IRULAN` and `SEQA`–`SEQQ` (not yet listened to). Frame rate is not stored in the files I read; audio length / frame count gives 12.0-12.6 fps across all clips with sound, so ~12 fps is used (`tools/make_videos.py`). `AABBBBB.HNM` has the same frame count as `CREDITS.HNM` (3324), so it's likely a credits variant.

## Visual checks
The floppy release uses a different palette from the CD release, and web screenshots are mostly floppy. Only the CD version (the files in this project) is the reference: palettes must come from these files, and web screenshots must not be used to pick colours. For layout and composition only, they are fine. To judge colours, capture the CD version itself in DOSBox. The lavender `INT02` fallback is therefore not necessarily wrong for the CD.

## Viewer (`web/`, `tools/build_web.py`, `tools/serve_web.py`)
`python3 -I tools/build_web.py` fills `web/assets/` (gitignored) from `source_assets/`: sprite PNGs and text JSON are copied, MP4 and FLAC are symlinked, and `manifest.json` lists sheets (with a flag for palette-less ones), sprite sizes, clip durations and tunes. `python3 -I tools/serve_web.py [port]` serves `web/` on 127.0.0.1 (default 8801) with HTTP Range support, which the stock `http.server` lacks (needed for video seeking and Safari). The page has four tabs: Images (sheet list, zoom, click for full size), Video, Music (AdLib / AdLib Gold renders), Text (dialogue scripts, all phrases, commands; 6 languages). Text control codes appear raw, e.g. `{FE}`. Checked in the built-in browser: all tabs load, video seeks, audio loads, 0 broken images.

## Room scripts: `*.SAL` (partly confirmed) — `tools/sal.py`
Format from the open-source decoder at github.com/madmoose/dune (`room.cpp`), re-implemented. `PALACE.SAL` (15 rooms), `SIET.SAL` (14), `VILG.SAL` (11), `HARK.SAL` (8); not HSQ-compressed. `u16 offsets[n]`; each room = `u8 position_marker_count` then `u16` commands until `FFFF`:
- bit15=0: sprite, then `u8 x_lo, u8 y, u8 pal`. Sprite number = `cmd & 0x1FF`; 1 = position marker (not drawn), n>1 = sheet sprite n-2. `x += 256` if `cmd & 0x200`. Draw flags = `cmd >> 9`: `0x20` flip x, bits 2-4 scale level (divisor 0x100,0x120,0x140,0x160,0x180,0x1C0,0x200,0x280 as 8.8 fixed point, so far-away objects shrink). The per-item `pal` byte is ignored by the open-source decoder; so are we.
- bit15=1, bit14=0: shaded polygon (two vertex chains with bit14/bit15 end markers, `cmd & 0xFF` = colour; gradient/noise not implemented here: flat fill).
- bits 15+14: line (4 words), not drawn.
- Result: PALACE with the `POR` sheet gives recognisable rooms (pillars, doors, banners, guards, throne hall). Mirrored pairs (flip bit) place left/right copies. SIET rooms show rock pieces but look scattered (sheet pairing `SIET1` is my guess; may need polygons/other flags). HARK rooms contain only position markers, so the backdrop comes from elsewhere. VILG sheet not found.
- Not yet known: how the game picks the sheet per room and where characters/backdrops (e.g. `BACK`, `BALCON`) are drawn; the `position markers` probably say where characters stand.
