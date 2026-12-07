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
