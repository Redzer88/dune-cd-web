# Handover (2026-12-07, updated after the combat work)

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
- GitHub: Redzer88/Dune_Remastered (private). `main` = the user's work, two web uploads (DNCDPRG.EXE, DUNE.EXE in the repo root) and all of this session's work
  (merged by fast-forward at the user's request, last commit 9c4fcd0). The branch ccr-906fbd32-0srymt is identical to main and can be deleted.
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

## Done this session (all merged into main)
1. seg000:841f equipment trip: re-read against the disassembly; the existing kitTrip / searchKit / kitSource / freeKit are right. No change.
2. seg000:85cc a full Fremen list on arrival: Game.fullList() in core.js, called from settle().
3. [1954] = the troop in contact on the Dune Map (not "the troop travelling with Paul"): g.contact in core.js, set in ui.js render() from V.mp.troop; troopHour skips its walk (6ced).
4. Combat's screen. seg000:7317 is MASSIVE ATTACK (command id 0x9A; found through the command table at DS:21BA, image offset 0x1168a, pairs id + handler). Game.massiveAttack: one
   roll against the balance [9C] picks the strikers for up to 16 rounds, [98] / [9A] = strength each side lost, then 20 waits. attackHour was split into attackerStrikes (73ef) and
   harkonnenStrikes (751d), shared with it (old == new on a staged battle).
5. seg000:0fc5 FIGHT FOR A WHOLE DAY (id 0x9B): Game.fightDay, up to 16 hours (tick) each followed by the battle check. battleAt / battleCheck = 503c / 1bec; battleTide = 6144 / 60f8 ([FD]).
6. ddb0 is a WAIT (ticks of 5 ms), not a draw: the 20 steps of MASSIVE ATTACK are waits with [485D] = 0x0B / 0x11. [98] / [9A] are printed by story text ({92} codes, fmtText already does).
7. A raid on the place Paul is at (1ffa-2010) puts him in its room 1 with [2B] up (raidHour).
8. ui.js: with a battle ([2B]) the place's menu is SEE DUNE MAP, MASSIVE ATTACK, FIGHT FOR A WHOLE DAY, CALL A WORM (2f13), no ornithopter, Enter or smuggler.
9. Docs updated as it went: DECODE_NEXT.md (decode notes), SIMULATION.md, TESTING.md (what to confirm in the real game).
Everything above was tested with synthetic staged states only (node), never against the real game. The first thing to do when the Mac is connected: tools/emu_cases.sh and
tools/emu_sweep.sh (nothing in the hourly update should have changed), then the battle items in TESTING.md.

## The baseline audit
docs/BASELINE.md (made by tools/coverage.py) lists which routines of the original nobody has mentioned, by address block: game logic 77% of bytes mentioned, ~197 routines over 12 bytes unmentioned, plus one real finding (W1: WAIT FOR EVENING / MORNING go to different hours in the original, 12 and next-day 0, than in the web build, 9 and 1). The ten biggest are triaged in docs/BASELINE_TRIAGE.md: nine are display/engine code, one is a real gap (G1, the troop menu's greying rules, seg000:784D). Triage the rest of the appendix before the baseline is frozen; rerun coverage.py on the Mac with web/assets/text/text_1_en.json to name the menu ids.

## Open, in rough order
- Confirm items 2-8 on the Mac (TESTING.md says how), then fix any difference.
- The screens [46D9] 4 (Paul shot) and 6 (the battle screen): 1bfa-1c01 turns a pending 4 into 6, the main dispatcher (0d8c, 2b2a) reads it. The web has no battle screen: the hour
  passes and the flag and tide are kept. Also what reads [485D] (set during MASSIVE ATTACK, no reader found; it lies by the sprite object at DS:4860) and [FD] (written only).
- The map marker 5d50 and the map ring 644e / 6447 round a taken or lost place.
- Worm riding (the larger gap), skill names by ability (SKILL thresholds), travelHours (worm rides, the "flew to" note), the old g.extra.equip stand-in for older web saves.
- DONE 2026-12-07 (merge with the local work): the two EXEs are no longer tracked and are in .gitignore (/DNCDPRG.EXE, /DUNE.EXE); they stay in the old history of origin/main. Original note: the two EXEs in the repo are copyrighted. The repo is private, but they are in the history of main. Options: leave as is while private, or add them to
  .gitignore and remove them (history keeps them unless rewritten). Ask the user before changing anything.
- Branch hygiene: the work branch was merged by fast-forward; ask before deleting it.

## Method that worked (reuse it)
1. Find the routine's callers. Direct calls: scan the image for E8 / E9 with the right relative target. A routine nothing calls is probably in a data table: search the image for its
   address as a little-endian word, then work out the table's pairing (here id, handler).
2. Disassemble with ndisasm from a real start; read called helpers (6603 = walk the place's troop list with the routine in bp; 33be = strengths; e3cc / e3b7 / e3df = the three
   random generators; 6906 = id to troop record; e270 / e283 = save / restore registers).
3. Port beside the existing JS (core.js is address-commented), put the address in the doc comment, mark guesses MODEL and gaps NOT PORTED.
4. Prove a refactor by running old (git show HEAD:web/game/core.js) and new on the same staged state and comparing st and extra; test new logic on a staged state.
5. Put what only the real game can confirm in docs/TESTING.md; write the decode in docs/DECODE_NEXT.md.

## House rules seen in this repo
- Commit messages are long and state the address and the reason (seg000:xxxx); end with the attribution lines the session gives.
- Every change should say what it was built from (code address) and what was checked (emulator runs, a capture); things not yet seen in the
  real game go to docs/TESTING.md.
- MODEL marks a guess; NOT PORTED marks a known gap.
