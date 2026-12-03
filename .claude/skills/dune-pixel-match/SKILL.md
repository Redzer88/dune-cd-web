---
name: dune-pixel-match
description: Match a screen of the Dune remaster (web/game) to the real game from the user's screenshots or screen recordings - measure positions and colours in game pixels, fit colour corrections, check animation timing, send real-vs-ours images. Use when the user says something looks off versus the original, or sends a capture to match.
---

# Matching the previewer to the real game

Ground truth is the user's own capture (image or .mov) of the real DOSBox game. Never touch their live game. Never judge by eye alone.

## 1. Find the numbers in the game's own code first
- The disassembly listing (OpenRakis/Cryogenic `doc/DNCDPRG.lst`; data lines are `seg001:XXXX db HHh`) gives sprite numbers, coordinates, tables and timing.
- Draw-call arguments: in `draw_sprite` calls `bx` is the screen **y** and `dx` the **x** (e.g. bx=0x9e, dx=0x1b = x 27, y 158).
- Tables of records and name pointers can be read from the `seg001` byte lines with a small script (see the book work: pages <-> clips, DS:2426 and DS:33A3).
- Sprite sheets: `source_assets/png/<SHEET>_NNN.png`, panel pieces in web/assets/panel (ICONES); the compact menu font is DNCHAR.BIN at offset 1408 (7 bytes per glyph), the tall page font at 256 (9 bytes per glyph, widths in the first 256 bytes).

## 2. Map the capture to game pixels
- The game is 320x200 shown at the DOS aspect: horizontal scale = capture width / 320; vertical scale = 1.2 x that (a 320x152 picture is 182.4 tall).
- Find the picture's top-left in the capture (window title bar is not game), then game x = (px - x0) / sx, game y = (py - y0) / sy.
- Measure edges with ffmpeg raw frames (`-f rawvideo -pix_fmt rgb24`) and a few lines of Python (no PIL/numpy in the sandbox): rows with dark pixels, bounding boxes, top-N brightest pixels per region.
- Check several states of the same screen: text blocks, ornaments and numbers move with line count etc. (the book's text is centred: +5 rows per missing line).

## 3. Colours
- Compare mean colours of the same region in both (ours measured on our own screenshot with the same pipeline). Ratios per channel give a matrix; when dark and light areas disagree use a per-channel `feComponentTransfer` table (see `#bookfix` and `#panelfix` in web/game.html).
- The CRT look (`#crt` filter) was fitted to other captures and can be far darker than a recording; the book is shown without it (`.bookscene`).
- Text that goes through a correction filter must be drawn in a colour that comes out right: invert the table.
- Transparent pixels show the page's black, not the filter's output: fill them first if the original is dark brown.

## 4. Animation and sound
- Extract a contact sheet: `ffmpeg -i rec.mov -vf "fps=5,scale=300:-1,tile=6x6" sheet.png` and read it; then pull full-size frames at chosen times for measuring.
- Timing: count frames between states; the page peel is ~5-7 steps of ~90-110 ms.
- Sound effects are `SNn` files (VOC); `audio_start_voc al=n` plays SNn (page turn = SN2, exported by tools/voices.py).

## 5. Black lines, gaps, "dropped a row"
- Check our own render for see-through pixels **first**: read the canvas's alpha (getImageData) row by row and list every transparent pixel in the panel or sprite. Black showing through holes was the cause of both the ornithopter seams and the panel's "golden line dropped a row" (the top ornament was drawn a row too low and the box had no frame).
- Compare whole rows and columns across the full width, not a few sample columns: a gap 30 pixels wide was missed by sampling every 100.
- Before changing anything, be sure which crop is ours and which is the original; if not labelled, ask.
- Change only what the user pointed at; do not "fix" neighbouring things (the head height, extra rows) on a guess.

## 6. Always
- Make a side-by-side PNG (real left, ours right) in `source_assets/compare/` and send it with SendUserFile; ask which spot still differs.
- Keep the user's wording: "orange" = too much red; "text darker/brighter" may mean the menu text, not page text - ask which when unclear.
- Commit each step with the Co-Authored-By line; keep replies short and plain.
