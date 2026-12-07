# Status audit (2026-12-04)

The hourly and daily update is ported and matches the game byte for byte: tools/emu_sweep.sh over the five saves x 24 hours (285 runs) and
tools/emu_cases.sh (raids, spies, attacks, plants, wind-traps, merges: 342 runs) give 0 bytes different in state, map and random seeds.
What is still open in the simulation itself:
- seg000:841f (the equipment trip) is ported (kitTrip / searchKit / kitSource) and was re-read against the code on 2026-12-07: the arrival test
  (83a7-83ba: job low bits 3 after the 5 / 6 fix-up), the free-kit check (7f27), the take and the walk home all agree. Still stand-in: the
  old g.extra.equip screen for web saves; the figure's screen calls (6917 / c58a / 5ed0 / c6ad) are display only.
- seg000:85cc (a full Fremen list on arrival) is ported as fullList: out of the list again (858c), the first troop out of the fight (+3 bit 0x20,
  not Harkonnen) is disbanded (66b1), then listed again (851f). Synthetic test only: not yet compared with the game in tools/emu_cases.sh.
- [1954] is not 'the troop travelling with Paul': it is the troop in contact on the Dune Map (set by 5a03 / 8747 / 86ba, cleared by 8751 -> 875b and by
  the map closing, 5adf). 6ced skips its walk while it is set. Ported as g.contact, set from the UI's render (V.mp.troop) so it lasts as long as the box
  does; core.js troopHour skips the step. Not yet seen in the real game: that a troop in contact stands still while hours pass on the map.
- MODELs: skill names by ability (SKILL thresholds), travelHours (still used for worm rides and the "flew to" note).
The larger gaps are now the player's commands that change the state (troop menu, equipment, orders, recruiting details), checked one by
one against their routines, then combat's screen (7317) and worm riding.

# What the playthrough gave the decode, and what is still open (day 29)

## Ready to build into the prototype (data is enough)
- Story: phase machine confirmed in the real game: phase 92 -> 93 (epidemic arc started) -> 96 (chapter 24, after Chani cured everyone). Dialogue chains (Duncan's shipment: Talk x3, Accept, bring him to the comms room, reply message "next shipment 5 days"), vision/call scenes after time jumps.
- Sietch table (70 records, positions verified on screen: y = 5.0*signed byte4, x ~6.25*byte3; hover names matched the table 8 of 9), troop table, equipment inventory per sietch, spice stocks (w[0xA0]/w[0xA8], units of 10 kg), charisma byte/2.
- UI behaviour: Dune Map menus (Contact troops, Move troop = 1 destination for army, 3 for prospectors, See spice density, Find prospectors), troop menu (Ask info / Change occupation / Modify equipment / Move / Cut contact), recruiting chain, equipment strip click-to-move, globe stats (red = Atreides).
- Economy rules seen: spice troops cannot mine an unprospected field; prospectors must be sent to grey fields; troops report production; espionage only enables near a fortress.
- Navigation/automation tools: goto.sh, dk.sh, snap.sh (reusable for any future capture).

## Gaps (need more play or targeted code reading)
1. DONE day 29 (see STATE.md round 7): troop record layout (pointer, men/10, motivation, abilities, day, output). Still open: skill NAME thresholds (Novice..Expert), the +10/+12 equipment bit meanings, the job nibble table. Previously: only seen 0x00/0x10 spice, 0x04 army, 0x26 ordered army, 0x18 ecology, 0x11/0x01 prospectors; skill and motivation fields not located in the 27-byte troop record.
2. Production formula: spice per troop, per harvester, depletion rate (we saw production 0 -> 30 only).
3. Combat: no fortress attack done yet (espionage report, battle resolution, atomics, the assault trigger at phase 100).
4. Prospecting: how a field turns "prospected" and the spice density values per field (the density map is drawn from data I have not decoded).
5. Smuggler/village buy menu and prices, the Duncan bill.
6. Ecology: bulbs from Kynes, vegetation spread rule.
7. Time costs: each flight/menu burns hours; how the daily update moves troops and spice.
8. Unknown job bytes and the Harkonnen troop AI.

## Suggested order
(1) decode the troop record and occupation bits from the saves I now have (S1 day 15, S2 day 29, backups of days 17/19/23/27), (2) the spice-field table behind the density map, (3) the daily update routine in DNCDPRG.lst, (4) combat once I have a battle capture.

## Dune Map and spice density window (decoded Dec 2026)
- Window: seg000:5406-5575 opens it (frame ONMAP 141 at (75,15), interior (80,22) 160x89). It loads MAP2 (resource 0x3a, the field-region map, one field id per byte) and draws it with map_draw_zoomed_globe -> b714 / b7d2: one pixel per byte, one table row per screen row, centred on [197c] (x word) / [197e] (row), the row clamped so the window reaches row 88 each way; short rows near a pole are centred (the dashed arc).
- Colours: seg000:57e5 builds a 256-byte table, default 0x70 (undiscovered); per sietch (not hidden) at its field id (+0x10): 0x75 discovered, 0x50 + density>>4 prospected. Mode [4722] (click the label, 5970) is TROOP OCCUPATION: 583f / callback 5728 count troops at each field by job (spice 0-3 except 2, army 4-7, ecology 8+) and pick a colour per combination (table 588b).
- Icons: 5dce/5e42 choose the icon by the sietch area byte (+8): ICONES 0x3a + (area <0x20 sietch, 0x20 palace, <0x28 village, <0x30 fort, else Harkonnen palace); on the main map the same choice starts at ONMAP 0x7a.
- Main map extras found, not yet ported: 633b scans map bytes with flag 0x10 and draws the vegetation sprites ONMAP 0x78/0x79 every 4 pixels (the green of ecology); 6314 draws ICONES 0x4c at the player's position; 62f2 draws 0x36 for a troop being followed.
- Troop figures: 6770-68ae (tables DS:16b6, 179c, 18bf) - now animated in the web map (one frame per quarter second).

## Combat's screen: seg000:7317 = MASSIVE ATTACK (decoded 2026-12-07)
- Reached by the command table DS:21BA.. (pairs id, handler; found at image offset 0x1168a): id 0x9A -> 7317 (MASSIVE ATTACK = COMMAND1[0x99]), id 0x9B -> 0FC5
  (FIGHT FOR A WHOLE DAY, not decoded), 0xA8 -> 42D1 CALL A WORM. Offered at a place with a battle there ([2B]) - FLIGHT.md.
- What it does (ported as Game.massiveAttack, core.js): [473A] = 1; 33be (strengths [94] / [96] / [9C]); [98] / [9A] = [94] / [96]; ONE e3cc roll against [9C] picks the
  strikers for the whole action (below it the attackers: 7419 -> 73ef for every listed troop with +3 == 6, or victory 7429 when [94] = 0; else the Harkonnens: 7516 -> 751d);
  up to 16 rounds, each 33be then the strike over the place's list (6603), ending when [94] or [96] is 0 as it was at the round's start; 33be again, [98] / [9A] -= [94] / [96]
  (the strength each side lost); 20 steps of e3b7 (mask 0x201) -> [485D] = 0x0B / 0x11, then ddb0 = a WAIT of 0x28 or 0x2A ticks of 5 ms (not a draw; a click ends it; what reads [485D] is not found: it lies by the sprite object at DS:4860); [473A] = 0; 1b8d redraws.
- attackHour's two halves are now attackerStrikes (73ef) and harkonnenStrikes (751d) so the hour and MASSIVE ATTACK share them (old == new on a staged battle).
- FIGHT FOR A WHOLE DAY (0FC5, id 0x9B), decoded the same day: cx = 16; each pass is fd9 with cx = 1 ([46DA] = 1, b2be only clears [2788], [2] + 1, 1b23 = the hour's work, which
  is Game.tick), then `cmp [2B],0; loopne`: up to 16 hours, ending as soon as [2B] = 0; the first hour is always taken; then fa7 redraws. Ported as Game.fightDay.
- The battle check after every hour (1b8d -> 1bec -> 503c) is ported as battleCheck / battleAt: [2B] = 0, then 1 when the place is under attack (+0A bit 2) or Atreides job 6 troops
  are still fighting there; a fort the Atreides took (5d36) leaves it 0; Harkonnens with no attacker left: screen [46D9] = 4 (Paul shot). When it falls to 0: [473B] bit 0 (b21).
  MASSIVE ATTACK ends through the same check (jmp 1b8d). ui.js's shotOnArrival is the same 503c written for the landing; it could call battleAt.
- Closed on 2026-12-07 (second pass):
  * ddb0 is a wait routine (e270 / e283 only save and restore registers), so the 'battle picture' is 20 waits of ~0.2 s with [485D] toggled; frames come back as {ticks, attr}.
  * 6144 -> 60f8 (callback 6155 over the place's list) is the TIDE of the battle, [FD] = (0x80 + (F - H) x 128 / max(F, H)) | 1, F = Fremen attackers' men / (men + blows taken +0E) x 256,
    H = Harkonnen men / (men + blows dealt +0C) x 256. Ported as battleTide, called from 503c in both attack branches.
  * The raid on the place Paul is at (1ffa-2010): [6] equal to the place's id puts Paul in its room 1 ([4] = 1 | area << 8), [0B] = 1, [473B] |= 1, [2B] = 1, 6144. Ported in raidHour.
  * [98] / [9A] are read by text: story lines print them with the {92} word code ({92}{98}), which fmtText already does; which lines use them is in the dialogue data (not here).
  * Menu: 2f13-2f3b builds the place's list with a battle as SEE DUNE MAP, MASSIVE ATTACK, FIGHT FOR A WHOLE DAY, CALL A WORM (greyed before phase 0x4F), no ornithopter or Enter; done in ui.js.
- STILL OPEN: what the [46D9] screens draw (4: Paul shot; 6: the battle screen; 1bfa-1c01 turns a pending 4 into 6; the main dispatcher at 0d8c / 2b2a reads it) and the 20 waits' effect
  ([485D]); the map marker 5d50; the web has no screen for the battle at all yet (the hour passes, the flag and the tide are kept); who reads [FD] (only written in the code found).
