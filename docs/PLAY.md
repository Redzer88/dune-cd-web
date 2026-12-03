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
- **Not yet**: palace rooms with the real dialogue/story engine inside this page (the viewer's Play tab has them), battles/espionage reports, ecology/bulbs, equipment effects, Harkonnen attacks, sound/music, sietch room art per sietch, villages and Duncan's bill.

### Room and picture mapping fixed (game.html, day 29)
The first build picked sietch rooms and landscape pictures at random. Now they follow the game's data: a sietch's interior area is **byte 8 of its record** (0-16 = sietch types, `0x10` = the botanical station at Sihaya-Tuek, `0x20` = the palace); the area's records in `room_table.json` give the chambers in order (record 1 = outside, 2 = first chamber ...), each with its layout (the SIET/PALACE room image) and its exits (up/right/down/left = record numbers). Outside pictures: palace `DV1`, sietch `DS0` with the ornithopter sprite, Harkonnen sites `DH0` (the DS0-4 / DV1-4 sets are the approach sequences). People stand on the room's markers (the marker y is the sprite's top). The palace pillared hall now matches the real game (statues, Duncan). Not yet verified against real captures: sietch chamber order for each area, the exact ornithopter placement outside, the Fremen chief's sprite (PERS 30 is a guess).

## Dialogue (wired)
web/game/story.js evaluates the real condition bytecode; talking to someone plays the first true line among topics 0-3 and applies its story action; "Come with me"/"Stay here" appear after talking. Checked: Leto at game start says the real opening line.

## Companions
Character record byte 15 bit 0x40 = with Paul (from the menu code: that bit swaps "Come with me" for "Stay here"). The prototype sets it when the topic-5 line is not a refusal (MODEL: the real accept rule is not decoded; refusal = text heuristic), clears it on "Stay here", and moves every flagged person to Paul room on each palace move. Companions now also appear in sietch chambers (in the room Paul is in) and are listed outside; they stay with Paul on flights.

## Areas, Harkonnen-held sietches, aspect (deep dive, from the game code)
- The room table at DS:13C4 has 0x31 entries, not 0x24, and entries alias each other, so `tools/roomtable.py` now finds an area's records by following the neighbour links from record 1. A sietch's area is simply **byte 8 of its record** (seg000:40ae: `dh = [di+8], dl = 1`).
- 0x00-0x10 cave types (SIET.SAL), 0x20 palace, 0x21-0x27 Harkonnen villages (outside only, record 1 has no way in), **0x28-0x30 a sietch the Harkonnens hold**: the game rewrites byte 8 to `0x28 + (type & 7)` when they take it (seg000:74c0) and back to `type` when it is freed (seg000:6e3c). Carthag-Tabr (0x2A) and Carthag-Harg (0x2B) are Harkonnen-held in the day 27-29 saves (Harkonnen troops 27/28 and 36/37 sit there; our troops there are attacking).
- Harkonnen areas use HARK.SAL: record 1's room number picks the fort exterior drawn over the DH landscape (Carthag-Tabr: room 3 = HARK layout 2), records 2-3 are the BUNK bunker rooms (layouts 6 and 5).
- Sprite flags, from the VGA driver (DNVGA, scaled blit at 0xd85, unscaled at 0xf5b): width-word bit 0x4000 = horizontal flip (SAL cmd bit 14), 0x2000 = vertical flip (cmd bit 13), scale index = cmd bits 10-12; pixel = nibble + palette offset (the SAL item byte replaces the sprite's own offset). The composer now does exactly this.
- The DOS screen is shown at 4:3, so each pixel is 1.2 times taller than wide; room views in the page now use that aspect (they were squashed before).

## The Emperor's spice shipments (decoded from seg000:2090-2165, 22b1, 24a3-24ed, 2566-25dd)

- Demands start at story phase 21. Demand n asks for ((150n + 100) x (224..287) / 256) x 10 kg; a short last load makes it up to twice as big. Day 17 of our playthrough asked for 3,920 kg, inside this range.
- The demand is a message in the communications room ("View new messages"). Once it is read, Duncan's "Talk to me" gives his offers: the demand, the whole stock, then 3/4, 1/2, 1.5x or 2x depending on how far the stock covers the demand. Accept, Argue (next offer) or Refuse.
- After Accept Duncan follows Paul; walking into the communications room sends the load, and the Emperor answers by how much he got (128 = exactly the demand): delighted (2x), pleased, satisfied, suspicious, angry, betrayed (two short loads in a row: the game ends at the next demand).
- The next demand comes 4-7 days later (more for bigger loads, plus a little chance). A late demand gets reminders; how many days he waits depends on his mood (a neutral Emperor: one warning, then the game is over).
- Not yet: the reply arriving only after more talk with Duncan, the comms room's call picture, and the smuggler bills (same dialogue machinery).

## The game clock runs in real time (decoded)
`pit_timer_callback` (seg000:ef6a, called by the timer interrupt): the PIT is set to 0x1745 = 5957 (about 200 Hz, `set_pit_timer_frequency` seg000:e8a8); a counter `[46DB]` counts down on each tick and when it passes zero it is reloaded from `[146E]` = 0x2EE0 (12000) and the game clock `word [2]` goes up by one, so one clock unit is about **60 seconds of real time**, 16 units a day = **a day is about 16 minutes**. Only while `[2788]` is zero: that counter is raised (`loc_0b2b9`) when the head goes down (book, Mixer, save/load menus `207A`/`208A`, message screens) and lowered again afterwards (`loc_0b2b3`). The previewer does this (web/game/ui.js, "the game clock"): one unit a minute, stopped in the book and the Mixer, with a HUD button "Clock: running/stopped".
Not done: the hourly character movement (`get_ingame_time_of_day`) that goes with each unit.
