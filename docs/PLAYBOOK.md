# Playbook: how to drive the real game (learned step by step with the player)

Window: DOSBox Staging, game area 320x200 scaled; screenshot coordinates are in the window's full-resolution frame (the app's reported frame). Start state: save `Log 2` (day 2, hour 1, phase 1).

Known controls (keyboard, background input): arrow keys move the in-game cursor in jumps, Return clicks; Return on a highlighted command-list line picks it; Return on the compass centre opens the palace plan; the compass arrows move between rooms. Mouse clicks sent by me do not reach the game.

## Steps shown by the player
1. Bedchamber -> throne room -> pillared hall (room 4). Result: hall with Jessica, Duncan, Gurney Halleck in the command list; pointer at about (236, 496).
2. Pillared hall -> the compass **down** arrow -> the long corridor with green blades (room 7; layout 12 + CORR). Command list now: See Dune map, Mixer panel, Gurney Halleck (Jessica and Duncan stay in the hall; only the companion Gurney travels with Paul). Compass: up and down arrows only.
3. Corridor (room 7) -> down -> the **equipment room** (room 2): green, **empty** (no stillsuits on the walls) at day 2, phase 1: so layout 9 is the empty one before the stillsuits arrive, as expected (the stocked version, layout 8, appears after the stillsuit mission). Command list: See Dune map, Mixer panel, Gurney Halleck. Compass: up and down.
4. Equipment room (room 2) -> down -> **outside the palace** (the plan's OUT): blue daytime sky, the palace tower and an ornithopter on the ground (`ref_d03_palace_outside_orni_day.jpg`). Command list: See Dune map, **Take an ornithopter** (the player's mouse pointer rests on it, at about (350, 740) in window coordinates), Mixer panel, Gurney Halleck. Compass: up arrow ghosted, down arrow. So the exit sequence from the pillared hall is: down (corridor), down (equipment room), down (outside). The player is using the mouse for these clicks.
