# Baseline audit, pass 4: the markers in the code against the audit (2026-12-09)

Every `NOT PORTED:` (22), `MODEL` (about 25), `APPROXIMATION` (5) and `OPEN:` comment in `web/game/*.js` was read against the listing and against docs/AUDIT.md, docs/BASELINE_TRIAGE.md and docs/BASELINE_PASS1.md. Verdicts: **GAP** (the original does something the port does not), **DISPLAY** (screen work the port does its own way), **STALE** (the marker is out of date: the thing is ported; the comment was corrected), **KEEP** (a stated approximation from the user's captures or tests, nothing to port).

## NOT PORTED markers

| where | what the marker says | verdict |
|---|---|---|
| core `depart` | 6ebf: the job figures of troops there | **GAP, FIXED.** 84ca -> 6ebf -> 6ecb: when a troop that is not already walking sets off, every troop listed at the place it leaves with +12 bit 0x10 (stopped for low spirits, 6ea8) starts its job again (6ad4). Ours never restarted them; a troop stopped for low spirits stayed stopped until the player changed its job. Now in `depart` (core.js); checked on a made-up stopped troop. The 8461 redraw stays DISPLAY. |
| core `arrive`, `settle`, `spyHour`, `canWork`, `lowerMotivation`... (8461, 846c, 5d44, [473B], [46EF]) | redraws and the figure on screen | DISPLAY: the page draws from state |
| core `attackLost` | 5d44; at Paul's place only `[46D9]` = 6 | the 5d44 part is DISPLAY. The [46D9] = 6 screen is the death "captured in battle" the main loop plays (0d841 -> 0d8e): **ported in pass 5** (the trigger was missing; 6144 itself is the tide, already ported) |
| core `attackHour` | the map ring (644e / 6447) at the palace | STALE: the palace's war-won branch is 73bf (land 0x30 -> 0x20), ported; the rings are in `attackWon` / `attackLost`. Comment corrected |
| core `massiveAttack` | the 20 pictures and sounds (7373-7391) | STALE: ui `massiveUi` plays the 20 steps. Comment corrected |
| core `chani hold event` (1d9f -> 1e01 / 1eda) | 011cb when none is left, the +16 at 9551 | 011cb was already ported (`chaniFree`: [FF] = 0, [2A] = 0x60, record 1048 = place 011C, checked byte by byte); the marker was stale. **9551 ported in pass 5** (`chaniStays`: the reply Stay here to Chani while troops are held at her sietch adds 0x10 to [F9], 9533 -> 954c -> 9551) |
| core `tick` | 38e1, map_func_qq, 1c18, the date panel 1a0f | map_func_qq (63f0) is `mapDay` (wind-trap water, the plants' decay): STALE, comment corrected. 38e1 / 1c18 / 1a0f DISPLAY (the date panel's number is fixed in pass 2) |
| core `lineAction` / `b17a` | the line of speaker 0x10 marked said (96b5) | DISPLAY (the dialogue table is outside DS; our marks are in `g.dlg`) |
| core `paulMoves` | the saves (create_save_cl) | out of scope for the baseline (the remaster's autosave) |
| core `raidHour` | 5d50 (map marker) | DISPLAY |
| core `trendFigures` (bf26) | the strings | DISPLAY: the Globe's results text |
| ui `eqIcons` strip (3352) | the strip's own layout for MODIFY EQUIPMENT | STALE and **fixed**: 7dd9 gives the strip as (130, 48)-(232, 72); ours drew (130, 46) 99 x 22. Now 130, 48, 102 x 24, the kit from x 133 |
| ui 3359 / 3413 | the troop's remark (7dbd) after MODIFY EQUIPMENT ends other than by Done | **FIXED in pass 5.** 7dbd is the tail (7d81) shared by the equipment screen's only exit (the 7d68 callback) and GO & SEARCH FOR EQUIPMENT (778f): work check (7db1-7dba), then the remark 0x0c. Ours now says it on every leave of the equipment mode and after a search that took a kit (with the work check first) |
| ui 403 | d763 (the panel) | DISPLAY |
| ui 1298 | the two driver transitions (0x28 at 50-150 ticks, 0x26 at 250-350) | DISPLAY |

## MODEL and APPROXIMATION comments

| where | verdict |
|---|---|
| core header "ROUGH MODELS... 6c6f not decoded" | STALE (6c6f is decoded and ported). Comment corrected |
| core `SKILL` thresholds "a MODEL (ability >> 4)" | STALE: 3310 does exactly ability >> 4 (name = 0xD1 + skill / 16). Corrected |
| core `jobStart` "MODEL until 7f5f is decoded" | STALE: 7f5f is ported (`equipment`). Corrected |
| core `paulArrives` `place(si)` "call site not found" | the game takes the place summary at 316a when the room's people are built (ui `troopLeaders` does it on every draw); ours also takes it on arrival. KEEP, comment corrected |
| core `fullList` "the game's walk has no stop at the end of the list" | KEEP: a harmless difference at 30 troops |
| core `travelHours` "ornithopter ~6 units an hour" | KEEP, but check use: it feeds the hours shown for a trip in `flyTo` only |
| ui `reach()` / `inReach()` "MODEL: how far Paul can contact troops" | STALE and **removed**: dead code; the reach is `[1176]` (`troopInReach`, 780a) |
| ui `mapInset` "the driver's placing of the map is not decoded" | STALE: it is `flatMap` (b714 -> 23EB, docs/ENGINE.md section 7). Corrected |
| panel.js the red dot (DS:1BDC not decoded) | KEEP: from the user's capture; the routine is not decoded |
| ui music during voices ([289E]) | KEEP: the user's tests of the original |
| ui 243 / 252 repair of old web saves | KEEP: our own saves' compatibility, not the game |
| ui 548 the Emperor's canister frames backwards | KEEP |
| ui 631 THE END's fades (effect 0x22 not decoded) | KEEP: approximated by opacity; the effect is not decoded |
| ui 798, 860, 919, 1207, 1294, 1493, 1722, 2625 | KEEP: timings and transitions taken from the user's recordings or from a tick of 5 ms |
| ui 1861 veil / palette | KEEP |
| ui 2202 / 2203 the comm portrait's zoom | KEEP |
| ui `FLIPMENU` 'book' | **FIXED in pass 5**: af26 opens the book's menu with d33a (no flip); aeaf closes it with d2e2 (flip). Ours flipped both ways; now only on leaving |
| ui 3043 the edge the driver draws round a picture ([3919]) | KEEP |
| ui 3640 APPROXIMATION the side bands of the map's window | KEEP: a browser pointer cannot reach the screen's edge |

## Result

- **Fixed in this pass:** 6ebf (stopped troops restart when another leaves) and the equipment strip's layout; eight stale markers corrected and one dead helper removed.
- **Real gaps left open:** 6144 (the battle-arrival screen), the end of Chani's release (011cb, 9551), the troop's remark after MODIFY EQUIPMENT ends by another way, the book's menu flip, and from pass 3 the cockpit's look-ahead sprites (41ee / 4e37 / 41cc, need captures).
- **Nothing in the code now claims "not decoded" for something that is.** `NOT PORTED:` markers left: 19, each a redraw, a string, the saves, or one of the gaps above.
