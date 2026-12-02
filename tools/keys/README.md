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
