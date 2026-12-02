# Playable prototype (web/index.html, "Play" tab)

First version of the new engine, built only from decoded original data. Run `python3 -I tools/build_web.py && python3 -I tools/serve_web.py`, open the Play tab.

**What it does**
- Loads a real save (or the start-of-game save) into a mutable 0x1261-byte state area (`tools/savegame.py` format, decoded in the page).
- **Rooms**: the palace room matching the state's location (`dl`, area 0x20) is drawn from the composed SAL layout + sheet (`tools/sal.py`); **exits** use the game's own room table neighbour bytes (`tools/roomtable.py`); **people** come from the character table (`DS:0FD8`) and are placed with the game's marker rule.
- **Conditions**: the page contains an evaluator for the game's `CONDIT` bytecode (same semantics as `tools/condit.py`). Every dialogue line whose condition holds in the current state is listed (51 lines in the pillared hall at the start, 48 in the throne room: the set depends on where you are).
- **Actions**: choosing a line runs its action: action 11 = story sub-step, 12 = next chapter (runs the chapter handler: reveals sietches as in `source_assets/text/phase_reveals.json`, adds charisma per `phase_effects.json`), 14 = counter. "Wait one hour" advances the clock. Talking to someone sets the "met" mask bit and `b[0x23]`.

**Checked**: at the start the first available line in the throne room is Leto's "My son, we must mine the spice as soon as possible or the Emperor will recall us from Dune." (the real game's opening line); Jessica and Duncan stand in the hall as in the real game; moving between rooms follows the original exits; line counts change with the room.

**Not the original behaviour yet** (see the notes on the screen too)
- Line choice now follows the game's own rule (docs/DIALOGUE.md): person n has scripts 8n..8n+7 (topics 0-7) and the first line whose condition holds is spoken. **Checked against the real game** (CD version, subtitles switched on in the Mixer Panel, fresh game, throne room): clicking Duke Leto gave "My son, we must mine the spice as soon as possible or the Emperor will recall us from Dune." = the prototype's topic 1 for Leto; choosing "Come with me" gave "No, I have to stay here!" = topic 5; choosing "What?" said nothing new (the prototype has nothing to say for topics 2-4 at the start). Two exact matches, one consistent. Topic numbers seen so far: topic 1 = the greeting when you click the person ("Talk to me" is just the header of the menu), topic 5 = "Come with me"; "What?" is one of topics 2-4 and 6-7 (not yet pinned).
- Only the palace is playable (sietches, the map, the ornithopter, troops, spice, the Emperor's calls and people moving by themselves are not modelled).
- Time passing does not move characters or trigger events.

**Next steps**: (1) decode the line-selection rule with a two-save experiment; (2) the characters' own movement and the hourly updates (`get_ingame_time_of_day`); (3) sietch rooms and the map; (4) troops, spice and the Emperor's calls.

## Observation from the real game (character movement)
In a fresh game, a few minutes after the start, the pillared hall held Jessica but **not Duncan**, although the start-of-game save places Duncan there. So characters move by themselves as time passes (the hourly update, `get_ingame_time_of_day`, not decoded). The "What?" = topic 4 test needs Duncan (the only person with a true topic-4 line at the start) and is still open.

## "How to progress" panel (Save tab)
For the chosen save it lists every dialogue line that advances the story (action 11 sub-step or 12 next chapter) and can be said at the current phase: who says it, which topic, whether its condition holds right now ("NOW") or what it still needs. At the start of the game it shows: Gurney Halleck (in a sietch, topic 1: the first greeting moves the story to phase 1: this is how Duncan appears), and Jessica (topic 1, next chapter). It is derived entirely from `DIALOGUE`, `CONDIT` and the character table, so it covers story steps that are triggered by talking; it does not cover steps triggered by events (visiting or enlisting sietches, spice shipments, the Emperor's calls, time of day).

## Game prototype v0 (web/game.html, day 29 build): the strategy layer is playable
Run `python3 -I tools/build_web.py && python3 -I tools/serve_web.py`, open http://localhost:8801/game.html. It loads a real save (default: the day-29 save) into the game's own state bytes (`web/game/core.js`, `web/game/ui.js`).
- **Scenes**: outside a sietch (landscape picture recoloured from the game clock), sietch chambers (SIET rooms), the Fremen chief (Rally me / Give orders), the Dune Map (all 70 sietches, positions from the table, spice-density overlay: lighter = more, grey = unprospected, red = our troops, blue = Harkonnen, dashed circle = Paul's reach from charisma), the ornithopter map (flight costs hours from the distance), the globe (stats).
- **Troops**: orders as in the game (Specialize in spice/army/ecology, Move troop with 1 or 3 destinations, equipment screen without ornithopters), reports show men/motivation/ability names from the decoded record (`docs/STATE.md` round 7).
- **Simulation** (`Game.dailyUpdate`): spice yield uses the game's own formula (33 vs the real globe's 30 on the day-29 save), mining needs a prospected field and depletes it, prospectors prospect a field in 3 days and move on through their 3-destination queue, army training raises ability, troops travel at a third of ornithopter speed, Harkonnens grow. MODEL parts (marked in the code): travel speed, reach radius, kg per production unit, depletion rate, skill thresholds.
- **Not yet**: palace rooms with the real dialogue/story engine inside this page (the viewer's Play tab has them), shipments and the Emperor, battles/espionage reports, ecology/bulbs, equipment effects, Harkonnen attacks, sound/music, sietch room art per sietch, villages and Duncan's bill.

### Room and picture mapping fixed (game.html, day 29)
The first build picked sietch rooms and landscape pictures at random. Now they follow the game's data: a sietch's interior area is **byte 8 of its record** (0-16 = sietch types, `0x10` = the botanical station at Sihaya-Tuek, `0x20` = the palace); the area's records in `room_table.json` give the chambers in order (record 1 = outside, 2 = first chamber ...), each with its layout (the SIET/PALACE room image) and its exits (up/right/down/left = record numbers). Outside pictures: palace `DV1`, sietch `DS0` with the ornithopter sprite, Harkonnen sites `DH0` (the DS0-4 / DV1-4 sets are the approach sequences). People stand on the room's markers (the marker y is the sprite's top). The palace pillared hall now matches the real game (statues, Duncan). Not yet verified against real captures: sietch chamber order for each area, the exact ornithopter placement outside, the Fremen chief's sprite (PERS 30 is a guess).

## Dialogue (wired)
web/game/story.js evaluates the real condition bytecode; talking to someone plays the first true line among topics 0-3 and applies its story action; "Come with me"/"Stay here" appear after talking. Checked: Leto at game start says the real opening line.

## Companions
Character record byte 15 bit 0x40 = with Paul (from the menu code: that bit swaps "Come with me" for "Stay here"). The prototype sets it when the topic-5 line is not a refusal (MODEL: the real accept rule is not decoded; refusal = text heuristic), clears it on "Stay here", and moves every flagged person to Paul room on each palace move. Companions now also appear in sietch chambers (in the room Paul is in) and are listed outside; they stay with Paul on flights.

## Fortress sietches
A sietch record byte 8 changes during play: Carthag-Tabr is 2 on day 1 and 42 (= 40 + 2) on day 29; areas 33+ are fortress interiors (room table area 33: BUNK sheet, HARK.SAL layouts 5/6). The page now uses HARK/BUNK rooms for byte 8 >= 33 and the cave rooms otherwise; first chamber for a fortress is record 3. Sietch cave pictures have holes filled with a darkened nearest rock colour (stand-in).
