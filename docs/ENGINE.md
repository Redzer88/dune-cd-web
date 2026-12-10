# The game's presentation engine (decoded from DNCDPRG.lst)

This file records how the original builds and changes what is on screen. Each section gives the routine, then how ours compares.
Addresses are seg000 code; `[xxxx]` is a DS variable.

## 1. The command menu (seg000:d239-d610)

### Data
- **A menu** is a table in DS:
  - byte 0: the level (low 4 bits; 0x0F means "no exit handler").
  - byte 1: the page offset in bytes; MORE adds 0x10, which is 4 items.
  - then 4-byte items `(text id, handler)`, ending with a 0 word.
  - In a text id, bit 0x4000 means greyed (colour 0xF5, no click: d44c). Bit 0x8000 means drawn lit (0xFA).
- **The menu stack** runs from DS:21BE to 21D6: up to 7 entries of `(menu, exit handler)`. `[21DA]` points at the current entry.
- **Row rectangles:** DS:1B48, 14-byte records, one per row (5 rows). Text is drawn at x 0x5D, y = the record's top + 1.
- `[DCE4]` is the page offset, with bit 7 set when a MORE row is shown. `[DCE5]` is the MORE row's slot.
- `[DCE8]` is the number of rows drawn and `[DCE7]` the lit row.
- `[DCE6]` is the flip flag: > 0 armed; 0x80 means draw with no flip.

### Setting a menu
- **d33a** (`bp` = menu, `bx` = its exit handler, `cl` = the row to show lit, or FF) compares the new menu's level with the current one:
  - **Same level:** replaces the current entry.
  - **Deeper:** pushes a new entry.
  - **Shallower:** calls the current entry's exit handler `[si+2]`, pops it, and compares again.

    This is how a talk ends when the room's menu comes back. The talk menu 1F7E is pushed with exit handler 97CF (911d).
- **d36d** clears bit 0x8000 on every item, then sets it on item `cl` if `cl` < 5.
- **d397** draws the rows:
  - At most 5 rows.
  - With more than 5 items, or with a page offset other than 0, slot 4 becomes MORE (text 0xA0).
  - MORE's handler is d423 (next page, offset += 0x10). On the last page it is d429 (offset = 0, back to the first page).
  - Exactly 5 items on the first page shows all 5.
- **d410 → d50f** lights the row under the pointer at once, using the saved pointer `[DC36]/[DC38]`. So a new menu comes up with the row under the pointer already lit.

### Flipping (the panel's turn animation)
- **d316** arms the flip: `[DCE6] |= 1`, but only when no HNM video is playing (`[35A6]` = 0).
- **d280** plays the flip only if `[DCE6]` > 0:
  - It clears the flag.
  - It runs 17 steps (0x11) of driver call c0d5 `al=0x18`, each lasting at least 6 ticks of `[CE7A]`. d239 and d23d set up and end the effect.
- **d48a**, the row drawing, draws to the back buffer while the flip is armed, so the new menu shows only through the flip. Otherwise it draws straight to the screen.
- **Entry points:**
  - **d323** = d316 + d338 + d280 + highlight: set a menu *with* a flip.
  - **d32f** = d316 + d33a + d280: the same, with a lit row.
  - **d2e2** = d316 + d2ea + d280: drop the current menu (calling its exit handler) and flip back to the one under it.
  - **d338 / d33a alone** change the menu with no flip.
  - **d2bd** redraws the whole stack with `[DCE6]` = 0x80, so there is no flip.
- **Callers of d323:**
  - game over and exit: 0e38, 0e44
  - palace plan: 1944
  - the message list: 289e
  - the caller's menu: 298b
  - flight warnings: 3562, 3583, 3669
  - 430e
  - map menus: 600b, 7841, 7cc6, 807f
  - load/save: b2b0
  - argue: a258
- **Callers of d2e2:**
  - 18f7, 249d, 50a2, 596a, 5cac, 5f8d, 6ab5, 8246
  - the talk loop: 9458, 94c0
  - a57e, ac78, acb4, aeb4, b385
- **Direct d316 + d280:**
  - Viewed: 29c1 → 29d1
  - Cancel in the list: 29e5 → 29e8
  - 35a9, 4374, 5ce0, 7d5f
  - the talk loop: 94da, 9652

### Clicks
- **d445 / d454** take the row's `(text, handler)`. The MORE slot gives d423 or d429.
- If the handler is non-zero and the row is not greyed (bit 0x4000), d454 jumps to the handler with `cx` = the row number.

### The lit row (d50f)
- **During a scene** (`[4774]`): row `[4775]` blinks, and nothing else is lit.
- **In the room's talk menus** (1F0E, and 1F7E while a talk runs): the person under the pointer in the picture (9285, 92c9, d6fe) lights their own row.
- **Otherwise:** the row under the pointer, but only when the pointer's y ≥ 0x98.
- A change redraws only the old row and the new one.

### Ours, compared
- **Paging, the greyed and lit colours, the lit row under the pointer and the scene's blinking row** match.
- **The flip is rebuilt from the code (2026-12-07).** `menuId()` in web/game/ui.js gives each panel state the game's menu table:
  - **FLIP menus** are the ones set by d323/d32f or left through d2e2: 20A2, 20B6, 2012, 1F92, 1F9E, 212E, 20E6, 210A, 215A, 1FFE, 206A, 208A, 1FC2, 1FF2, 1F7E, and the Mixer Panel.
  - **The panel flips only** when the menu changes to or from a FLIP menu, in the same place, with no notice and no scene in between. `V.forceFlip` covers a FLIP menu set again: another troop (7841), or the talk menu rebuilt by a rally (961b → 90bd → 9652).
  - **These never flip:**
    - a room drawn anew (2dc4 clears `[DCE6]`): a move, including a move out of a talk;
    - changes within the room's menu 1F0E (2ef8: d338);
    - the scene 2220, the mirror 20C2, the map's main menu, the globe and the flight's menu.
  - **Checked in a test tab:**
    - talk start: flip;
    - TALK TO ME: none;
    - STOP TALKING: flip;
    - room moves and a move out of a talk: none;
    - comms: one flip each at the list, the caller's menu and Viewed;
    - the Mixer Panel: in and out each flip.
  - **Approximations:**
    - the book's opening (af26 sets its menu with d33a, af40: no flip); closing it is a flip (aeaf -> d2e2);
    - CONTACT FREMEN TROOPS taken as 212E (via 430e);
    - the ship choice's ARGUE: the code flips twice, back to 1F7E (249d) and then to 1FFE again (a258). Ours shows one change, or none when both happen before a redraw.
- **Come with me / Stay here (95e2/9533)** neither rebuild the talk menu nor flip. Only a troop leader's rally does (9652).
  - Still to check: whether our talk menu's row changes from COME WITH ME to STAY HERE within the same talk. The original's row is chosen once, by 90bd, at the talk's start.
- **The exit handler on pop (d33a)** is not modelled as such. Ours ends talks on arrows and moves through separate code. Each of those should be checked against "the room menu replaces the talk menu → 97CF".

## 2. The talk loop (seg000:93aa-94f1, 9f9e-a0a7, 97cf)

### Starting a talk (93aa → 93df)
- Sets up the speaker `[47C4]`, the lip-sync data, and the head (9908).
- `[47BE]` = person × 8, the first of the person's lists in table DS:AA76.
- Marks the person met: `[0E]` and `[14]` get bit n.
- `[47A2]` = the person's record (0xFD8 + 16n). `[47BA]` = 0 (no resume point).
- **90bd builds the talk menu:** 1F7E, with the Come with me / Stay here rows chosen by the record's flags.

  It arms the flip (911a → d316) and sets the menu with exit handler 97CF (d338).
- `[47C2]` = 0x80 (the "said" mask), `[19]` = 0. Then the first line: 9472.

### Each TALK TO ME (9472)
- 9f40 resets the text box and `[1B]` = 0.
- If a phrase still has pages (`[47B6]`), the next page is shown (94dd).
- Otherwise the walk resumes at `[47BA]`, or at the top of list `[47BE]`:

  **9f9e** takes the first line whose condition holds. A line is skipped if it has been said (0x80), is not repeatable (0x40), and its flags share a bit with `[47C2]`.
- **A line found:** `[47BA]` = the resume point, then 94da → d280. The flip happens here, after the line has been set up, if it was armed.
- **None found:** `[47BE]` + 1, the next of the person's four lists.
- **All four done:**
  - 94c0 → d2e2: the talk menu is dropped. Its exit handler 97CF ends the talk, then the flip back to the room's menu.
  - The smuggler (`[47C4]` = 0x0D) instead goes back to his first list with `[47C2]` = 0x20 (94c3-94d8).

### Each line (9fd8-a0a7)
- **When the speaker changes** (not in a close-up, `[46EB]` = 0, speaker < 0x10): a0f1, then the head slides down (`ui_head_animate_down`), then 3af9 and the new lip-sync data.
- **The text:** formatted (88f1, format_interpolated_string) and laid out in the balloon (8b11). A phrase ≥ 0x80 in its first byte is a page break: back 4 bytes, then the rest of the phrase.
- **c85b** starts the voice.
- **The line's action:** the low 4 bits of byte 0, through table A107 (1-based).
- **[si+2] & 0x0C:** the line is marked said (bit 0x80) unless it already is.

### Ending a talk (97cf, the exit handler)
- Lip sync stops. The record's byte 15 gets 0x20 and loses 0x04, and `[47E1]` = 0.
- **When flying** (`[11C9]`): the flight's own return (4abe).
- **Otherwise:** 8c8a, then the person's follow-up (9655 / 9673, by the record's flag 0x40, and the `[2B]` battle path 9840).

### Ours, compared
- **The walk itself** (story.js `talkOn`, `lineFrom`, `pick`, `prep`) follows 9472/9f9e: the masks, the four lists, the resume point, and the end on action 6.
- **Fixed:** the smuggler's repeat (94c3) was missing; his talk ended when his lists ran out.
- **Still to compare:**
  - the head slide only on a change of speaker (9fd8);
  - the flip timing in the talk: one flip at the start (911a + 94da), and none per line unless a line's action sets a menu (a258 argue: d323);
  - 97cf's follow-ups 9655 and 9673.

## 3. Drawing a frame (seg000:2db1-2e97, 37b2, 39ec, 3b59-3e12, 3af9)

### The full redraw, in order
1. **2db1** draws the panel onto the front buffer (d717), then d95b, and sets `[47A6]` = FF (the arrival reactions of step 9 are skipped).

   **2dbf** is the entry for room moves (407b, 4776), which leaves `[47A6]` alone.
2. **The SAL is opened** and the flip flag `[DCE6]` cleared (2dc4: no menu flip across a redraw). `[47A4]` = 0 and `[47AA]` = 0 (no first person yet).
3. **2eb2 sets the menu.**
   - During a scene (`[4774]`): the scene's menu 2220 (2ec6: d338).
   - Otherwise:
     - 2e98: the place's position;
     - 2efb: the room's rows;
     - 3090: the people list, which builds 1F0E's person rows and `[12]` (30a1-30b8);
     - 2ffb, then d763 draws the panel;
     - 1F0E is set (2ef8: d338).
4. **2dd3.** During a battle at Paul's place (`[2B]`): the night attack screen. Otherwise:
   - `[14]` = 0 and `[46DF]` = 0;
   - **37b2 draws the picture** (step 5) into fb1;
   - fb1 is copied to fb2 (2e1d), which keeps the clean picture that heads and the comms are drawn over;
   - ad5e, 1834, then Paul's bust (`ui_draw_head_and_shoulders`).
5. **37b2, the picture.**
   - The game area is cleared.
   - **Outdoors** (`[8]` = FF or a negative room byte): the sky (`set_sky_palette`), the landscape (380c), the harvester and ornithopters (4e12), and the sietch entrance (4d06).

     In flight (`[11C9]`): the first HNM frame instead (37f4).
   - **A room (39ec):**
     - the sky behind the windows for the palace's rooms 1005 / 2005 (`draw_sky`);
     - room 1 of 0x21 draws the outdoor view first (37eb);
     - then **draw_SAL**;
     - then the ornithopters in the window of palace room 1 (3a2b-3a79, `[46FF]` of them);
     - then the frame task of room 4 below area 0x20 (3a7c: c0b6 every 12 ticks).
6. **draw_SAL (3b59).** The room's records are drawn in file order:
   - sprites (3baf);
   - polygons with gradients (3be9);
   - a driver call for type C0 (3bc9).

   **Sprite code 1 is a person's marker (3d12):**
   - It takes the next slot, read from the last slot backwards (`[47F6]`).
   - The slots are filled by `sal_read_position_markers` (3d83). During a scene they come from its own list (`[4778]`). Otherwise from `[12]` xor `[10]`: the people at the place minus Paul's companions.

     Person n goes to slot (n + `[C5]` & 0x0F) mod (number of markers), or the first free slot. The Fremen chiefs 0x10+ follow.
   - The person's position is saved at 47F8 + 4n (3d3c), then the figure is drawn (3d2f: PERS sprites 2k and 2k+1; Paul hidden in a robe for 0x11; the captain held for 0x12).
   - **The room's items listed after a marker cover the person.**
   - With `[47A4]` & 0x81 set (outdoors, or the close-up pass) **no one is drawn at the markers.**
7. **The palette.** If day/night changed since the last redraw (`[46DF]` ≠ `[46E0]`), transition 0x10 with the redraw 0F66 runs (2e3f).

   Otherwise the palette is set and the whole frame copied to the screen. This is the time-of-day change, still a cross-fade in ours.
8. **The idle timer starts** (2e58: `[DC5A]`).
9. **35AD, the arrival reactions,** unless `[47A6]` was set:
   - `[1A]` + 1;
   - in room 8 with a load and Duncan there: the shipment (2566);
   - then each person in the room reacts (35e3 → 36ee with 3520, `[23]` the reason).
10. **The head comes up** (2e7a), or the scene's next step (3723), or in the open the first speaker (978e).

### The close-up (3af9)
- **3af9** takes the speaker's saved marker position (47F8 + 4 × `[47C4]`).
  - **No position** (FFFF), which is a companion's case since companions are never placed: nothing is done. The picture stays the room as it is, with its people.
  - **Otherwise:** the room is drawn again with `[47A4]` |= 0x80, so it has no people. The driver's zoom (`[3949]`, bp = 6) is then centred on (x ≤ 0xF0, y ≤ 0x71) and copied over the screen. The talking head is drawn on top of that.

### The comms room
- The panels, glow and screens (2806, 276d, 27c9) are drawn onto the screen after the room picture is up, so they are above the people and items.
- The caller's portrait (28b5) and Arrakis (2555) are drawn by a transition 8's redraw.

### Ours, compared
- **These match** (web/game/ui.js `placePeople`, `drawSlots`, `troopLeaders`):
  - the slot rule, companions left out, the markers read backwards, items after a marker covering the person;
  - the close-up rule (no zoom and the room's people for a companion; the zoomed room without people otherwise);
  - the comms canvas over the room (28146ca).
- **Differs:**
  - the time-of-day change is a cross-fade, not transition 0x10 (step 7);
  - the ornithopters in the window of palace room 1 (3a2b) and the frame task of room 4 (3a7c) are not checked against ours;
  - Paul's bust is drawn on every redraw in the game; ours animates it on its own timers.

## 4. Tracing a scene in the emulator (tools/emu_scene.py)

- **What it does:** runs the original's own routines from a save, one click after another, and logs every step.
  - Drawing, sound, waits and input are stubbed and logged with their arguments.
  - Transitions still call their redraw routine.
  - The flip is logged with `[DCE6]`.
  - Driver calls are skipped.
  - Line picks, line actions, menus set and every write to the game's state are logged.
- **Setup:** dump the start with `node tools/emu_js.mjs SAVE 3f27 OUTDIR 0 1`. Then run
  `python3 tools/emu_scene.py OUTDIR SAVE 3f27:bp=3` (with unicorn importable; run it from the repo root).
- **First case:** the day-1 save, Back from the throne room. Leto reacts (3520 → 96f1) with line 0x190, action 2 (a1d6: `[47A5]` = 0, Paul stays). The line is marked said (`[AC06]` |= 0x80). The talk starts with d316 + the talk menu 1F7E (exit 97CF) and the flip. The other three arrows find no line, and Paul moves (4057 → 2dbf → 35ad).
- **Next:** log ours the same way, from the same save, and diff the two.

### The shipment, traced (the user's DOSBox save, day 6)
- **The clicks:** Right, Up (Duncan's room), Duncan, TALK TO ME × 6, ACCEPT, COME WITH ME, Down, Left.
- **The original:**
  - Duncan's lines are 4E2, 4E6, 4F6, 50C (action 10), 514 (action 10), 524 (action 8: 2239, which sets up the offers), and 540 (action 4: a24d `[9F]` = 0, d323 choice menu with its flip).
  - ACCEPT (241a): `[9F]` = 1, `[1A]` = 1, d2e2 with its flip, then line 568 (action 9: the load `[C0]`, `[1158]` = FFFF).
  - COME WITH ME: line 5DA, `[23]` = 0 (95f2), `[10]` |= 8. The talk menu keeps COME WITH ME.
  - Entering room 8:
    - 3fca `[23]` = 5, then 2eb2 (`[1248]` = 0x26);
    - 35ad → 2566: 9568 Duncan leaves Paul's company first, then the stock, `[BF]` = 0x80, `[118D]` and `[CF]`;
    - 25dd: 2677 sets `[47A9]` = 1 before the redraws, so `[1248]` = 0x28; 2696 clears it;
    - after the glow fades, 36ee → 3520: Duncan's line 5B4 and the talk's flip.
  - Then TALK TO ME: line 4AA, then 4B6 (action 15: 24b0, `[C0]` = 0, `[BF]` |= 1, the message posted at 26da).

    The talk's end (97cf) rebuilds the room's menu: `[1248]` = 0x27, the console lit green.
- **Fixed in ours from this trace:**
  - the offers at action 8, not when the talk opens;
  - `[9F]` cleared by actions 4 and 5;
  - no `[23]` write when a talk opens;
  - `[23]` = 0 after any COME WITH ME;
  - `[23]` kept after the arrival reactions and set to 5 before every move (3fca);
  - the talk menu's row fixed when the talk opens;
  - Duncan leaving Paul's company at the start of 2566;
  - room 8's picture from `[1248]`, set where 2efb runs; our glow overlay for a waiting message is removed.

### The end of a talk (97cf), compared and fixed
- **COME WITH ME / STAY HERE** only set or clear the person's companion bit (record +0F 0x40) and `[10]` (9608-9616 / 9556-9568).
- **The companion boxes `[1152]/[1153]`** follow at the talk's end (97cf):
  - 9673 puts a companion in the first free box. With both taken, the first box's person stays behind with `[23]` = 0x64 + picture and reacts once the room is drawn (9870 → 9898 → 36d3).
  - 9655 takes a non-companion out of the boxes.
- **Then** the room's menu, people and picture are rebuilt, and Paul's bust comes back up (9895).
- **The trace** (the user's save): Duncan's box is filled at 96AB when Paul walks off after COME WITH ME, and emptied again in 2566 (9669).
- **Ours:** `talkEnd()` runs wherever a talk ends (STOP TALKING, the lines running out, the answer's cut, an arrow, a room move); `join()` is no longer called at COME WITH ME.
- **The panel bust (1803):** every line slides it down if it is up (`[E8]`), and the talk's end brings it back up. Ours lowers it while a close-up is shown, which comes to the same thing.

## 5. Input on the Dune Map: windows first (seg000:5c03-5ce3, d6fe, 6946)

The map has two window slots: **[DBE0]** (the front window) and **[DBE2]** (a second one). Each holds a pointer to a rectangle
(x0, y0, x1, y1) that `d6fe` tests the pointer against.

| window | rectangle | set by | handler |
|---|---|---|---|
| the spice density / troop occupation window | DS:4710 | 5416 / 79ee (moved under or over a troop's box: 7a15) | 5923 |
| a troop's box | DS:18E9 (194A while its timer runs) | 7a1e / 5bb3 | 7e97 |
| a place's box | DS:1668 | 5f5f | (5fb0's menu) |
| MODIFY EQUIPMENT's second box | DS:1940 | 7de2 (in [DBE2]) | 7eb8 |

**A click (5c76)**, in this order; the first that applies is the only one acted on:

1. **The front window** ([DBE0]) contains the pointer: the density window → 5923; any other → 7e97. Nothing under it on the map is reached.
2. **The second window** ([DBE2]) contains the pointer → 7eb8.
3. **MODIFY EQUIPMENT** is on ([46F5], set by 7cbb, cleared by 7d68): any other click ends it (d2e2).
4. **A troop's figure** under the pointer (6946: the figure list 3CBE, 0x11 bytes a figure, x0 y0 x1 y1 as the figure stands now, from the
   last drawn back, strictly inside, figures with +0C bit 0x40 left out): one of ours (+3 under 0x80) → 872c; anything else goes on.
5. **A place** within 0x14 of the pointer (5e6d), not the one already shown ([46F8]) → its box (5fb0).
6. **Anything else**: every box and window closes (5cca: 5f79 the place's box, 79de the troop's, 58fa the density window) and, with a
   troop contacted ([1954]), the menu goes back (d316, 8763, d280).

**Pointing (5c03)**: a troop's box timer ([DBE0] = 194A) is handled first; then, when the density window is in either slot and holds the
pointer, the place within 9 of it is named in the window's bar (5c46 -> 5692); otherwise 5746.

**Ours (web/game/ui.js, the Dune Map):** the boxes drawn this time (`BOXES`) are the windows. The first listener on the map layer
(capture) marks a click that falls inside one; inside a window only the window's own controls act - its background and anything of the
map under it (the place zones, marked `data-layer="map"`, and the troop-figure test) are not reached, and place zones under a window are
removed once the map is drawn. Outside the windows the order is the game's: the figure (6946), the place, the open map (5cca).
Elsewhere: a click on a person in a room (d50f) is not taken while a notice, a scene's picture or the comm screen is up.

### 5.1 The rest of the screens

- **Transitions** (the dissolves 2a68 / 28e1, the mosaic 2f53, the TV collapse, transition 8): each is a loop of its own; the game reads
  no input until it is over (the pointer and the menu are only polled in the main loop, d83e). Ours: `inputLock` is raised for the length
  of every transition, and a document listener (capture) drops clicks, presses and keys meanwhile.
- **Rooms and the outside view** (d50f -> 9215): a click on the picture is a person's figure (the people's marker spots, 47F8), else
  outside the ornithopter's spot (TAKE AN ORNITHOPTER) or the way in (ui_click_room_up); ours keeps that order, and does not take it while
  a talk, a notice, a scene (its picture included) or the comm screen owns the picture.
- **The menu panel** (d323 -> the rows of the current list): only the rows the current menu shows answer; ours draws and hit-tests the
  shown rows only, and stays still during transitions (above).
- **The cockpit and the worm's window** (4320 -> 4500s): only the map window's rectangle (DS:149C) takes a pick; ours tests the same window.
- **The Dune Map's edge scrolling** answers only while the map is on screen (`V.kind === 'map'`), beside the picture on its rows.

## 6. Troops and battles (seg000:6c6f-7600, 0acd-0d44, 7bb9, 9f9e, a8fa)

### The troop record (DS:08AA + 27 x i, 67 records)
- `+3` the job (low nibble: 0 mining, 1 prospecting, 2 new/waiting, 4 training, 5 espionage, 6 attack, 8 irrigation, 9 bulbs), bit 0x10 cannot work, 0x20 out of the fight, 0x40 walking, 0x80 Harkonnen.
- `+10` flags. None of the high byte is ever cleared once set: every write keeps it (6e16 `and 0FFDFh`, 32a5 / 70c8 the low byte, 6ef9 the low two bits, 6af1 / 7068 / 71f2 single bits 0x100 / 0x200). So:
  - 0x400 "won a battle" (75bd, set for each attacker still in the fight when the fort falls) stays for good: troop leaders' line 122/18 "We've won the battle" (cond 507: +10 & 0x400 and the troop's place a fort, `[4D]` = +8 > 39) is said on every contact while that troop stands at a fort, whatever its job; the line is repeatable (flag 0x40).
  - 0x800 "trained by Gurney" (7209: the training clock runs out at the sietch in `[473C]`, Gurney's when his record `[101A]` has 0x80, i.e. stationed, not with Paul) stays for good: line "Gurney Halleck is a very qualified instructor" (cond 577: job 4 and +10 & 0x800) keeps coming after Gurney has left with Paul.
- `+12` 0x400 held (1e43), 0x800 released, 0x1000 fortress transformed (6e1a).

### The leader's lines
- ASK FOR MORE INFORMATION and the talk use record 122 (person 15) walked by 9f9e: the first line whose condition holds and that is not marked said (a said line with 0x80 is passed over unless it has 0x40, repeatable).
- Remarks after an order use 7bb9: record 124 (0x0F x 8 + 4) with `[23]` = the topic (0x0A a new job, 0x0B a move, 0x0C equipment, 0x0E / 0x0F nothing to find).
- The summary 31f6 is always taken first: `[2F]` job, `[30]` +3, `[32]` +10, `[34]` +12, `[11F3]` = job + 0x18 (the name in `{84}`).

### Voices of lines with takes (8a3b-8acc, a8fa, a90b)
- A line with flag 0x10 has takes; the take letter comes from the first placeholder the game knows (`{84}` the job: plain spice mining, E training, I ecology ...). It is part of the file name; when that file is not on the disk, `open_pcm_voice_file` fails (a91f) and the line has **no voice**, there is no fallback to the plain take.
- PO04A ("We've been asked to do {84} but can't start it right now") is recorded only plain (spice mining) and I: a training troop says it silently. Ours had fallen back to the plain take, so the voice said "spice mining" under the subtitle "Military Training".

### The battle scene (0acd, frame task 0b45 every 3 ticks)
- The scene and its particle engine are decoded in ui.js (introNight): rockets (sprites 4-19, from the four points DS:1592 with the steps DS:15A2), flak (0x14-0x1B, 5198 headings), bursts of explosions (0x1C-0x2D), palette flashes `[485D]` (0x10: palette 0x37, 0x0A: 0x36, faded to 0x35 by [3951]).
- MASSIVE ATTACK (7317) sets `[473A]` = 1: 0c5b clears bit 4 of every launch word, so every launch is a rocket volley. After the fight its 20 steps (7370-738f) set the flash `[485D]` to 0x0B or 0x11 (rand_masked 0x201) and wait 0x28 + ah ticks (wait_interruptable: input ends a step), then `[473A]` = 0 and 1b8d.
- FIGHT FOR A WHOLE DAY (0fc5) is up to 16 hours of 0fd9 while `[2B]`; the scene is left as it is.
- Arriving where a battle is on (503c) raises `[2B]` at once; the scene is the battle, no question is asked (6144, its screen, is not ported).

## 7. The map at its own scale (seg000:b714-b826, DNVGA 23EB)
- Used by the cockpit (window (81,45)-(241,134)), the flight's small map (204,4)-(316,60) and a vision's map window (176,32)-(288,88): `map_draw_zoomed_globe` with `[46EB]` bit 0x80 clear.
- b714: the window's centre row is (h - 1) / 2 down; `[197E]` is held within +-(0x56 - that) (the cockpit +-42, the small windows +-59).
- b776 / b7d2: one map row a screen row (TABLAT: offset, width; north rows below the equator's start 0x62FC), 2 x width bytes, from the centre x word's column less half the window, wrapping; a row narrower than the window is centred (the rest of the buffer is left as it was).
- The game's call table `[38xx]` holds far pointers into the driver's jump table: `[3929]` is entry 29 (1F4C, the zoomed map), so `[390D]` is entry 22 (23EB), `[38BD]` entry 2, `[394D]` entry 38, `[3951]` entry 39.
- DNVGA 23EB: from the bottom row up, each byte as palette 0x10 + (byte & 15). 2396: for |row| >= 70, `dx` = CS:2384[|row| - 70] (2, 4, 6, 8, 11, 14, 16, 19, 22, 25, 28, 32, 36, 41, 47, 54, 65, 75); the row then starts with dx - 4 black pixels and 0x1C 0x19 0x18 0x17, the land between, and ends with 0x17 0x18 0x19 0x1C and dx - 4 black (23D7); 2 x dx wider than the window blacks the whole row. The rim always covers the gap a centred narrow row leaves. Checked against the driver in the emulator (rows 60-87).
- Ported as `flatMap` in web/game/zmap.js. The density window (5692, MAP2 fields) has its own colouring and is not this path's output.

### Plants on the Dune Map (633b, found after the VGA blit proved to ignore the flags)
- The driver's zoomed blit (DNVGA 2025: `adc al,al` and three shifts) keeps only a map byte's low nibble, so the plants flag (bits 4-5 = 0x10, set by the ring routine 6515) never reaches it.
- The plants are sprites: `5dce` starts with `633b` whenever the map screen is redrawn ([46EB] bit 7). For each of the 36 rows from `[197E]` - 0x12 (y 4 .. 144), `634d` takes the cell at the view's x word (`[197C]`), then `636a` walks right and `639a` left, 4 pixels a cell, the row wrapping round. A cell whose `byte & 0x30` is 0x10 gets `63c7`: ONMAP 0x78 (120), or 0x79 (121) when the next cell is a plant too, at the cell + (index & 3) down and ((row length + index) >> 2 & 3) across, centred by `c343`.
- They are drawn before the places' icons and troops. Ours: ui.js, just above the places' loop of the Dune Map.

## The battle's end screen: [46D9] = 6 (7500, 1c01, 0d841 -> 0d8e)

- 6144 -> 60f8 is the tide `[FD]` (core `battleTide` / `tideAt`). `[FD]` itself is never read by the program; the Dune Map's place window (60ac -> 60d6) calls 60f8 again and draws it as the arm wrestle (see the end of this file).
- `[46D9]` is the game's death event. The main loop checks it after every frame (d831: no hourly work while set; d841-d848: `call 0d8e` when non-zero). 0d8e (when `[47A9]` = 0 and the byte is below 0x80) plays the death: flashes, WORMSUIT music, DEAD.HNM, the words COMMAND1 0xBA + event said by the person at DS:225D[event] (2: 12, 4: 10, 6: 9, 7: 11), then the RESTART / LOAD / EXIT menu.
- Event 6 is set by 7500 (74b6: the attack on the place Paul is at fails, `di == [114E]`, no fort made, 5d44 not run) and by 1bfa-1c01 (a pending event 4 at the hourly battle check becomes 6). Event 4 is 503c: Harkonnens at the place, no attacker left.
- Port: `battleScreen` (core `extra`) is consumed by the UI's main-loop check next to `gameOverEv` and played by `gameOver(6)`. The battle-end notice (`battleOver`, 1b90) is skipped while it is set.

## Chani's release: the Stay here bonus (9533 -> 954c -> 9551)

- 1e01 (si = a person record) is the test of the hourly release (1d9f): phase 0x5D, +0E = 7 (Chani), +2 = 0x80 (at a sietch), then [si] = 2 and the place d = 0xE4 + 28 x +3; carry if a troop listed there is held (+12 bit 0x400). Core `chaniHolds`.
- 9533 is the reply to STAY HERE (topic 6; 9533 is the routine's start, dw at 910e). With the answer given it runs 1e01 on the person ([47A2]); with carry, `[00F9] += 0x10` (9551), then 9556-9568 takes the person off Paul's company. The release counter [F9] otherwise grows by 8 an hour and wraps at 0x100, so each Stay here with Chani at a place with held troops shortens it by two hours. Core `chaniStays`, called by the page where the reply is applied.
- 11cb (when 1f0d finds no held sietch left) is `chaniFree`, already ported.

## The equipment tail (7d81 -> 7dbd)

- 7d81 is the shared end of two routines: the MODIFY EQUIPMENT screen (menu callback 7d68, its only exit) and a successful GO & SEARCH FOR EQUIPMENT (77d7 -> 778f). It redraws (8461), turns the kit before ([3D]) and after (+19) into [3D] = gained, [3E] = lost, [3F] = 0x40 if the pistol-class bit is gained at Paul's place ([1150]), runs the work check for an ecology troop (7db1-7dba: 6c15), then says the troop's remark with code 0x0C (7dbd -> 7bb9).
- Port: `troopRemark(t, 0x0c, was)` after the work check, on Done, on any other leave of the equipment mode, and after a search that took a kit.

## The book's menu (af26 / aeaf)

- Opening (af26): the frieze and the book's sides are drawn, then `d33a` sets the book's menu (bp = 2032, exit handler d917 = ret) with no d316 / d280: no flip, whatever menu was under it. The page turns are the screen transition 0x0E (b02c -> b036), not the menu flip.
- Closing (aeaf, `[2943] |= 0x10`, then `call d2e2`): d316 arms the flip and d280 plays it, back to the menu under the book.
- Port: `FLIPMENU` keeps 'book' (a flip when it is left), and `armed` in the panel never flips for a change *to* the book.

## The globe's EXIT GAME (DS:2048 -> 0e3e -> DS:20B6 -> 003a)

- The globe menu's last row (EXIT GAME, handler 0e3e) sets the menu DS:20B6 with a flip (d323): YES I WANT TO EXIT GAME (handler 003a, `exit_with_error`: mouse reset, drivers uninitialised, text mode 3, back to DOS) and NO I WISH TO CONTINUE (handler d2e2: back to the globe menu, with the flip).
- Port: the same two rows (a flip menu, `20b6`); YES saves and shows the DOS prompt (`C:\DUNE>`), since a page cannot close itself; a reload starts the game again. The death screen's EXIT keeps its restart.

## render()'s counter (found 2026-12-09)

- Commit 3a0e169 (2026-12-07) left `renderGen++; orniCheck();` inside the trailing comment of render()'s first line, so for two days no drawing was ever numbered and the ornithopter ledger never ran. A map drawing could then be overtaken without dropping out, and its old animation timer (which cleared the shared handle, not its own) stopped the current drawing's animations. Restored, and each timer now clears only itself.

## The arm wrestle in the place window (seg000:60ac -> 60d6 -> 60f8)

- A place picked on the Dune Map gets its window from 600e. 60ac asks 627e whether the place is in a battle: +0A bit 2, or a Harkonnen-held fort (5d36 without carry) with Atreides attackers fighting (5098, dx != 0). With a battle the equipment list is replaced by the text COMMAND1[0x4B] 'Battle:' (the draw call's ax is the table index + 1) and, at `x + 0x2F`, `y + 6` from the text's start (box x + 4, box y + 25), the ONMAP sprite `0x8E + ((tide + 0x0F) >> 5)`, where tide is 60f8's byte (0x80 = even). ONMAP 142-150 are nine 35 x 24 pictures of two arms wrestling (blue / red), 146 upright.
- Port: `tideAt(d)` (core) and the `battle` branch of the siet box (ui `renderMap`). Checked in a fresh tab on BATTLE_D18 (tide 210: frame 149).

## The night-attack screen's background sprite, [11DD] (503c -> 5075; found in pass 6 by the emulator sweep)

- 0acd (the night attack, the opening's too, and the battle at Paul's place from 2dd3) draws the icon list at DS:11DD with draw_icons_list_at_si (c21b: word sprite, word x, word y, ... until FFFF): ATTACK sprite [11DD] at (0, 0x4C), then sprite 1 at (0, 0x86). A new game holds 0x31 (the opening's scene).
- 503c's `inc [2B]` join (5058 -> 6144 -> 505f-5075) sets [11DD] from the place's area byte (+8): below 0x20 (a sietch) 0x2F; 0x20-0x27 and 0x30 (villages, the Harkonnen palace) 0x30; any other (forts 0x28-0x2F, above 0x30) 0x33. Sprites 0x2F-0x33 are five 320 x 58 skylines of ATTACK.HSQ.
- Ours never wrote the byte (so a battle at a sietch kept the previous value) and always drew 0x31: now `core.battleBack` (called where `battleAt` raises [2B]) and `introNight` draws `st[0x11dd]` for the battle (0x31 for the opening). The 2 differing runs of the 648-run sweep (saves S1-S4, 48 hours each) were this byte; the staged cases (raid, spies, attack, plants, wind-trap, merge, prospect) differ nowhere.

## The boot and the new game (seg000:0000-0029), and the book's pages (b17a)
- The program always makes a new game as it starts and saves it as DUNE37S0.SAV (0027-0029: create_save_cl with cl = 0xFF; b389 -> b427 -> b4ea). A new game is that save; no other new-game path exists. `core.newGame` makes it from the same inputs, in the same order (the build exports them from the player's files to `web/assets/newgame/`):
  - the data segment as loaded: DS:0000-1260 of DNCDPRG.EXE (seg001 = paragraph 0xF4B of the load image, file offset 512 + 0xF4B0; the code and data in the EXE are not packed);
  - 00b0 -> 00d1: TABLAT at DS:4948 with its words byte-swapped; MAP read at offset 0 of its segment ([DCFE] = 0x62FC); DIALOGUE.HSQ at DS:AA76 with its first [0] / 2 words made absolute by 0098 (+ AA76);
  - 00b3 -> 0169 map2_resource_func: a count per MAP2 byte value (DS:4C60, 256 words starting at 7); for each place: b5c5 snaps its x word to its MAP column (col x 65536 / row length), +6 = its MAP offset, the MAP byte |= 0x40, +10 = the MAP2 byte (the spice field), +11 = that field's count >> 4; for each troop in each place's list (6603, callback 01e0): +4 the place, +6 / +8 its x / y, +12 = (+12 & 0x70) | (first name & 0x0F) with bit 7 flipped for first names over 3, 5 and 9;
  - 00b9, 00bc: b17a twice (the book's first two pages, below);
  - 0013 play_intro2's end (0292-02be): [C5] = 0, [115] + 1, 08f0 with dx 0x200A, bx 0x180 ([4], [6], [8], [114E] = 0x100); 001e: [2] = 2.
  - [0] is the last rand() of the boot's input waits (d84b, dda0; rand e3cc, seeded from the BIOS clock at 00c3), so it differs at every start; `newGame` takes one step of the game's generator from the clock.
  - Checked: `tools/newgame_check.mjs` against two new-game saves the original wrote on different days: every piece (state, dialogue table, map plane, CS:00AA, the 104 bytes after the table) is the same, apart from [0-1] and [11CA]. OPEN: [11CA] (cleared by 4ac4, set by 4aca; what sets it before the boot save is not found) is 1 in one of the two; `newGame` leaves the program's 0. APPROXIMATION: the map plane's last byte packs 3 bytes past MAP's end (b439 reads 0xC5FC bytes), whatever memory follows it; their flags are taken as seen in the original's saves (0, 0x20, 0).
- b17a (called at 00b9 / 00bc, by set_game_phase at 122d, after chapter 0x15's direct write at 2bc1, and by line action 11 at a227) adds the book's next page: with [C6] bit 7 set, 96b5 walks speaker 0x10's list ([AB84] = dialogue script 135) through 9f9e with [47C2] = 0x80, so pages already said are passed over, and says the first whose condition holds: one page per call. Ours did not run it at all (NOT PORTED at 122d) and showed a book page when [2A] reached the value in its condition; now `story.bookPage` and `Game.book` run it at all five places, and the book's own pages are the ones said (games played here before this change also keep the old rule: most pages' conditions hold only in their own chapter, so they cannot be said afterwards).
- The book's log (a05e-a08d): a line said for the first time whose record has a topic (+2 bits 2-3) is logged as the word record | speaker << 11 at CS:[[11BD]] with a 0 word after it, and [11BD] += 2. The log starts at CS:00AA, over the start-up code (00b0-014b), which is why the save keeps CS:00AA-014B (b452). `Game.noteSaid`. Checked on 15 saves from the original: the log's speaker 0x10 entries are exactly the pages marked said, and every other entry belongs to its speaker's scripts; from the new game, the chapters give 7, 11 and 13 pages at chapters 0x15, 0x39 and 0x5C-0x64, as in those saves.
