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
