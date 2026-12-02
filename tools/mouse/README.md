# dmove: exact mouse movement for DOSBox (macOS)

Build: `swiftc -O tools/mouse/dmove.swift -o tools/mouse/dmove` (needs Accessibility permission for the launching app; `dmove` prints `trusted=true` when it has it).

Commands (run from Bash):
- `dmove warp <x> <y>`: put the system cursor at screen x,y (over the DOSBox window; the window was at x 384..1344, y 170..918).
- `dmove click`: left click (the first click on the window captures the mouse; title then says "mouse captured").
- `dmove aim <px> <py>`: move the GAME pointer by that many half-scale screenshot pixels (app_screenshot scale 0.5). Calibrated: 0.667 px per count horizontally, 1.0 vertically, NOT inverted (unlike the computer-use mouse_move). Accuracy about 2 px.
- `dmove <dx> <dy> [steps] [delay_ms]`: raw relative counts.

Typical flow: `osascript -e 'tell application "DOSBox Staging" to activate'`, `dmove warp 864 540`, `dmove click` once, then read the pointer position from an app_screenshot, compute the distance to the target in half-scale pixels, `dmove aim dx dy`, read the hover title, correct, press Return with app_key (or `dmove click`). DOSBox must be the frontmost app for the events to reach it; the helper does not need the full-screen control approval.
