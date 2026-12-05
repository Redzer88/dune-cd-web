# Ornithopter: cockpit, take-off, flight, landing

Decoded from the game's code (listing `seg000:xxxx`) and checked against the user's recording of real flights (2026-12-04, 93 s: a targeted flight
Carthag-Tuek -> Carthag-Timin, then a directional flight into the open desert).

## Resource numbers

`open_resource_by_index` (seg000:c13e) / `open_resource_by_index_si_into_esdi` (f0b9) take an index into the pointer table at DS:31FF
(each entry: a size word, then the file name). The flight's resources:

| index | file | use |
|---|---|---|
| 0x24 | ORNYPAN | cockpit frame and instruments |
| 0x28 / 0x29 | SKY / SKYDN | sky palettes |
| 0x2a | ORNYTK | take-off / landing frames of the ornithopter |
| 0x33 | ORNY | parked ornithopter (draw_orni, 3aa9) |
| 0x34 | ORNYCAB | (opened at 1898, 36ae, 3763, 5a28 ... not the cockpit) |
| 0x42-0x54 | DN20-DN38 | flight landscapes (first opened at 55d5) |
| 0x63-0x68 | MNT1-4.LOP, SIET.LOP, PALACE.LOP | approach loops |

Full table: indexes 00 ICONES ... d1 DNSBP (dump with the snippet in this file's history / `tools`).

## Cockpit (seg000:42e9)

- The "Take an ornithopter" screen is the Dune Map's own code with `[473E]` = 1 and `[11C9]` = 4 (the Dune Map: `[11C9]` = 8 at 42b5).
  The same `map_draw_zoomed_globe` draws the map; only the frame differs.
- Background (`439f` -> `43cc`): the sky (`draw_sky`, unless `[2B]`), then ORNYPAN icon list DS:14B4:
  sprite 0 at (0,19) the cockpit, sprite 1 at (10,43) the instruments' lights.
- Over the map each redraw (4358, 4386): ORNYPAN list DS:14C0: sprite 2 (the green grid) at (79,45).
- The map is clipped to the rectangle at DS:149C, copied to `[46E3]`: (81,45)-(241,134).
- Icon lists are (sprite, x, y) word triples ending with FFFF (`draw_icons_list_at_si`, c21b).
- The map itself (`map_draw_zoomed_globe` b6c3 -> b714 -> b7d2) is drawn like the spice density window: one MAP byte per pixel, one row per
  row, centred on the view centre `[197C]`/`[197E]`, so it is four times further out than the Dune Map. Its colours are ORNYPAN's palette
  entries 20-31 (orange to near black). Places are ICONES 58-62 by area (5e42; 63-67 when 7c8f > `[1176]`, not decoded).
- Title (small font, 85,39): "SELECT DESTINATION ON MAP", "Sietch: <name>" over a place, "DESERT" over open land (with a direction,
  COMMAND1 217-224, not decoded yet).
- The view starts where you are (4320 -> 5b5d `get_map_position`: the place's +2 word and +4 row). Checked on the recording (0:14, at the
  palace): our window matches the real one row for row and column for column (correlation 0.9 in every band of rows, offset 0).
- Scrolling (`ui_click_map_*` 881f-882e, steps at DS:145E-146D): up/down 12 rows, left/right 4098/65536 of a turn; the row is held within
  42 of the equator (b74a). Arrows just outside the window, the panel compass and the arrow keys.
- Place icons (5e12-5e2b): a sietch further from Paul than his reach `[1176]` (distance 7c8f: the larger of the column difference at
  Paul's row, x-word / step DS:4880, and the row difference) is ICONES 63, the arch in palette 224-234 (dark reds and browns); within
  reach ICONES 58. `[1176]` starts at 1 and grows by 20 (a1aa), so at the start every sietch is brown.
- Built in web/game/ui.js (`cockpit`, `cockpitTitle`). Known differences: the palace's shape (real: a wider red mark), the
  "DESERT <direction>" text.

## Take-off and landing of the parked ornithopter (seg000:47ce, 4821)

- One routine for both: frame counter `[4731]` steps every 0x14 ticks (`wait_processing_frame_tasks_interruptable`).
  Take-off: counter 1 -> 0x21, step +1, sound 6. Landing (48e5): from 0x1F, step -1, sound 7.
- Each step redraws the scene and draws the ornithopter from ORNYTK at `get_orni_position`; past frame 0x0E it also moves:
  n = counter - 0x0E, x -= 5n (take-off; +5n when landing), y -= n^2 / 2. Other parked ornithopters (`[46FF]`) stay drawn.
- At frame 0x0D (take-off) and 0x1A the sound driver is called (`call_pcm_audio_vtable_func_5`).

## Arriving at a place (seg000:488a)

- `calc_SAL_index` of the place: below 8 an approach video plays (HNM, until frame 0x3C for index 6 else 0x16, then to the end);
  index 9: `c8fb`; otherwise the landing animation above.
- Story: arriving from a flight at phase < 0x50 ... (4795: `set_game_phase 0x50` path, to be read).

## The flight's steps (seg000:4f0c -> 4b3b -> 5206)

- Every 0x300 ticks: re-aim (51cb -> 5124 -> 5133), step (5206), an hour every 16 steps; arrival when the map cell (b58b: offset of the row +
  round(x * 2w / 65536)) equals the place's word at +6 (4f4d).
- Heading 5133: drow, dxw; both halved only when |drow| >= 128 (raw bytes `83 FB 80` = cmp bx,-80h; the listing prints 80h). A row counts as
  256 x units; 0 north, 0x40 east, 0x80 south, 0xC0 west (32 * minor / major, from the nearer axis).
- Step 5206: parts out of 32 (5198); x step = unit * part / 32, where unit = DS:4880[row] = 65536 / (2w) rounded (00e7); rows in 256ths with the
  fraction kept at [11CC], at most one row a step (the x step cut to match); past row +-0x60 the heading turns 0x80 and x moves half a turn.
- Checked: every one of the 4,900 sietch-to-sietch routes arrives (web/game/ui.js `flyPath`).

## The footage (4e8e, 4ec6, cb61-cb93, 488a)

- After every step 4e8e takes the MAP bytes 6 and 7 steps ahead, adds them as bytes, halves, `& 15`; 4ec6 then sets the next clip [DC02] from
  the playing one [DC00]: below 8 MNT1 stays MNT1, MNT2/MNT3 -> MNT4, MNT4 -> MNT1; 8 and above MNT1/MNT4 -> MNT2, MNT2/MNT3 -> MNT3.
- At a clip's end (cb7c) the next is opened, and hnm_read_header copies [DC00] to [DC02]. MNT1 and MNT2 begin on the same picture, as do MNT3 and
  MNT4; MNT1/MNT4 end on it and MNT2/MNT3 on the other's, so every switch the rule allows is seamless.
- Arrival at a sietch / the palace (488a): 4ec6 with height 0 until MNT1 is playing and at frame 0x3C / 0x16, then SIET / PALACE from its first
  frame, which is that frame's picture (checked: mean difference 1.2 and 0.9 of 255).

## Colours by the hour (380c, 388d, 395c, 38e1, 3916)

- The flight clips carry no palette of their own. At the flight's start [22E3] = 1, so set_sky_palette loads SKYDN (resource 0x29, not SKY 0x28)
  entry TABLE[hour] + 4 * (day & 7) (TABLE at DS:2280: 8,8,9,9,9,9,9,9,9,9,9,10,10,11,11,11) into colours 73-223 (and 240-255).
- When the hour's entry changes (38e1) the new palette becomes the target and frame task 3916 steps toward it 0x40 times, every 0x10 ticks (5.1 s).
- Web: tools/flightclips.py exports the clips as palette indices (assets/flight/*.idx); ui.js `flyPlayer` draws them at 12 frames a second with
  SKY.palettes[skyPhase()] (the same SKYDN entries) and fades on an hour change.

## Desert (directional) flights (4586, 4944, 51cb, 2fd7, DS:1D72)

- In the cockpit, a click on open desert (not within 9 of a place) picks di = FFF0 + direction (4586; the direction only when the pointer is within
  3/256 of one of the 8 compass points from you, else FFFF). Its voice is 0x2AC + direction (0x2BB without one), the title blinks as for a place.
- 4944 with di >= FFF0 (`83 FF F0`: cmp di,-10h): [11CB] = FF, the clicked point as a map position (b5f9), the heading to it (5133), [11C8] = 1 so it
  is kept; [11C5] = [1150], the place it left: flying over that place's cell lands there. Every flight leg starts with [11CC] = 0x80 (5119).
- 51cb with [11C8]: the heading stays, except beyond row +-0x4D pointing poleward: then due east or west.
- Menu (2fd7): toward a place SKIP TO DESTINATION (4ffb) + CHANGE DESTINATION (497a); over the desert BACK TO STARTING POINT (50a5: a flight to
  [1150]), from game phase 0x32 also TOWARDS NEAREST PLACE (50c4 -> 5344: smallest max(|dx| >> 8, |drow|), places without +0A bit 0x80), then CHANGE.
- The compass window (mouse tables DS:1D1E / 1D72: x0, y0, x1, y1, flags, sprite, handler): toward a place nothing is drawn; over the desert ICONES
  0x2A (258,172) turn left -> 4ad0, 0x2B (270,170) -> 4f09, 0x2C (283,172) turn right -> 4ad7: 4/256 of a turn while held (flag 0x4000; the repeat
  rate is not decoded, 100 ms here).
- Stock: one leaves at take-off (4789), joins where it lands (4fdc: [11C5] + 0x15).
- Not built yet: places spotted while flying (4182 / 41e1), the flight surviving a page reload.

## Still to decode

- The flight itself (DN20-38 choice and movement, from 55d5), the small map, "Skip to destination" / "Change destination",
  directional flight's arrows and "Back to starting point".
- The approach videos per place type (MNT1-4, SIET, PALACE, FORT .HNM) and which place gets which.


## Worm rides (from the code)

- Commands (menu tables DS:20D8-221E, string n = COMMAND1[n - 1]): out in the open (2faa) SEE DUNE MAP, CALL A WORM (42d1, greyed before
  phase 0x4F), WAIT FOR EVENING / MORNING (hour < 11 / else); at a place (2f13) TAKE AN ORNITHOPTER (42e9), or with a battle there ([2B])
  MASSIVE ATTACK, FIGHT FOR A WHOLE DAY and CALL A WORM; on the Dune Map with Paul in the open ([8] = FF) and [0A] bit 0x40 (chapter 0x50's
  handler 117b) GO THERE RIDING A WORM (50ea; GO THERE FLYING AN ORNI 50db otherwise).
- Mode [11C9]: TAKE AN ORNITHOPTER sets 4 (42fa, [487E] = 2), CALL A WORM 8 (4285: VER.BIN loaded at cs:015F, VER.HSQ, [487E] = 1). The
  journey start ORs in the mode >> 2 (4709): 5 = flying an ornithopter (state 1), 0x0A = riding a worm (state 2).
- The destination picked (4534) -> 4703 -> 4795: an ornithopter (mode 4) takes off (47ce); a worm with the map closed ([46EB] >= 0) moves the
  story to 0x50 (47a8), [E8] = 0, and VER.HNM plays with SN8 (4913 / 491c). From the Dune Map ([46EB] negative) neither happens.
- The ride uses the flight's steps (0x300 ticks, 16 an hour) in state 2: the footage is DFL2 all the way (4ec6: [487E] < 2), and DFL2's
  HNM entry has flag 0x20, so each picture gets the worm drawn on it (ccae -> 4aeb -> 4d6c): VER.BIN's frame list (238 frames, each a list
  of groups of (sprite, dx, dy) of VER.HSQ at (0, 9) + (dx, dy), clipped to 318 x 152, looping at FF), in the picture's palette.
- No Harkonnen zone check (4182 is for state 1), no ornithopter taken or left (4fd2), no landing video (2dfb: [4732] = [11C9] & 1).
- NOT PORTED: the destination window's own look for a worm ([473E] = 0: 439f draws ORNYPAN differently; ours shows the cockpit).
