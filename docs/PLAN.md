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

- **No copyrighted data in the repo.** `source_assets/` is gitignored. The remaster should be a program that
  *imports* the player's own `DUNE.DAT`, like ScummVM or OpenRA do. Upscaled/re-recorded assets are derivatives
  too, so they stay local unless you create genuinely new art/audio.
- **CD version only** as the reference (you noted the floppy palette differs).
- Keep `docs/FORMATS.md` current; it is the shared knowledge base.

## 4. Technical approach

**Engine — DECIDE.** Recommendation: **Godot 4** (free, open source, 2D-friendly, exports to Mac/Windows/Linux,
GDScript or C#). Alternatives: Unity (heavier, licence changes), a custom C++/SDL game, or contributing to
the ScummVM `dune` engine (best for faithfulness, least visual freedom).

**Pipeline**
1. `tools/` (Python) stays the asset extractor. Add one command that builds a clean asset pack from `DUNE.DAT`.
2. Godot project reads that pack; scenes, dialogue and music data become Godot resources (JSON/`.tres`).
3. Game logic in a separate, testable module with no engine dependencies (state variables from `CONDIT`,
   dialogue scripts from `DIALOGUE`, the map and troop rules from the EXE).

**Art:** 320×200 VGA. Options: integer scaling with a CRT/pixel shader (cheap, authentic), or pixel-art scalers
(xBRZ/hqx). Start with shaders.

**Video:** the clips are 320×200 (many 160×100 doubled) at ~12 fps with 8-bit mono sound. Honest options:
keep as is with good scaling; AI-upscale and interpolate (risky for faces); or re-create the pre-rendered 3D
sequences (the Arrakis fly-overs) from scratch. Do last.

**Audio:** music — AdLib FLACs are ready; MT-32 version needs an MT-32 emulator (e.g. Munt) or a re-orchestration.
Speech — 2,288 voice files must be mapped to dialogue lines (filenames `PA001I.VOC` suggest speaker/line IDs).

## 5. Roadmap

| Phase | Goal | Main work |
|---|---|---|
| 0 | Finish decoding | map data (`MAP`, `MAP2`), `GLOBDATA`, `ICONES`, speech-to-line mapping, text control codes, game-state variable names |
| 1 | Viewer | Godot app that shows every background, sprite, cutscene and plays the music, from the imported data |
| 2 | The "room" game | Palace/sietch rooms, characters, dialogue and conditions working, so you can talk through the opening |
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
- **Palette/time-of-day pairing and video palettes** are guesses; confirming them needs a DOSBox capture of the real CD version.

## 7. Next actions (suggested)

1. Decide the scope (A/B/C) and the engine.
2. Look at the existing open-source work (OpenRakis/Cryogenic, `madmoose/dune`) and note what they've already
   documented about `MAP`, `GLOBDATA` and the strategy logic, to avoid re-doing it.
3. Build the Phase 1 viewer as the first Godot milestone.
