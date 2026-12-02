# Dune Remastered — project plan (draft)

Hobby project: a remaster of Cryo's 1992 *Dune* (CD version). This is a working
plan; the decisions marked **DECIDE** are yours.

## 1. What we have today

Extraction (all CD-version, all reproducible from the original files with the scripts in `tools/`):

| Area | State |
|---|---|
| Archive, HSQ compression | done |
| Graphics: 131 files, ~2,160 PNGs, transparency, palettes | done (which sky palette each scene uses is a guess) |
| Video: 37 HNM clips → frames, audio, MP4 | done |
| Music: 10 tunes × 3 versions → MIDI, FLAC (AdLib, AdLib Gold) | done; MT-32 audio not rendered |
| Text: 7 languages, ~1,280 lines each | done; control codes only partly understood |
| Dialogue scripts (136), conditions (713) | structure decoded; meanings of game-state variables unknown |
| Sound effects/speech (2,288 VOC files) | extracted, not catalogued or mapped to lines |
| MAP / MAP2 / GLOBDATA / ICONES etc. | not decoded |
| Game logic (the rules, the economy, Paul's actions) | not touched; it lives in `DNCDPRG.EXE` |

## 2. What "remaster" could mean — **DECIDE**

A. **Same game, better presentation** (recommended starting point). Keep the original rules and flow;
   upscaled art, clean video/audio, widescreen UI, modern input, save anywhere.
B. **Faithful rebuild in a modern engine.** Rewrite the game logic from the disassembly so it no longer
   needs the DOS program. More work, much more freedom.
C. **Expanded game.** New content, rebalanced mechanics. Do this only after B.

Recommendation: do **A on top of B's foundation**: build a new engine that reads the original data files
(the user's own copy), reproduce the original behaviour, then layer improvements. This is the route
OpenRakis/Cryogenic and the ScummVM `dune` engine are also taking, so we can borrow from their findings
instead of re-deriving everything.

## 3. Rules for the project

- **No copyrighted data in the repo.** `source_assets/` and the generated `web/assets/` are gitignored.
  The remaster is a program that *imports* the player's own `DUNE.DAT`, like ScummVM or OpenRA do.
  Upscaled/re-recorded assets are derivatives too, so they stay local unless you create genuinely new art/audio.
- **CD version only** as the reference (you noted the floppy palette differs).
- Keep `docs/FORMATS.md` current; it is the shared knowledge base.
- Same working style as the SimCopter project: label assumptions, work on copies, test in the browser by
  screenshot, append notes after each piece of work.

## 4. Technical approach

**Stack — decided: the same as the SimCopter remaster.** A browser app, no build step.

- **Front end:** plain JavaScript (ES modules) in `web/`, drawing to an HTML canvas. Start with Canvas 2D for
  the pixel-exact 320×200 view; move to WebGL (a small shader for scaling, CRT/pixel-art filters) when needed.
  A small 2D library (e.g. PixiJS) can be added later if the plain canvas becomes limiting. Three.js
  stays an option if we ever want a 3D globe.
- **Serving:** `python3 -m http.server` on a local port, bound to 127.0.0.1 (pick one that doesn't clash with
  your SimCopter ports 8765/8791).
- **Data:** the Python tools in `tools/` export what the browser needs into `web/assets/`: PNGs (sprites,
  backgrounds), MP4 (video), FLAC (music), WAV/OGG (speech, effects), and JSON (text, dialogue, conditions,
  sprite sheet tables, palettes). The game never reads `DUNE.DAT` directly at first.
- **Later option:** port the HSQ decompressor and sheet/palette readers to JavaScript so the page can import a
  player-supplied `DUNE.DAT` in the browser (no Python needed, and a cleaner story for sharing the code).
- **Game logic:** a separate plain-JS module with no DOM access (state variables from `CONDIT`, scripts from
  `DIALOGUE`, map and troop rules from the EXE), so it can be tested from the command line (node/bun, as in
  SimCopter) against the original behaviour.
- **Reverse engineering:** same toolbox as SimCopter: capstone for disassembly (already in use), Ghidra for
  decompiling `DNCDPRG.EXE`, DOSBox Staging to run the original and capture reference screens/audio.

**Art:** 320×200 VGA. Options: integer scaling with a CRT/pixel shader (cheap, authentic), or pixel-art scalers
(xBRZ/hqx). Start with shaders.

**Video:** the clips are 320×200 (many 160×100 doubled) at ~12 fps with 8-bit mono sound. Played in the page
as MP4. Honest options: keep as is with good scaling; AI-upscale and interpolate (risky for faces); or
re-create the pre-rendered 3D sequences (the Arrakis fly-overs) from scratch. Do last.

**Audio:** music — AdLib FLACs are ready (browsers play FLAC; convert to OGG/MP3 if size matters). MT-32
version needs an MT-32 emulator (e.g. Munt) or a re-orchestration. Speech — 2,288 voice files must be mapped
to dialogue lines (filenames `PA001I.VOC` suggest speaker/line IDs). Web Audio handles mixing and looping.

## 5. Roadmap

| Phase | Goal | Main work |
|---|---|---|
| 0 | Finish decoding | map data (`MAP`, `MAP2`), `GLOBDATA`, `ICONES`, speech-to-line mapping, text control codes, game-state variable names |
| 1 | Viewer (first version done) | `web/` page that shows every background, sprite, cutscene and plays the music, from the exported data; one `tools/` command builds `web/assets/` |
| 2 | The "room" game (first prototype: palace, see docs/PLAY.md) | Palace/sietch rooms, characters, dialogue and conditions working, so you can talk through the opening |
| 3 | The "world" game | Globe/map view, travel, spice, troops, economy, the Harkonnen/Imperial turns — the hardest part, needs the EXE logic |
| 4 | Polish | Resolution/UI, controller, saves, audio remastering, language selection |
| 5 | Stretch | Re-made cutscenes, new art, optional rebalancing |

Phase 3 is where most of the risk is. Before committing to it, spend a short spike reading how the EXE
runs the strategy layer (and what OpenRakis has already documented).

## 6. Risks

- **Game logic reverse engineering** is large; it is the difference between a nice viewer and a playable remaster.
- **Legal/IP**: Dune is a licensed property and the game is commercial. Keep it private/personal, never publish
  extracted assets, and do not distribute a build that includes them.
- **Scope creep**: aim for a playable first 30 minutes (Phase 2) before anything else.
- **Browser limits**: autoplay rules need a click before sound; a very large single HTML file gets hard to
  manage (SimCopter's is ~387 KB), so split into modules from the start.
- **Palette/time-of-day pairing and video palettes** are guesses; confirming them needs a DOSBox capture of the real CD version.

## 7. Next actions (suggested)

1. Decide the scope (A/B/C). Recommendation: A on B's foundation.
2. Look at the existing open-source work (OpenRakis/Cryogenic, `madmoose/dune`) and note what they've already
   documented about `MAP`, `GLOBDATA` and the strategy logic, to avoid re-doing it.
3. Build the Phase 1 viewer: a `tools/build_web.py` that exports `web/assets/`, and a `web/index.html` that
   browses scenes, sprites and video and plays music.
