# Audit: what the game's code does that ours does not (5 December 2026)

Baseline phase: every item here is a difference between our port and the listing (`DNCDPRG.lst`) or the original played in DOSBox.
Nothing here is an improvement; all of it is "the original does this and we do not (yet)".

## How this was measured, and its limits

- The listing's 3,683 labels group into 1,135 routines (call targets, named labels, entries of the jump tables).
- A routine counts as *cited* when one of our `web/game/*.js` files names an address inside it (`seg000:xxxx`, `0xXXXX`, or a bare 4-digit address that is a routine start).
- Cited is not the same as complete, and uncited is not the same as missing. Some uncited routines are ported under another name
  (the dialogue action handlers at A125-A25B, "attack won" at 7443). Some cited ones are only partly done (the 7847 troop menu).
- So the percentages below say where to look, not how finished the port is.

| Region | Routines | Bytes | Cited (bytes) | What lives there |
|---|---|---|---|---|
| 0000-0FFF | 100 | 4,107 | 87% | boot, intro, scripts |
| 1000-4FFF | 268 | 16,433 | 88% | clock, story phases, comms room, people, flight, places |
| 5000-8FFF | 252 | 16,361 | 82% | map, troops, orders, equipment, battle |
| 9000-9FFF | 64 | 4,122 | 65% | conversation walk, talking heads, lip sync |
| A000-BFFF | 170 | 8,175 | 57% | audio, settings, save/load, globe |
| C000-CFFF | 99 | 4,065 | 30% | graphics primitives, HNM video |
| D000-DFFF | 89 | 4,185 | 22% | UI engine, menus, mouse, game loop |
| E000+ | 93 | 5,192 | 11% | drivers, memory, DOS file access |

Overall 66% of the listing's bytes are cited. The last four rows are engine plumbing the browser replaces (blits, sound
and memory drivers, DOS file loading, the PIT timer); low numbers there are expected. The three game-logic rows (1000-8FFF) sit at 82-88%.

## Gaps marked `NOT PORTED` in the code (25)

Game logic that affects play:
- **Battle where Paul is**: the night attack screen, its menu (SEE DUNE MAP, MASSIVE ATTACK, FIGHT FOR A WHOLE DAY, CALL A WORM) and the 16-round fight (7317, 0FC5) are in. Still NOT PORTED: the exact particle engine and flash (0B45, 0D0D, C58A-C6AD; ours is a model), the soldier figures (sprites 4-27), 6144 (`[FD]` from 60F8), and what clears `[2B]` besides a won battle.
- **The troop Paul travels with** (`[1954]`): core.js:225.
- **Fort lists and counters**: 85CC (a full list), 011CB (when none is left), 9551 (+16): core.js:193, 631.
- **Speaker 0x10's lines marked said** (B17A, via 96B5): core.js:741, 743.
- **Saving from inside the game** (`create_save_cl`): core.js:770. (Our own save slots exist; the game's slot format is only read.)
- **Map marker 5D44 / 5D50**, **troop remark on what it got** (7BB9 with `[3D]/[3E]/[3F]`): core.js:177, 608, 1052; ui.js:2990.

Pictures and transitions:
- **Transitions** (DNVGA table CS:25A9, index al/2): 2 (2A68, block spiral, the map screen), 4 (3130, the mirror's squash) and 8 (2A15, the shift-register pixel copy: the caller on the comms screen and the planet) are ported; 6 (2F53, mosaic) was already (visions, the comms-room scenes). Still our dither: the two driver transitions 0x28 in the intro, and the time-of-day palette blend ([3951] at 38E1, a cross-fade in ours). Transition 4 and the block spiral have not been seen in play.
- **Event-script pictures DS:2290 (evening) and DS:2298 (Chani's kiss)**: ported 2026-12-07 (1422 / 1442, CHANKISS resource 0x27 sprites 0 and 1 over the outdoor picture); the backdrop's lower strip (the driver call [3949]) and the palette change are not drawn.
- **MODIFY EQUIPMENT's own layout** (7D0C): ui.js:2939.
- **Date panel and screen work** (1A0F, 38E1, 1C18, `map_func_qq`): core.js:725.
- **Redraw calls** (6EBF, 8461, 846C, 5D44, `[473B]`, `[46EF]`): core.js:140, 255, 451, 661, 716. These are screen refreshes; the state changes beside them are done.

## Values the dialogue tests that other routines set (checked this session)

The 713 dialogue conditions read 117 state values. For each I compared the game's writers with ours. Ported this session:
`[1B]` (come-with-me count), `[C5]` (random at each flight's end), `[F6]` (harvester beside the last sietch), `[DB]/[E9]/[EB]` (comms-room state),
`[FB]` (on the map), `[F4]/[F5]` (open-desert exposure now wears off, 1B23), and `[4E]/[11CE]` (the place the lines speak of).

Still open in this class:
- **`[4E]` on arrival: found (2026-12-07).** 3127 (the people at Paul's place, run from 3090 at every room's menu) ends with 316a: 331e on [114E] when Paul is in a place, so [11CE]/[4E] follow Paul on every room drawn. Ported in `troopLeaders`.
  Other 331E call sites are only partly ported: the hourly restore (1B86), notices (2B09/2B25 save and restore it, 2BF1/2C1D do not), 6A59 and 9361.
- **`[60]-[66]`, `[85]`, `[B6]-[BA]`** are read by lines but I have not traced their writers; `[B6]-[BA]` are only read by globe code in ours.

## Models taken from captures (not read from the code)

- The compass window's red dot (6 x 5 octagon, 255,42,18 / 209,33,15): DS:1BDC is not decoded.
- (Resolved 2026-12-07) The comms room lit while a message waits is the room's own picture: 2efb sets room 8's SAL number [1248] to 0x26 / 0x27 / 0x28 (PALACE layouts 5 / 6 / 7).
- The troop box layout and card text colours came from the code; the box's face crop for FRM1/FRM2 is from the table at DS:22B9 but unconfirmed against a capture.

## Candidates I read but have not verified against ours

- **2318**: the smuggler's visit day (`[1E]`), his price roll (`[11F1]`).
- **5584-563E, 5746-57B2, 6314-63C7, 6639**: map drawing of troop figures, the hover label, nearest-place direction arrows. We draw our own map; the ring and marker routines are not ported.
- **7DD9, 7F2A, 7F90**: equipment source search is ported (`searchKit`); the check that it matches 7F90's distance rule (`dx` < 0x32, halved beyond area 0x21) is not done.
- **88F1, 8ED3, 8FD1, 9046**: speech balloon layout and subtitle justification. Built from captures (see docs/TESTING.md) and cited, but several steps are only approximated.

## Not game logic, deliberately not ported

Graphics blits and clipping (C2xx-C6xx), HNM decoding (CAxx-CExx; we play converted MP4s), sound drivers and PCM streaming (A7xx-ACxx),
the mouse and keyboard layer (DAxx-DExx), memory managers and the XMS/EMS code (EAxx-EFxx), DOS file access and the DUNE.DAT table (E6xx, F0xx-F4xx), command-line parsing, joystick.

## Suggested order

1. Battle where Paul is (6144, 7317): the largest piece of play still missing.
2. Find the arrival path for `[11CE]` and the remaining 331E call sites (settles a class of dialogue gaps).
3. Transitions 2 and 4 (DNVGA), then 6 and 8.
4. The two event-script pictures and MODIFY EQUIPMENT's own screen.
5. The battle's soldiers and explosion timing (needs a capture).

## Story events: every way the game moves the story (pass of 7 December 2026)

**The story phase `[2A]` is written by:**
- 121f (set_game_phase), from:
  - 1ed3 (1ebe: → 0x64);
  - 238a (the smuggler: → 0x3C);
  - 427e (425b, place 0x603 revealed: → 0x10);
  - 47aa (→ 0x50);
  - 66ea (66ce, enough troops rallied: → 0x4C);
  - 6c6b (6c46, Gurney with trainers: → 0x30);
  - a241 (line action 12).
- Direct writes:
  - 1076 (1071, chapter 15);
  - 11d0 (11cb, Chani free: 0x60);
  - 16fc (the ending: 0xC8);
  - a21e (line action 11).

All have a counterpart in ours. 1ebe was only run when a map contact ended (7b79); it now also runs when a talk with a chief starts (93a2).

**Line actions** (story: 3 a1f7 event script, 11 a219 phase + 1, 12 a235 next chapter, 14 a1ed `[C2]` + 1) run only for lines that go through 9f9e:
- 94a2, the talk;
- 96cc, speaker 0x10 (b17a), whose lines have no story actions;
- 9751, a troop's words on the map;
- 978b, cutscene lines;
- 9f94, topic lines and reactions (953c, 95eb, 9716 ← 297a, 352d, 7bd1, 95bb).

**Fixed in ours:**
- **9751** (`troopInfo`) never ran actions. The chief's "his name is Stilgar" (0xEA8, action 11) left the story at 0x25. A save stuck that way is repaired once on load.
- **7bd1** (`troopRemark`) ran only the reply bits. The prospectors' chief's "something you may find interesting" (0x1014, action 3) never started its scene.
- **Action 3** has no "said" test in the original (a1f7); ours had one.
- **`[4E]`/`[11CE]`** now follow Paul's place at every room drawn (3127 → 316a → 331e). Many lines test them, among them Harah's directions to Stilgar.

**Still to check:**
- The person-16 notice lines (1158, 1353, 1726, 2187 in ui.js at the time) are shown without the said mark. They carry no story actions. (b17a / 96b5 itself, the book's pages from speaker 0x10's list 7, is ported since 2026-12-10: docs/ENGINE.md, the boot and the new game.)

## Combat: decode pass (7 December 2026)

**Ported and cited** (core.js, ui.js):
- raids: 1f64, emulator-checked; the target is the most northerly qualifying sietch (2017);
- the attack order (6a2f) and the hourly fighting (attackHour: attackerStrikes / harkonnenStrikes, with kit losses);
- the battle where Paul is:
  - the night screen and its menu;
  - the 16-round fight (7317);
  - FIGHT FOR A WHOLE DAY (0fc5);
  - MASSIVE ATTACK;
- the battle check at every hour's end (1bec → 503c);
- the tide `[FD]` (6144 → 60f8, `battleTide`; checked line by line this pass);
- a take-off ending the battle (471f in 4703, `paulLeaves`);
- the fort taken (5d36), attack won and lost (7443), spies (job 5) caught (668f), Feyd's target (1f13);
- ESPIONAGE through the job change (6a45 → 6a89, fixed this pass).

**Writers of `[2B]` in the code:** 200d (the raid), 471f (take-off), 5041 / 5058 (503c on arrival or the hourly check). Ours has all four.

**Models still in the logic:**
- core.js:657 clears `[2B]` when the place is won. The code leaves that to the next hourly 503c (1bec), so the effect is the same within the hour.
- core.js:699 counts the battle as won with no attacking troop present.

**Not ported, presentation:**
- the particle engine and flash (c58a-c6ad, 0d0d) and the soldier figures (PERS 4-27);
- the map ring and markers (644e / 6447, 5d44 / 5d50);
- redraws (846c, 6ebf).

**Next:** trace a battle in the original with `tools/emu_scene.py` from a DOSBox save taken during one (a raid on a sietch with Paul there, or an attack under way), and diff it against ours, as for the shipment.

**Checked against the original (7 December 2026):** the user's DOSBox save at day 17, phase 0x39, with a troop spying. `tools/emu_sweep.sh` over 48 hours ran 114 routine runs (the troops' hour 6c6f, 1d9f, the daily 1c46 / 63f0, raids 1f64, the Emperor 20a4, 1dda, 1d10). Every one leaves the state, the map and the random seeds identical to the game's. The window included a Harkonnen raid (day 19 at 4 a.m.), spies caught (day 20 at 8 a.m.) and a worm taking men. Not covered: the menu paths that give orders (ESPIONAGE, ATTACK, MOVE), which are page code; check those with `tools/emu_scene.py`.

**The order menus traced (7 December 2026):** from the same day-17 save, the original's handlers were run in `tools/emu_scene.py` (`[1954]` = the troop's number, `[46EB]` = 0x80: 68eb's map case) and the same clicks were made in ours.
- **ESPIONAGE, troop 15** (training at Ergsun-Tsymyn): no line for the job change, then the move answer "OK!" (0x1098); the troop walks to Bledan-Harg (0x5B4, the nearest hidden fort). Same in ours.
- **ESPIONAGE, troop 16** (same place): no line, then "There is a troop already on the way…" (0x1090, a refusal); the troop stays in training. Same in ours.
- **ATTACK, troop 13** (spying at Bledan-Tuek): "OK!" (0x1094), job 6, the troop stays. Same in ours.
- **The menus** match DS:2182 and DS:219A.
- **An attack, 48 hours** (the user's save at day 18, 2 a.m., troops 13 and 15 attacking): 114 routine runs, all identical to the game's: state, map and seeds. The attack was won at Bledan-Tuek at 8 a.m. on day 18 (attackHour, the strikes, the losses, 7443).

  Still not traced: the battle where Paul is present (the night screen: MASSIVE ATTACK, FIGHT FOR A WHOLE DAY, 7317 / 0fc5), which is driven from the page. That needs a save with Paul at a place under attack.
