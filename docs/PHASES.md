# Story phases (`b[0x2A]`) and their handlers — decoded from `DNCDPRG.EXE`

Source: the OpenRakis listing (`set_game_phase` seg000:121f, the advance routines at seg000:a219 and a235, the handler table at cs:11E9). Output files: `source_assets/text/phase_handlers.json` (code of each handler) and `source_assets/text/phase_effects.json` (writes and charisma gains).

## How the phase moves
- **phase = 4 × chapter + sub-step (0-3).** Two routines advance it:
  - *sub-step*: `inc [2A]` (zero `[FF]`, no handler), so phases 4k+1, 4k+2, 4k+3 are small beats inside a chapter;
  - *next chapter*: `[2A] = ([2A] & 0xFC) + 4` then `set_game_phase`, which zeroes `[FF]` and calls the chapter handler. The handler table is indexed by `phase >> 1` bytes from `11E7h`, so it only lines up for phases that are multiples of 4 (the code relies on that).
- `set_game_phase` never lowers the phase. Chapters run 1-27 (phases 4-108 = 0x6C); phase 0xC8 (200) is written directly at seg000:16fc, past the table (probably the ending).
- Some events jump straight to a chapter by calling `set_game_phase` with a constant: 0x10 (16), 0x30 (48), 0x3C (60), 0x4C (76), 0x50 (80), 0x64 (100); two places write `[2A]` directly: 0x15 (21, seg000:1076: also sets `[0A]` bit 0 and the first spice-shipment state) and 0x60 (96, seg000:11d0).

## What the 22 non-empty handlers do (27 entries; 5 are just `ret`)
| phase | chapter | visible effect |
|---|---|---|
| 4 | 1 | `[122A]` -= 1, sets `[0FE8]` = 9 (a place/character record update) |
| 8 | 2 | clears bit 0x80 ("hidden") of a record at `DS:122E` and jumps to a map refresh |
| 12 | 3 | clears bit 0x80 of `DS:124A` and `DS:1247`, sets `DS:121D` = FFFF |
| 16 | 4 | sets `[0FD8]` = 5 (first record of the 16-byte character/place table) |
| 20 | 5 | sets `[0FD8]` = 10 |
| 28 | 7 | clears bit 0x80 of `DS:1245`, sets `DS:1217` = FFFF |
| 32 | 8 | sets `[0FFB]` = 1 |
| 40 | 10 | (calls a record updater only) |
| 44 | 11 | **charisma +20**, rewrites place record `DS:1018` (=0x2006) and `DS:0FF8`, `0FFA`, sets `[0A]` bit 0x10 |
| 52 | 13 | sets `[0FE8]` = 10 and `[0FEA]` = 0x180 |
| 56 | 14 | sets `[0FDB]` = FF |
| 64 | 16 | sets bit 2 of `DS:1067` |
| 72 | 18 | **charisma +10** |
| 76 | 19 | increments `DS:1141`, `[0FE8]` = 2, `[0FEA]` = 0x180 |
| 80 | 20 | **charisma +40**, sets `[0A]` bit 0x40 |
| 84 | 21 | clears bit 0x80 of `DS:1259`, sets `DS:1211` = FFFF |
| 88 | 22 | sets `[0A]` bit 0x20 |
| 92 | 23 | increments `DS:1141` |
| 96 | 24 | `[FF]` = 0 and `[2A]` = 0x60 (re-enters its own phase) |
| 100 | 25 | jumps to a larger routine at `loc_01f13` (likely the finale) |
(Phases 24, 36, 60, 104, 108 and the three other multiples of 4 not listed have an empty handler.)

## Reading
- Total charisma handed out by chapter events is only 70 (20 + 10 + 40): the rest of the 200 cap comes from other places (conversations, visits: charisma rose by 1 when a new sietch was found in the saves).
- The "clear bit 0x80" writes are the story **revealing places on the map**: `0x80` is the "not yet discovered" flag in the community notes' status bytes, and each of these chapters reveals one. The addresses are in the 0x1200s; the exact record layout there (it is not the sietch table at `DS:0100`) is not decoded.
- `[0A]` bits are milestone flags: 0x01 (phase 21), 0x10 (phase 44), 0x40 (phase 80), 0x20 (phase 88).
- Not decoded: the helper routines (`loc_0105b`, `loc_0425b`, `loc_026da`, `loc_029ee`, `loc_01771`, `loc_02ffb`) which actually move characters, start scenes and refresh the map; the scene each chapter triggers; which player action calls the "next chapter" routine.
