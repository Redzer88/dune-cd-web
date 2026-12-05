# Story: what moves it on, and what we have (2026-12-05)

The story is the phase byte `[2A]` (4 x chapter + sub-step). It moves three ways: the action of a dialogue line (most of it),
a handful of direct calls in the game's code, and the chapter handlers that run when a chapter starts (`set_game_phase`, seg000:121f).

## 1. Dialogue line actions (low nibble of the line's flags -> table at CS:A107)

| action | routine | what it does | ours |
|---|---|---|---|
| 1 / 2 / 7 | a1d0 / a1d6 / a1dc | `[47A5]` = FF / 0 / 80 (the conversation's state: whether the menu offers orders, etc.) | missing |
| 3 | a1f7 | starts an event script chosen by phase (<0x14: DS:12F8, <0x18: 134F, <0x30: 1370, else 12DB) via 1771 | missing |
| 4 / 5 | a244 / a248 | comms room: `[476D]` = 0 / 1, `[9F]` = 0, menu DS:1FFE | missing |
| 6 | a1e8 | ends the conversation run | built |
| 8 | a1ed | by speaker: the smuggler (0x0D) starts chapter 15 (phase 0x3C); 0x0C reveals the sietch at `[11CE]` | smuggler built; 0x0C missing |
| 9 | a125 | by speaker (3 -> 24ee) | missing |
| 10 | a25b | picks a picture for the line ([47E1] / [47E4] from the table at 197C) | missing |
| 11 | a219 | sub-step: `[2A]` + 1, `[FF]` = 0, b17a; at phase 1, 100b (Duncan arrives) | built (b17a not read) |
| 12 | a235 | next chapter: `([2A] & FC) + 4` through set_game_phase | built |
| 13 | a28e | opens the sietch screen for `[47E6]` | missing |
| 14 | a1ed? / inc `[C2]` | `[C2]` + 1 | built |
| 15 | a172 | not read | missing |

## 2. Direct phase changes in the code

| site | phase | when | ours |
|---|---|---|---|
| 1071 -> 1076 | 0x15 | written directly (not through a handler); also starts the Emperor's demands | partly: shipments start at 0x15 is a MODEL |
| 11cb -> 11d0 | 0x60 | written directly | missing |
| 16fc | 0xC8 | written directly (the ending) | missing |
| 1ec3 -> 1ed3 | 0x64 | a troop Chani released ends its talk in phases 0x60-0x63 | built (core.endTalk) |
| 2388 | 0x3C | (caller not read yet) | partly (the smuggler path) |
| 4273 -> 427e | 0x10 | entering the place record 0x603 | missing |
| 47a0 -> 47aa | 0x50 | a flight's arrival, outside the map, `[46EB]` >= 0 (4795) | missing |
| 66e8 | 0x4C | rallied troops reach `[1178]` | built (core.rally) |
| 6c46 -> 6c6b | 0x30 | Gurney at a sietch where troops train, phases 0x2D-0x2F | built (core.gurneyTrainers) |

## 3. Chapter handlers (cs:11E9, 22 non-empty) - ported

`Game.setPhase` / `Game.chapter` in core.js, checked against the game in the emulator for every chapter phase 4-0x6C on all five saves,
as saved and with the revealed places hidden again (`tools/emu_phases.sh`: 270 runs, 0 bytes differ); `Game.reveal` (425b, including
the nested phase 0x10 for the place whose word is 0x603) checked the same way. Story lines (actions 11 / 12) and the simulation
(66ce, 1ec3, 6c46) all go through it. Messages the handlers post (26da) for the Baron (0x1409) and Feyd (0x280A, 0x2B0A) are read in the
comms room as the game does: [24] = the message number, the first line of script 8 x sender + 4 that holds (292f -> 9702).

Not run on either side: the event scripts the handlers start (1771 with DS:1321 at 0x0C, 1313 at 0x48, 12FB at 0x58: kept in
`extra.events` for when they are ported), the screen refresh 2ffb, and b17a (the line of speaker 0x10 that 9f9e picks is marked said).
The approximation from extracted writes (`phase_effects.json`, `phase_reveals.json`) is no longer used.

## Order of work
1. ~~The chapter handlers~~ done.
2. The missing direct triggers in story order: 0x10 (4273), 0x15 (1071), 0x50 (47a0), 0x60 (11cb), 0xC8 (16fc), and 2388.
3. The missing line actions: 3 (event scripts, with the handlers' 1771 requests), 1 / 2 / 7, 4 / 5, 8 for 0x0C, 9, 10, 13, 15.
