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

## Status in the web game (keep this list current)
Ported from the code: the results figures (`c02e`, `bf26`), the figure loops (`6770`-`68ae`), the density window (`5406`-`5575`, `57e5`, `b714`, `b7d2`), troop movement (`8308`, `8604`, `84a6`, the step table `00e7`).
Stand-ins that are NOT the game's code yet (web/game/core.js, marked MODEL): mining output and density depletion, prospecting, ecology / vegetation, the start day set on arrival.
Not done at all: `6fe5` mining, `70cc` prospecting, `71ef` training, `72b0` espionage, `739e` attacks, `7693` / `7711` / `767d` ecology, `6d19` troop break-up, `6d7b` after-job step, `1c46` daily update (its `1cda`, `1d66`, `1e43`), `1d9f` world events, the hour handlers `1dd4` / `1dd7` / `1dda` / `1dfe`, `633b` vegetation drawing, `6314` player marker, `62f2` followed-troop marker.
