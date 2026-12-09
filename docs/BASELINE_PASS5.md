# Baseline audit, pass 5: the open gaps (2026-12-09)

| gap | result |
|---|---|
| 6144 / [46D9] = 6 (battle lost at Paul's place) | 6144 is only the tide `[FD]` (already ported). The missing part was the death 'captured in battle' that the main loop plays (d841 -> 0d8e): **ported** (ui: `extra.battleScreen` taken like `gameOverEv`). Tested in node: `attackLost` at Paul's place sets 6; a pending 4 at the hourly check becomes 6 and no end-of-battle notice is raised (1b90). |
| Chani's release end (011cb, 9551) | 011cb was already ported (`chaniFree`); 9551 **ported** (`chaniStays`: Stay here to Chani adds 0x10 to [F9]). Tested in node: +16 with troops held at her sietch in phase 0x5D, 0 otherwise. |
| the troop's remark after equipment (7dbd) | **ported**: said whichever way the equipment mode ends and after a search that took a kit, work check first (7d81). |
| the book's menu flip | **ported**: opened with d33a (no flip), closed with d2e2 (flip). |
| 6ebf (pass 4) | re-tested in node: a troop stopped for low spirits (+12 bit 0x10) restarts when another troop at its place sets off. |
| 20 uncited routines (pass 2 / 3) | the addresses are now in the code comments (7fd5, 8004, 33d9, 3407, 64ef, 1de1, 4082, 105b, 1b0d, 7efb, 7be0, 4965, 53f1, 395f, 33ad, 3365, 80c8, 3ae9, 42d9, 852d, 5216, 5d95). |

## Still open

- **Military training "can't start it right now"** (dialogue 122, line 33, condition 521: `+10` bit 0x100 clear and 0x20 clear, job not 1-2 and not 6). Traced: the bit is set when a job is given (6aed-6afb; job 4's check, table 6bf5, is a plain `ret` = can work), cleared only there (6af1), by contact end (7b7c keeps 0x3F0) and by the spice / training hours (70c0 / 71f2 clear 0x200 only). In node, a troop given job 4 keeps 0x100 for 120 hours on three saves (SPY_D17, BEFORE_SHIP, ATK_D18). It could not be reproduced from the code: the likely cause is a troop in the user's own save whose flag was left clear by an older version of our code. Needs the user's save (read only, with their approval) to confirm.
- The cockpit's look-ahead sprites (41ee / 4e37 / 41cc): captures of the original needed.
- The handcuff voice (PO3FAI): not checked by ear.
