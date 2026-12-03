# Music: how the game picks and plays its tunes (decoded from DNCDPRG.lst)

**Tunes** = resource order SEKENCE 1, WATER 2, WORMSUIT 3, WORMINTR 4, WARSONG 5, MORNING 6, SIETCHM 7, BAGDAD 8, ARRAKIS 9, CRYOMUS 10 (`load_music` seg000:ae62 opens resource number + 0xA4; the code calls WORMSUIT = 3 and MORNING = 6 by name at ad50/ad57).

**Modes** (flags `[3810]`: bit 0 = CD-style play list, bit 1 = shuffle; `[2943]` bit 0x10 = music off). The Mixer's menu handlers all return to the game at once (`loc_0d2e2`):
- MUSIC OFF `loc_0aeaf`: set the off bit, stop (midi_func_2_0), return.
- MUSIC ON (GAME RELATIVE) `loc_0ac6e`: clear the off bit, `[3810] = 0`, return, start the screen's tune (`loc_0ad5e`).
- MUSIC ON (CD-STYLE) `loc_0ac7e`: opens a second menu SHUFFLE / STANDARD ORDER (the current one marked from bit 1). SHUFFLE `loc_0ac90`: `[3810] |= 3`. STANDARD ORDER `loc_0ac97`: bit 0 on, bit 1 off, copy the default list `DS:3804` (9 entries: 9 6 8 1 4 3 7 5 2 = ARRAKIS MORNING BAGDAD SEKENCE WORMINTR WORMSUIT SIETCHM WARSONG WATER; CRYOMUS is not in it) to `DS:37FA`. SHUFFLE mixes that list with 18 random swaps (`loc_0acbf`). The list ends with 0xFF and starts again.

**Game-relative tune** (`loc_0aa96` = screen number 0-13, then the table at `DS:375C` = 130 130 1 130 132 4 133 133 135 136 134 137 131 131; low 6 bits = tune, bit 7 = keep playing if it is the same):
| number | condition | tune |
|---|---|---|
| 0 | special screen (`[4774]` set), except phase 0x48 -> 10 | WATER |
| 13 | `[46D9]` set | WORMSUIT |
| 1 | `[DD03]` set | WATER |
| 2 | `[FB]` negative | SEKENCE |
| 3 | `[C6]` set (the book) | WATER |
| 4 | `[EA]` > 0 (a flight) | WORMINTR |
| 5, 6, 7 | outdoors (room 1) or not "inside": `[11C9] & 3` = 0 / 1 / 2-3 (battle state) | WORMINTR / WARSONG / WARSONG |
| 8 | inside, area < 7 | SIETCHM |
| 9 | inside, area 7-0x1F | BAGDAD |
| 10 | inside, phase >= 0x48 and `[6]` bit 0 clear; or area 0x20 room 3 | MORNING |
| 11 | area 0x20 (the palace) | ARRAKIS |
| 12 | area > 0x20 (villages, fortresses) | WORMSUIT |

The credits play CREDITS.HNM with WORMSUIT (`seg000:09f5`).
Open: what `[4774]`, `[46D9]`, `[DD03]`, `[FB]` and `[EA]` are in play (taken as cutscene/special screens), and exactly when `[6]` bit 0 is set.
