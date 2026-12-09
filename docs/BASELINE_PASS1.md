# Baseline audit, pass 1: the coverage scan re-run (2026-12-09)

Re-run of `tools/coverage.py` (against `DNCDPRG.EXE` from the CD, with COMMAND1 names) after the work of 7-9 December, diffed against the 7 December result in docs/BASELINE.md. Same meaning of "mentioned" as there: an address of the routine appears in `web/game/*.js`, `tools/*` or `docs/*.md`. That is a map of where nobody has looked, not proof that a mentioned routine is complete (passes 3-4 test that).

**One change to the tool:** it now skips every `docs/BASELINE*.md` (not only BASELINE.md), so a routine listed here as a gap is not counted as mentioned by being listed. The 7 December numbers also counted BASELINE_TRIAGE.md, so the "now" column is slightly stricter than a like-for-like re-run.

## Headline

| | 7 Dec | now |
|---|---|---|
| all routines mentioned | 580 of 1280 (45%) | 758 of 1280 (59%) |
| code bytes mentioned | 61% | 73% |
| game logic (below 0xA000) mentioned | 475 of 761 (78% of bytes) | 593 of 761 (90% of bytes) |
| game-logic routines over 12 bytes not mentioned | 192 (8193 bytes) | **98 (3772 bytes)** |
| engine and platform (0xA000 and up) mentioned | 105 of 519 | 165 of 519 |

Of the 192 unmentioned game-logic routines on 7 December, **95** are now mentioned and 97 remain. One entry on the new list was not on the old one: 78e9 (245 bytes).

## By address block

| block | routines | mentioned | bytes mentioned |
|---|---|---|---|
| 0000-0fff | 59 | 43 | 95% |
| 1000-1fff | 88 | 58 | 90% |
| 2000-2fff | 66 | 64 | 98% |
| 3000-3fff | 69 | 53 | 87% |
| 4000-4fff | 92 | 61 | 78% |
| 5000-5fff | 85 | 59 | 85% |
| 6000-6fff | 85 | 77 | 96% |
| 7000-7fff | 69 | 59 | 90% |
| 8000-8fff | 63 | 46 | 90% |
| 9000-9fff | 85 | 73 | 89% |
| a000-afff | 92 | 33 | 60% |
| b000-bfff | 93 | 45 | 58% |
| c000-cfff | 126 | 29 | 31% |
| d000-dfff | 117 | 46 | 60% |
| e000-efff | 65 | 11 | 13% |
| f000-ffff | 26 | 1 | 3% |

## The unmentioned game-logic routines over 12 bytes (98), biggest first

`size  address  callers  [menu / hour table entry or command, if it is one]  (old = on the 7 Dec list)` - pass 2 triages these (logic / display / engine).

- 245  78e9  1 caller  (NEW)
- 132  40fe  1 caller  (old)
- 122  43e3  1 caller  (old)
- 114  9c54  1 caller  (old)
- 109  3e13  3 callers  (old)
- 109  41ee  1 caller  (old)
-  95  852d  1 caller  (old)
-  94  5216  1 caller  (old)
-  86  4e37  1 caller  (old)
-  80  9cc6  1 caller  (old)
-  78  4a6a  1 caller  (old)
-  77  4da0  1 caller  (old)
-  76  3e80  1 caller  (old)
-  74  589a  1 caller  (old)
-  65  5ee4  1 caller  (old)
-  61  0a90  1 caller  (old)
-  61  2d74  2 callers  (old)
-  57  5d95  1 caller  (old)
-  57  8865  4 callers  (old)
-  50  3ecc  1 caller  (old)
-  49  908c  3 callers  (old)
-  48  19df  2 callers  (old)
-  47  7fd5  1 caller  (old)
-  46  33d9  1 caller  (old)
-  45  3642  1 caller  (old)
-  44  9060  1 caller  (old)
-  40  55dd  1 caller  (old)
-  39  578b  2 callers  (old)
-  38  3407  1 caller  (old)
-  38  64ef  2 callers  (old)
-  38  9d94  3 callers  (old)
-  37  1a62  1 caller  (old)
-  37  1aa0  1 caller  (old)
-  35  1aea  1 caller  (old)
-  35  62a6  4 callers  (old)
-  35  82b7  2 callers  (old)
-  34  9c2d  1 caller  (old)
-  32  3365  1 caller  (old)
-  31  5b6e  1 caller  (old)
-  30  0802  1 caller  (old)
-  29  1de1  1 caller  (old)
-  29  301a  1 caller  (old)
-  28  62d6  7 callers  (old)
-  28  8dfa  1 caller  (old)
-  27  0a23  1 caller  (old)
-  27  0cf2  1 caller  (old)
-  27  3971  6 callers  (old)
-  27  4d84  1 caller  (old)
-  25  5d1d  1 caller  (old)
-  25  9d7b  1 caller  (old)
-  24  1848  1 caller  (old)
-  24  4082  1 caller  (old)
-  24  5beb  6 callers  (old)
-  24  8a23  2 callers  (old)
-  23  9d16  1 caller  (old)
-  22  105b  1 caller  (old)
-  22  1b0d  1 caller  (old)
-  22  49ea  2 callers  (old)
-  22  58e4  1 caller  (old)
-  22  7ba3  1 caller  (old)
-  22  7efb  3 callers  (old)
-  21  4965  1 caller  (old)
-  21  4b16  1 caller  (old)
-  21  53f1  0 callers  [command SEE SPICE DENSITY; table menu DS:20FE (id 64)]  (old)
-  21  8850  1 caller  (old)
-  21  9f1c  1 caller  (old)
-  20  137e  1 caller  (old)
-  20  1a87  1 caller  (old)
-  20  5f91  1 caller  (old)
-  20  8ddc  1 caller  (old)
-  18  0086  1 caller  (old)
-  18  38a2  1 caller  (old)
-  18  395f  1 caller  (old)
-  18  41cc  1 caller  (old)
-  18  490a  1 caller  (old)
-  18  6c34  1 caller  (old)
-  17  1823  1 caller  (old)
-  17  33ad  2 callers  (old)
-  17  4647  1 caller  (old)
-  17  80c8  2 callers  (old)
-  17  889e  1 caller  (old)
-  17  9d6a  1 caller  (old)
-  16  3ae9  4 callers  (old)
-  16  42d9  1 caller  [command TAKE AN ORNITHOPTER; table menu DS:2102 (id A7)]  (old)
-  16  4a5a  1 caller  (old)
-  16  4b2b  2 callers  (old)
-  16  88e1  1 caller  (old)
-  15  1ad1  2 callers  (old)
-  15  4d75  1 caller  (old)
-  15  5973  1 caller  (old)
-  15  88d2  1 caller  (old)
-  14  5860  1 caller  (old)
-  14  7ee2  2 callers  (old)
-  14  8004  1 caller  (old)
-  13  0a16  1 caller  (old)
-  13  49dd  1 caller  (old)
-  13  62c9  4 callers  (old)
-  13  7be0  3 callers  (old)

## Unmentioned routines the player can reach from a menu or hour table (any size): 5

- 1dd3  (1 bytes)   table hour handlers CS:1DB3 [0], hour handlers CS:1DB3 [10], hour handlers CS:1DB3 [11], hour handlers CS:1DB3 [12], hour handlers CS:1DB3 [13], hour handlers CS:1DB3 [14], hour handlers CS:1DB3 [1], hour handlers CS:1DB3 [2], hour handlers CS:1DB3 [5], hour handlers CS:1DB3 [6], hour handlers CS:1DB3 [7], hour handlers CS:1DB3 [9]
- 1dd4  (3 bytes)   table hour handlers CS:1DB3 [3]
- 1dd7  (3 bytes)   table hour handlers CS:1DB3 [4]
- 42d9  (16 bytes)  command TAKE AN ORNITHOPTER table menu DS:2102 (id A7)
- 53f1  (21 bytes)  command SEE SPICE DENSITY table menu DS:20FE (id 64)

## Next: pass 2
Triage each entry above by reading its listing and its callers: LOGIC GAP (the original does something the port does not), DISPLAY (drawing or hit-testing the port does its own way), or ENGINE (platform plumbing). The 95 resolved items from 7 Dec need no action. Record the verdicts in docs/BASELINE_TRIAGE.md.
