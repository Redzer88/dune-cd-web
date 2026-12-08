# Remaster fixes

Flaws in the original game's own code. The baseline keeps every one of them, because it must match the original. Each is fixed only in the remaster, once the baseline is complete.

Each entry gives the routine, what the original does, and a possible fix.

## 1. The spies' report goes stale

- **Routine:** `seg000:72b0` (job 5, espionage), with `68d2` and `33be`.
- **What the original does:** after (80 - army skill) / 4 hours the spies count the Harkonnen troops at their place into +0C and clear the troops' "unseen" bit (+10 0x10). After (80 - army skill) / 2 hours +0E holds the Harkonnen strength per troop, and +10 bit 0x40 marks the report done. From then on 72b0 never counts again.
- **The flaw:** troops that leave, die or arrive later don't change the report. The leader's line "We've seen {N} Harkonnen troops." (record 122, line 586, condition `w[44] > 0`; [44] is +0C copied by `31f6`) keeps the old number for as long as the troop keeps the job.
- **Seen in play (day 44):** spies at Bledan-Tabr counted its 2 troops (55, 56). Those troops then raided Bledan-Harg (`1f64` -> `2017`) and were wiped out there (`762a`, disbanded by `66b1`). The leader still says "2" over an empty fortress.
- **Possible fix:** recount every hour while the spies stay on the job, or clear the report when a counted troop leaves the place.

## 2. "There are 0 troops there" is spoken as "5"

- **Routine:** `seg000:8acc` (a number's voice take), for the captain's line "There are {91}a troops there." (record 97, flag 0x10: several takes).
- **What the original does:** the text prints byte [61], the Harkonnen troops still fighting at the place summed up by `331e` -> `34a5`. That is the place Paul is in, not the fortress "there" refers to. The voice take for [61] is `dec ax`, capped at 4 (8b07-8b0e): 1 troop gives the plain take, 2 gives B, ... 5 or more gives E.
- **The flaw:** with 0 troops, `dec` wraps to 0xFF and the cap turns it into take E, so the voice says "five" under a subtitle that says "0". The number also counts the room's own place, which for a captain taken in a fortress is usually 0.
- **Seen in play (day 44):** the captain held at Bledan-Tabr says "There are 0 troops there." and the voice says five.
- **Possible fix:** count the fortress the line is about (the nearest one, [E4]/[E2]), and don't say the line, or say a "none" take, when the count is 0.
