# Smuggler trade and Duncan's bills (decoded from seg000:2239-2570 and DIALOGUE scripts 106 and 26)

Implemented in `web/game/trade.js` on the saved state, so the dialogue conditions (which read these bytes) work unchanged.

**Vendor table, DS:10D8, 17 bytes per vendor, ended by 0xFF** (six vendors, one per smuggler village; id = the village's first name byte):
`+0 id, +1 stubbornness, +2 flags (0x08 visited, 0x20 bill answered "later", 0x40 bill refused), +3 day of the last visit, +4..+8 stock of five items, +9..+0D prices (low 7 bits x 2, in units of 10 kg like the spice stock), +0E/0F the bill you owe (word), +10 day the bill was made.`
Items 0-4 = spice-harvester, orni, krys, laser-guns, weirding modules (COMMAND1 231-235), which are the sietch equipment bytes +0x14..+0x18.
Check: Oxtyn's bill in the day-15 save is 274 = a harvester (100) + an orni haggled once from 198 to 174 (198 - 198>>3).

**Visit (loc_02318):** `[10B4]` = the vendor, `[1C]` its flags, `w[20]` its bill, `[1F]` days since the bill, `[1D]` stubbornness, `[1E]` days since the last visit (1 on the first), `[11F1]` = a random starting item (`(w[0] & 7) mod 5`, +0xE8), `[114E]` the village record where purchases land.
**Action 8 (the smuggler's "let me see if I have something for you", loc_02388):** story phase raised to 60 (chapter 15, the first visit), `[9E]` = random 0-3, last visit day set, `[1A]` = 0, then the next item with stock (wrapping twice at most) with `[9D]` = its price. No stock -> `[9D]` stays 0 ("I have nothing to trade").
**Buttons:** ACCEPT (loc_023E6): bill and `w[20]` += price, stock--, village equipment++, `[9F]` = 1. ARGUE (loc_02453): 1 time in 4 "final price" (`[9E]` |= 0x10), else 12.5 percent off if `(random&1) + [1A] < stubbornness`, otherwise he withdraws (`[9D]` = 0); `[9F]` = 3. REFUSE (loc_02431): 1 time in 8 final price, else withdrawn, `[9F]` = 2.
He refuses to deal while a bill is more than 2 days old (script 106 records 2-5).

**Duncan (script 26 records 28-36):** action 8 (loc_02239) loads the oldest unanswered bill (flags & 0x60 == 0), else the next vendor with a bill in turn (`[113F]`). The question "Do you want me to send that much spice to this smuggler?" has three answers: PAY (`[9F]` 1: after "OK that'll be done." the bill is cleared, `[22]` -1, stock -= bill, `[1172]` += bill), REFUSE (2, flag 0x40, "I hope he'll wait"), LATER (3, flag 0x20, "I understand that you have more important things to think about now"). The answer takes effect after his reply (action 9), because the reply's own condition needs the bill still open.

Not decoded: how vendor stock refills over time (the Oxtyn harvester stock went 1 -> 3 between day 1 and day 15), and the "Others..." menu.

## Dialogue close-ups (talking heads; `tools/heads.py`, `web/game/ui.js` headCanvas)
Read from seg000:9123-9c25. After the sprites of a person's sheet (SMUG, IDAH, ...): 4 bytes, the head rectangle (4 words), a frame table (entries `sprite+1, x, y`, ended by 0) and a sequence table (many zero-ended lists of frame ids, `id-2` = frame; the game picks one at random every 8 ticks, so heads blink). Ids 1..5 in a frame are the five digit slots of the price card: digit d is sprite d+6 (sprite 5 is blank), the number is in units of 10 kg and the sprite itself carries the last "0 kgs".
The smuggler's head comes from his village: sequence = first name byte >> 1 (seg000:9123), so each of the six villages has its own face (Oxtyn-Pyons = the helmeted one in the recording). Duncan (IDAH): raised-hand sequence 5 ending in id 37 is the purple stock card (its number is drawn with the small font, not with digit sprites), ids up to 55 are the green ledger with digit slots. The backdrop is the place magnified about three times (anchor chosen by eye).
Not decoded yet: which lines raise Duncan's card for production, the exact lip-sync frames (the mouth frames are picked at random while a line is shown), the other people's sequences (LETO, JESS, HAWA, GURN, STIL, KYNE, CHAN, HARA, BARO, FEYD, EMPR, FRM1-3 are exported to heads.json but not switched on).

## Voices and lip sync (`tools/voices.py`, `web/game/ui.js` startVoice / headCanvas)
Every spoken line is a voice file `P<letter><3 hex digits><I|O>.VOC` (seg000:a8bc, a6e6): letter = `A` + person id (`O` for ids 14 and up), number = phrase number - the person's first phrase + 1 (checked against every dialogue line of every person: all found), `I` inside a room, `O` outside (a few lines have only one, and `B`/`C` alternative takes exist). Each file holds two blocks: type 5 = the lip-sync data (2 header bytes, then one mouth-shape number per 40 ms of the voice, ended by 255) and type 1 = the 8-bit sound.
Shape number v selects entry v of the head sheet's LAST sequence (13 to 17 entries per person): a frame list drawn over the head (seg000:9de3). For the smuggler the entry is v + 5 per head variant. Lines without a voice file move the mouth at random while the text is shown.
`tools/voices.py` writes the sounds as WAV (about 250 MB) and `voice/lip.json`; both are git-ignored like the rest of `web/assets`.

## The control panel (`tools/panel.py`, `web/game/panel.js`, `origPanel` in `ui.js`)
- Pieces: ICONES sprites 0-3 (left, two centre fringes, right), 33/34 compass ring (33 solid with a red position dot inside rooms, 34 dotted outdoors), 29-32 arrows, 64 empty portrait frame, 65+n portraits, 74 sun, 15 and 16-26 the top-centre head-and-shoulders figure (frame = [0E8], 0..10, 10 = up). Text: DNCHAR.BIN, 7 rows per glyph, glyphs 9 bytes apart from offset 256, widths in the first 256 bytes.
- Colours 240-254 come from the room's sheet (checked on 27 captures, error 5-11 of 255): palace layouts POR (0-3), PROUGE (4), COMM (5-7), EQUI (8-9), CORR (12-13), SERRE (14); caves SIET1; fortress rooms BUNK; outdoors and the balcony: entries 224-238 of the time-of-day palette.
- The figure stays up while you choose a destination and drops as the ornithopter takes off (the flight recording), staying down during the flight; it rises after landing. The sandworm trip uses the same drop but is not in the previewer yet.
- The up/down arrows outdoors take you out into the open desert near the place and back (the desert uses the four DV desert pictures, the menu there is SEE DUNE MAP / CALL A WORM / WAIT FOR EVENING|MORNING / Mixer Panel / Others...). Call a worm opens the destination map; the trip is a worm ride (no ornithopter moves; the head figure drops as for an ornithopter). A day has 16 units (unit 0 = 4.30 a.m., 1 = 6 a.m., 9 = 6 p.m.).
