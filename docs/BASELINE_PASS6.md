# Baseline audit, pass 6: the game's routines against ours in the emulator (2026-12-10)

Method: not the markers (passes 1-5) but the numbers. The player's own `DNCDPRG.EXE` runs in an x86 emulator (unicorn, in a venv: `pip install unicorn`) on the same start state as `core.js`; every state byte, map byte and random seed is compared (docs/SIMULATION.md, `tools/emu_check.py`). Pass 6 ran the whole harness again on the four DOSBox saves and added the smuggler's trade (`tools/emu_trade.sh`).

## Results

| check | runs | differences |
|---|---|---|
| hourly / daily routines (`tools/emu_sweep.sh`, saves S1-S4, 48 hours each: 1c46, 1d9f, 6c6f, 63f0, 20a4, 1f64, 1dda, 1d10, 1bec) | 648 | 2: byte `[11DD]` |
| staged cases (`tools/emu_cases.sh`: raid, spies, attack, plants, wind-trap, merge, prospect; saves S1-S4, 24 hours) | about 2,200 | 0 |
| smuggler: 2388 next offer (5 current items x 32 stock sets x 3 `[9F]`), 2318 visit | 640 | 0 after the fix below |
| Duncan: 2239 with 22b1 (his four loads) | 16 | 0 |
| Emperor's shipment 2566 up to 25dd (`tools/emu_ship.sh`: 3 demands x 8 loads x 3 `[BF]` x 4 `[C3]`) | 288 | 0 (Duncan leaving Paul's company, 40e6 -> 9556, is in ui.js `leave(3)` before `deliver`) |
| equipment trips (`emu_cases.sh` case kit, re-staged: every sietch holds 3 of each kit, the troops' homes none; saves S1-S3, 24 hours) | 243 | 0 (the case had never staged before: 'no trip' on every save) |
| accept 23e6 | 237 | only `[1A]` and `[9F]`, which are 2426's tail (ours joins them in `trade.accept`): not a difference |

## Found and fixed

1. **`[11DD]`, the night-attack screen's background** (503c -> 5075; docs/ENGINE.md): never written by ours; the battle screen always drew sprite 0x31. Now 0x2F (sietch), 0x30 (villages, Harkonnen palace), 0x33 (forts), and the screen draws it. Commit 4154119.
2. **The smuggler's next offer (2388)**: an edit of 3 December had replaced the game's scan (current item passed again; two wraps) with a rule of ours ("a refused lone item ends the smuggler's offers"). The emulator showed 12 mismatches (a lone item in stock, `[9F]` not 0): the game offers it again. Restored the game's loop.
3. **The smuggler's dice** (2390, 2466, 2445): `trade.js` used `Math.random`; the game's `rand_masked` stream (mseed) was not advanced, so every later draw of the game's generator was off. Now `core.randMasked`.

## To check in the original

- A smuggler whose only item in stock is the one you just refused or argued over: by the code (2388) he offers it again at its price. Our earlier version ended the offers after a refusal. If the original really ends the talk there, something outside 2388 does it (a dialogue condition); please try it once (a village with one item left, press REFUSE).

## Still not covered by a differential run

The dialogue actions (`lineAction`, a1xx table), the Emperor's shipment (2566, 25dd), the comms-room routines, the equipment screen's own handlers, spying reports' text, the cutscene scripts. Each needs a staging case like the ones in `tools/emu_cases.sh`.

## End-to-end check of the ending (2026-12-10)
Fresh test tab (127.0.0.1, saves blocked), Paul staged at the Harkonnen palace entrance (area 0x30, room 1) at phase 0x7C, `roomMove(s,'up',2)` (4072 -> 16fc): phase became 0xC8, script 128F ran, the credits rolled (Thufir, Stilgar, Baron, Feyd, Chani, Kynes ...) and the game reached `over = 'THE END'` with the end scene up. Staged start, not a played route: the climb from phase 93 to 0x7C (war, shield, Gurney, worms) is covered only by the chapter-handler emulator checks, not by one continuous play.

## Audit of the climb from phase 93 to the palace (2026-12-10)
- Phases 93-108 (chapters 23-27) are advanced by few things: chapter 23's epidemic sub-steps (dialogue, with Chani left at Habbanya-Timin), 0x60 (`chaniFree`, 11cb), 0x64 (`chiefCheck`, 1ebe, a freed troop's leader talk), and the chapter handlers 96 / 100 (01f13 = `releaseEvent`). All are ported and emulator-checked; no phase in 93-108 lacks a route in our code.
- The ending itself needs no phase: Paul at 0x3002 sets 0xC8 (4072 -> 16fc). The palace record (011C) is known from the start and `canEnter` allows room 1 -> 2, so nothing in our port blocks walking in.
- The real gate is flying there: over land flagged 0x30 (Harkonnen) the zone counter (4192, `f.zone` -0x20 per step) shoots the ornithopter down after 8 steps (gameOver 2). Checked in a test tab on the phase-100 save: the flight to the palace reaches the Harkonnen-zone warning (CHANGE DESTINATION / IGNORE WARNING) as the game's does. The land turns Atreides only as forts are taken (5d36 / 73bf `attackWon`), so the way in is the war: spies find forts, armed army troops take them.
- NOT verified: one continuous play of that war (finding forts, taking enough land that the palace is reachable in under 8 zone steps). Each routine is emulator-checked; the chain is not.

### The approach, measured (2026-12-10)
On the phase-96 save (DUNE37S3), a flight to the palace from each sietch that allows one crosses 24-117 Harkonnen-land cells with the land flags as saved, so the zone counter (4192, 8 steps) always ends in a shot-down. The way in is therefore the palace's own fall: `attackHour` at record 011C (73bf) turns all land flagged 0x30 into 0x20 and adds 1 to [C2], after which the flight is free. That attack is started by Stilgar's line (action 9, `stilgarAttack`, 2d2c: up to 7 military troops with kit set off for 011C), emulator-checked. So the climb is: troops with kit -> Stilgar's attack order -> the palace falls -> fly in -> room 2. Not yet run as one play.

### The last stretch, staged (2026-12-10; `tools/e2e_palace.mjs`)
The three places Stilgar's order reads (DS:0138 / 0154 / 0170 = Arrakeen-Tabr, -Timin, -Tuek) are hidden Harkonnen forts around the palace in the saves. Run on the phase-96 save with those forts taken (`attackWon`), six army troops with kit bit 2 listed there and [C2] = 5: Stilgar's order sends 5 troops (2d2c), they arrive at 011C and the palace falls within one hour (73bf): the Harkonnen troops there are disbanded, [C2] = 7 and all 10330 Harkonnen-land cells become Atreides. After that no cell of any route is zone land (4192 only counts 0x30 cells) and landing is not shot (`shotOnArrival` false). With the earlier staged entry (room 2 -> 0xC8 -> credits -> THE END) this closes the chain in pieces: take the three forts -> kit troops there -> Stilgar's order -> the palace falls -> fly in -> the ending. Staged, not played: the three forts must first be found by spies and taken in real play (troops with atomics for the shield, phases 24-31 lines), which is the part left to a real play. A flight started from the test harness did not start in the last check (`flyTo` set no flight), so the flight leg itself was shown only by the earlier zone-count run.
