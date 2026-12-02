# Dune (1992) story order — notes from a public walkthrough

Source: "Dune – Walkthrough (PC)" by Michael Simpson and Michael Gater on GameFAQs, read for orientation only. This is my own short summary, not a copy; the game logic itself is what we still have to decode (see `docs/FORMATS.md`: `CONDIT`, `DIALOGUE`, game-state variables).

**Intro.** Paul arrives on Arrakis. Leto (throne room) sends Paul to find Gurney Halleck; Jessica names the sietch where Gurney is (Carthag-Tuek); an ornithopter is the way to travel (the balcony). Gurney explains that the Fremen are needed against the Harkonnens.

**Ch. 1 — Spice.** Visit sietches by ornithopter, rally their Fremen troops and assign them an occupation (spice mining first; some can prospect; later equipment search). Stillsuits come from a sietch to the east. Hidden rooms in the palace are found with Jessica; the Emperor's message in the communications room starts regular spice shipments (the Emperor asks every 4-7 days; each time Duncan asks you to Accept/Argue/Refuse, and the shipment is sent via the communications room). The first vision comes after being alone in the desert at dawn or dusk. Gurney is found hidden in the palace behind a trapped door.

**Ch. 2 — A Fremen leader.** Thufir wants you to find a leader; one chief gives the name Stilgar; Stilgar's sietch is far to the north-west; he joins you and the "Maud'Dib" scene plays. Stilgar's area has several sietches to rally. Gurney trains army troops. A palace disaster (message from the Baron and Feyd) follows. A smuggler village is found at the "fish's mouth" on the map. Harah can be returned to her home sietch. Chani is met at another sietch; an evening scene in the open desert makes her your companion. Leto dies (his ornithopter is shot down); Stilgar explains that Fremen travel by sandworm: call a worm from the open desert.

**Ch. 3 — Vegetation.** More hidden palace rooms (a greenhouse); Chani's father Kynes runs ecology experiments at a western sietch; the Water of Life needs enough charisma (50 or more) or an explanation from Jessica; ecology troops help Kynes. A sietch is struck by a disease, Chani goes to cure it, then Feyd kidnaps her. Espionage reveals Harkonnen fortresses; she is in one of them.

**Ch. 4 — The battle.** Find and attack all fortresses (4+ expert army troops with weapons; start near Stilgar's home and work towards the Harkonnen palace). With everyone gathered at a sietch near the Harkonnen palace, 10,000 Fremen with atomics surround the palace, Stilgar gives the order, the shield falls, and the ending plays.

**What this tells the remaster.** The game is a story engine driven by flags (who is present where, which events have fired), a sietch/troop/spice economy, and timed scheduled events (emperor calls, visions at dawn/dusk). The room rendering, dialogue and conditions we decode are the presentation layer for those flags.
