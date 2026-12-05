# To check against the real game later

Items built from the code (or measured once) that still want a capture of the real game in DOSBox to confirm.

## Deaths and game over
- DEAD2.HNM (Paul brought back after RESTART GAME): 20 pictures a second from the HNM table (10 ticks); not yet seen in a recording.
- Shot on arrival: the gap between the place's video ending and the first flash (ours: none).
- Speech bubbles for a companion's words when the Mixer's text is set to bubbles (DS:2224..2234, draw_speech_bubble 8f28 not ported; ours uses the top band).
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
- Reported by the user: at the palace and at sietches, the direction you travel when picking the panel's arrows does not match the
  arrow picked. To check against the game's code (where each arrow leads) and a capture of the real game.

## Worm rides
- The worm drawn over DFL2 (VER.BIN frames, one per picture): position and motion against a recording of a real ride.
- The destination window when calling a worm ([473E] = 0, 439f): ours shows the ornithopter cockpit.
- VER.HNM with SN8 at the start; DFL2 at 18 ticks a picture.
