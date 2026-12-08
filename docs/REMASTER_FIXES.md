# Remaster fixes

Flaws in the original game's own code. The baseline keeps every one of them, because it must match the original. Each is fixed only in the remaster, once the baseline is complete.

Each entry gives the routine, what the original does, and a possible fix.

## 1. The spies' report goes stale

- **Routine:** `seg000:72b0` (job 5, espionage), with `68d2` and `33be`.
- **What the original does:** after (80 - army skill) / 4 hours the spies count the Harkonnen troops at their place into +0C and clear the troops' "unseen" bit (+10 0x10). After (80 - army skill) / 2 hours +0E holds the Harkonnen strength per troop, and +10 bit 0x40 marks the report done. From then on 72b0 never counts again.
- **The flaw:** troops that leave, die or arrive later don't change the report. The leader's line "We've seen {N} Harkonnen troops." (record 122, line 586, condition `w[44] > 0`; [44] is +0C copied by `31f6`) keeps the old number for as long as the troop keeps the job.
- **Seen in play (day 44):** spies at Bledan-Tabr counted its 2 troops (55, 56). Those troops then raided Bledan-Harg (`1f64` -> `2017`) and were wiped out there (`762a`, disbanded by `66b1`). The leader still says "2" over an empty fortress.
- **Possible fix:** recount every hour while the spies stay on the job, or clear the report when a counted troop leaves the place.
