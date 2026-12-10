# dune-cd-web

A browser port of the game engine of **Cryo's *Dune* (1992, CD version)**, written in JavaScript.

> **Unofficial fan project.** It is not made, licensed or endorsed by Cryo, Virgin Interactive, the owners of the *Dune* game rights, or the Herbert estate. It is non-commercial. *Dune* is a trademark of its owners.

## You need your own copy of the game

This repository contains **no part of the original game**: no programs, graphics, sound, music, text or saves. You must own the game (CD version 3.7) and supply `DUNE.DAT` yourself. The tools here read your copy and build the files the browser engine needs. Everything they produce goes in `source_assets/` and `web/assets/`, which are git-ignored and must never be committed or shared.

## What is here

- `web/game/` is the engine: `core.js` (the game's rules and state, working on the game's own state bytes), `ui.js` (screens and input), `trade.js`, `story.js`, `zmap.js`, `crt.js`, `panel.js`.
- `tools/` are the decoders for the game's data files (`extract_dat.py`, `hsq.py`, `img.py`, `text.py`, `dialogue.py`, `voices.py`, `music.py`, and others) and the asset builder (`build_web.py`).
- `docs/` are the working notes: file formats (`FORMATS.md`), how the engine works (`ENGINE.md`), the story and its phases (`PHASES.md`, `STORY_GRAPH.md`), and the baseline audits (`BASELINE*.md`).

## Aim: a faithful baseline

The first goal is a port that behaves like the original, not an improved one. The rules, timings, positions and text are taken from the game's own code and data, and routines are checked by running the original program in an emulator next to ours (`tools/emu_check.py`, `tools/emu_js.mjs`, `tools/emu_*.sh`). Improvements come later. `docs/REMASTER_FIXES.md` lists original-game bugs that are kept for now.

## Status

Playable in a browser from a new game through the strategy layer, the story, trade, troops and the war to the ending (staged tests reach the throne room, the credits and the final picture). A continuous play of the whole war has not been verified yet. See `docs/BASELINE_PASS6.md` for what has been checked and what has not.

## Running it

You need Python 3, `ffmpeg`, `node` and (for the music) `adplay` (`brew install adplay ffmpeg` on a Mac). Then, from the repository root:

```sh
DUNE_DIR=/path/to/your/dune tools/build_all.sh      # DUNE_DIR holds DUNE.DAT and DNCDPRG.EXE
python3 -I tools/serve_web.py                       # then open http://localhost:8801/game.html
```

`tools/build_all.sh` runs the stages in order (`extract unpack images text rooms video music web`; name stages to run only those). Three things it cannot make for you:

- **A start save.** A new game loads `web/assets/saves/DUNE37S0.SAV`, a save made in the original under DOSBox at the very start of a new game. Make one (start the original, begin a new game, save to Log 1... and copy it as `DUNE37S0.SAV`) and put your saves in `SAVES_DIR` (default `source_assets/dosbox/c/DUNECD`). Making the start state without the original is not done yet.
- **The room table** (`room_table.json`). It is read from the OpenRakis disassembly listing: download `DNCDPRG.lst` from their Cryogenic repository and pass `DUNE_LST=/path/to/DNCDPRG.lst`.
- **Reference and analysis files** the game does not load: `web/assets/cmp*`, `real_*.png` (captures of the original), `globe/tex.bin`, and in `text/` the `phase_*.json` and `state_*.json` notes. The script does not make them and the game plays without them.

The emulator checks (`tools/emu_*.sh`, `tools/emu_check.py`) also need `unicorn` (`pip install unicorn`) and your `DNCDPRG.EXE`.

## Saves

The game's own Save and Load menus keep saves in the browser's storage. "Save to file..." in the Save menu downloads a save (the current game, Log 1, Log 2, the last entering a place, the last entering a new sietch) as a real `DUNE37S?.SAV` in the original's format, and "Load from file..." in the Load menu reads one, including files made by the original under DOSBox. A file written here has the pieces of the original's file that the port does not model (the code-segment bytes) from the save the game was loaded from. `node tools/save_roundtrip.mjs` checks that decoding and writing again gives back your own original saves byte for byte.

## Credits

- The disassembly of the game's program code, `DNCDPRG.lst`, comes from the [OpenRakis](https://github.com/OpenRakis) project: the [Cryogenic](https://github.com/OpenRakis/Cryogenic) repository (`doc/DNCDPRG.lst`), by Kevin Ferrare, Maximilien Noal and contributors, licensed under the Apache License 2.0. It is not included here. Download it from them if you want to run the tools that read it (for example `tools/roomtable.py`). Their .NET reimplementation, Cryogenic, runs the original program on an emulator and is a good alternative if you prefer the desktop.
- The game was made by Cryo Interactive.

## Licence

The code and documentation here are under the MIT licence (see `LICENSE`). It does not cover the original game or its data.
