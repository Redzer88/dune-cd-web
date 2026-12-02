# Keyboard control for DOSBox (dk.sh)

`tools/keys/dk.sh [-d sec] KEY...` sends keys with a pause after each; keys: U D L R (arrows), E (Return), X (Escape), T (Tab); a trailing number repeats the key (`D3`). It brings DOSBox to the front first, which also un-freezes screenshots.

How the game uses the keyboard (observed): the arrow keys move the game pointer from button to button (command-list lines, portrait slots, the movement icon and its arrows, the planet icon); Return clicks at the pointer. Menus are therefore fully keyboard-driven, MAPS are not (map icons and the cockpit-map dots are not buttons), so for maps use `tools/mouse/dgo.sh aim`.

Reliable macros (verify with a screenshot of the bottom panel, region [0,560,960,748]):
- Go to the command list: `dk L` (from the icon) or `dk D` (from the scene).
- Pick line n of the list: `dk D<n-1> E` after the pointer is on the first line.
- Talk to a person: highlight their line, `E`; in the talk menu `dk U2 E` = "Talk to me" repeat, `dk D E` ends with "Stop talking" (check the highlight first).
- Movement: the up/down/left/right arrows of the icon are separate hops: from the list `dk R` reaches the icon; from there the arrow keys move between its arrows; `E` goes that way.
- Dune Map: `dk E` on "See Dune map"; menu lines Exit maps / Contact Fremen troops / See spice density / Take an ornithopter / Find prospectors.
Limits: hops depend on where the pointer is, so check the pointer after each hop at first; some key presses are dropped if sent faster than the redraw (hence the 0.35 s default pause).

Verified macros (day 22): from a SCENE (pointer anywhere above the panel) `dk D` jumps to the FIRST command-list line; inside a list, U/D move the highlight one line (reliable); `dk E` selects. Flight: `dk D E` = Skip to destination. Dune Map: highlight lines with U/D, E selects. The pointer is drawn late after a redraw, so wait 0.7 s before reading the highlight.

Speed (day 22): dk.sh now builds ONE osascript for the whole sequence (about 0.18 s per key instead of ~1 s), supports waits (`W2`), and the best pattern is: one dk call with the whole macro, then ONE snap.sh to read the result. Do not snapshot between steps you can predict.

LESSONS on anchoring (day 22): keyboard hops start from wherever the pointer is, and the pointer is only reliably ON the command list after a mouse aim. Up/Down move the highlight line by line but do NOT wrap and do not jump from the panel edge; from a pointer at the bottom edge `U` goes to a portrait slot, not the list. Best pattern: `dgo.sh aim` once to put the pointer on a KNOWN line (screenshot confirms the highlight), then `dk U/D n E` relative to that line, then one snap. Count lines from the highlighted one. Line 1 of the outside list is "See Dune map", 2 "Take an ornithopter", 3 "Mixer Panel", 4 the first companion. The Mixer Panel's last line "Done" sits below "Exit game": never press E on "Exit game" (it asks to confirm; pick "No I wish to continue").
BEST ANCHOR (verified): put the pointer on the MOVEMENT ICON (press `D` once from anywhere so the pointer shows there), then `L` lands on the command list at the line level with the icon centre (outside view: "Take an ornithopter"). So "take the orni" from a pad is `dk D L E W3`. From the cave interior `dk D L` lands on the middle list line; count from there.
