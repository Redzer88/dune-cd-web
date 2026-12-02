# DIALOGUE: corrected format and the line-selection rule

**Correction.** My first decoding (docs/FORMATS.md, "DIALOGUE") had two fields swapped. Reading the game's own code (`seg000:9f9e-9fd8`, `evaluate_condition_ax` at `a396`) gives, for each 4-byte record `b0 b1 b2 b3`:
- `b0` flags: the low nibble is the **action** run when the line is spoken (docs/PHASES.md, `tools/dialogue_actions.py`); bit 0x80 (with 0x40 clear) marks a record that is skipped when its low bits match the conversation-mode mask `[47C2]`; 0x40 and the others are not decoded.
- **Condition number = `b1 | ((b2 >> 6) & 3) << 8`**, an index into CONDIT (the line can only be said when it holds).
- **Phrase number = `b3 | (b2 & 0x3F) << 8`**, an index into `PHRASE{n}1` (0-478) then `PHRASE{n}2` (479-948); numbers above 948 (`b2` bit 3, e.g. 0x805) have no text: special events.
`tools/dialogue.py` now exports this (`cond`, `phrase`, `text`; `tag` is an alias of `cond`). The old reading happened to agree for the first eight records of each script, which is why it looked right; after that the texts were shifted by one. With the corrected fields the scripts read as continuous conversations, e.g. Leto's script 1 now runs: Jessica's sounding talent (stage 12-15) -> "This communication room will be of great use to us" -> Duncan and spice (17) -> "a Fremen girl" (needs Harah met, `w[0x0E]` bit 256) -> "something she wants you to do" (20) -> "Gurney Halleck has disappeared!" (22-27) -> "Try to find Gurney with your mother" (24, **next chapter**) -> "Gurney Halleck unconscious" (28-32).

## Which script, which line
- `click on person n` -> `seg000:93aa`: `[47C4] = n`, `[47BE] = n*8`, bits `[0E]`/`[14]` |= `1 << n` (**`w[0x0E]` = persons met**).
- The script for topic `c` (0-7) is entry `n*8 + c` of the DIALOGUE offset table (`seg000:9f31-9f3c`: `si = [ (([47BE] & 0xF8) + c) * 2 + 0xAA76 ]`). **136 scripts = 17 persons x 8 topics**: Leto 0-7, Jessica 8-15, Thufir 16-23, Duncan 24-31, Gurney 32-39, Stilgar 40-47, Kynes 48-55, Chani 56-63, Harah 64-71, Baron 72-79, Feyd 80-87, Emperor 88-95, and so on (names by the person ids in docs/STATE.md).
- `seg000:9f9e` walks the script from its first record, skips records as above, evaluates the condition and **speaks the first record whose condition holds** (then runs its action). The Play tab implements this; at the start of the game Leto's topic 1 gives "My son, we must mine the spice as soon as possible or the Emperor will recall us from Dune." (the real opening line).
- What each topic number means in the conversation menu ("Talk to me", "Come with me", "What?", ...) is not mapped yet.
- Not decoded: the `[47C2]` mask, the other `b0` bits (0x40, 0x20, 0x10), and what a "special" (phrase > 948) record does.

## Variable names corrected by the fix
`b[0x23]` = talking head id (person n) is now high confidence (Jessica's lines need `==1`, Thufir's `==2`, Stilgar's `==5`). `b[0xBF]`/`b[0x9F]` belong to Duncan's **spice shipment talk** (script 26: "let's go to the communication room and send this ship", "What about half of our stocks?", "Maybe three-quarters then"), not to Stilgar flags: `b[0x9F]` = step of the negotiation (1-3), `b[0xBF]` bits = the shipment state. The names in `source_assets/text/state_vars.json` are updated.

## Verified in the real game
Fresh game, day 1, throne room, subtitles on (Mixer Panel): clicking Duke Leto -> "My son, we must mine the spice as soon as possible or the Emperor will recall us from Dune." (script 1, first true record, `cond 4`); "Come with me" -> "No, I have to stay here!" (script 5); "What?" -> no new line (scripts 2-4 have nothing true at stage 0). Topic 1 is the greeting; topic 5 is "Come with me".

## Topics (from `seg000:9472-94d8`)
Clicking a person starts at `[47BE] = 8n` and speaks the first true line of script `8n`; if the script has nothing true (carry) it moves to the next script (`[47BE]++`, only while `([47BE] & 3) != 0`), so **topics 0-3 are the greeting chain** tried in order; after a line is spoken the pointer `[47BA]` remembers the next record, so each further "Talk" continues in the same script and then moves on. Topic 5 = "Come with me" (verified with Leto). Topic 4 is probably "What?" and topics 6-7 are other replies (not verified): at the start Duncan (person 3) has true lines in topics 1, 2 and 4, so choosing "What?" with him should give topic 4's "Paul! don't forget we have to go together..." if the guess is right.

## Topic numbers, from the menu handlers (`seg000:9533-9719`)
- **0-3**: the "Talk" chain (greeting; tried in order, see above).
- **4**: handler at `seg000:96f1-9716` builds the script as `person*8 | 4` = **"What?"** (by elimination and code shape; not yet confirmed with a voiced line).
- **5**: "Come with me" (handler at `95e5`, `mov ax,5`; **verified**: Leto "No, I have to stay here!").
- **6**: handler at `9533` (`mov ax,6`) = the reverse request, **"Stay here"** (probable: Gurney's topic-6 line at the start is "OK, but I think you're wrong. I still...", a reply to being told to stay). Once a person is with you the menu should offer this instead of "Come with me".
- 7: not located.
- `b[0x23]` is **not** simply the person id (my earlier reading is withdrawn): the "Come with me" handler writes 0 or 2 into it before running topic 5 and clears it afterwards, so it is a conversation-context code that several routines set. Its values still gate many lines.
- Tool: `tools/lines_for.py <save> [person]` prints, for any save, the line each person would say per topic.

## More verification (Duncan, phase 1, pillared hall)
Predicted from the rule and checked in the real game: click Duncan -> "I'm Duncan Idaho. The Duke asked me to supervise the production of spice." (match); "Come with me" -> "I can't now, I have some work left here." (match). So the rule (first true line of script 8n+topic) is now confirmed in two situations and four lines. **"What?" produced no new line**, with Leto and with Duncan (twice), although my approximate state predicted a topic-4 line for Duncan ("Paul! don't forget we have to go together to the communication room."). Either "What?" is not topic 4 (it may replay/repeat the last line or do something else), or the real state differs from my approximation. A save at this moment (`tools/lines_for.py`) will tell which.

## Correction after the Duncan test: topic 4 is not "What?"
The menu is built in `loc_090bd` (seg000:90bd-9120): for an ordinary person the second entry is command string `0x91` ("Come with me") with handler `95E2` (topic 5, `mov ax,5`); **if the person's record flag `byte15 & 0x40` is set (the person is with Paul) the entry becomes string `0x92` with handler `9533` (topic 6, `mov ax,6`) = "Stay here"**. So topic 6 = "Stay here" (now confirmed by code, not a guess) and record flag 0x40 = companion.
- Topic 4's script (Duncan's script 28) is full of lines like "Hey, that's not the way to the communication room!" or "That's an odd way to go to the comms room!" gated on the room you came from/are in: these are **remarks made while a companion walks with you**, not an answer to a menu choice. Its record `cond156 = (b[0x2A] < 6)` ("don't forget we have to go together to the communication room") would be true at phase 1, yet the game said nothing when "What?" was chosen, which is consistent: "What?" does not run topic 4. (As the player pointed out, the communication-room trips only start after the Emperor's first message.)
- **"What?"** still has no identified topic. It produced no new line three times (Leto, Duncan, Duncan); it may simply replay the last line or continue the greeting chain when there is something left. Open.
