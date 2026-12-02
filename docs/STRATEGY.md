# Strategy: running the war, the spice and the story (Cryo Dune, CD)

Goal: keep paying the Emperor in spice, keep the economy healthy, grow and arm an army, find and take Harkonnen fortresses, and finish the final assault on the Harkonnen palace. Built from (1) what players wrote online, (2) the game's own code and save data, (3) what I measured in the real game. Confidence is marked: **[src]** a source says so, **[code]** read from the game's data, **[seen]** I watched it in the game, **[guess]** not verified.

## 1. What the sources say

Web access was patchy: speedrun.com (403), the fandom wiki (402), usul.net (expired certificate) and TCRF (526) did not load. Read: the [Let's Play Archive, Dune part 9](https://lparchive.org/Dune/Update%2009) and the [Adventure Gamer playthrough of Dune](https://advgamer.blogspot.com/2017/04/dune-rendezvous-with-fremen-won.html). Search snippets of the fandom wiki, a speedrun guide and the [PC Gamer retrospective](https://www.pcgamer.com/uk/saturday-crapshoot-dune/) agree with them. Treat all of this as player reports.

- Troop jobs: espionage, attack (army), ecology, prospecting, harvesting (spice) **[src]**. Troops improve in their chosen job by doing it (miners by mining, prospectors by prospecting in many sietches) **[src]**.
- Spice: the Emperor demands shipments; they stay around 10% or less of the stock (about 9000 to 10000 kg late on) **[src]**. Duncan can send smaller or larger loads to change how often the Emperor asks **[src]**. Spice also buys mining and military equipment from smugglers **[src]**. Late in the game production was about 5150 per day with a 185950 kg stock **[src]**.
- Ecology: two troops on ecology were enough; plants spread slowly (20+ days for little change) and need a sietch with a water-trap **[src]**; vegetation also destroys spice fields **[src]**.
- Spying: the espionage option is greyed when no fortress is near. A spy finds a fortress and reports troops and weapons in words ("they might be dangerous" = weak enough to attack, "they ARE dangerous" = too strong). Weak spies left too long are captured, and an attack on that fortress frees them **[src]**.
- Attacking: switch the spy to attack and move other troops in. Save first. Send 4 to 5 Expert-skill troops (Gurney trains them) with good weapons. Being present raises morale, but if you lose while present you die. Battle options: "massive attack" and "fight for a whole day". Losers are captured, not killed; lasers did the job after a failed unarmed wave. A captured fortress is turned into a sietch over time, and those troops are busy until then **[src]**.
- Weapons: crysknives (plentiful), laser guns, weirding modules (better than lasers), atomics (looted from fortresses, not bought) **[src]**.
- Final assault: Thufir says to gather the key people (Thufir, Stilgar, Chani, Jessica, Gurney) in the sietch nearest the palace. The palace shield needs atomics: at least 10,000 men in the three closest sietches, every troop carrying atomics (one player had 10+ atomic troops of 1200 to 1800 men). Stilgar asks to launch; the palace falls **[src]**. The Adventure Gamer run reached the assault on day 66 **[src]**. One comment says converting the palace to a sietch while you are away skips the final scene **[guess]**.
- Entering the Harkonnen house too early ends the game **[src, TCRF snippet]**.

## 2. What the game's own data says

- Spice stocks are 16-bit words at `w[0xA0]` (Atreides) and `w[0xA8]` (Harkonnen) in units of 10 kg **[code]**. Day 15: 12930 kg vs 4130 kg. Day 17 after the shipment: 12200 kg vs 4220 kg **[seen]**. (+about 3190 kg of production in 2.5 days minus the 3920 kg shipment gives roughly 1,270 kg/day.)
- The Emperor's shipment: demand 3920 kg on day 17 (stock 15920 kg, about 25%), "next shipment will be 5 days from now" **[seen]**. Duncan's chain: "Talk to me" x3, then Accept, then bring Duncan to the comms room; the reply message arrives; shipment state `w[0x4E]` 2822 -> 513 **[seen]**. The story phase did NOT change (still 92).
- Charisma `[0x29]` = byte/2: 45 on day 15, 43 on day 17 **[seen]**; capped at 200 in the code; raised by story events (+20 at phase 44) **[code]**. The Water of Life needed charisma 50 or more (docs/STORY.md) **[code]**.
- Troop records `DS:08AA` (27 bytes): job byte at +3: `0x04` army, `0x10` spice, `0x00` default (reports as spice), `0x80` rallied but idle, `0x8C` the 22 Harkonnen troops **[code + seen]**. Skill step ("Novice") sets other bits (0x26, 0x11) **[seen]**.
- Day-15 distribution of the 15 rallied troops **[code]**: 7 spice (the near sietches Carthag-Tuek/Harg, Tuono-Tabr/Tuek, Habbanya-Tabr/Timin/Tuek), 5 army already trained (Ergsun-Tabr/Timin/Clam, Oxtyn-Tuek/Timin), 1 spice at Ergsun-Tuek, 1 armed at Carthag-Tabr, and 11 idle (job 0x80: Habbanya-Harg, Tsympo-Harg, Ergsun-Harg, Haga-Tabr/Timin, Sihaya-Tabr/Timin/Harg, Celimyn-Timin/Harg ...). `tools/economy.py <save>` prints this.
- Equipment held by the discovered sietches: harvesters 10, ornithopters 5, knives 11, guns 4 to 6, weirding modules 3 to 4, **atomics 0**, bulbs 0. So atomics must come from fortresses, as the sources say.
- Mechanics seen in the game: troops can only be contacted within Paul's reach ("Too far to be contacted"), so manage a region from a sietch near it; the Dune Map "Contact Fremen troops" picks the nearest troop; occupations: equipment search, army, ecology (spice is the default) **[seen]**.

## 3. Operating plan (balance targets)

Principles: spice pays the Emperor and buys equipment; army wins the war; ecology feeds Fremen morale and long-term; equipment search finds weapons. Never let one job take over.

1. **Spice floor**: keep the stock above about 4 x the Emperor's demand (demand ~3920 kg every 5 days, stock 12000+ today). Keep 6 to 8 troops on spice, with a harvester each (10 harvesters exist). Check the stock every 2 days (Duncan: "What?").
2. **Shipments**: when the message comes (about day 22, every 5 days), do the Duncan chain at once. If the stock ever falls below demand, Argue (smaller load) rather than Refuse.
3. **Army**: 5 troops already trained (job 4). Add the near armed troop at Carthag-Tabr (done) and Carthag-Harg (done). Target 10 army troops with weapons; the finale wants 10,000 men in the three sietches nearest the palace, each carrying atomics.
4. **Equipment**: use the 11 idle troops (job 0x80): send 3 to 4 on "Go & search for equipment" (weapons and atomics), and trade spice at villages or the smuggler for lasers and weirding modules when a sietch has none.
5. **Ecology**: 2 troops only, at a sietch with a water-trap. Do not exceed 2; plants cut spice fields.
6. **Espionage and attacks**: set 1 or 2 troops to espionage near the Harkonnen front (Arrakeen group). Read each report; attack only when "might be dangerous". Save to a free log before each attack. Go in person only when ahead.
7. **Gurney**: use him to instruct troops (skill to Expert); needed before attacks.
8. **Finale**: gather Thufir, Stilgar, Chani, Jessica, Gurney at the sietch nearest the palace; have atomics ready on the three nearest sietches; then Stilgar's launch.
9. **Time**: no hard day limit in the sources; the runs reached the assault on day 66. We are at day 17, so there is slack, but each shipment cycle is 5 days.

## 4. Routine for each game day

1. Duncan: stock and any demand. 2. Comms room: new messages. 3. Dune Map: contact troops in range, check reports (job, skill, men, motivation), keep the balance in section 3. 4. Fly to the next region (cockpit map, side arrows), repeat there. 5. Save to a free log after important changes (never over the user's logs without asking).

## 5. Open questions to measure

- Production per troop and per harvester per day (read stocks before and after known assignments).
- Motivation and what changes it (Kynes' plants, Stilgar, my presence).
- Smuggler prices (spice per item) and what villages offer; need a village visit with the buy menu.
- Exact job bit table for espionage, prospecting, ecology and equipment search (controlled save pairs).
- What starts chapter 24 (phase 96) and 25 (phase 100): the data suggests the war, not the shipment.
- Whether a skill level ("Novice, Expert") is stored in the job byte or a separate field.
