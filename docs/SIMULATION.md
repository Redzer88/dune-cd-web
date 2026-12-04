# The game's live simulation: where it runs (DNCDPRG.lst)

The map can only show what troops are really doing if the web game runs the same updates the original does. These are the entry points, found Dec 2026. Addresses are seg000.

## The clock
- `0fd9` advances time: `inc word [2]` (one game hour; 16 hours a day), then calls the hourly update `1b23`.

## The hourly update `1b23`
In order:
1. `1a0f`, `38e1`: time-of-day bookkeeping (sky, palette).
2. If the day changed (high bits of `[2]`): the daily update `1c46`.
3. Story-phase gate (`[0c2] < 7`), then `1d9f` (hourly world events; jumps to `20a4`, `1f64`, `1d10`, calls `29ee`, `1eda`, `1e01`).
4. **`6c6f` the troop update** (below).
5. `map_func_qq`, then the hour-of-day handler from the table at `1db3`: hour 3 -> `1dd4`, hour 4 -> `1dd7`, hour 8 -> `1dda`, hour 15 -> `1dfe`, the others do nothing.
6. `1c18`: if the Dune Map is on screen (`[46eb]` < 0) it is redrawn, so the map shows the new state every game hour.
7. `331e`, `1bec`, `5d6d` (the density/occupation window refresh when it is open).

## The daily update `1c46`
Calls `1cda`, `1d66`, `1e43`, `rand`, then `c02e` + `bf26` (the results figures: controlled areas, spice, men and their trend marks; already ported for See Results).

## The troop update `6c6f` (every hour, all 68 troops at DS:08AA, 27 bytes each)
- Skip a troop when `+12` has bits `0x430`.
- Men below 20 (`+1a < 0x14`): `6d19` (the troop falls apart / leaves).
- Skip when the job byte `+3` has `0x80` (not rallied) or `0x20`.
- Moving (`+3` bit `0x40`): `8308` - travel along the route.
- Otherwise the job handler from the table at `6c26` (by the job nibble), with `di` = the troop's sietch (`+4`), then `6d7b`:

| nibble | job | handler |
|---|---|---|
| 0 | spice mining | `6fe5` |
| 1 | spice prospecting | `70cc` |
| 2, 3 | (search for equipment / -) | none |
| 4 | military training | `71ef` |
| 5 | espionage | `72b0` |
| 6 | attacks | `739e` |
| 8 | irrigation and tree care (ecology) | `7693` |
| 9 | bulb growing | `7711` |
| 10 | (ecology variant) | `767d` |

## What the map draws from this
- Figures: `6770`-`68ae` pick each troop's frame loop from its job byte, equipment (`+19`) and sietch state (ported, web/game/ui.js `troopFrames`).
- Walking figures follow the troop's own position (`+6`/`+8`), which `8308` moves each hour.
- Vegetation: `633b` draws green sprites where the map's 0x10 flag is set (set by the ecology handlers).

## Order to decode next
1. `8308` movement (where a walking troop is, hour by hour).
2. `6fe5` mining and `70cc` prospecting (spice, density depletion, prospected flag).
3. `739e` attacks and `71ef` training (army strength, battles: sietch `+0a` bit 2, the back-and-forth figure).
4. `7693` / `7711` / `767d` ecology (map flags 0x10, vegetation).
5. `1c46` daily update and `1d9f` world events (Harkonnen moves, the Emperor).

## Movement `8308` / `8604` (ported: core.js `walk`, `stepOf`, `depart`, `arrive`)
- While a troop walks, `+4` is the sietch it is going to and `+6`/`+8` its own position (x word, signed row); your saves confirm it (S1 troop 3: at x 55623 going to Sihaya-Clam at 52958). `+0C` is not the destination.
- Every hour: 4 steps, 8 with ornithopters (`+19` bit 0x40). Setting off (`84ca`): `+2` = 0, bit 0x40 set, then 7 steps at once unless `+10` bit 0x10.
- A step (`8604`): x moves by `XSTEP[|row|]` = 65536 / (2 x the row's TABLAT width), rounded (table DS:4880 built at `00e7`); y moves one row. The axis with more steps to go always moves, the other only on a coin flip: the word at DS:0 rotated left one bit (`rol word [0],1`, carry = the flip). Arrived when both are under 7 steps: the troop stands on the sietch (`8357`).
- Sending attackers (job 6) to a place that is not a fort (`+8` < 0x28) and not under attack costs 3 motivation (`6f93`).
- Called but NOT ported: `851f` / `858c` / `85cc` (the sietch's troop list: `+9` first troop, troop `+1` next, `+2` slot), `5d36` (arriving at a Harkonnen-held place: `6ac5`, `841f`), `5d44` (spies reveal a hidden sietch), `661d` + `8403` and `7429` (meeting troops already there), `6ad4` (job figure), `7f5f`, `7f75`, `6ebf`, `74b6` (an attacker leaving a battle), `7085` (prospectors start, also when motivation drops below 5), the special case for troop 3 (`si` = 0x8E0, `11d3`).

## Mining `6fe5` and prospecting `70cc` (ported: core.js `mineHour`, `mineOutput`, `harvesterEvents`, `prospectHour`)
Checked against your saves: day 17 -> day 19 gives troops 5 and 6 bit for bit (density, remainder, output, skill), and troop 3's prospecting hours (11 at Oxtyn-Tabr, 36% after 4 hours) match the day-29 save.
- Troop words: `+0A` the hour the job (re)started, `+0C` this hour's output (miners) or hours needed (prospectors), `+0E` total output (miners) or percent done (prospectors), `+10` flags (0x100 mined, 0x200 halted by a worm, 0x1000 harvester lost, 0x2000 men lost, 0x4000 worm seen, 0x8000 raided; bits 2-3 output trend; bits 0-1 a new skill level), `+12` flags (0x400 held, 0x800 released, 0x30 / 0x40 below).
- Each hour a miner can work if not halted, `+12` has no 0x30, the field has density >= 1 and is prospected and not vegetated (`6b96`); otherwise `+3` gets 0x10 (idle) and its output resets. A troop going from idle back to work restarts its job clock (`6b25`: `+0A` = now, `+0C` = `+0E` = 0).
- Output (`708a`): (motivation from `6efd` + spice skill & 0xF0) x men/10, a quarter without a harvester; then (high byte) x (density & 0xF0 + 1), >> 7, 9 bits. The stock `[0A0]` gets output / 10 (remainder kept in `[46E1]`). The field loses (output + `+13`) / `+11` density (`+11` the field's size, `+13` the remainder). Every 128 of total output: spice skill +1 (`6edd`, at most 0x5F).
- Once a day, at the troop's hour (`[2]` & 15 = id & 15), a miner with a harvester (`+19` 0x80), when `[000A]` bit 1 is set: from phase 0x35, troops flagged `+12` 0x40 are raided 1 time in 8 (`71bc`: halted, sietch `+0A` |= 4); then `rand` against the place's worm risk (DS:1141 by the sietch's first name): worm seen; without ornithopters 1 in 4 each: 20 men lost, halted until its next hour, or the harvester lost (sietch `+14` - 1).
- Prospecting: hours needed = (`+11` x 16) / (motivation + spice skill); done -> sietch `+0A` |= 0x40, spice skill +2, then the next place on the list (`[11D3]`, troop 3 only in the game; a per-troop queue in the web game).
- `rand` (`e3cc`): seed x 0xCBD1 + 1, the seed `[D826]` is not in the save.
- Story events that stop and restart work (ported: `holdEvent`, `releaseEvent`): phase 0x5C, every day from day `[1156]`: the free sietch with the most troops at work has them held (`1e43`, `+12` 0x400; the troop loop skips them, `6cd3`). Phase 0x5D: while Chani (record DS:1048, byte 3 = sietch number) is at a held sietch, `[00F9]` += 8 an hour; after 32 hours they go back to work (`1eda`, `1eb1`). Your saves show both: three sietches held on days 18-20, Carthag-Tuek freed on day 27 at hour 11.
- Called but NOT ported: `6e20` (new-day checks: motivation -1 after 8 days on a job, a field's `+0A` 8 timer, `6cfc` / `644e`, `661d` + `6e82` / `6ea8`, message 0x302), the messages (`029f0`: 3 raid, 6 harvester lost, 8 troops held, 0x0E prospecting done, 0x709 troops freed), `011cb` (no held sietch left), `9551` (+16 to `[00F9]`), `7b6a` (talking to a troop: clears `+10` / `+12` flags, start day; `1ebe` -> phase 0x64), `[46EF]` (the troop on screen), `[46EC]` map refresh.

## Status in the web game (keep this list current)
Ported from the code: the results figures (`c02e`, `bf26`), the figure loops (`6770`-`68ae`), the density window (`5406`-`5575`, `57e5`, `b714`, `b7d2`), troop movement (`8308`, `8604`, `84a6`, the step table `00e7`), spice mining (`6fe5`, `708a`, `714c`, `71bc`, `6b96`, `6b25`, `6edd`, `6efd`), prospecting (`70cc`), `rand` (`e3cc`), the troop loop's skips (`6c6f`, `6cd3`, the `[0C2]` gate), the hold and release events (`1e43`, `1d9f` -> `1e01` / `1eda` / `1eb1`).
Stand-ins that are NOT the game's code yet (web/game/core.js, marked MODEL): ecology / vegetation and training (still daily), the job clock and start day set on arrival or a new job (`7f5f`), the troops at a sietch taken from `+4` instead of the sietch's own list.
Not done at all: `71ef` training, `72b0` espionage, `739e` attacks, `7693` / `7711` / `767d` ecology, `6d19` troop break-up, `6d7b` after-job step, `1c46` daily update (its `1cda`, `1d66`), the rest of `1d9f` world events, `6e20` new-day checks, the event messages `029f0`, the hour handlers `1dd4` / `1dd7` / `1dda` / `1dfe`, `633b` vegetation drawing, `6314` player marker, `62f2` followed-troop marker.
