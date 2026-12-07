# Baseline audit: what the port covers of the original program (2026-12-07)

Purpose: before the baseline is frozen (and the remaster goes to its own repo), find what of `DNCDPRG.EXE` nobody has looked at. Made by `tools/coverage.py`; rerun it any time:

    python3 -I tools/coverage.py DNCDPRG.EXE out.json web/assets/text/text_1_en.json

## What the numbers mean (read this first)
- A routine is **MENTIONED** if its address (as `seg000:xxxx`, a bare 4-digit hex address, or any address inside its span) appears in `web/game/*.js`, `tools/*`, or `docs/*.md`. It is **not** proof the routine is ported *correctly* (that is `docs/TESTING.md`), and an unmentioned routine may still be ported without a comment.
- Routines are found as targets of near calls plus the handlers in the menu, job and hour tables: 1294 routines, 62598 bytes. A scan cannot see code reached only by far calls or computed jumps, so the true count is a little higher.
- Round numbers and years are ignored as addresses. Expect a few percent noise either way.

## Headline
- Everything: 580 of 1280 routines mentioned (45%), 61% of the code bytes.
- Game logic (addresses below 0xA000): 475 of 761 routines (78% of bytes) mentioned. **192 routines over 12 bytes (8193 bytes) are not mentioned**: the list to triage, in the appendix. The ten biggest are triaged in docs/BASELINE_TRIAGE.md.
- Engine and platform code (0xA000 and up: drawing, sound, input, timers, decompression, DOS and mouse): 105 of 519 routines mentioned. Most of this is replaced by the browser and needs no port; it is listed for completeness, not as a gap.
- The scan skips this file (it lists every address) and the intro script block CS:0337-057F (data kept inside the code segment, whose bytes look like calls).

## By address block
| block | routines | mentioned | code bytes | bytes mentioned |
|---|---|---|---|---|
| 0000-0fff | 59 | 37 | 4065 | 87% |
| 1000-1fff | 88 | 54 | 4108 | 86% |
| 2000-2fff | 66 | 41 | 4099 | 82% |
| 3000-3fff | 69 | 44 | 4077 | 80% |
| 4000-4fff | 92 | 47 | 4138 | 66% |
| 5000-5fff | 85 | 44 | 4061 | 62% |
| 6000-6fff | 85 | 63 | 4215 | 80% |
| 7000-7fff | 69 | 43 | 3967 | 80% |
| 8000-8fff | 63 | 31 | 4129 | 70% |
| 9000-9fff | 85 | 71 | 4122 | 86% |
| a000-afff | 92 | 25 | 4069 | 51% |
| b000-bfff | 93 | 32 | 4106 | 43% |
| c000-cfff | 126 | 23 | 4065 | 26% |
| d000-dfff | 117 | 16 | 4125 | 26% |
| e000-efff | 65 | 8 | 4144 | 7% |
| f000-ffff | 26 | 1 | 1108 | 2% |

Blocks 0x0000-0x9FFF are the game's rules, story, screens and commands. 0xA000-0xFFFF is mostly the engine (graphics, sound, input), which is why it reads low.

## Player-reachable handlers with no mention (menu / hour tables), triaged by hand
| handler | table entry | verdict |
|---|---|---|
| 0F48 / 0F67 | menu ids 0xA5 / 0xA6: WAIT FOR EVENING / WAIT FOR MORNING | **PORTED DIFFERENTLY, see W1 below** |
| 0186B | id 0x98 SEE DUNE MAP (and 0x63) | covered: `go('map')` in ui.js |
| 042D9 / 042E9 | id 0xA7 TAKE AN ORNITHOPTER | covered: ui.js, flight code |
| 0A3F0 | id 0x9E Mixer Panel | covered: the Mixer screen in ui.js |
| 0D2E2 | id 0xA3 (ten menu rows share it) | 8 bytes, the handler of a greyed / inert row; nothing to port |
| 00EA6 | id 0x99 | **not triaged**: calls b2b9, 98e6, 181e then 0C108; needs its COMMAND1 string (run coverage.py with text_1_en.json) |
| 0283A / 0283E | ids 0xD7 / 0xD8 | **not triaged** (4 and 39 bytes) |
| 053F1, 08064, 080D9, 08763 | Dune Map menu ids 0x64, 0x50 / 0x58, 0x5C, 0x52 | **not triaged**: the Dune Map commands (contact, move, equipment); ui.js has these menus, address coverage unknown. 08763 is a hook called from the map refresh (5cdd) |
| 021BE | id 0x00 | a table header, not a command |
| 01DD3 / 01DD4 / 01DD7 | hour handlers with no work | 1-3 bytes: hours that do nothing (the JS lists only hours 3, 4, 8, 15) |
The hour table has 16 slots (one per hour of the day), and only hours 3, 4, 8 and 15 do work, as `tick()` already has.

## Candidate discrepancies found by this audit
**W1. WAIT FOR EVENING / MORNING use different hours in the web build.** The original (`0F48`, `0F67`, then `0F95` which advances `target - now` hours through the normal hour loop `0FD9`):
- WAIT FOR EVENING is offered when the hour of the day is below 12, and runs to hour **12** of the same day (`and al,0xF0; or al,0x0C`).
- WAIT FOR MORNING is offered when the hour is 11 or later, and runs to hour **0 of the next day** (`and al,0xF0; add ax,0x10`).
- When the hour is under 2 (evening) or 11-12 (morning) it first runs `0FB2` (a palette / sky step) with the clock + 2.
- At story phase 0x14 an extra 1000 is taken off `[DC5A]` (a timer).
The web's `Wait one hour` (ui.js, the `to = night ? 1 : 9` line) runs to hour 9 by day and to hour 1 at night, chosen by the palette's `isNight()`. Either the web build was tuned to a DOSBox capture I cannot see, or it is a stand-in. **To settle in DOSBox:** note the clock before and after WAIT FOR EVENING at, say, hour 3, and WAIT FOR MORNING at hour 13. Not changed yet.

## Method limits
- A routine mentioned only in a doc is "known about", not "ported".
- Table-driven code (job handlers CS:6C26, hour handlers CS:1DB3, menu tables DS:20D8-221E) is scanned; other tables (event scripts, text, conditions) are data and already covered by `tools/*.py`.
- Triage of the appendix needs the strings and saves only the Mac has: the next step is to run `coverage.py` there with `text_1_en.json` so menu ids carry their names.

## Appendix: unmentioned game-logic routines over 12 bytes, biggest first
`size  address  (callers; ported callers = a hole inside code that is already ported)`
- 157  784c  (1 caller, ported callers: 76bc)
- 144  813e  (1 caller, ported callers: 5553)
- 132  40fe  (1 caller, ported callers: 57e5)
- 128  4b5f  (1 caller)
- 122  43e3  (1 caller)
- 114  5c03  (1 caller)
- 114  9c54  (1 caller)
- 109  3e13  (3 callers, ported callers: 3be9, 3be9, 3be9)
- 109  41ee  (1 caller, ported callers: af0d)
- 102  4bdf  (2 callers)
-  98  0ea6  (0 callers)
-  96  3af9  (2 callers, ported callers: 9387, 9f9e)
-  95  80df  (2 callers)
-  95  852d  (1 caller)
-  94  5216  (1 caller, ported callers: 693b)
-  94  61d3  (1 caller, ported callers: 7e3d)
-  91  5692  (1 caller)
-  89  56ed  (2 callers)
-  89  617a  (1 caller)
-  86  4e37  (1 caller, ported callers: 6827)
-  85  8ed3  (1 caller, ported callers: 8e16)
-  84  563e  (1 caller, ported callers: 542f)
-  84  8fd1  (1 caller)
-  83  88f1  (4 callers, ported callers: 88af, 9f9e)
-  80  605c  (1 caller, ported callers: 600e)
-  80  9cc6  (1 caller)
-  78  4a6a  (1 caller, ported callers: 2a51)
-  77  4da0  (1 caller)
-  76  3e80  (1 caller)
-  76  60ac  (1 caller, ported callers: 600e)
-  75  5f2e  (1 caller)
-  74  589a  (1 caller, ported callers: 6fb0)
-  74  58fa  (5 callers, ported callers: 1399, 5c75, 5fa5)
-  74  8256  (1 caller)
-  72  8064  (0 callers)
-  69  5746  (1 caller)
-  69  7dd9  (1 caller, ported callers: 7cbb)
-  65  5ee4  (1 caller, ported callers: 600e)
-  64  0f08  (1 caller)
-  61  0a90  (1 caller, ported callers: 348a)
-  61  2d74  (2 callers, ported callers: 2dbf, 2dd3)
-  61  81d7  (3 callers)
-  61  9d2d  (2 callers, ported callers: 9dba, 9dba)
-  60  2865  (1 caller)
-  60  2ebf  (1 caller, ported callers: a03f)
-  60  4d1b  (1 caller, ported callers: 4707)
-  60  5584  (1 caller, ported callers: 542f)
-  60  747a  (1 caller, ported callers: 32c7)
-  59  5bb0  (1 caller, ported callers: 5a1a)
-  57  5605  (2 callers, ported callers: 542f)
-  57  5d95  (1 caller, ported callers: 0683)
-  57  8865  (4 callers, ported callers: 78e9, 78e9, 78e9)
-  55  27c9  (1 caller)
-  54  37b5  (1 caller)
-  54  6946  (2 callers, ported callers: 5c75, 5c75)
-  53  1bb2  (2 callers)
-  53  7f2a  (1 caller)
-  52  21be  (0 callers)
-  52  2795  (2 callers, ported callers: 2566)
-  51  57b2  (1 caller)
-  50  3ecc  (1 caller, ported callers: 002a)
-  49  908c  (3 callers, ported callers: 99da, 9dba, 9dba)
-  48  19df  (2 callers, ported callers: 1948, 1948)
-  48  636a  (1 caller)
-  47  186b  (2 callers, ported callers: 50ea)
-  47  7fd5  (1 caller, ported callers: b6eb)
-  46  0f67  (0 callers)
-  46  33d9  (1 caller, ported callers: 33be)
-  46  82da  (2 callers, ported callers: 6a35, 8214)
-  45  3642  (1 caller, ported callers: 72b0)
-  45  639a  (1 caller)
-  44  7c63  (3 callers, ported callers: 780a, 7c02)
-  44  9060  (1 caller)
-  42  2b00  (1 caller, ported callers: 34a5)
-  41  2aaf  (1 caller, ported callers: 34a5)
-  40  55dd  (1 caller, ported callers: 55c0)
-  39  283e  (0 callers)
-  39  578b  (2 callers)
-  38  3407  (1 caller, ported callers: 6f78)
-  38  64ef  (2 callers, ported callers: 64b2, 64b2)
-  38  9d94  (3 callers, ported callers: 9dba, 9dba)
-  37  1a62  (1 caller)
-  37  1aa0  (1 caller, ported callers: 107b)
-  37  5aae  (1 caller)
-  36  28bd  (1 caller)
-  36  4ded  (1 caller)
-  36  7db5  (1 caller, ported callers: a0f1)
-  35  1aea  (1 caller, ported callers: 107b)
-  35  62a6  (4 callers, ported callers: 45de, 600e, 78e9)
-  35  82b7  (2 callers, ported callers: 8214, 8214)
-  34  2773  (1 caller, ported callers: 28e4)
-  34  9c2d  (1 caller, ported callers: 9bbf)
-  33  6231  (3 callers, ported callers: 6252)
-  32  3365  (1 caller)
-  31  3df4  (2 callers, ported callers: 3d83, 3d83)
-  31  5b6e  (1 caller)
-  31  627e  (2 callers, ported callers: 6252)
-  31  7e1e  (2 callers, ported callers: 7c02, 7d0c)
-  30  0802  (1 caller, ported callers: 0820)
-  30  0f48  (0 callers)
-  30  281c  (1 caller)
-  29  0f95  (1 caller)
-  29  1de1  (1 caller)
-  29  301a  (1 caller)
-  29  634d  (1 caller, ported callers: 633b)
-  29  63c7  (2 callers)
-  28  62d6  (7 callers, ported callers: 445d, 4a1a, 4f0c)
-  28  8dfa  (1 caller)
-  27  0a23  (1 caller)
-  27  0cf2  (1 caller)
-  27  3971  (6 callers, ported callers: 0d45, 0d4d, 0fb2)
-  27  4d00  (4 callers, ported callers: 18ba, 4707)
-  27  4d84  (1 caller, ported callers: 4a00)
-  27  68eb  (19 callers, ported callers: 1707, 5982, 62f2)
-  26  491d  (1 caller)
-  25  3a7c  (1 caller, ported callers: 05c0)
-  25  5d1d  (1 caller, ported callers: 4586)
-  25  9d7b  (1 caller)
-  24  1848  (1 caller)
-  24  4082  (1 caller, ported callers: 5553)
-  24  5beb  (6 callers, ported callers: 5406, 5c75, 5c75)
-  24  7298  (1 caller, ported callers: 71ef)
-  24  7386  (1 caller, ported callers: 36ee)
-  24  7bc8  (1 caller, ported callers: 74b6)
-  24  8a23  (2 callers, ported callers: 8944, 9b09)
-  23  82a0  (3 callers, ported callers: 5944, 5adf)
-  23  9d16  (1 caller, ported callers: 9bbf)
-  22  105b  (1 caller, ported callers: 100b)
-  22  1b0d  (1 caller, ported callers: d815)
-  22  49ea  (2 callers, ported callers: 42f1, 50ea)
-  22  58e4  (1 caller, ported callers: 542f)
-  22  7ba3  (1 caller, ported callers: 7c02)
-  22  7efb  (3 callers, ported callers: 78e9, 7c02, 7cbb)
-  21  4965  (1 caller, ported callers: 50a5)
-  21  4b16  (1 caller, ported callers: 0683)
-  21  4d57  (2 callers)
-  21  53f1  (0 callers)
-  21  80ac  (2 callers)
-  21  8850  (1 caller)
-  21  9f1c  (1 caller, ported callers: 9efd)
-  20  137e  (1 caller, ported callers: 1134)
-  20  1a87  (1 caller, ported callers: 776d)
-  20  275f  (2 callers)
-  20  28a1  (1 caller, ported callers: 294c)
-  20  4271  (1 caller)
-  20  5f91  (1 caller)
-  20  8ddc  (1 caller)
-  19  40e6  (1 caller, ported callers: 2566)
-  19  9f8b  (2 callers, ported callers: 94f3, 956d)
-  18  0086  (1 caller, ported callers: 375a)
-  18  0d33  (1 caller)
-  18  280a  (1 caller, ported callers: 693b)
-  18  38a2  (1 caller, ported callers: 0683)
-  18  395f  (1 caller, ported callers: 0fb2)
-  18  41cc  (1 caller, ported callers: 4182)
-  18  490a  (1 caller)
-  18  6c34  (1 caller, ported callers: ceec)
-  17  1823  (1 caller, ported callers: 181e)
-  17  274e  (1 caller)
-  17  33ad  (2 callers, ported callers: 338d, 338d)
-  17  40d5  (1 caller, ported callers: 4707)
-  17  4647  (1 caller, ported callers: 0169)
-  17  80c8  (2 callers)
-  17  889e  (1 caller, ported callers: 9f9e)
-  17  9d6a  (1 caller, ported callers: 79ee)
-  16  38f1  (1 caller, ported callers: 021c)
-  16  3ae9  (4 callers, ported callers: 39e6, b3cc)
-  16  42d9  (1 caller)
-  16  4a5a  (1 caller, ported callers: 37f4)
-  16  4b2b  (2 callers, ported callers: 4aeb, 4aeb)
-  16  79de  (4 callers, ported callers: 5406, 5c75, 7b36)
-  16  7b1b  (7 callers, ported callers: 0d8e, 78e9, 79ee)
-  16  88e1  (1 caller)
-  15  1834  (3 callers, ported callers: 2dd3, 9387, 9836)
-  15  1ad1  (2 callers, ported callers: bdfa)
-  15  4d75  (1 caller, ported callers: 6770)
-  15  5973  (1 caller, ported callers: 708a)
-  15  5f79  (4 callers, ported callers: 5406, 5c75, 7b36)
-  15  88d2  (1 caller, ported callers: 93df)
-  14  2db1  (2 callers, ported callers: 13c8, 93df)
-  14  5860  (1 caller, ported callers: 6f78)
-  14  6f48  (2 callers, ported callers: 758d, 7711)
-  14  7ee2  (2 callers, ported callers: 7ea6, 7ea6)
-  14  8004  (1 caller)
-  13  0a16  (1 caller, ported callers: 0309)
-  13  29e1  (1 caller, ported callers: 9dba)
-  13  2eb2  (2 callers, ported callers: 294c, 4707)
-  13  4937  (2 callers, ported callers: 0683)
-  13  49dd  (1 caller, ported callers: d574)
-  13  62c9  (4 callers, ported callers: 49a4, 5d50, 5dce)
-  13  7be0  (3 callers, ported callers: 7cbb)
-  13  8763  (1 caller, ported callers: 5c75)
