# Dune Remastered

## Phase: baseline first

The current goal is a faithful baseline of the original game (Cryo's Dune, CD version). Improvements come later, as the "remaster", once the baseline is complete. Until then, add nothing the original does not do, and remove nothing it does.

## The game's code is the first principle

- Every behaviour, rule, timing, position, colour and text is taken from the game's own code and data: the disassembly (`DNCDPRG.lst`), the executable's data segment, the resource files, and the DNVGA driver. Find the routine and read it before writing or changing anything.
- The user's reports come from playing the original. Treat each one as a real difference to find in the code. Never answer "ours matches the game" until the code has been checked again.
- If the user's description and the code disagree, follow the code and tell the user where they differ.
- Approximate only where the code gives no answer, guided by the user's captures of the original, and say that it is an approximation.
- While working through the playthrough, call out any routine or piece of the game's code that is not implemented yet and affects game progress or the player's experience, directly or indirectly. Name it, say what it does and what is missing, even when it is not the thing being worked on. Mark such gaps in the code with `NOT PORTED:` and the address.
- No surface fixes. If an issue is still not resolved after 1-2 attempts, stop patching and do a full deep dive on the decode of that part of the game: the engine routines behind it, such as the menu and flip (d280-d610), the talk loop (9472, 9f9e) or the drawing order (2db1, 2eb2). Write the decode into `docs/ENGINE.md`, then rebuild ours from it so the underlying game is replicated, and check the result against DOSBox recordings.
- Cite the routine's address (for example `seg000:5c76`, `DS:1CE4`) in code comments and in commit messages.
