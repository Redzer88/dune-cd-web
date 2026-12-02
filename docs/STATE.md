# Game state (DS:0000-1260) — what is decoded so far

## Save game format (confirmed, `tools/savegame.py`)
From `create_save_cl`, `create_save_in_memory`, `compress_sav` (OpenRakis listing, seg000:b389-b4ea). File = `u16 game time`, then a compressed image: 4-byte header (`F7`, unused, `u16` length), stream where `F7 count value` = `count` copies of `value`. The decompressed image is 22,138 bytes in four blocks: a 2-bit packed map plane (0x317F bytes, from bits 4-5 of a 0xC5FC-byte array), 0xA2 bytes of code-segment data, 0x11F8 bytes from `DS:AA76`, and the **game state `DS:0000-1260`** (the last 0x1261 bytes). Checked: all four of your saves decode to exactly 22,138 bytes.

## What the saves show
| | S0 (13:03) | S1 / S3 / S4 (14:31-32) |
|---|---|---|
| game time `[2]` | 2: day 1, hour 2 | 0xBF = 191: day 12, hour 15 |
| location `[4]`,`[5]` (dl, dh) | 10, 0x20: palace, record 10 = throne room (per the room table) | S1: 2, 2; S3: 1, 1; S4: 1, 1: a Sietch area and room (dh 1-2, dl 1-2) |

## Variables (evidence level in brackets)
- `w[0x00]` random number state [high]: changes on every save; CONDIT uses its bits as chance rolls (`AND 48 == 48` = 1 in 4; `AND 4` = 1 in 2).
- `w[0x02]` game time [confirmed]: hours since start (`day = (t>>4)+1`, `hour = t & 15`), see the sky palette notes.
- `[4]`,`[5]` location: `dl` = room record (1-based), `dh` = area [confirmed from the room table: the start value 10, 0x20 is the throne room].
- `[7]` place id [medium]: compared with a byte of each 16-byte record at `DS:0FD8` (a table of 16 places). S0 = 1, S1 = 0x1C.
- `w[0x10]`, `w[0x12]` [medium]: `[12h] xor [10h]` has bit `n` set when person `n` is in the room (`sal_read_position_markers`); both were 0xA0 in S1 (nobody extra). CONDIT uses them as `((w10 OR w12) AND 16)`.
- `b[0x2A]` [medium]: used 217 times by CONDIT, compared with 0, 1, > 3 and ranges like 49-52; 0 at day 1 and 72 at day 12: it looks like the **story/event counter** that advances as the plot moves on. Meaning of each value is not known.
- The first 0xBF bytes of values, the table at `DS:0FD8` (16 places), troop/sietch arrays near `DS:0C2`-`1260`, and `DS:AA76` (4,600 bytes) are all in the saves; `source_assets/text/state_map.json` lists every variable CONDIT reads with its value in each save (117 variables).

## What I could not decide from this
Names for most of the 117 variables. Reading values from four saves is not enough, because many change together. The reliable way is controlled saves: make a save, do exactly one thing, save again, and diff. Suggested pairs: (1) just before and just after talking to Jessica the first time; (2) before and after enlisting a Fremen troop; (3) before and after a spice shipment; (4) before and after waiting for evening. `tools/statemap.py` and `tools/savegame.py` then show the changed bytes directly.

## Round 2: two saves one hour apart at the game start (S0 day 1 hour 2, S2 day 1 hour 3)
- Between them the player moved from the throne room (record 10) to the pillared hall (record 4): `[4]` 10 -> 4, and `b[0x0B]` 10 -> 4, so **`b[0x0B]` mirrors the current room record**, `b[0x0C]` = 4 and `b[0x0D]` = 10 (the room you came from) in S2; at S1 `[0xB]=[0xC]=2`, `[0xD]=1`. CONDIT's many `b[0x0B] == n` tests are "you are in room n".
- Five 6-byte records at `DS:00CA, 00D0, 00D6, 00DC, 00E2` are all `FF FF` in S0 and filled in S2 (for example `0C 00 34 02 02 ...`, `3A 00 1C 01 01 8C`): the first-hour setup creates them. They look like the companions/people tables (`b[0xC2]-1 < 4` is also tested in CONDIT); not decoded.
- 53 state bytes changed in one hour, 0 in the map plane, 5 in `DS:AA76`. Random state `[0]` changes every time. Most changes are the setup of the first hour, so S0 is a slightly "pre-initialised" state and is not a clean baseline; use S2 or later as the base for diffs.

## Round 3: four saves in time order (new game, 15:58-16:00)
S0 (hour 2) -> S4 (hour 6) -> S3 (hour 8) -> S2 (hour 8, 14 s after S3).
- `b[0x2A]` = 0, 1, 2, 3 in that order: it steps up by one between consecutive saves, so it is a counter that advances as the player does things (the "story/event counter"; high confidence it is monotonic, what triggers each step is unknown). `b[0x28]`, `b[0x29]` go 0, 1, 2, 2 in the same saves (related counters).
- S3 -> S2 (same hour, 14 s apart): the room record `[4]`/`b[0x0B]`/`b[0x0C]` changed 1 -> 2 (moved to the next room), `b[0x2A]` 2 -> 3, `b[0x23]` 0 -> 5, `b[0xFB]` 3 -> 253, plus a few tables: only 33 bytes changed, so this pair isolates "one step". What the player did between them was not recorded.
- In the first hours many bytes in `0x2C-0x5E` fill in (S0 -> S4: 114 bytes): setup of people/sietch records, not decoded.

## Round 4: slot 2 re-saved (day 1, hour 11), after the player described: talked to Leto, flew to sietches, found Gurney, met the other Fremen, stillsuits
`b[0x28], b[0x29], b[0x2A]` per save: S0 (h2) 0,0,0; S4 (h6) 1,1,1; S3 (h8) 2,2,2; S2 (h11) 2,2,3. The new S2 differs from S3 by 40 bytes (location 1 -> 2, `[0x2A]` 2 -> 3, `[0x23]` 0 -> 5, `[0xFB]` 3 -> 253, and a block `0x2C-0x4A` of per-place values). So `[0x2A]` is a counter that rises with progress, but only to 3 after the player's described events, while the day-12 save of the earlier game had 72: so it is not "one per event"; it may count places/sietches found or contacted. Not decided. Need: how many sietches had been visited/enlisted at S4, S3 and S2 to tell.

### Round 4 answer from the player
From the start of the game to slot 2 the player visited 3 sietches, one of them (the stillsuit sietch) twice. `b[0x2A]` reads 1, 2, 3 at S4, S3, S2, matching "distinct sietches visited" (a repeat visit did not count again). Working name: **`sietches_visited`** (medium confidence). Open: the day-12 save of the earlier game reads 72, which is more than the number of sietches that player visited, so it may count something wider (known places) or other counters are added in; `b[0x28]`/`b[0x29]` = 2, 2 at S2 are not explained (candidates: sietches where a troop was rallied or where a conversation happened).

### Round 5 (S3/S4 vs S2, 26 s apart, both day 2 hour 2)
Player action between them: flew east in search of a sietch, found a new one, landed, entered, spoke to the Fremen and put them to work on spice. Result: `b[0x28], b[0x29], b[0x2A]` went 2,2,3 -> 3,3,4. So all three rose by one for "found a new sietch + rallied its troop for spice". Reading: `b[0x2A]` = sietches found/visited (3 -> 4, consistent with rounds 1-4); `b[0x28]` and `b[0x29]` = two counts that go up when a troop is rallied (e.g. rallied troops / troops on spice); they were 2,2 when 3 sietches were visited but, per the player, the first sietch (Gurney's) had no troop to rally, which fits "troops rallied = 2 then 3". Not separable yet. Other bytes that moved with it: location `[4]` 1->2, `b[0x23]` 0->12, `b[0x27]` 4->6, `b[0x2E]` 1->5, `b[0x31]` 2->3, and the per-place block `0x2C-0x4A` (not decoded: probably the new sietch's record). S3 and S4 differ by only 3 bytes (`b[0x25]` 4 vs 3 and `b[0x26]` 255 vs 0): two saves of the same moment.

## Round 6: controlled pair — one troop's job changed to army (S1 = day 12 base, S2 = same game after the change, day 12 hour 15 both)
28 state bytes changed, 0 in the map plane. The troop's record sits in an array near `DS:09B0` and a working copy of the selected record at `DS:002C-0036`.
- **Occupation byte**: `DS:09BB` 0x10 -> 0x04, and the copy `b[0x30]` 0x10 -> 0x04. So `0x10` is what the troop did before (spice, I believe, as the player had set spice) and **`0x04` = army**. Occupations are bit flags (0x04 army, 0x10 spice); the other values (ecology, prospecting, equipment search) are not known yet.
- A flag bit `0x40` was added in three places: `DS:09CB`, `b[0x35]`, `b[0x5F]` (0x20 -> 0x60): probably "army/changed" state of the troop.
- `DS:09D1` 0x80 -> 0x00 and `b[0x33]`, `DS:09C9` 0 -> 1: further status bits of the same record (not named).
- Position/movement noise: `b[0xAA]`, `b[0xAC]`, `0x1166`, `0x1168` (map position of the player, who flew to the sietch), `b[0x23]` 12 -> 10.
The record shape: `... f4 03 52 f7 1e 00 bf ...` (position/links), occupation at record +0x0B.
Still needed: the same pair for ecology, prospecting and equipment search to fill the occupation table, and one for "rally a troop" to find the field that marks a sietch as enlisted.

## Community documentation found (read for orientation; my own summary)
The "Dune Editor" site (sites.google.com/site/duneeditor, page "Savegame Hex editing", plus posts on the dune2k forum) already documents the save format for the floppy and CD versions. It agrees with what I decoded: the same `F7 count value` repeat compression; save files are `DUNE37S0`: "Restart game", `S1`/`S2`: the two manual slots, **`S3`: automatic "last place visited"**, **`S4`: automatic "last new sietch explored"** (this explains why S3 and S4 were always nearly identical). What it adds, and I verified on our saves:
- **Sietch table: 70 records of 28 bytes at `DS:0100`** (my `tools/savegame.py: sietches()`): name pair (first 1-12, last 1-11), 6 bytes of position, appearance, housed troop id, **status byte at +10** (0x01 vegetation, 0x02 in battle, 0x10 visited / inventory visible, 0x20 wind-trap built, 0x40 prospected, 0x80 not yet discovered), spice field id (+16), spice density (+18), inventory bytes (+20..26: harvesters, ornithopters, knives, guns, weirding modules, atomics, bulbs) and water (+27). Check: in the day-15 save the visited sietches decode to the Carthag ones and Tuono-Tabr, as in the walkthrough.
- **Troop table: 27-byte records at `DS:08AA`**: id, next-troop-in-the-same-place, ?, job byte (column D; initial 0x80; my test: 0x04 = army), 2-byte position, ... ; the byte that went up by one for 13 troops between two saves (`+23`) is a per-troop counter.
- The first-hour setup of the 5 six-byte records at `DS:00CA` etc. and the spice stocks (Atreides and Harkonnen amounts, 16-bit, in `DS:AA76`'s neighbourhood) are described in the same notes; I have not matched them yet.
**Correction to my earlier notes:** `b[0x2A]` is not "sietches visited": it reads 92 in a save with 24 visited and 31 discovered sietches. It is a counter that rises with progress; meaning unresolved. The early-game values 1, 2, 3, 4 may have been a coincidence with the number of visits.

## Naming variables from the dialogue they gate (and corrections)
**Confirmed: `DIALOGUE` tags index `CONDIT`.** Printing each dialogue record next to its condition makes sense line by line (Leto's first script: tag 1 = `b[0x2A]==1 and nobody present...` "What have you done with Gurney?"; tag 3 = `b[0x2A]==1 and b[0x28]<2` "We don't have enough people working for us. Go out and search for more Fremen!"; tag 6 = `b[0x28]==2` the stillsuit speech; tags 7-14 step `b[0x2A]` through 4-7, 12-17, 20, 22-28...). That makes every dialogue line a witness for the variables in its condition.
- **`b[0x2A]` is the story stage** (my first guess was right; the "sietches visited" idea was a coincidence of the early beats). 0 at the start, about 92 by day 15 of the long game.
- **`b[0x28]` = Fremen troops working for Paul** (rallied; rose when a troop was put on spice).
- **Spice stocks: `w[0xA0]` Atreides and `w[0xA8]` Harkonnen, in units of 10 kg** (Atreides 12,930 kg and Harkonnen 4,130 kg at day 15; start 0 and 3,900).
- `b[0x0B]` = current room record (179 lines gated on it); `[0x0D]` the previous one.
Full list with confidence in `source_assets/text/state_vars.json`. Not named yet (they need their lines read): `b[0x23]`, `b[0x2F]`, `b[0x30]`, `w[0x4E]`, `b[0x19]`, `b[0x51]`, `w[0x32]`, `b[0x18]` and about 100 more. Method: for each, list the lines it gates (a script is in the notes: gate -> text) and test with a paired save.

### Naming round 2 (tools/gated.py lists the lines a variable gates)
- **`b[0x25]` = sietches visited** (high): 0 at the start; 3 after your three visits, 4 after the fourth; between two day-15 saves 22 vs 21 where the sietch table shows 24 vs 23 visited flags (the table counts two special places such as the palace). "Where is Gurney?" needs it > 0 at story stage 0. This is the count I first suspected for `0x2A`.
- Candidates, low confidence: `b[0x23]` = the person you are talking to (values 1, 5, 6, 7, 10, 11, 12, 16 gate lines of different speakers); `b[0x18]` = Paul's event flags (0x04 "you look tired from walking", 0x10 "bulbs ready", 0x40 "proud of you"); `b[0x19]` = palace chat mode (255 in every save, normal chat needs 0); `w[0x4E]` = a progress pair gating visions and advice.
- Not decided: `b[0x2F]`, `b[0x30]`, `b[0x32]`, `b[0x51]` (used in conditions but gate no dialogue lines: probably map/troop logic rather than speech), `b[0xC2]`, `b[0x2B]`.
`tools/gated.py <text_dir> <offset>` prints the lines for any variable. Names live in `source_assets/text/state_vars.json`.

### Naming round 3
- `b[0xBF]` (medium): story flags; **bit 0x10 = Stilgar's name is known, bit 0x20 = Stilgar has joined**. Evidence: `(b[0xBF] AND 48)==16` gates "I know of him Leto. That's Stilgar the Fremen leader", and `==48` gates "Now with Stilgar with us, we can really begin to think about attacking...". 0 at the start; 0x81 at day 15 of a game where Stilgar was not yet met (so bit 0x80 and 0x01 are other flags).
- Candidates (low): `b[0x9F]` = phase 1-3 of the final gathering, `w[0x20]`/`b[0x22]` = a party mask and count (both set at day 15), `b[0xFF]` = a counter that some conditions need above 8.
- Diminishing returns: most remaining variables gate no speech or only a few lines. Each needs a controlled save pair. Proposed pairs, cheapest first: (1) companions: save with nobody, then with Gurney, then with Gurney and Harah (pins `w[0x20]`, `b[0x22]`, the `DS:00CA` person records); (2) save before and after a spice shipment is delivered; (3) before and after waiting for evening in the desert; (4) before and after recruiting a Fremen troop at a new sietch with a different job.

## Faster route: let the game's own code name things (static analysis)
Instead of more saves, I tallied which **named functions in the OpenRakis listing** read or write each state offset (`source_assets/text/state_categories.json`: category + functions for all 117 variables). Results:
- **`b[0x2A]` is the game phase**: the author's own function is `set_game_phase` (also `get_ingame_time_of_day`, a time-driven event function). Confirmed.
- **`b[0x23]` = talking-head id** (the character shown/talked to): `open_talking_head_resource`, `comm_animate_incoming_call`.
- **`b[0xBF]` = communications state** (`ui_comm`, `comm_animate_incoming_call`): its bits 0x10/0x20 gate "Wait for the Emperor's reply" lines. **This corrects my earlier "Stilgar flags" reading.** `b[0x9F]` = caller/phase of a call (1 gates the Emperor lines).
- **`b[0x2F]`, `b[0x30]`, `b[0x32]`** = map cell data for the current position (`map_func`, position code): they gate no speech, which is why dialogue could not name them.
- Category counts: 42 variables touched mainly by the big room-screen routine (weak signal: that routine reads many things), 22 with no named function, 15 story-phase, 15 communications, 12 map, 7 talking heads.
Next step that would be quicker than saves: read the functions themselves (`set_game_phase` first) to see what sets each phase.

## Reading `set_game_phase` (seg000:121f) and its neighbours
```
set_game_phase(al):  if al > [2A]:  [2A] = al;  [FF] = 0;  call B17A;
                     if [2A] <= 0x6C:  call handler[phase]   (table of code pointers at cs:11E9, ~27 entries; most are 'ret')
```
- **The phase can only go up** (`cmp al,[2A]; jbe skip`): `b[0x2A]` is a monotone story counter with at most 0x6C = 108 steps.
- **`b[0xFF]` is zeroed whenever the phase advances**, so it is "time since the phase began" (ticks); conditions that need it above 8 mean "a while after the event".
- The handlers are the phase-entry scripts: they poke the 16-byte place/character table (`DS:0FD8`, `DS:1018`), set flags in `b[0x0A]` (e.g. `|= 1`, `|= 0x10`), and call helpers such as **`increase_charisma_by_al`** (seg000:6f78): **charisma is `b[0x29]`**, capped at 0xC8 = 200, with `decrease_troop_motivation` working on **troop field +0x15 (motivation/morale)** of the 27-byte troop records. Both have the game's own names, so these are confirmed.
- `loc_0127c` (seg000:127c): a check used by the room drawing and the person placement: for person 4, phases 0x15..0x1F count as "special" (carry flag): one character's state is phase-dependent.
- Not decoded: each handler's full effect. They are short (about 10 instructions each) and could be listed one by one: `tools` work for a later step.

## Character table (`DS:0FD8`, 16 records of 16 bytes) — decoded
Record `n` is **person `n`** (the same id as the `PERS` sprite pair and the resource list): `byte 14` = person id, `bytes 0-1` = **location (room dl, area dh)** in the same coding as `[4]`/`[5]`, `byte 15` = flags (0x20, 0x40, 0x10, 0x80 seen), `byte 3` and `bytes 4-5` (a running 16-bit id, 0x92F2 + 5n) not decoded. At the start of the game (S0): person 0 in room 10 of area 0x20 (throne room), persons 1 and 3 in room 4 (pillared hall), person 2 in room 8 (communications room), person 4 in area 0 room 2 (a sietch): exactly Leto, Jessica and Duncan, Thufir Hawat and Gurney. **Names: 0 Leto, 1 Jessica, 2 Thufir Hawat, 3 Duncan Idaho, 4 Gurney Halleck, 5 Stilgar, 6 Kynes, 7 Chani, 8 Harah, 9 Baron Harkonnen, 10 Feyd-Rautha, 11 Emperor, 12 Harkonnen, 13 Smuggler** (resource-list order; 0-4 confirmed by position at the start, the rest by order). Palace room numbers (dl) in area 0x20: 1 balcony, 2 equipment room, 3 greenhouse, 4 pillared hall, 5 balcony (side), 6 armoury, 7 corridor, 8 communications room, 9 bedchamber, 10 throne room, 11 empty room, 12 hidden passage. **My earlier guess that Leto was person 3 was wrong: Leto is person 0; person 3 is Duncan.** `w[0x10]`/`w[0x12]` (bit n = person n) are therefore masks over these 16 characters.

## More on characters and the dialogue machinery (from the code)
- `open_talking_head_resource(ax)` opens resource `ax + 2`: **person n = resource 2+n** (`LETO`=2 ... ), which confirms the names above.
- **Character record bytes 4-5 are a code pointer**: clicking a person runs `jmp word ptr [record + 4]` (`seg000:923d`), a small stub per person (the running id 0x92F2 + 5n is the stub address).
- The dialogue records live in memory at `DS:AA78` (4 bytes each, `record index * 4`); a table of words at `CS:00A8` lists the active conversation (each word: record index in the low 11 bits, flag bits above) and `seg000:b147` walks it, testing each record's byte 2 against a mask. The saves contain this table (`CS:00AA`, 0xA2 bytes, the second block of the save image) and the 4,600-byte block at `DS:AA76` (the dialogue record buffer), so a save also stores *which conversation was on screen*.
- Not decoded: exactly which record the game speaks when you click a person (it walks the active list, checks the record's CONDIT tag, and runs its action); this needs a short experiment (talk twice to the same person, save in between) to confirm the "first true, not yet said" rule.

## Character scripting (confirmed in code and by the player's memory of the game)
For persons who are in the palace (area 0x20), **byte 3 of the character record = 0xFF means "not present"** (not yet arrived, or gone). Phase scripts then change the table: a single `mov [100Bh], 1` runs when the story phase becomes 1 (`seg000:a22a-a231`): **Duncan Idaho (person 3) appears only once the story reaches phase 1** (after finding Gurney at his sietch), as the player remembered; he is hidden at the start, so the start-of-game save's "Duncan in the hall" is just the table before the first phase. Other scripted changes (from the 22 chapter handlers): phase 4 Jessica -> room 9; phase 16 Leto -> room 5, phase 20 Leto -> room 10; phase 32 **Thufir appears**; phase 44 Gurney -> room 6 of the palace (armoury, where he is found), Thufir -> room 8, Jessica -> room 10; phase 52 Jessica -> room 10; phase 56 **Leto disappears** (his death); phase 64 Harah flag |= 2; phase 76 Jessica -> room 2. `tools`: `source_assets/text/phase_effects.json` has the raw writes; the Play tab applies them when a chapter handler runs.

## Round 7: the troop record decoded (day 29 play, code + report checks)
`tools/troops.py <save>` prints it. The 27-byte record at `DS:08AA` (68 of them, up to `DS:0FBB`): `+03` job/state (`0x80` waiting/not rallied, `0x40` moving, low nibble job: 0 spice default, 1 prospect, 4 army, 5/6 army variants, `0x10` spice-type, `0x18` ecology, `0x8C`/`0x8D` Harkonnen); `+04` word = POINTER to the sietch record (`0x100 + 28*k`) where the troop is; `+06..09` copy of that sietch's position; `+0A` game-time stamp of the last event; `+0C` word destination sietch pointer while moving; `+0E` word accumulated output (spice mined); `+10`,`+12` words equipment/state bits; `+14` day the current job started ("doing X for N days" = today - this); `+15` MOTIVATION %; `+16`/`+17`/`+18` abilities (spice / army / other, 0-255); `+19` flags + equipment multiplier bits; `+1A` MEN/10. Checked against in-game reports: troop 12 = 1340 men / 19% / army ability 23 ("Novice"), troop 23 = 760 men, troop 1 = 1900 men / 50% (49% seen), Celimyn-Harg 1480 men. Army strength function (seg000:342d) = ((ability*2 + skill) * men/16) scaled by the +19 bits.
Totals: sum of men over troops 27-66 = 79,020 (+100 for troop 67) vs the globe's 79,120 for the Harkonnens.

## Round 8: spice fields decoded (day 15 -> 29 saves)
Fields are the sietch records themselves (`tools/spicefields.py`): `+0A` bit `0x40` = prospected (the density map colours only those), `+12` = the real density 0-255 (hidden until prospected; DEPLETES while mined: Carthag-Tuek 52 -> 37 -> 34 in 14 days), `+10` field id, `+13` mining counter (not decoded). Day 29: prospected fields Habbanya-Tabr 182, Habbanya-Tuek 176, Tuono-Timin 160, Tuono-Harg 160, Sihaya-Tuek 140, Sihaya-Clam 140; our spice troops sit mostly on poor ones (Tuono-Tabr 29, Tuono-Tuek 29, Carthag-Tuek 34, Habbanya-Timin 15); the richest field of all, Celimyn-Timin (240), and Sihaya-Tabr (170) are unprospected.
