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

- **Military training "can't start it right now"** (dialogue 122, line 33, condition 521: `+10` bit 0x100 clear). The user's save (read with their approval, 2026-12-09) held six troops at one place (former spies, now at job 4) without 0x100, while the game always sets it at a job set (6ad4 / 6afb) and clears it only at the next one (6af1). No routine of the port clears it (checked: arrive / settle, the attack win, contact end 7b7c, the daily training, the departure restart 6ebf, job refusal, 120 simulated hours on four saves), so an older version of the port left them so. `repairCanWork` sets the flag once on load for rallied troops at jobs 4, 5, 6 (not mining, prospecting or ecology, whose flag is a real condition).
- The cockpit's look-ahead sprites (41ee / 4e37 / 41cc): captured 2026-12-10 from the original (DOSBox, save Log 2 day 19, 9:00, flight from the palace-side sietch to a sietch four icons away; screencapture of the window plus stills every 3 s, kept in source_assets/compare/cockpit_rec, not in git). 32 stills of the flight show only the clip chain (dunes) and the small map; no place sprite is drawn on the horizon until the arrival clip (rock rising from the right edge, then the sietch with the ornithopter: ported, ee084ea). 41e1 writes [1968]/[196A]/[196C] but no routine reads them by absolute address (only 4e12's return in AX), so whatever they feed is not on screen in flight: nothing to port from this capture. Still open: the 4e12 case on foot (a place a few columns beside Paul in the open), which needs a capture standing beside a sietch.
- The handcuff voice (PO3FAI): not checked by ear.
