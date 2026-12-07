# To check against the real game later

Items built from the code (or measured once) that still want a capture of the real game in DOSBox to confirm.

## Deaths and game over
- DEAD2.HNM (Paul brought back after RESTART GAME): 20 pictures a second from the HNM table (10 ticks); not yet seen in a recording.
- Shot on arrival: the gap between the place's video ending and the first flash (ours: none).
- Speech balloons (Mixer on Balloons): built from 8d8a / 8b66 / 8f28 (boxes DS:2224-2234, ICONES 0x1C tile, justified lines centred up and down,
  side margins 37 from the capture); matches source_assets/compare/balloon_real_vs_ours.png. The box's x by speaker (91ce: table DS:22A8); in visions blue, rippling, no map
  window (a2a0) - confirmed by the user. MODEL: the box's edge in rooms (driver [3919]).
- Voices and lip movement for the death words and the companion's warning (9efd), and " WHAT ? " replaying them.
- The flash on screens not drawn from a palette (rooms, outside views): ours is a white veil.

## Dune Map and troops
- Troop box face crop for FRM1 and FRM2 (from the table DS:22B9; FRM3 matched a capture).
- The troop box moving to the lower half when the troop is near the top (7a00), and the face window and text a few pixels further in.
- Figure placement at a place with many troops (slots 4-16) and under attack (rows swapped).

## Flight
- Places spotted while flying (4182 / 41e1) and the in-flight events: not built.
- A flight surviving a page reload: not built.
- Steering arrows' repeat rate (ours 100 ms; the code's rate not decoded).

## Equipment
- GO & SEARCH FOR EQUIPMENT choosing its source place (7f90): ported, not checked in the emulator (only the trips are).
- Where the troop leader's remark appears (ours: under the map).

## Cutscenes (event scripts)
- Where the game waits for a click and where it goes straight on (ours: after each line, at op 08 and after 0A / 0C / 12).
- The pictures of op 0A (evening, DS:2290) and 0C (Chani, DS:2298): not drawn yet.
- The Fremen (0x0F) in a cast drawn with PERS 30 / 31.
- Chapter 3's comms-room scene played through in ours (rooms, casts and lines in order); compare with a recording.

## Moving with the arrows
- Reported by the user: outside the palace and sietches the arrows went the wrong way (left acted like back). Fixed from the code
  (seg000:3f27, the click zones DS:1C90-1CBA, the place's first room record, the step table DS:1454; emulator-checked): up enters, an exit
  with bit 0x80 steps out into the desert that way (sietches: right, back, left; the palace: back only), in the open each arrow is a step and
  stepping back onto the place's spot arrives there. The view now follows the position (380c): straight back the place gets smaller
  (sietch DS1-DS4, palace DP0 DP2 DP3, villages DV1-DV4, forts DF2-DF4, the capital DH1-DH3), elsewhere desert pictures by position.
  Confirmed by the user in DOSBox: no left / right at the palace door (left / right after one step back), the palace seen from a
  distance for three steps back, a sietch for three (the fourth picture, DS4, has it behind a dune).

## Worm rides
- The worm drawn over DFL2 (VER.BIN frames, one per picture): position and motion against a recording of a real ride.
- The destination window when calling a worm ([473E] = 0, 439f): ours shows the ornithopter cockpit.
- VER.HNM with SN8 at the start; DFL2 at 18 ticks a picture.

## Walking too far in the desert (built; recorded by the user)
- Code (3f49 / 2e62 -> 3723 / 3757): each step in the open counts in [4735]; at steps 20, 36, 52 SUN.HSQ and a pause; at 55 WORMSUIT and
  DEAD3.HNM in five transitions, 5 hours pass, Paul is put inside the last place (401f; a sietch's room 2, the palace's room 10), [E7] + 1
  (the "found unconscious in the desert" lines). The user's recording matches: three suns at night, DEAD3 (the face drying to a skull), then
  Leto talking in the palace. Reference: source_assets/compare/desert_collapse_real.png. Correction from the code: the collapse is checked only
  at the sun moments, so it comes with the fourth sun (step 68), as the recording's last, longer sun shows.
- Still to check: DEAD3's timing (ours: about 2 s a picture, from the recording; transition 0x3c not decoded), and who speaks on arriving in a
  room (ours: the first person there with a line in script 8n + 4; the game's rule not decoded).

## Notices said in close-up when idle (built)
- Code: the idle loop 2b2a from phase 0x15: speaker at Paul's spot ([12]) -> said after 50 ticks (0.25 s); otherwise after 450 ticks (2.25 s), the
  notice's place brought up to date (331e) and the speaker in close-up (2bd2 / 96d8, script 132 by the code).
- The two waits are DNVGA mosaic shimmers (driver entry 25e7, effect table CS:25A9): 0x28 = four 180 ms steps of 2x2 blocks, 0x26 = 2x2, 4x4,
  4x4, 2x2; each step redraws the picture as blocks filled from an offset in the block (lists CS:2FB7 / 2FD7, in turn). Ours redraws every 45 ms
  within a step (the real rate depends on the machine). Not ported: the speaker's voice for the notice lines. To compare on a capture.

## The ending (built)
- Trigger: entering room 2 of the Harkonnen capital (position 0x3002, 4072). The throne room (room 168: BUNK layout 7, fixed in tools/sal.py) with
  the cut-scene 128F; op 14 the final picture (FINAL.HSQ 0-4; the fades and driver effect 0x22 approximated); op 16 the cast credits (CS:165A, 3 s
  each, names COMMAND1 0x121-0x12E at y 157; driver effect 0x3a between scenes approximated by the dissolve), ending on the last scene.
- To compare with a recording of the real ending: the fades, the credits' transition and timing, each credit scene's background.

## Visions (built from the code, compared with source_assets/compare/vision_real.mov)
- seg000:2bd2 -> 2c9a: a notice said after the wait shows VIS (resource 0x23) behind the speaker; every 6 ticks DNVGA effect 0x0A (entry 0x5A ->
  CS:3500; the driver runs 0x100 above its file offsets): colours 0x80-0xBF turn round (0bdc) and a 116-row band of sideways shifts (+-5, table
  CS:3487) rolls down rows 0-148. The panel takes VIS's palette (light blue) and the command list is empty; a troop leader speaks with his
  troop's FRM face (2c23: troop 3 for message 0x0E, else the first troop at the place). vision_real_vs_ours.png.
- Lead-up (DNVGA mosaics, checked by running the driver in unicorn: 2fc1 / 2ff9 / 3031 = 2x2 / 4x4 / 8x8 blocks, 36 ticks each, offsets CS:2FB7 /
  2FD7 / 300F): 0x28 then 0x26 while waiting, then transition 6 (2c92, CS:2F53): the view to 2x2, 4x4, 8x8, the vision back through 8x8, 4x4, 2x2.
  Fixed: our mosaic stretched every picture of the scene (a standing figure) to the whole view - the 'enlarged Fremen'.
- Map window (b714 / b7d2: the map at its own scale, small ICONES place icons, 5dce / 5e42), compass window colour 240 (d741) and ring by place
  (3020-3073: 33 rooms, 34 a place's outside, 35 the open desert): confirmed by the user.

- Confirmed by the user (ours vs the original, by ear): the voices match; a vision's voice starts once, after the transition in (96d8 says the
  line without a voice: a0c9 voices only while [EA] <= 0), the 3000-tick wait (15 s) counts from it, and the place name after a troop leader's
  report finishes before the vision closes. Some recordings hold the line more than once (PC3E9O: three readings in 16 s); the game plays
  the file until its lip data ends or the vision closes. Still open: whether the original cuts Thufir's third reading (user: only two heard).
- Notice voices (2c4a -> 9ef1 -> a6f8, [47DC] = 1): the speaker's letter and 0x3E7 + the line's place in the notices' list (person 16), the outdoor
  take ([EA] holds the code, a8e3); all 17 notice lines have their clip (e.g. PO3F4 'The Harkonnens are attacking...', PO3F6 the prospectors,
  PH3F1 Chani's cure). After a troop leader's line with action 13 the place's name follows (a28e / a789). To confirm by ear against the original.

## Pointing at people
- Confirmed in DOSBox (source_assets/compare/hover_name_highlight_real.jpg): with the pointer below and to the right of Leto, DUKE LETO ATREIDES is
  highlighted and his figure is unchanged, as the code's test (9285) gives.

## Troop leaders in the places (built from 3127 / 316e / 90bd / 9123)
- Who stands where: room 2 (room 3 for a troop out of the fight at a fort; room 1 while the place is under attack); the troop not rallied ('Fremen',
  WORK FOR ME / RALLY ME after chapter 0x2C), rallied ones ('Fremen Chief', '2nd Fremen Chief'... 'Prospector Chief', GIVE ORDERS TO TROOP), the
  Harkonnen captain held at a fort. Faces FRM1-3 by troop number mod 3, the face by number / 3.
- Confirmed in DOSBox (Ergsun-Tsymyn, day 29-30, source_assets/compare/busy_sietch_real_vs_ours.png): four, then five rallied troops stand where ours
  puts them; the list reads Fremen Chief, 2nd ... 5th Fremen Chief, then STILGAR (30a1: people not with Paul first, his companions after them).
  The 3rd chief's close-up (troop 14: FRM3, face 4, chief_talk_real.png) matches, and his face stays the same while he talks (994f: [47D0] set
  keeps one sequence). His menu: " TALK TO ME ", GIVE ORDERS TO TROOP, " WHAT ? ", STOP TALKING (the game's capitals).
- A chief's lines (with the Mixer's Subtitles, chief_open_burst_real.png / chief_talk_burst_real.png, day 31): opening "My troop is settled in
  Ergsun-Tsymyn. We've been doing Military Training, for 1 day.", then each TALK TO ME the next line ("Our ability is increasing. We are now
  Average in military matters.", "1340 men. Motivation 18%. Average in army"); ours walks the same list (from the day-29 save: no ability raise
  yet, so that line is passed over). The sand box seen first was the same report line in Balloons mode (speech bubbles: not ported).
- Built from the code and compared (chief_subtitles_real_vs_ours.png): close-up lines as the game's Subtitles (8d62 / 8e16 / 9046 / 9025: 288 wide,
  word gaps 6, full lines justified, line breaks kept, white with a black edge, ending at row 146; Balloons shown the same way until the bubble is
  ported); the top row ">>>>  TALK TO ME  <<<<" while a line is spoken; a chief's own face sequence and mouths (994f, 9e12: 4 mouths a face); the
  leaders' voices numbered from person 14 (a6e6: the chief's "We've been doing..." had played "Everybody is ill here. We need help.").
- Voice takes (8a3b / 8acc / 89d3, a8fa): a line with flag 0x10 has a recording per value of its first known word; the job picks it for "We've been
  doing {84}" (PO049I spice mining, PO049IE Military Training, confirmed by the user in DOSBox). After a leader's line with action 13 the place's
  name follows as its own clip (a28e / a789). To confirm by ear: a take chosen by an item, a skill or a number, and the place-name clip.
- The figures behind a leader's lines (31f6: job, hours / days on it, output, skills and their names, motivation, kit, men, the place's summary
  331e) checked in the emulator for every troop of every save: tools/emu_troops.sh, 335 runs, all equal. It found the nearest-place directions
  one point off: 5133 halves the differences only when the rows are 128 or more apart (83 FB 80 = cmp bx,-80h), as the flight code already had.
- Expected from the code, to confirm in DOSBox: a travelling prospector troop can say "Prospection will be completed very soon." after a few
  ASK FOR MORE INFORMATION (condition 569 checks only job 1 and progress [46] > 84; the progress word +0E is kept on departure, 84a6 / 6ebf).
  On DUNE37S3 the sixth ask gives it, after "My troop of prospectors is currently going to ...".
- A three-place prospecting trip (troop 3 from Oxtyn-Tabr on DUNE37S2 to Oxtyn-Tuek, Oxtyn-Timin, Sihaya-Harg: walk, prospect, move on, the
  last one reported, 47 hours) checked hour by hour in the emulator: 114 runs, all equal (tools/emu_cases.sh case 'prospect'). In a real game,
  still to watch: the density map colouring each field as it is done, and miners then working it.
- Still differs: the zoomed room behind a chief's close-up shows another part of the chamber (the zoom's centre is ours).
- A sixth troop arriving later stood far right, by the cave wall (busy_sietch_six_real.png, day 31): not yet compared.
- OVERPOWER THE PRISONER (90c4 / 9584 / 31c9): offered by anyone else in the room while the captain is not held; each person once lowers the troop's
  motivation and the captain's resistance [ED] (its motivation) by 41; below zero he is held. State checked in the emulator (4 staged cases, all
  equal); tried at Carthag-Tabr: the chief (80 -> 39, 'I can't overpower him alone...'), then Stilgar (held, 'We were enough to handcuff him...').
  Still to see in the real game; and what questioning the held captain gives (his own lines) is not checked.
- Still to compare: a refused rally (low charisma).

## Deferred until the player reaches them (ported from the code, not yet seen in play)
- **Troop contact menu greying (seg000:7847)**: which of CHANGE TROOP OCCUPATION / MODIFY EQUIPMENT / MOVE TROOP are greyed for a held troop, the prospectors, a new troop (SELECT TROOP OCCUPATION), before phase 4 / 5, at a fort not taken, and with no kit and none free.
- **The battle where Paul is (2DD3 -> 0ACD, 2EFB, 7317, 0FC5)**: the night attack screen, the four-line menu, MASSIVE ATTACK's rounds and losses, FIGHT FOR A WHOLE DAY. The explosions and flashes are a model; the soldier figures (ATTACK sprites 4-27) are not drawn. Needs a recording of the original's screen.
- **A fallen troop's equipment (7F75)**: one time in four its kit (not the atomics) is lost from the place's stock.
- **The place the lines read on arrival ([11CE] / [4E])**: a model from the original's saves; Gurney's phase 13 and 16 hints, Chani's and Harah's place lines depend on it.
- **Comms room**: the lit room while a message waits (from a capture), the Emperor's reply after a shipment, and the Baron's / Feyd's messages (only the Emperor's first has been played through).

## From the cloud session (2026-12-07, merged)
- A full sietch list on arrival (seg000:85cc, built from the code 2026-12-07; only a synthetic test so far): a Fremen troop reaching a place with no free
  Fremen slot (more than 8 listed) leaves the list again, the first troop there that is out of the fight (+3 bit 0x20, not Harkonnen) is disbanded
  (66b1), then it is listed again (851f). To confirm: tools/emu_js.mjs with a staged place (SETUP) against the game; and in DOSBox, a ninth troop
  arriving at a full sietch with one troop out of the fight there. Not seen: what happens with no such troop (the game walks past the list's end).
- The troop in contact on the Dune Map stands still while hours pass (seg000:6ced, [1954]; built from the code 2026-12-07). To confirm in DOSBox:
  contact a walking troop, spend hours on the map (another troop's orders, say), and see whether its position changes; leave the map and check it
  walks again.
- The equipment trip (841f) was re-read against the code on 2026-12-07 and agrees; the full trip is checked hour by hour in the emulator already
  (tools/emu_cases.sh), only the web's old g.extra.equip stand-in for older saves is a model.
- MASSIVE ATTACK (seg000:7317, logic built from the code 2026-12-07, not offered in the web menu yet): one roll against the balance [9C] picks the strikers for up to 16
  rounds; [98] / [9A] hold the strength each side lost; the 20 picture draws move the e3b7 seed. To confirm with the emulator: stage a battle at Paul's place and compare state,
  [98] / [9A] and the three seeds after the command; in DOSBox: whether one command can really run the whole battle one-sided (the single roll), and what the screen shows.
- FIGHT FOR A WHOLE DAY (seg000:0fc5, logic built from the code 2026-12-07, not offered in the web menu yet): up to 16 hours, one at a time, each followed by the battle check
  (503c); it should stop at once when the last attacker is out of the fight or the place is won. To confirm in DOSBox: a day of fighting at a place under attack runs the whole
  16 hours (the clock moves a full day); a battle won in hour N stops there. With the emulator: stage a battle, run fightDay, compare state and the seeds.
- MASSIVE ATTACK / FIGHT FOR A WHOLE DAY are now in the web menu (2026-12-07), shown only while [2B] is up (a place under attack, or Atreides attackers still fighting there) in the order the
  game builds them (2f13). To confirm in DOSBox: the order and wording of the four lines, that SEE DUNE MAP stays, and that TAKE AN ORNITHOPTER / ENTER are gone during a battle.
  The raid on the place Paul is at (1ffa) puts him in room 1 with the battle up: confirm what the screen shows (not drawn in the web) and that [FD], the tide, matches the bar.
