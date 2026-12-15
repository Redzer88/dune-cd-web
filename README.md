# dune-cd-web

A browser port of the game engine of **Cryo's *Dune* (1992, CD version)**, written in JavaScript.

> **Unofficial fan project.** It is not made, licensed or endorsed by Cryo, Virgin Interactive, the owners of the *Dune* game rights, or the Herbert estate. It is non-commercial. *Dune* is a trademark of its owners.

## Why this exists

I was fascinated by Cryo's *Dune* as a kid. It was my first introduction to Frank Herbert's universe, and I've been coming back to it ever since. I first played it at 12 or 13, I'm 38 now, and somehow it still hasn't got old.

It will never compete with modern graphics. To me the art was a work of art back then and it still is: the colour palette, the atmosphere, the music and the voice acting all hold up. This game will always have a place in my heart.

It also took me a long time to understand it. I spent years slowly learning how the economy, the troops and the rest of it fit together, and I only finished it for the first time in my mid-twenties, after a replay and a fair bit of help from the online forums of the day.

### Why I rebuilt it in JavaScript

Mostly, because I could. I've always liked getting under the hood of things, and I wanted to see how the game's logic was built.

I also think parts of it are a slog, as much as I love it. It gets repetitive, the pacing drifts off, especially from the middle to the end game, and ecology has always felt underwhelming as a strategy (I'm far from the only fan who thinks so). The interface can be clunky too, with a lot of clicking through the same menus.

So this release is the **baseline**: the original, recreated as faithfully as I could manage. After that I'll make my own changes to the things I think could be better: the pacing, the interface, and how much ecology, the economy and the military campaign matter. I'm not planning to expand or rewrite the story. The VGA art, the voices and the story stay as they are. The one display option is HD sprites: the talking heads, the people in the rooms and the Dune Map can be shown at four times the resolution through the hqx and xBR pixel-art filters, which smooth the edges of the original pixels by a fixed rule. No art is redrawn or generated, and with the setting off you see the original pixels.

I'm putting the code here so other fans can poke around and tinker with it the same way I did. It runs in a modern web browser, so you no longer need DOSBox or any other emulator to play.

### How it was made

I built this with the help of Claude Code. The rules, timings and text come from the original game's own code and data, and many of its routines were checked by running the original program in an emulator side by side with this one. Where the code gives no answer, the port follows recordings of the original, and those places are marked as approximations in the code. The commit history shows every step, mistakes included.

### Copyright, credits and contributing

This project contains **none of the original game's files**: no program, graphics, sound, music or text. The rights to those are spread across several owners, some of whom no longer exist, but the game is still under copyright, so you'll need your own copy to play (see [Running it](#running-it) below). My own code here is released under the MIT licence, which doesn't cover the original game.

A big thank you to the [OpenRakis](https://github.com/OpenRakis) project. Their disassembly of the game's program made mapping its routines possible; without it this would have taken far longer.

I've tried hard to match the original, but there will be bugs I missed in my own playthroughs. If you find one, please report it, ideally with a screenshot or a save from the original showing the difference, and I'll work through it. And if you want to build on this or make your own version of the game, go for it.

## You need your own copy of the game

This repository contains **no part of the original game**: no programs, graphics, sound, music, text or saves. You must own the game (CD version 3.7) and supply `DUNE.DAT` and `DNCDPRG.EXE` yourself. The tools here read your copy and build the files the browser engine needs. Everything they produce goes in `source_assets/` and `web/assets/`, which are git-ignored and must never be committed or shared.

## What is here

- `web/game/` is the engine: `core.js` (the game's rules and state, working on the game's own state bytes), `ui.js` (screens and input), `trade.js`, `story.js`, `zmap.js`, `crt.js`, `panel.js`.
- `tools/` are the decoders for the game's data files (`extract_dat.py`, `hsq.py`, `img.py`, `text.py`, `dialogue.py`, `voices.py`, `music.py`, and others) and the asset builder (`build_web.py`).
- `docs/` are the working notes: file formats (`FORMATS.md`), how the engine works (`ENGINE.md`), the story and its phases (`PHASES.md`, `STORY_GRAPH.md`), and the baseline audits (`BASELINE*.md`).

## Aim: a faithful baseline

The first goal is a port that behaves like the original, not an improved one. The rules, timings, positions and text are taken from the game's own code and data (with marked approximations where the code gives no answer), and routines are checked by running the original program in an emulator next to ours (`tools/emu_check.py`, `tools/emu_js.mjs`, `tools/emu_*.sh`). Improvements come later. `docs/REMASTER_FIXES.md` lists original-game bugs that are kept for now.

Those improvements are made on `main`, behind switches (`web/game/remaster.js`). Classic, in the launcher, is still the baseline exactly. The `v1.0-baseline` tag marks the baseline release before any of them. Remastered adds the changes listed in `docs/REMASTER_PLAN.md` and the bug fixes in `docs/REMASTER_FIXES.md`. What's new is posted in the [Welcome discussion](https://github.com/Redzer88/dune-cd-web/discussions/1).

## Status

Playable in a browser from a new game through the strategy layer, the story, trade, troops and the war to the ending: the game has been played through to the fall of the Harkonnen palace and the end credits. See `docs/BASELINE_PASS6.md` for what has been checked against the original and what has not.

## Running it

First get this project onto your computer: the green **Code** button at the top of this page → **Download ZIP**, then unzip it (or `git clone` it).

The first time, double-click **`Setup Dune.command`** (Mac) or **`Setup Dune.bat`** (Windows) to install what the game needs (see [What you need](#what-you-need) below). On Linux, run `sh tools/setup.sh` instead.

Then double-click **`Play Dune.command`** (Mac) or **`Play Dune.bat`** (Windows) in the project's folder. (The first time, your system may warn about a downloaded file. On a Mac: right-click it, choose Open, then Open again. On Windows: More info → Run anyway.)

Or, in a terminal from the project's folder:

- **Mac or Linux:** `python3 -I tools/launch.py`
- **Windows** (in PowerShell): `py -I tools\launch.py`

This starts a small local server and opens the launcher page in your browser. The first time:

1. **Your game.** The launcher looks for `DUNE.DAT` (Dune CD, version 3.7) on your CDs and mounted disc images, in DOSBox and GOG folders, and in your Downloads, Desktop, Documents and Games folders. If it finds one, it uses it. If it finds several, it lists them so you can pick one. If it finds none, press **Choose file...** and pick it in your system's file window. Keep `DNCDPRG.EXE` in the same folder as `DUNE.DAT`, as it is on the CD, because the new game and the cutscenes are made from it.
2. **Build.** Press **Build Dune**. The launcher downloads `DNCDPRG.lst`, OpenRakis's disassembly of the game's program, from their [Cryogenic](https://github.com/OpenRakis/Cryogenic) repository (the room layouts are read from it). Then it builds the files the browser needs from your copy of the game. This takes about 5 to 10 minutes, mostly for the videos. The page shows each stage as it runs, and **Advanced** has the full log.
3. **Experience.** Choose **Classic**, the original game unchanged, or **Remastered**, which adds the remaster's changes and bug fixes. **Customise**, under Remastered, lists the changes you can turn on or off. In the game, Options, then Others..., then Remaster options... brings you back here, and Play returns you to the same game.
4. **Play.** Press **Play Dune**.

After that, the launcher page opens ready to play. Keep the terminal window open while you play, and press Ctrl+C in it to stop. Your choice of `DUNE.DAT` is kept in `launcher.json`. **Build again** under Advanced rebuilds, for example after you update this project. `--help` lists the command-line options, including `--build-only` to build without the page.

**If your game is a disc image (`.iso`).** `DUNE.DAT` and `DNCDPRG.EXE` are in the top folder of the CD, so open the image first:

- **Mac:** double-click the `.iso`; it shows up as a drive in Finder.
- **Windows:** right-click the `.iso` and choose **Mount**; it shows up as a new drive.
- **Linux:** open it from your file manager, or `sudo mount -o loop Dune.iso /mnt`.

Then pick `DUNE.DAT` on that drive. Or copy `DUNE.DAT` and `DNCDPRG.EXE` from it into any folder, and pick it there. Only the build reads them, so you can eject the image once it's done (mount it again before building again). A `.bin` / `.cue` image needs converting to `.iso` first, for example with `bchunk`.

### What you need

The Setup files install the items below. They check what is already installed, say what's missing and ask before installing anything (add `--yes` on Mac or Linux, or `-Yes` on Windows, to skip that question). They use Homebrew on a Mac (install it first from [brew.sh](https://brew.sh)), apt, dnf or pacman on Linux (these ask for your password), and winget on Windows. Or install the items yourself with the commands below.

- **Python 3.** That's all you need to build and play. On Linux the file window also needs Tk (`python3-tk`). On a Mac and on Windows the launcher uses the system's own file window.
- **ffmpeg** and **adplay** (optional). Without ffmpeg the game has no videos and no HD sprites. Without both, it has no music. The launcher's Advanced section shows which ones it found.
  - **Mac:** `brew install python ffmpeg adplay`
  - **Linux (Debian or Ubuntu):** `sudo apt install python3 python3-tk ffmpeg adplay`
  - **Windows:** Python from [python.org](https://www.python.org/downloads/) (or `winget install Python.Python.3.13`) and `winget install Gyan.FFmpeg`. adplay is hard to find for Windows, so for the music either build it from [AdPlug](https://github.com/adplug/adplay-unix)'s source or run the launcher inside WSL.
  - On Fedora (dnf) and Arch (pacman) adplay isn't in the regular packages, so the setup script installs the others and tells you where to get adplay (on Arch, it's in the AUR).

**A new game** is made the way the original makes it when it starts: from `DNCDPRG.EXE`'s own data and the start-up routines, rebuilt here. You don't need DOSBox or any save. (Only if `DNCDPRG.EXE` is missing does it fall back to `DUNE37S0.SAV`, the new-game save the original writes every time it starts.) "Load from file..." in the game's menu loads any save from the original.

The launcher has been tested on macOS. Linux and Windows use the same steps but have not been tried yet: please open an issue if something goes wrong.

### For developers

- `tools/build_all.sh` builds without the server (`DUNE_DIR`, `SAVES_DIR`, `DUNE_LST` as environment variables), and you can name stages to run only those: `extract unpack images text rooms video music web`. `python3 -I tools/serve_web.py` serves an existing build.
- **node** (optional) gives a syntax check during the build.
- Some files under `web/assets` are only for the comparison tools and are not made by the build: `cmp*`, `real_*.png`, `globe/tex.bin`, and `text/phase_*.json` and `state_*.json`. The game plays without them.
- The emulator checks (`tools/emu_*.sh`, `tools/emu_check.py`) also need `unicorn` (`pip install unicorn`) and your `DNCDPRG.EXE`.
- `node tools/newgame_check.mjs DUNE37S0.SAV...` compares the new game made here with new-game saves written by the original: they match byte for byte, apart from the random number.
- Add `?debug` to the game's address for the development page, with its toolbar and logs.
- `node tools/classic_check.mjs` checks that Classic is still the original: every switch in `web/game/remaster.js` is off in Classic, and so are the Remastered fixes and aids. It also checks that the engine has no Remastered rules until the page wires them in, so the emulator checks and the e2e tests always compare the original's behaviour.
- Classic and Remastered both live on `main`, so a download of the project has both. A Remastered change goes behind a switch in `OPTIONS` in `remaster.js`, or behind `fixes()` or `aids()`, and is never on in Classic. Use a short-lived branch for work in progress and merge it into `main` when it's done.

## Saves

The game's own Save and Load menus keep saves in the browser's storage. "Save to file..." in the Save menu downloads a save (the current game, Log 1, Log 2, the last entering a place, the last entering a new sietch) as a file in the original's format (`DUNE37S1.SAV` to `DUNE37S4.SAV`, and `DUNENOW.SAV` for the current game), and "Load from file..." in the Load menu reads one, including files made by the original under DOSBox. Loading a file written here into the original under DOSBox has had little testing. `node tools/save_roundtrip.mjs` checks that decoding and writing again gives back your own original saves byte for byte.

## Credits

- The disassembly of the game's program code, `DNCDPRG.lst`, comes from the [OpenRakis](https://github.com/OpenRakis) project: the [Cryogenic](https://github.com/OpenRakis/Cryogenic) repository (`doc/DNCDPRG.lst`), by Kevin Ferrare, Maximilien Noal and contributors, licensed under the Apache License 2.0. It is not included here: the launcher downloads it from them when it builds. Their .NET reimplementation, Cryogenic, runs the original program on an emulator and is a good alternative if you prefer the desktop.
- The xBR filter used for the Dune Map's ground (`web/game/xbr.js`) is a port of Hyllian's xBR-lv2 shader from the [libretro](https://github.com/libretro/glsl-shaders) shader collection, under the MIT licence. Its notice is kept in the file.
- The game was made by Cryo Interactive.

## Licence

The code and documentation here are under the MIT licence (see `LICENSE`). It does not cover the original game or its data.
