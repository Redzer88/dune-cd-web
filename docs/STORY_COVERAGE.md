# Story: what moves it on, and what we have (2026-12-05)

The story is the phase byte `[2A]` (4 x chapter + sub-step). It moves three ways: the action of a dialogue line (most of it),
a handful of direct calls in the game's code, and the chapter handlers that run when a chapter starts (`set_game_phase`, seg000:121f).

## 1. Dialogue line actions (low nibble of the line's flags -> table at CS:A107)

| action | routine | what it does | ours |
|---|---|---|---|
| 1 / 2 / 7 | a1d0 / a1d6 / a1dc | `[47A5]` = FF / 0 / 80: the answer; Come with me (95f7) and Stay here (9543) take effect only if it is still FF after the reply (a1c4 / a1e2) | built (core lineAction / answeredYes; replaces the wording guess) |
| 3 | a1f7 | starts an event script chosen by phase (<0x14: cs:12F8, <0x18: 134F, <0x30: 1370, else 12DB) via 1771 | built |
| 4 / 5 | a244 / a248 | the answer menu DS:2000: ACCEPT ([9F] = 1) / REFUSE (2) / ARGUE (3; the smuggler bargains) / WHAT ?, then [1A] + 1 and the talk goes on; `[476D]` = 0 / 1 matters only for Duncan's bill | built (Duncan's and the smuggler's menus earlier; now also Stilgar's) |
| 6 | a1e8 | ends the conversation run | built |
| 8 | a125 | by speaker: Jessica (1) widens Paul's reach [1176] (a186, emulator-checked); Duncan (3) 2239; Stilgar (5) the Water of Life after the line (2ccf: ACCEPT and charisma >= 100 survives, [0A] bit 1, fades 0x38 / 0x36, 3 hours; under 100 game over 3); 0x0C makes the sietch at `[11CE]` known; the smuggler (0x0D) 2388 | built |
| 9 | a157 | Duncan (3) 24ee (the bill), Stilgar (5) 2d2c (the attack: up to 7 military troops with kit bit 2 from the three places at DS:0138 set off for DS:011C; emulator-checked), the smuggler (0x0D) 2419 (nothing: a bare ret) | built |
| 10 | a25b | the card held up for the line: the table DS:197C by phrase + 0x801 (Duncan's stock / production / shipment texts, the smuggler's price, the Emperor's demand) | built for Duncan and the smuggler (the Emperor's needs his close-up); our font and colour for the card text |
| 11 | a219 | sub-step: `[2A]` + 1, `[FF]` = 0, b17a; at phase 1, 100b (Duncan arrives) | built (b17a not read) |
| 12 | a235 | next chapter: `([2A] & FC) + 4` through set_game_phase | built |
| 13 | a28e | a window on the Dune Map for a line about a place other than Paul's (PALPLAN 7 at (168, 23), the zoomed map in (176, 32)-(288, 88), the marker) | built for notices; the map's placing in the window approximated |
| 14 | a1ed? / inc `[C2]` | `[C2]` + 1 | built |
| 15 | a172 | Jessica (1) [F5] + 1; Duncan (3) 24a3: before 0x10 his record +0F bit 4, after it the Emperor's answer | built (the answer is sent with the load in the page) |

## 2. Direct phase changes in the code

| site | phase | when | ours |
|---|---|---|---|
| 1071 (from the idle loop 2b2a) | 0x15 | phase 0x14, Paul in the open ([8] = FF) on the main view, alone ([10] = 0), not flying, no cutscene, 1000 ticks after the view was drawn; also starts the Emperor's demands (2090) and the notices | built, emulator-checked (`Game.chapter15`); the tick of [CE7A] taken as 5 ms (5 s) |
| 11cb (from 1f0d) | 0x60 | the Chani release (1eda) finds no held troops left | built, emulator-checked (`Game.chaniFree`) |
| 16fc (from 4078) | 0xC8 | Paul's position becomes 0x3002 (4057): entering room 2 of the Harkonnen capital (area 0x30): the ending, script cs:128F | built (the throne room scene, op 14 the final picture, op 16 the cast credits) |
| 1ec3 -> 1ed3 | 0x64 | a troop Chani released ends its talk in phases 0x60-0x63 | built (core.endTalk) |
| 2388 (line action 8, the smuggler) | 0x3C | through set_game_phase | built |
| 4273 (in 425b) | 0x10 | the place whose first word is 0x603 becomes known | built, emulator-checked (`Game.reveal`, also on landing) |
| 47a0 (from 4754 / 4795) | 0x50 | a worm called and its destination picked with the Dune Map closed (mode [11C9] = 8; 4 is an ornithopter) | built (ui.js wormRide; see FLIGHT.md) |
| 66e8 | 0x4C | rallied troops reach `[1178]` | built (core.rally) |
| 6c46 -> 6c6b | 0x30 | Gurney at a sietch where troops train, phases 0x2D-0x2F | built (core.gurneyTrainers) |

Paul's place is now kept as the game keeps it: taking off (3fd2: [114E] = 0, [8] = [9] = FF) and landing (401f-407b: [114E] / [1150],
the place known, [8] / [9], forts visited, the people moving (2170: Duncan to room 4, people at the palace to their rooms by DS:144D or a
random room 21fa, people in the open to the nearest known place 221d / 5344), Paul's companions with him, [4] / [6] / [0B] / [0D]),
emulator-checked from 401f on all saves.

## 3. Chapter handlers (cs:11E9, 22 non-empty) - ported

`Game.setPhase` / `Game.chapter` in core.js, checked against the game in the emulator for every chapter phase 4-0x6C on all five saves,
as saved and with the revealed places hidden again (`tools/emu_phases.sh`: 270 runs, 0 bytes differ); `Game.reveal` (425b, including
the nested phase 0x10 for the place whose word is 0x603) checked the same way. Story lines (actions 11 / 12) and the simulation
(66ce, 1ec3, 6c46) all go through it. Messages the handlers post (26da) for the Baron (0x1409) and Feyd (0x280A, 0x2B0A) are read in the
comms room as the game does: [24] = the message number, the first line of script 8 x sender + 4 that holds (292f -> 9702).

Not run in the emulator check: the event scripts the handlers start (1771 with cs:1321 at 0x0C, 1313 at 0x48, 12FB at 0x58; played
by the page, see section 4), the screen refresh 2ffb, and b17a (the line of speaker 0x10 that 9f9e picks is marked said).
The approximation from extracted writes (`phase_effects.json`, `phase_reveals.json`) is no longer used.

## 4. Event scripts (the cutscenes) - built

Byte code in the code segment, cs:128F-1391, exported from the player's exe by `tools/eventscripts.py` (the build runs it when the exe
is found) and run by the page (`ui.js` scriptStep) op by op as 171a does; a click goes on where the game waits for one.

| script | started by | what happens |
|---|---|---|
| 1321 | chapter 0x0C | comms room (8): Leto and Jessica, then Duncan and Gurney join; Leto's congratulations |
| 134F | Jessica's line "Look! Paul is back!" (phases 0x15-0x17) | Leto and Jessica on Paul's vision, then room 5 with Duncan and Harah |
| 1370 | Leto's line "Who's this man with you?" (phase 0x2C) | Stilgar presented to Leto in room 10 |
| 1313 | chapter 0x48 | Chani: the evening (time passes to hour 13), Stilgar |
| 12FB | chapter 0x58 | room 2: Stilgar, Chani and Liet-Kynes |
| 12F8 | a troop leader's line (phase < 0x14) | the troop leader (0x0F) speaks twice |
| 12DB | Gurney's line when [C2] = 3 (later phases) | Leto's death mourned |
| 128F | the ending (16fc, phase 0xC8) | the throne room with the Emperor, the Baron and Feyd, then the ending (ops 14 / 16) |

Ops: 00 room + cast (straight into the room's person slots, 3d9c), 02 a person's next line of script 8n+7 (lines said once passed
over, [47C2] = 0x80; the line's own action runs), 04 the room again, 06 a person shown, 08 wait, 0A time to hour 13 then a picture,
0C a picture, 0E / 10 a troop leader speaks, 12 room after a transition and the companions leave, 14 / 16 the ending, FF end
(Paul's room [4] back). NOT PORTED: the pictures of 0A / 0C (DS:2290 / 2298 from resource 0x27), the transition of 12, the ending
(14 / 16: with the 0xC8 trigger), the panel redraws (d763).

## Order of work
1. ~~The chapter handlers~~ done.
2. ~~Direct triggers~~ done, the ending included.
3. ~~Event scripts, line actions 3, 1 / 2 / 7, 8, 15~~ done. All line actions built (see the table for the approximations); was: 1 / 2 / 7, 4 / 5, 8 for 0x0C, 9, 10, 13, 15.
