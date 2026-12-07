# Handover (2026-12-07)

For the next Claude instance. Read this, then docs/DECODE_NEXT.md and docs/TESTING.md.

## The project
A browser remaster of Dune (CD version, 1992) that re-implements the original's logic in JavaScript, checked against the original program
(DNCDPRG.EXE) and against captures of the real game in DOSBox. Code: web/game/*.js (core.js = the simulation, ui.js = screens). Tools: tools/*.py
and tools/emu_*.sh (compare our state with the game's, byte for byte). Notes: docs/*.md. Routines are named by their address in the program,
as seg000:xxxx (the first code segment).

## The user
A newer developer working mostly from an Android phone and a Mac. Explain plainly, give a recommendation, and keep answers short. Do not create a
pull request unless asked. Keep all game data out of git (see below).

## Where things are
- GitHub: Redzer88/Dune_Remastered (private). `main` = the user's work plus two web uploads (DNCDPRG.EXE, DUNE.EXE in the repo root).
- Branch ccr-906fbd32-0srymt = main + this session's work (5 commits ahead of the uploads). Nothing is merged to main from it yet.
- The user's Mac holds what the repo does not: source_assets/ (the ISO, extracted files, DOSBox config, captures), web/assets/ (built by
  tools/build_web.py from DUNE.DAT), the saves and DOSBox. All of that is gitignored on purpose (copyrighted).

## What a cloud session can and cannot do
- CAN: read and edit the JS / Python / docs; disassemble DNCDPRG.EXE; run small synthetic tests with node.
- CANNOT: run the browser game (web/assets/ is missing: game.html is a black screen, index.html empty), run tools/emu_check.py or emu_*.sh
  (they need DUNE.DAT, the saves and the original), or see DOSBox. Ask the user to run those on the Mac and paste the output, or share the Mac
  folder with the session through the desktop app's Remote Control (the user approves it).
- The user's other projects and sessions do not hold a second copy of this work (checked: no other Dune repo, session or artifact).

## Disassembling DNCDPRG.EXE (works here, ndisasm is installed)
The EXE is not packed. The program image is the file minus its 0x200-byte header, and seg000:XXXX is simply offset XXXX in that image:
    python3 -c "d=open('DNCDPRG.EXE','rb').read(); open('/tmp/img.bin','wb').write(d[0x200:])"
    ndisasm -b 16 -o 0x841f -e $((0x841f)) /tmp/img.bin | head -40
Start at a real routine start, or the first lines are garbage (ndisasm cannot tell). Data is in DS: addresses like [0x1954] (the data segment).
Cross-references: `ndisasm -b 16 -o 0 /tmp/img.bin | grep -i "0x1954"`.

## Done this session (all on the branch, all pushed)
1. seg000:841f equipment trip: re-read against the disassembly; the existing kitTrip / searchKit / kitSource / freeKit are right. No change.
2. seg000:85cc a full Fremen list on arrival: new Game.fullList() in core.js, called from settle(). Synthetic test only.
3. [1954] = the troop in contact on the Dune Map (not "the troop travelling with Paul"): g.contact in core.js, set in ui.js render() from
   V.mp.troop; troopHour skips that troop's walk (6ced). Synthetic test only.
4. Docs updated: DECODE_NEXT.md (status), TESTING.md (the three items to confirm in the real game).
None of 2 and 3 has been compared with the real game yet.

## Open, in rough order
- Confirm 2 and 3 above on the Mac (see TESTING.md for how), then fix any difference.
- Combat's screen (seg000:7317) and worm riding: the larger gaps.
- Smaller models: skill names by ability (SKILL thresholds), travelHours (worm rides, the "flew to" note), the old g.extra.equip stand-in for
  older web saves.
- Decide about the two EXEs in the repo: they are copyrighted. The repo is private, but they are in the history of main. Options: leave as is
  while private, or add them to .gitignore and remove them (history keeps them unless rewritten). Ask the user before changing anything.
- The branch is unmerged: ask the user whether to merge it into main.

## House rules seen in this repo
- Commit messages are long and state the address and the reason (seg000:xxxx); end with the attribution lines the session gives.
- Every change should say what it was built from (code address) and what was checked (emulator runs, a capture); things not yet seen in the
  real game go to docs/TESTING.md.
- MODEL marks a guess; NOT PORTED marks a known gap.
