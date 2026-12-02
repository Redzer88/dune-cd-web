# Playable prototype (web/index.html, "Play" tab)

First version of the new engine, built only from decoded original data. Run `python3 -I tools/build_web.py && python3 -I tools/serve_web.py`, open the Play tab.

**What it does**
- Loads a real save (or the start-of-game save) into a mutable 0x1261-byte state area (`tools/savegame.py` format, decoded in the page).
- **Rooms**: the palace room matching the state's location (`dl`, area 0x20) is drawn from the composed SAL layout + sheet (`tools/sal.py`); **exits** use the game's own room table neighbour bytes (`tools/roomtable.py`); **people** come from the character table (`DS:0FD8`) and are placed with the game's marker rule.
- **Conditions**: the page contains an evaluator for the game's `CONDIT` bytecode (same semantics as `tools/condit.py`). Every dialogue line whose condition holds in the current state is listed (51 lines in the pillared hall at the start, 48 in the throne room: the set depends on where you are).
- **Actions**: choosing a line runs its action: action 11 = story sub-step, 12 = next chapter (runs the chapter handler: reveals sietches as in `source_assets/text/phase_reveals.json`, adds charisma per `phase_effects.json`), 14 = counter. "Wait one hour" advances the clock. Talking to someone sets the "met" mask bit and `b[0x23]`.

**Checked**: at the start the first available line in the throne room is Leto's "My son, we must mine the spice as soon as possible or the Emperor will recall us from Dune." (the real game's opening line); Jessica and Duncan stand in the hall as in the real game; moving between rooms follows the original exits; line counts change with the room.

**Not the original behaviour yet** (see the notes on the screen too)
- Line choice now follows the game's own rule (docs/DIALOGUE.md): person n has scripts 8n..8n+7 (topics 0-7) and the first line whose condition holds is spoken. **Checked** against the code and the story order of the scripts; **not yet checked against the voiced lines in the real game** (this run showed no subtitles for conversation lines, so I could not read what Leto said; the prototype predicts "My son, we must mine the spice as soon as possible or the Emperor will recall us from Dune." for Leto's topic 1 at the start). What each topic number means in the on-screen menu ("Come with me", "What?") is not mapped.
- Only the palace is playable (sietches, the map, the ornithopter, troops, spice, the Emperor's calls and people moving by themselves are not modelled).
- Time passing does not move characters or trigger events.

**Next steps**: (1) decode the line-selection rule with a two-save experiment; (2) the characters' own movement and the hourly updates (`get_ingame_time_of_day`); (3) sietch rooms and the map; (4) troops, spice and the Emperor's calls.
