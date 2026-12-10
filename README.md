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

The data pipeline is several tools run in sequence; there is no single script yet. In outline:

1. Extract your `DUNE.DAT`: `python3 -I tools/extract_dat.py DUNE.DAT source_assets/raw`
2. Decompress and convert the data with the other tools in `tools/` (see the `Usage:` line at the top of each one and `docs/FORMATS.md`).
3. Build the browser assets: `python3 -I tools/build_web.py`
4. Serve them: `python3 -I tools/serve_web.py` and open http://localhost:8801/game.html

Python 3 and `ffmpeg` are needed. The emulator checks also need `unicorn` and a copy of the game's `DNCDPRG.EXE`. Step 2 is the rough part and is not yet documented as one command; contributions to that are welcome.

## Credits

- The disassembly of the game's program code, `DNCDPRG.lst`, comes from the [OpenRakis](https://github.com/OpenRakis) project: the [Cryogenic](https://github.com/OpenRakis/Cryogenic) repository (`doc/DNCDPRG.lst`), by Kevin Ferrare, Maximilien Noal and contributors, licensed under the Apache License 2.0. It is not included here. Download it from them if you want to run the tools that read it (for example `tools/roomtable.py`). Their .NET reimplementation, Cryogenic, runs the original program on an emulator and is a good alternative if you prefer the desktop.
- The game was made by Cryo Interactive.

## Licence

The code and documentation here are under the MIT licence (see `LICENSE`). It does not cover the original game or its data.
