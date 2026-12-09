# Triage of the ten biggest unmentioned game-logic routines (2026-12-07)

From docs/BASELINE.md. Read from the disassembly (ndisasm on the program image); the callers say where each belongs. Verdicts: **LOGIC GAP** = the original does something the web build does not;
**DISPLAY** = drawing or hit-testing only, the web has its own; **ENGINE** = platform plumbing the browser replaces. Two routines in the first scan (0x4D3, 0x424, and 0x309's tail) were
data: the intro script CS:0337-057F. tools/coverage.py now skips that block.

| # | routine (size) | called from | what it does | verdict |
|---|---|---|---|---|
| 1 | **784D** (157) | 76D4 | **Which lines of the troop menu are greyed** (see G1 below) | **LOGIC GAP** |
| 2 | 813E (144) | 5553 (the Dune Map window) | Walks the troop's position and the places it is heading to (list at [4718] for troop 3) and works out line segments between them, treating a horizontal distance of 0x50 or more as the map wrapping round; clipped to the map window [46E3]-[46E7]. A route line on the map. | DISPLAY. Check the web draws the same lines (map wrap at 0x50 units) |
| 3 | 40FE (132) | 582B (map colours) | Loops over the sietch table (0x51 entries): for places that are known, whose chapter gate [2A] vs +0B allows, within the map window, computes the screen position (x - [11C7] + 0x60, must be < 0xC0) | DISPLAY (map markers). 41EE (rank 9) is its 8-entry sibling |
| 4 | 4B5F (128) | 4C13 | Clamps a rectangle to the screen limits at DS:1470 and stores it in the pointer / sprite object at DS:4860 | ENGINE (cursor clipping) |
| 5 | 43E3 (122) | 4435 (closing the map) | The redraw when the Dune Map closes: picks the pointer set, redraws by [473E] and [6] == 0x80 (Paul in the open) | DISPLAY |
| 6 | 5C03 (114) | 5927 | Hover test on the Dune Map: finds which list item the pointer is over (compares [DBE0] / [DBE2] with the item lists 194A and 4710, [46EB] = 0x40 / 0xC0), stores it in [46FC] | DISPLAY / input. The web has its own hover (docs/TESTING.md: hover name highlight confirmed) |
| 7 | 9C54 (114) | 9C4B | A table scanner: compares 3-byte entries with CMPSW / CMPSB against a list and calls 9CC6 on a match; looks like a lookup used by input or speech | ENGINE (not reached by logic; not understood further) |
| 8 | 3E13 (109) | 3C2F, 3C61, 3C79 | Sets up one edge of a shape from two points (differences, then 3E80) and writes to the edge table at [22D9]; the callers read words masked 0x3FFF | ENGINE (a polygon / line rasteriser for the globe or flight) |
| 9 | 41EE (109) | B002 | Like 40FE but over 8 entries: the map-marker pass for the second map list | DISPLAY |
| 10 | 4BDF (102) | 4BCF, 4D37 | Moves the pointer / sprite object at DS:4860 by its velocity words (4870-4878) | ENGINE (cursor animation) |

Result: nine of the ten are display or engine code the web build replaces. **One, 784D, is real game logic the web does not have.**

## G1. The troop menu's greying rules (784D) are not in the web build
What the original does when the troop menu is built (the rows are DS:210C ASK FOR MORE INFORMATION 0x4D, 2110 CHANGE TROOP OCCUPATION 0x4F, 2114 MODIFY EQUIPMENT 0x4E, 2118 MOVE TROOP 0x50,
211C CUT CONTACT 0x52; bit 0x40 in the row's flag byte = greyed):
- MODIFY EQUIPMENT and MOVE TROOP start greyed.
- If the troop is held (+12 bit 0x400, set by a story event until Paul visits): nothing more, both stay greyed.
- A troop whose job nibble is 2 (a new troop, still to pick a speciality): the CHANGE OCCUPATION row's id becomes 0x56 (COMMAND1[85], the speciality choice) and the other two stay greyed.
- A job nibble other than 1 (a prospector) clears the grey of CHANGE OCCUPATION; prospectors cannot change occupation from this menu.
- MOVE TROOP is enabled from story phase [2A] >= 5.
- MODIFY EQUIPMENT is enabled only from phase 4, when the troop's +10 bit 0x200 is clear, the troop is at a sietch / village / palace (+8 < 0x28) or a fort the Atreides took (+0A bit 8),
  and there is some kit to handle: any free kit at the place (7F27) or anything the troop carries (+19).
The web's Dune Map troop menu (ui.js, the line that pushes COMMAND1[76] / [78] / [77] / [79] / [82]) offers all five rows whenever the troop is in reach. So before phase 4 or 5, for a held
troop, or at a place with no kit, the web lets the player do what the game greys out.
To close it: port 784D as a function of the troop (and the story phase) returning which of the rows are enabled, then pass that into the row definitions. Needs a DOSBox check of the greyed
rows at phase < 4, 4 and 5+, and of a held troop; the emulator checks cannot see menus. The initial state of the CHANGE OCCUPATION row's grey bit (set by the caller at 76xx before 784D) is
not read yet.

## What to do with the other 182 routines
The appendix in BASELINE.md is sorted by size. The same reading works: the callers' address blocks tell the story (0x3A00-0x3E00, 0x4000-0x4F00, 0x5B00-0x5E00 are map and flight drawing;
0x9000-0x9F00 speech and input). The ones whose callers are *ported* routines (BASELINE.md shows them) are the ones to read first.

## Pass 2 (2026-12-09): the 98 routines of docs/BASELINE_PASS1.md

Each routine was read in the listing with its callers. Verdicts: **FIXED** (a gap found and fixed in this pass), **CHECK** (a possible logic gap, to be tested against the original in pass 3), **PORTED-UNCITED** (the logic is in the port under another address: add the address to the comment), **FRAGMENT** (an entry inside a routine that is already ported or displayed), **DISPLAY** (drawing or hit-testing the port does its own way), **ENGINE** (platform plumbing), **DATA** (a table).

| verdict | routines |
|---|---|
| FIXED | 2 |
| CHECK | 8 |
| PORTED-UNCITED | 17 |
| FRAGMENT | 4 |
| DISPLAY | 51 |
| ENGINE | 14 |
| DATA | 2 |

Most of the 98 are small pieces of drawing and lip-sync, as 7 December found for the ten biggest. The eight CHECK items and the one fix are the result of this pass; pass 3 starts from them.

### FIXED (2)

- `1a62` (37 bytes): the day the panel shows is ([2] + 3) >> 4 + 1, modulo 365 (1a62 via 1ad1); the globe's text (bdfa) the same without the modulo. Ours showed ([2] >> 4) + 1, three hours late at hours 13-15. Fixed in this pass.
- `1ad1` (15 bytes): the day the panel shows is ([2] + 3) >> 4 + 1, modulo 365 (1a62 via 1ad1); the globe's text (bdfa) the same without the modulo. Ours showed ([2] >> 4) + 1, three hours late at hours 13-15. Fixed in this pass.

### CHECK (8)

- `78e9` (245 bytes): troop state window (box 18DF, from the map redraw 1c18): kind, place, job, skill and a state line chosen by flags [30]/[32]/[34] (strings 0x3D-0x43: cannot work / idle / ...), then the kit. Ours has the 79ee box only: does it show the state line?
- `40fe` (132 bytes): hidden places noticed from Paul's own position while he has companions ([10] != 0): within the heading window and the story gate (+0B <= [2A]) sets [11F3]/[11F5]/[E1], [23] = 3 and the notice 425b. The flight version (4182) is ported as the spotted screen; this walking one is not cited
- `41ee` (109 bytes): cockpit horizon: which known places show and where ([11C7] +-0x20 window, x = 32 x offset, sprite from the SAL-index table DS:196D, a [196C] countdown of 6): ours draws no places in the cockpit view
- `4e37` (86 bytes): cockpit horizon: which known places show and where ([11C7] +-0x20 window, x = 32 x offset, sprite from the SAL-index table DS:196D, a [196C] countdown of 6): ours draws no places in the cockpit view
- `3642` (45 bytes): inside the arrival reactions (35ad-36ee); not read in this pass
- `55dd` (40 bytes): clears bit 0x10 of every land cell flagged 0x30 inside the MAP2 field of each place of a region ([55C0] for first name bl, 0x42 for the Harkonnen palace): the land of a region changes hands. Ours converts 0x30 -> 0x20 only at the palace (73bf) and by ring (644e)
- `41cc` (18 bytes): cockpit horizon: which known places show and where ([11C7] +-0x20 window, x = 32 x offset, sprite from the SAL-index table DS:196D, a [196C] countdown of 6): ours draws no places in the cockpit view
- `8004` (14 bytes): 8018: part of the equipment search (7f2a): kit already taken by troops walking there is counted off; compare with core.kitSource in pass 3

### PORTED-UNCITED (17)

- `7fd5` (47 bytes): 7f2a: the nearest place with free kit; a quarter of the distance from 0x21 up (core.kitSource)
- `33d9` (46 bytes): 33be's balance [9C]: 128 x stronger / weaker, at most 252 (core.forces)
- `3407` (38 bytes): 33be's per-troop callback: strength into [94] / [96], flags into [5C] / [5E] (core.forces)
- `64ef` (38 bytes): 64b2's ring walker calling the 6515 / 6447 callback twice (core.holdRing / plantRing)
- `1de1` (29 bytes): core.demandReminder (hour 8: [10] & 8, [0B] = 8, [C2], message 0x30B)
- `4082` (24 bytes): get_map_position (core.mapPos cites 407e)
- `105b` (22 bytes): a chapter's list of places to reveal (core reveal / chapter)
- `1b0d` (22 bytes): the notice check when no voice plays and [2A] < 0xC8 (2b2a): ui noticeCheck
- `7efb` (22 bytes): the troop's kit bits <-> [4705..470B] (carried / MODIFY EQUIPMENT)
- `4965` (21 bytes): flight destination: [11C5] = place, [11C8] = heading mode off (flyTo)
- `53f1` (21 bytes): SEE SPICE DENSITY: [4722] = 0 then the map window (ui overlay)
- `395f` (18 bytes): the sky palette id from the clock (ui skyPhase: SKY.table[hour] - 8 + 4 x (day & 7))
- `33ad` (17 bytes): 331e: which of Gurney / 1028 / Chani are at the place -> [F7] (core.place)
- `80c8` (17 bytes): troop 3's route list [4718..471C] and [4738] cleared (a new order: ui V.order)
- `3ae9` (16 bytes): the 23 person spots [47F8..] cleared before a room is drawn (ui roomSpots)
- `42d9` (16 bytes): TAKE AN ORNITHOPTER: 4057 with dl = 1, then 186b (ui flight)
- `7be0` (13 bytes): ends the contact when the troop in [46EF] is the one being left ([47BA] = 0): ui contact handling

### FRAGMENT (4)

- `852d` (95 bytes): tail of 851f (first free slot in the place's list of 30, Harkonnen from 9): core.listAdd
- `5216` (94 bytes): tail of 5198 (the heading as parts: flyStep)
- `5d95` (57 bytes): middle of 5d6d (the map redraw: ground, places, plants 633b, troops)
- `3365` (32 bytes): middle of 331e (the place summary)

### DISPLAY (51)

- `43e3` (122 bytes): restores the screen and palette after a map or the cockpit
- `9c54` (114 bytes): lip-sync dirty rectangles: merge
- `3e13` (109 bytes): sky / background gradient bands
- `9cc6` (80 bytes): lip-sync dirty rectangles: grow by a sprite
- `4a6a` (78 bytes): cockpit: draws the horizon sprite list, clipped
- `4da0` (77 bytes): draws a sprite list from DS:0169
- `3e80` (76 bytes): gradient line walker
- `589a` (74 bytes): dither masks by comparing three levels (the results / occupation map colours)
- `5ee4` (65 bytes): the place box: redraw only when another place is picked (ported as the box code 6012)
- `0a90` (61 bytes): intro: a sprite pair stepping in
- `3ecc` (50 bytes): gradient line walker (tail)
- `908c` (49 bytes): talking head: redraw rectangle
- `19df` (48 bytes): panel: up to 5 small sprites in a row
- `9060` (44 bytes): talking head (not read)
- `578b` (39 bytes): density window: a legend step
- `9d94` (38 bytes): talking head: sprite list
- `1aa0` (37 bytes): sun and moon sprite
- `62a6` (35 bytes): place name: first name, then '-' and the second (ported as the names)
- `82b7` (35 bytes): redraws the troop box after a move answer
- `9c2d` (34 bytes): lip-sync dirty rectangles
- `5b6e` (31 bytes): pulsing rectangle outlines
- `0802` (30 bytes): intro: sky palette and icons
- `301a` (29 bytes): menu rows set-up
- `62d6` (28 bytes): world to window point test
- `0cf2` (27 bytes): intro: rotation arithmetic
- `4d84` (27 bytes): sprite list loop
- `5d1d` (25 bytes): window clipping test
- `9d7b` (25 bytes): talking head: sprite list
- `1848` (24 bytes): panel: Paul's bust steps
- `5beb` (24 bytes): removes the contact ring animation
- `9d16` (23 bytes): talking head: copy lip-sync data and draw
- `49ea` (22 bytes): cockpit: clears the horizon sprite buffer
- `58e4` (22 bytes): density window: colour table into the driver
- `7ba3` (22 bytes): redraws the troop box for another troop
- `8850` (21 bytes): box close then redraw
- `9f1c` (21 bytes): talking head: set up lip sync
- `1a87` (20 bytes): sun and moon sprite
- `5f91` (20 bytes): place box close
- `0086` (18 bytes): draws a head and shoulders
- `490a` (18 bytes): cockpit (not read)
- `1823` (17 bytes): panel: Paul's bust down
- `4647` (17 bytes): draws spaces then the mouse
- `9d6a` (17 bytes): talking head: sprite lists
- `4a5a` (16 bytes): cockpit sprite list start
- `4b2b` (16 bytes): cockpit redraw
- `4d75` (15 bytes): sprite list (not read)
- `5973` (15 bytes): map window (not read)
- `5860` (14 bytes): map window colours (not read)
- `7ee2` (14 bytes): which kit icon a click falls on in MODIFY EQUIPMENT (hit test; ours: the icons' own hotspots)
- `49dd` (13 bytes): cockpit sprites (not read)
- `62c9` (13 bytes): world to window point test

### ENGINE (14)

- `2d74` (61 bytes): opens the SAL resource for the area
- `8865` (57 bytes): draws a formatted string
- `1aea` (35 bytes): idle check of the voice (frame task)
- `8dfa` (28 bytes): text drawing (not read)
- `0a23` (27 bytes): plays an HNM frame
- `3971` (27 bytes): opens a sky palette
- `8a23` (24 bytes): splits a number into digits
- `4b16` (21 bytes): copies a framebuffer
- `8ddc` (20 bytes): text drawing (not read)
- `38a2` (18 bytes): sky palette
- `889e` (17 bytes): text formatting (not read)
- `88e1` (16 bytes): text formatting
- `88d2` (15 bytes): text formatting
- `0a16` (13 bytes): plays an HNM frame

### DATA (2)

- `137e` (20 bytes): a table (cs:137E)
- `6c34` (18 bytes): the job table tail (cs:6C34)


## Pass 3 (2026-12-09): the eight CHECK items of pass 2, read against ours

| routine | verdict | what it is, and what was done |
|---|---|---|
| `78e9` (245) | **GAP, FIXED** | The Dune Map's pointer-move handler (5ce4 -> 6946 -> 78bc) shows a troop's window when the pointer is over its figure within the reach `[1176]`: 106 x 100, placed by 5f25 (15 right of the figure, 130 back past x 210, top 50 above the figure within rows 4..48), outline 0xFB, fill 0xF0. Words: 'Settled in' / 'Going to', the place, then 'Captured' / 'Freed Prisoner' for a troop out of the fight, else job + men + motivation (COMMAND1 0x3B), the skill name `[11F7 + (job >> 1 & 6)]` (not job 2) and, when it is not walking, 'Repairing' (+10 0x200) / 'Inactive' (+10 0x100 clear or +12 0x30) / the miners' output / the covered area / the attackers' tally, then 'Equipment:' and the kit. Ours had no such window; it is now in `renderMap` (ui.js). Checked on a made-up state: the colours of 0xF0 / 0xFB come from the ONMAP palette entries, not from a capture. |
| `55dd` (40), via `55c0`, `5584` | **GAP, FIXED** | When the Dune Map opens, `[115A]` (a bit per region whose fort fell, set by 7443 and already set by ours) is consumed: for each such region whose places are all taken forts, every land cell of the MAP2 fields of its places flagged 0x30 loses bit 0x10 (Harkonnen -> Atreides land); region 7 also takes field 0x42. Ours set the bit and never used it, so a region's land never changed hands (the Globe's results percentages and the story's 'controlled areas' read that land). Now `Game.regionLand()` (core.js), called when the map opens; checked on region 7 of ATK_D18: 1517 cells converted. |
| `40fe` (132) | PORTED-UNCITED | The companions' spotting of hidden places in flight: ui.js `spotPlaces` (cites 40f9 -> 4117, which the scan does not count). |
| `3642` (45) | PORTED-UNCITED | The warning in flight with nobody along (35e9 -> 3637): ours 'zonewarn' (cites 96d8 / 4182). |
| `8004` (14) | PORTED-UNCITED | 8018 counts off the kit that troops already walking to a place on an equipment trip will take: core.kitSource ('with b free once the troops already walking...'). |
| `41ee`, `4e37`, `41cc` (109, 86, 18) | **OPEN** | The cockpit's look-ahead (41e1, called from 4ebd after each step: 8 cells ahead of the heading, a place's marker cell gives `[1968]` = its offset x 32, `[196A]` = a sprite by the SAL-index table DS:196D, `[196C]` = 6 steps) and the outdoor picture's neighbours (4e12 -> 4e37: a place within 4 columns of Paul in the open). Ours shows neither a place ahead in the flight footage nor a place beside Paul in the open (ui.js notes it as 'cells beside you, which are not modelled'). Needs a capture of the original flying towards a sietch, and one standing in the open beside one, before it is ported. |
