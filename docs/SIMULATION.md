# The game's live simulation: where it runs (DNCDPRG.lst)

The map can only show what troops are really doing if the web game runs the same updates the original does. These are the entry points, found Dec 2026. Addresses are seg000.

## The clock
- `0fd9` advances time: `inc word [2]` (one game hour; 16 hours a day), then calls the hourly update `1b23`.

## The hourly update `1b23`
In order:
1. `1a0f`, `38e1`: time-of-day bookkeeping (sky, palette).
2. If the day changed (high bits of `[2]`): the daily update `1c46`.
3. Story-phase gate (`[0c2] < 7`), then `1d9f` (Chani's release of held troops: `1e01`, `1eda`).
4. **`6c6f` the troop update** (below); it first runs `6c46` (phases 0x2D-0x2F: Gurney at a sietch with trainers moves the story to phase 0x30).
5. `map_func_qq` (on a new day: water for wind-trap places, plants fading, `65b6`), then the hour-of-day handler from the table at `1db3`: hour 3 -> `20a4` (the Emperor), hour 4 -> `1f64` (Harkonnen raids), hour 8 -> `1dda` (the demand reminder), hour 15 -> `1d10` (Harkonnen growth), the others do nothing.
6. `1c18`: if the Dune Map is on screen (`[46eb]` < 0) it is redrawn, so the map shows the new state every game hour.
7. `331e`, `1bec`, `5d6d` (the density/occupation window refresh when it is open).

## The daily update `1c46` (ported: core.js `dailyUpdate`, `peopleRooms`, `menCount`, `landShares`, `trends`)
- `[FF]` days in the current phase (`[FE]` the phase last seen); `1d66` sends a person whose room is past the rooms of its kind of place (table `1d35` by `+8`) back to room 1; `1e43` the troops held; `[D5]` counts days once it is 1 or more.
- `[A6]` the spice made today = `[1172]` (shipped today, added by `2524`) + `[A0]` - `[1170]` (yesterday's stock); against yesterday's (`[AE]`) the rise goes to `[B0]`, the fall to `[B2]`.
- `1cda` (forts still held, `[A8]`), `c02e` (`bfe3`: `[A2]` the Atreides share of the land + 1 and `[A4]` the Harkonnen share, in percent of 50290 map bytes; `[AA]` / `[AC]` Fremen / Harkonnen men), `bf26` (trend bytes DS:116A: 1 up, 2 down, 3 the same).
- Smugglers (DS:10D8, 17 bytes, while the first byte < 0x14) with flag 8: each item at 0 whose `+9..+0D` byte has bit 7 gets 0-3, two bits of one `rand` word at a time.
- Checked day 15 -> 16: every byte matches except your own actions (Paul and Chani moved, the figures screen viewed) and the random parts (`[A8]`, the coin flips).

## The troop update `6c6f` (every hour, the 67 troops at DS:08AA, 27 bytes each; the loop ends at 0FBB, the 68th record has id 0 and ends the table)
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
| 5 | espionage | `72b0` (ported) |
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
3. `739e` attacks and `71ef` training (done).
4. `7693` / `7711` / `767d` ecology (done).
5. `1c46` daily update and the hour handlers (done).
6. `6e20` new-day checks (done).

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

## Training `71ef` and attacks `739e` (ported: core.js `trainHour`, `attackHour`, `attackWon`, `attackLost`, `strength`, `forces`, `counts`)
Checked against your saves: day 15 -> 16 and day 17 -> 20 give every trainer's army skill and hour counter bit for bit, Gurney's pupil (troop 17) included. No save has a battle running, so attacks were checked only by test runs.
- Training: `+0C` counts down the hours to the next army skill point: 200 (atomics or weirding modules), 250 (laser guns), 300 (krys knives) or 400, divided by 2 x (teacher - the troop's army skill, at least 0) + motivation (at least 30). The teacher is the average army skill of the troops training there, or 160 where Gurney is (`[473C]`, from person record DS:1018; `+10` gets 0x800).
- At a raided place (sietch `+0A` bit 4) the trainers stand guard instead: `+0E` counts down 64 - army skill hours, then the raid mark and the troops' `+12` 0x40 are cleared (`727d`).
- Strength (`342d`): (2 x motivation + army skill, at most 255) x men/10 / 16, times 1 + 2 (krys knives) + 4 (laser guns) + 8 (weirding modules) + 16 (atomics), / 256; at least 1. `33be` adds it up at a place: `[94]` Harkonnen, `[96]` Fremen, `[9C]` the balance (128 x stronger / weaker, at most 252, negative when the Harkonnens are stronger).
- Each hour each attacking troop: a random byte below `[9C]` means it strikes, its strength shared over the Harkonnen troops there; otherwise the Harkonnens strike it with `[94]` / `[60]`. `[60]` is the count of Fremen troops at the place the game last looked at (`331e` at the end of each hour for `[11CE]`), not necessarily the battle's. A blow kills strength x (255 - 2 x army skill) / 256 tens of men.
- A beaten-back troop keeps 30-157 men, loses its equipment, is out of the fight (`+3` 0x20) and Paul's charisma drops by 4 (`6fb0`, each 4 points crossed lowers every troop's motivation). When no attacker is left (`74b6`) a sietch falls and becomes a fort.
- Won (`7429`): a sietch is freed; a fort is taken (`+0A` bit 8, charisma +4, motivation +1 for all, `[115A]`), and its first Harkonnen troop changes sides. The victors go to military training with army +3, motivation +4. The beaten Harkonnens leave, one stays 1 time in 4 (`762a`). When at most one fort is left, `[00C2]` = 1 (`1cda`, `765e`). Taking the Harkonnen palace (record 011C) adds 1 to `[00C2]`.
- Arriving (`8357`) at a Harkonnen fort or a place under attack: alone there it has won; otherwise every free troop there turns to attacking. Elsewhere attackers and spies arrive as trainers (`6ac5`).
- Also ported here: the sietch troop lists (`851f` / `858c`: sietch `+9` the first troop, troop `+1` the next, `+2` the slot), the job change `6acb` / `6ad4`, `6d19` (a troop under 20 men joins another), `6d7b` (every 64 hours unused skills drop), the hour-15 Harkonnen growth (`1d10`: on a coin flip each Harkonnen troop gains 10 men), `rand_masked` (`e3b7`) and `e3df`, whose seeds are not in the save either.
- Called but NOT ported: `7317` (MASSIVE ATTACK: logic ported as massiveAttack, picture and menu not; see DECODE_NEXT.md), the messages (`071b2`: 7 victory, 0x0A, 8; `029f0`), `644e` / `6447` (the ring of land round a taken or lost place on the map), `7f75` (equipment left on the field), `040ae` (the person records at a lost sietch), `85cc` (a full list), `5d44` / `5d50` (map refresh), the battle screen when a raid hits the place Paul is at (`6144`).

## Ecology `7693` / `7711` / `767d` and the land on the map (ported: core.js `ecoHour`, `windtrapHour`, `bulbWait`, `plantRing`, `holdRing`, `mapDisc`)
- The map's land flags (bits 4-5 of every MAP byte, saved as the plane): 0x10 plants, 0x20 Atreides land, 0x30 Harkonnen land. The byte for map x (a word) on row y is `b58b`: 25340 + the row's TABLAT offset (negative for northern rows) + round(2 x the row's TABLAT width x x / 65536); sietch `+6` holds its own (matches every save).
- `64b2` fills a circle row by row (an integer midpoint walk, ported literally). Checked against your saves: redrawing each sietch's land ring at its new radius `+0B` reproduces every map byte that changed from day 17 to 19 (885), 19 to 27 (1228) and 27 to 29 (320), none missed, none extra.
- `644e`: a sietch's land (radius `+0B`) becomes Atreides (0x20) except where plants grow; also when a fort is taken (radius 5). `6447`: radius 5 turns Harkonnen (0x30) when an attack fails.
- Irrigation and tree care (job 8, `7693`): needs no `+12` 0x30, water (`+1B`), a wind-trap (`+0A` 0x20) and bulbs on the troop (`+19` bit 2). The first hour plants the place (`+0A` 1, spice density 0, centre `+0C`/`+0E`, radius 4). Then `+0F` grows by ecology skill / 4 (at least 1) an hour; each overflow: ecology +1, 12 water (none left: the troop stops), radius +1 (at most 12), the centre 2 rows north (not past -82), and `6515` redraws it.
- `6515`: inside the planted circle (rows to +-86) the land becomes Atreides, and on low ground (height & 0x0E < 8) two bytes in eight (the pattern 0x44 rotated) grow plants. A place inside loses its spice; a Harkonnen fort inside is taken (`7443`).
- Job 9 (`7711`, listed as bulb growing): without a wind-trap the troop's work (`348a`: (2 x motivation + spice skill) x men/10 / 4096, at least 1) fills `+1B`, motivation +1 an hour; when it overflows the place gets a wind-trap (`+0A` 0x20, `+8` bit 8) with 5 water. With a wind-trap it turns to job 8.
- Job 10 (`767d`, record 07C8 with no bulbs): `[00EC]` counts 256 hours, then the place gets 16 bulbs and the troop turns to job 8.
- `[00FA]` = 0xFF for the hour after any troop tended plants (`[4737]`): every troop's motivation counts 20 more (`6efd`) and held troops' 0x30 is cleared (`6cd3`).
- No save has a troop doing ecology, so this was checked only by test runs.
- Called but NOT ported: `633b` (the plant sprites on the Dune Map), `6e20` (whose `6cfc` grows each sietch's land ring by 1 a day up to 12: the changes your saves show), `5d50` / `8461` (refresh).

## New-day checks `6e20` (ported: core.js `newDay`, `people`; with `rally` 66ce, `endTalk` 7b6a, `equipment` 7f5f / 7f75)
Checked against your saves: day 15 -> 16 gives every troop's motivation, charisma and every map byte exactly; day 17 -> 20 too once your rally of troop 23 (hour 294) is replayed, except troops 7 and 9 and Habbanya-Tabr's ring, which follow the random worm halt of troop 9 (the hold order).
- Run on the first hour of each day ([46DE]) by each troop mining (`6fe5`), training (`71ef`) or tending plants (`76cb`), for its place d.
- A taken fort (`+0A` bit 8) turns back into a sietch on the second day after (`+0B` holds the day + 2): `+8` &= 7, `[27]` + 1, the person records there and Paul's (`6dbb`, DS:0FD8, `[4]`/`[6]`) get the new area, `+0B` = 5, and troops there with `+10` 0x20 swap it for `+12` 0x1000 (`6e0f`). Until then the check stops there.
- `6cfc`: the place's land grows by one ring a day (`+0B` + 1 up to 12, ring `644e`), not for forts and villages (`+8` >= 0x20) or planted places. Several troops there make it grow several rings a day.
- More than 8 days since the start day (`+14`): motivation - 1 (`6f93`; below 5 the troop stops and `+12` gets 0x20).
- The first troop in the list: when the miners there with motivation < 40 (not where Paul is, not at a fort) include both troops with `+12` 0x80 and without, all troops there with motivation < 40 mining or training stop (`+12` 0x10, idle). NOT PORTED: message 0x302.
- The start day is set only by rallying (`66ce`) and by Paul leaving a talk with the troop's leader (`7b6a`, which also clears `+10` to 0x3F0 and `+12` 0x1A00), not by arriving or a new job (the earlier MODEL was wrong).
- `66ce` rally: `[28]` + 1, charisma + 1, job 2, start day today, a place with no land gets a ring of radius 2. When `[28]` reaches `[1178]` the story moves to phase 0x4C (core.js `setPhase`, hooked to story.js by the page).
- `7f5f` / `7f75`: a troop's equipment (`+19` bits 0x80..0x02) is counted at its place (`+14`..`+1A`) on arrival and taken off when it leaves.
- `74c7`: a sietch that falls gives its person records code 3 and the fort's area.

## Espionage `72b0` (ported: core.js `spyHour`)
- Hours on the job = `[2]` - `+0A` (the clock restarts on arrival). Spies sent to a Harkonnen fort uncover it on arrival (`8357`: `+0A` bit 0x80 cleared); elsewhere they become trainers.
- After more than (80 - army skill) / 4 hours: `68d2` counts the Harkonnen troops there still unseen (`+10` bit 0x10, which the map's figure code `6743`/`6770` skips) into `+0C`, and clears the bit, so they show on the map. None unseen: the report is done at once.
- After more than (80 - army skill) / 2 hours: `+0E` = the Harkonnen strength there (`33be` `[94]`) / `+0C`; `+10` bit 0x40 marks the report done.
- Caught: unless first in the place's list, once the hours pass half its army skill, each hour a random 0-63 not below its army skill puts it out of the fight (`668f`). Test runs on the day-29 save: army 10 is caught after 5 hours with nothing found; army 60 reports after 11 hours (3 troops, strength 132 each).
- Not ported: `846c` (redraw), showing the report on the troop's screen.

## Notices `29ee` / `29f0` (ported: core.js `notice`, `noticeDrop`, `noticeRemove`; ui.js `noticeText`)
- The queue at DS:1190 (in the save): a count, then up to 10 entries of the code word and the place. Queued only while `[000A]` bit 1 is set, never twice; a full queue loses its oldest (`2a34`, which also clears `[118F]` when it empties). `2a7f` (the comms room) drops code 1; `2a51` drops a speaker's notices when Paul talks to them.
- The code's low byte is the line of dialogue script 0x84 picked by `[EA]` (`2bf4`, `96d8`); the high byte is the speaker: a person (`[12]` bit = that person is with Paul: said at once, `2ad8`) or 0x0F, the leader of the first troop at the place (troop 3 for 0x0E, `2c16`).
- The codes: 1 a message in the palace (`26da`, from phase 0x38, Paul not in room 8), 2 the troops refuse to work (0x302, `6e77`), 3 saboteurs (`71ea`), 6 a worm swallowed a harvester (`71b0`), 7 a battle won where Paul is not (`742f`), 8 the disease (the troops held, `1e9c`), 9 Chani's cure (0x709, `1ee9`), 0x0A the Harkonnen palace taken (`73d1`), 0x0B the Emperor's spice (0x30B, `1dda`), 0x0C / 0x0D a Harkonnen raid (0x0D when troop 3 is there, `1fe7`), 0x0E prospecting done (`7144`).
- Checked: the day-20 save has one notice waiting (0x0F08 at Tuono-Tuek); the run from day 17 queues the same one last (the two before it you had already seen).
- MODEL: the page shows the first notice at once on the next screen; the game waits for the main view and plays it as a call with a transition (`2b2a`, `2bd2`, `2c92`).

## World events: the hour handlers (ported: core.js `shipmentDay`, `raidHour`, `demandReminder`, `harkonnensGrow`, `mapDay`, `place`, `nearest`)
- Hour 3, `20a4`: the Emperor's day. `[CF]` the days to the next demand (`[118D]` its day). With a demand open, each late day brings a harsher message (table `2165`, by days late and mood `24d2`); none left, or 4 days late, is game over (`[46D9]` = 7). A new demand (`20d2`) = (`[C3]` x 150 + 100) x (224 + `rand_masked` 0-63) / 256, larger after a short load. The next due day after a load (`25c8`) adds `rand_masked` of (`[C3]` / 2 & 3).
- Hour 4, `1f64`: a Harkonnen raid. Before phase 0x3C only from 7 days after `[1154]`; only on even days; not right after an hour of battle (`[11BC]`, set by `739e`); on a coin flip. Target (`2017`): the known Fremen sietch furthest north (`+4` < 100), not under attack, no held troops, with Fremen troops other than prospectors (`[60]` != `[63]`), and a Harkonnen fort within 30 (`5274`: a hidden one first) other than record 011C, with Harkonnen troops and no Fremen attackers. Up to two Harkonnen troops from it arrive at once (`84a6` + `8357`, `+3` = 0x8D), the place is under attack (`+0A` 2), its troops turn to attacking (`83fd`), the people there get code 1. The battle then runs as an attack (`739e`).
- Hour 8, `1dda`: with a demand open and Paul not in room 8, message 0x30B reminds him.
- Hour 15, `1d10`: Harkonnen growth (coin flip).
- `map_func_qq` (`63f0`, the first hour of a day): wind-trap places under 250 water gain 1 + half the planted bytes among the 6 map bytes from `+6` - 1; then `65b6` turns the plants back to Atreides land along 70 columns picked by a shift register (taps 0x402, kept in the code segment, so not in the save: it starts at 1 here). Checked: the water of every place matches day 15 -> 16 and 17 -> 20.
- `331e` (core.js `place`): the summary of the place last looked at (`[11CE]`): `[4D]`-`[5B]`, strengths, counts, `[53]` the equipment not carried (`7f27`), `[F7]` who is there (`3385`), and `5274` the nearest places (`[CA]` any, `[D0]` known sietch, `[D6]` hidden sietch the story has reached, `[DC]` known fort, `[E2]` hidden fort: distance, place, direction from `5133` / `5323`); `[11FD]` = 0xDA + the direction of `[D6]`. The table ends at the word 0xFFFF (`cmp word [si], -1`; the listing prints it as `0ffh`). Checked: every save's stored summary matches, apart from directions to a stale place pointer.
- Not ported: `6144` (the battle screen when a raid hits the place Paul is at), `5d50` (map marker), the phase code `set_game_phase` runs (for example [C6] bit 0x80 at phase 0x64), which story.js covers only in part.

## Checking against the game itself: the emulator harness (tools/emu_check.py, emu_js.mjs, emu_sweep.sh, emu_cases.sh)
- The player's own DNCDPRG.EXE (SHA1 c55e9e35..., never shipped) is loaded into an x86 emulator (unicorn, `pip install unicorn`) with its relocations; DS = SS = seg001 (the game runs with SS = DS: `[bp+...]` reads through SS).
- `emu_js.mjs` loads a save into core.js, runs it some hours (optionally after a staged SETUP), dumps the start (state block, the map as the game holds it: MAP bytes, 0x40 on each place's byte, land flags in bits 4-5; the random seeds D824-D828; the runtime values JS keeps in extra), runs one of our routines and dumps the result.
- `emu_check.py` puts the same start into the emulator (TABLAT at DS:4948 byte-swapped, the step table at DS:4880, the map at its own segment with [DCFE] = 62FC, [46DE] the new-day mark, cs:65B4 the fading register), runs the game's routine and compares every state byte, every map byte and the seeds. Screen and sound routines return at once; the text lookup `cf70` points at a scratch buffer of digits so `bf26` can edit its strings; any interrupt or jump outside the code stops the run.
- `emu_sweep.sh` runs, for each save and hour, the routines the game runs at that hour (`1c46`, `1d9f`, `6c6f`, `63f0`, `20a4`, `1f64`, `1dda`, `1d10`); `emu_cases.sh` stages what the saves do not hold (a raid, spies at a fort, an attack with weapons, planting, a wind-trap, merging) and sweeps it.
- Found and fixed with it: troop 3's prospecting route is kept in the save at [11D3] (848f, 8347, 7139); spies at a known fort join the attack (839a); the comms-room list at DS:1179 ([C8]/[C9], 26da, 292f); [BF] bit 0x20 is cleared only by a sent load; 1ebe (phase 0x64 on leaving a talk).

## Status in the web game (keep this list current)
Ported from the code: the results figures (`c02e`, `bf26`), the figure loops (`6770`-`68ae`), the density window (`5406`-`5575`, `57e5`, `b714`, `b7d2`), troop movement (`8308`, `8604`, `84a6`, the step table `00e7`), arrival (`8357`, `83bc`, `8403`), spice mining (`6fe5`, `708a`, `714c`, `71bc`, `6b96`, `6b25`, `6edd`, `6efd`), prospecting (`70cc`), military training (`71ef`, `727d`), attacks (`739e`, `73ef`, `751d`, `7552`, `758d`, `7429`, `74b6`, `75af`, `75ea`, `762a`, `668f`), strengths and counts (`33be`, `342d`, `34a5`), the sietch troop lists (`851f`, `858c`, `6603`, `661d`), job changes (`6acb`, `6ad4`), `6d19`, `6d7b`, charisma (`6f78`, `6fb0`, `6f56`), `1cda`, the hour-15 Harkonnen growth (`1d10`), `rand` (`e3cc`), `rand_masked` (`e3b7`), `e3df`, the troop loop (`6c6f`, `6cd3`, the `[0C2]` gate), the hold and release events (`1e43`, `1d9f` -> `1e01` / `1eda` / `1eb1`), ecology (`7693`, `7711`, `767d`, `6bd7`), the land rings (`64b2`, `644e`, `6447`, `6515`, `b58b`, `409a`), the new-day checks (`6e20`, `6cfc`, `6dbb`, `6e82`, `6ea8`), rally (`66ce`), leaving a talk (`7b6a`), equipment counts (`7f5f`, `7f75`), espionage (`72b0`, `68d2`), the notices (`29ee`, `29f0`, `2a34`, `2a51`, `2a7f`, `071b2`, script 0x84), the daily update (`1c46`, `1d66`, `bfe3`, `[1170]`-`[1172]`, the smugglers' stock), the hour handlers (`20a4`, `20d2`, `1f64`, `2017`, `1dda`), `6c46`, `map_func_qq` (`63f0`, `642e`, `65b6`), the place summary (`331e`, `3385`, `5274`, `5323`, `5133`, `7f27`).
Stand-ins that are NOT the game's code yet: none left in the hourly troop update.
Not done at all: `7317` battle screen, `6144` (a raid where Paul is), the first demand (MODEL: from phase 0x15; the game's phase code `1071` calls `2090`), `633b` plant sprites, `6314` player marker, `62f2` followed-troop marker.
