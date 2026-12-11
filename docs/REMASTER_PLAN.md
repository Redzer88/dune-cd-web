# Remaster outline (draft, 2026-12-10)

Built from docs/REMASTER_RESEARCH.md and my own experience, in the priority order agreed there.

## Ground rules
- **The baseline stays playable.** Each improvement is a switch, chosen in the launcher (web/launcher.html, Experience): **Classic** (all off, the baseline exactly) or **Remastered** (the recommended set), with a Customise list under Remastered. The game's Options menu has a Remaster options... row that saves the game and opens the launcher; Play brings the same game back. What is kept is the choice plus only the switches the player changed, so a switch added later comes on for Remastered players by itself. Saves stay in the original's format, and the switches live in our own storage.
- **Change rules through the ported routines,** not around them. Every change names the routine it alters (as the baseline does), so Classic mode is just the untouched routine.
- **Original-game bugs** are fixed only in Remastered and listed in docs/REMASTER_FIXES.md. They have no switches of their own: they come with the Remastered preset.
- **Each item is ranked by size**, from **S** (a few hours) to **L** (needs design and play-testing), and goes small to large inside its section.

## 1. The second half turns into admin (pacing)
- **S · Pay the Emperor from anywhere. Done (switch: Send spice anywhere).**
  - Away from the palace, "Answer the Emperor" opens a call in a window at the top right.
  - The Emperor's demand plays there as on the comms console. Duncan's offers follow (Argue / Accept / Refuse), then the shipment, his reaction and the Emperor's reply.
  - The amount on a held-up card is also shown in the subtitle.
  - Built on the ported routines: the console (283a, 290b, 29b8), Duncan's spice talk (script 26), the send (2566, 25dd) and the reply (24b0). See `callEmperor` / `sendAnywhere` in ui.js.
- **S · Standing order for shipments. Dropped.**
  - Answering the Emperor by call from anywhere already makes a shipment quick, and sending automatically would skip Duncan's haggling.
- **M · Fewer repeated voice lines.**
  - A line already heard plays as text only, or shortened.
  - Fixes "the voice lines repeat in the second half".
- **M · Batch troop orders.**
  - Re-task several troops at once from the Dune Map: all miners at a place, all soldiers to a fort.
- **M · While you were away.**
  - After a flight or a long wait, a short list of what happened meanwhile: raids, battles, messages, troops done with their work.
  - From the MobyGames reviews: players land to find "too many things have happened".
- **L · Late-game events.**
  - Give the second half story and pressure beats so it isn't pure management. Examples: Harkonnen counter-raids that target your best spice fields, smuggler offers that come and go, Fremen requests.
  - Each event is built on existing mechanics, so nothing new has to be invented for the story.

## 2. Travel and finding sietches
- **S · Skip or speed up flights. Already in the original.**
  - The flight menu has SKIP TO DESTINATION (`4ffb`): the remaining steps run at once with their hours, no approach video. It is greyed over Harkonnen land. Players may not have noticed it.
- **M · Better ways to find sietches. Done (with the Remastered preset).**
  - The original already has the rumour: a Fremen troop leader's line "There is a sietch not far from here {89}" (person 15, list 2, cond 622), said when the nearest hidden sietch the story has reached is 10-19 away (`5274`: [D6], the direction in [11FD]). It is easy to miss and never written down.
  - The remaster remembers it: a Rumours page in the notebook, and a dashed ring on the Dune Map over the rough area (offset from the real place) until the sietch is found. Nothing new is spoken.
- **M · Flights worth watching (option).**
  - Keep the CD's flight videos as the default: some players prefer them to the floppy version's sprites (MobyGames reviews).
  - The floppy version's in-engine flight: day and night colours, and destinations on the horizon.
  - Players in the research prefer it to the CD clip. Our cockpit view already draws the ground.
- **S · Travel time shown before you go. Done (with the Remastered preset).**
  - In the cockpit, pointing at a place shows the flight's hours after its name ("Sietch: Ergsun-Tabr  1 h"), from the path the flight would take: one hour every 16 steps (`4b3b`).

## 3. Combat: less of a coin flip, more choices
- **S · Check the reported bug first. Done (fixed with the Remastered preset).**
  - The report was right: the Harkonnens' blows depended on where Paul was (docs/REMASTER_FIXES.md 4). Fixed in Remastered.
- **M · Show the odds.**
  - Before an attack, show your strength against theirs: men, kit, skill, motivation.
  - The numbers already exist in the troop records, so no rule changes are needed.
- **S · Battle report. Dropped.**
  - The notebook's Battles page gives a general hint instead (what makes a troop strong), not a report of each fight.
- **M · Less randomness.**
  - Narrow the random swing in each battle hour, so the bigger, better-equipped force usually wins.
  - Kills the save-scumming.
- **L · Reasons to split forces.**
  - Harkonnen raids that hit several places at once.
  - Supply lines: troops far from spice or water lose motivation.
  - Forts that need a siege over days rather than one massive attack.
- **M · Harkonnen that push back late.**
  - Their strength grows with yours, so the war doesn't collapse once you're equipped.
  - Touches `harkonnensGrow` and the raid rules.

## 4. Ecology that pays off
- **M · Faster, visible progress.**
  - Plants spread sooner, and the Dune Map shows the green spreading.
  - Touches `mapDay` (63f0), which handles the wind-trap water and the plants' decay.
- **M · Real rewards.**
  - Greened land raises motivation nearby (as now, but stronger).
  - Sietches with water and plants grow more Fremen: new troops to recruit.
  - Green land slows Harkonnen movement and their harvesters.
- **M · A smarter trade-off with spice.**
  - Show which places are mined out, where planting costs nothing.
  - Warn before planting where spice remains.
- **L · An ecology route to victory.**
  - Smothering Harkonnen forts in green weakens them over time, as some players already do. It becomes a real, signposted strategy that ties into the story's ending.

## 5. Knowing what to do next
- **S · Find the save. Done (with the Remastered preset).**
  - The room menu's Mixer Panel row is called Options, and its menu starts with SAVE GAME and LOAD GAME (the mirror's and the globe's lists, `b28c` / `b29e`), then EXIT GAME and Done. The music rows are on its second page.
- **M · A "What now?" hint.**
  - Duncan, Gurney or the book gives one line pointing at the next story step.
  - Written from the story's own conditions (the phase handlers), so it never spoils further than the next step.
- **M · Unstick the known stalls.**
  - The CD-version reports of a missed Harkonnen attack and a stuck Stilgar conversation.
  - Check whether the original really stalls there. If so, add a nudge in Remastered only.

- **M · Hints and notes: first version done (with the Remastered preset).**
  - Options -> Notes opens Paul's notebook, drawn like the book's pages: The Emperor (how his demands behave), Battles (what makes a troop strong) and Messages (the notices and messages shown so far).
  - The pages are hints in plain wording, not numbers or formulas. Their text has to be kept in step with any rule the remaster changes (see the comment above `notesPages` in ui.js).
  - Still to come: "What now?" for the story's next step.
- **Explain the Emperor's demand: as a note in the hints (with "What now?").**
  - The rule, from `20d2` and `2566`: each demand is 1,000 kg plus 1,500 kg for every demand before it, times 0.88-1.12. A short load makes the next one up to about twice as big. Sending more never lowers it, but it gives more days: 4 days for a short load, 5 for exact, 6 for more, 7 for one and a half times or more. Two short loads in a row anger the Emperor (game over).
  - A written note, not speech: none of Duncan's recorded lines says this, and new lines would have no voice.
  - From the MobyGames reviews: "why does the emperor demand so much spice after you sent him double the amount just last week".
- **M · A way through a dry late game.**
  - When the spice fields run dry and the demands still rise, give the player a way through (new fields found by prospecting, or demands that follow the stock), so a game doesn't stall and need reloading.
## 6. Interface
- **S · Fewer clicks for repeated actions:** shortcut keys for the menus, and the last-used menu entry remembered.
- **S · Notices and messages kept in a log** you can reread.
- **M · A clearer Dune Map:**
  - filters (spice, troops, Harkonnen);
  - a troop list sorted by job;
  - a hover summary of each place.
- **M · Widescreen or a larger playfield (option),** with the original 320x200 art kept sharp.
- **L · HD sprites (option).**
  - Sprites redrawn at 4x by a pixel-art filter, made from the player's own game files at build time (the launcher), so the originals stay untouched and nothing new is shipped.
  - Tried on the spice-mining figure (source_assets/compare/hd_mining_sheet.png): **hqx** keeps the pixel-art character best; xBR looks smoother but invents rounded shapes. hqx suits compact sprites better than thin, one-pixel details.
  - First step: the Dune Map's troop figures, which have a layer of their own, drawn at 4x with hqx versions while the map ground stays as it is.
  - Done: the map's troop figures, the talking heads (every head sheet) and the people in the rooms (PERS).
  - The Dune Map's ground is drawn at 4x by xBR (web/game/xbr.js, a port of Hyllian's MIT-licensed xBR-lv2 shader) on a layer under the map; the user chose xBR for the ground after a comparison with hqx and smooth scaling (source_assets/compare/hd_map_filters_zoom.png). It runs in the page, about 90 ms a view.
  - The room figures (PERS) were compared on 2026-12-11 (source_assets/compare/hd_filters_figures.png): hqx, xBR, and the original pixels with only the outline smoothed. The user chose hqx. At about 40 x 76 pixels no filter has enough to build a face from. xBR is sharper on the larger head pictures (hd_filters_heads.png) but drops transparency in ffmpeg.

## 7. Difficulty and length
- **M · Difficulty levels:** Harkonnen strength, the size and pace of the Emperor's demands, and the battle swing.
- **M · Longer, harder late game,** mostly from 1, 3 and 4 above, rather than padding.
- **L · Replay variety:**
  - sietch positions, spice fields or the starting troops varied per game (a seed);
  - optional starting conditions.
- **Later, with the game's dynamics and difficulty: charisma and the Fremen.**
  - Larger Fremen groups only work for Paul once his charisma is high enough, and the northern and southern Fremen don't work side by side for long. Players liked finding these out (MobyGames reviews), but the game never explains them.
  - Read their rules in the code first, then decide whether to make them clearer, give them more weight, or tie them into the difficulty levels.
- **L · Amiga soundtrack (option).**
  - Some players prefer the Amiga version's MOD music. It needs a MOD player in the page, the tracks matched to the game's screens, and the player's own Amiga files.

## Before the remaster is finished
- **Review the notebook's hints and messages.** Once the other changes are in, read every page again: add hints for what the remaster changed, check each one is still true, and keep them hints rather than figures.

## Suggested order of work
1. **Quick wins (all S):**
   - pay the Emperor from anywhere;
   - skip flights;
   - travel time shown;
   - save from anywhere;
   - check the battle bug;
   - the message log.
2. **The Classic / Remastered presets and the switches, chosen in the launcher** (at first an in-game screen; moved to the launcher on 2026-12-11). Everything after this is a switch there.
3. **Pacing and clarity (M):**
   - rumours for sietches;
   - batch orders;
   - battle odds;
   - "What now?";
   - fewer repeated voice lines.
4. **Systems (M/L):**
   - ecology payoff;
   - less randomness;
   - Harkonnen push-back;
   - difficulty levels.
5. **The big design pieces (L):**
   - late-game events;
   - splitting forces and sieges;
   - an ecology victory;
   - replay variety.

Each of these needs play-testing.
