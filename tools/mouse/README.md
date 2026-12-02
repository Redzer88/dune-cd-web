# dmove: exact mouse movement for DOSBox (macOS)

Build: `swiftc -O tools/mouse/dmove.swift -o tools/mouse/dmove` (needs Accessibility permission for the launching app; `dmove` prints `trusted=true` when it has it).

Commands (run from Bash):
- `dmove warp <x> <y>`: put the system cursor at screen x,y (over the DOSBox window; the window was at x 384..1344, y 170..918).
- `dmove click`: left click (the first click on the window captures the mouse; title then says "mouse captured").
- `dmove aim <px> <py>`: move the GAME pointer by that many half-scale screenshot pixels (app_screenshot scale 0.5). Calibrated: 0.667 px per count horizontally, 1.0 vertically, NOT inverted (unlike the computer-use mouse_move). Accuracy about 2 px.
- `dmove <dx> <dy> [steps] [delay_ms]`: raw relative counts.

Typical flow: `osascript -e 'tell application "DOSBox Staging" to activate'`, `dmove warp 864 540`, `dmove click` once, then read the pointer position from an app_screenshot, compute the distance to the target in half-scale pixels, `dmove aim dx dy`, read the hover title, correct, press Return with app_key (or `dmove click`). DOSBox must be the frontmost app for the events to reach it; the helper does not need the full-screen control approval.

## goto.sh: absolute pointer moves (use this instead of aim)
`tools/mouse/goto.sh X Y [click]` where X,Y are pixel coordinates read off a `tools/keys/snap.sh` image (640 px wide). It homes the game pointer into the top-left corner (clamped, so the start is always known) and moves by an exact count (gain 0.98 snap px/count horizontally, 1.17 vertically, fixed move profile of 40 steps x 6 ms; game origin at snap (12,28)). Verified: lands within about 3 px, no feedback loop and no invisible-pointer problem. `click` presses Return afterwards. Read targets from ONE snap: list lines in the outside/cave panel are at y 406, 424, 443, 462, 481 (x about 300); the compass on the maps: up (543,410), left (518,437), right (573,437), down (543,468); flight list: "Skip to destination" y 406.
