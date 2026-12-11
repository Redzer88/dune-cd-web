# Remaster fixes

Flaws in the original game's own code. The baseline keeps every one of them, because it must match the original. Each is fixed only in the remaster, once the baseline is complete. The fixes have no switches of their own: they come with the Remastered preset and are off in Classic.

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

## 3. A companion Gurney still counts as the troops' instructor

- **Routine:** `seg000:6c6f` (sets `[473C]`, Gurney's sietch, from his record's place `[101A]`) and `seg000:7203` (military training).
- **What the original does:** at each training cycle, a troop whose place equals `[473C]` gets +10 bit 0x800 ("trained by Gurney") and trains as if taught by a skill-160 instructor. Only the place is tested. There is no test that Gurney is free to teach: the only companion test nearby (`6c46`, `[10]` bit 0x10) belongs to the phase 0x30 trigger. The flag lives until a contact with the troop ends (`7b6a` clears it). Leader line 122/577 ("... a very qualified instructor") says so while it is set.
- **The flaw:** Gurney walking with Paul is still "stationed" wherever Paul stands, so every training troop at that sietch is taught by him and says so.
- **Seen in play (day 42):** Paul and Gurney, his companion, at Tsympo-Clam; the seven troops training there all carry the flag.
- **Possible fix:** don't count Gurney as an instructor while he is Paul's companion, or only once Paul has left him there.

## 4. Battles go worse while Paul is somewhere else

- **Routine:** `seg000:751d` (the Harkonnens strike an attacking troop), reached from `739e` (each attacking troop's hour, job 6) and `7516` (MASSIVE ATTACK, `7317`).
- **What the original does:** the blow is the Harkonnen strength at the battle, [94], divided by the byte [60] (`7524 mov cl,[60h]`; `jcxz` skips the division when it is 0). `739e` refreshes only the strengths (`33be`: [94], [96], [9C]), not the troop counts. [60] is still the Fremen troop count from the last place summary (`331e` -> `34a5`), which is for the place last looked at ([11CE]), usually where Paul is. Our own side's blow (`73ef`) divides by the Harkonnen troops at the battle itself (`5098`), so it is not affected.
- **The flaw:** the strength of the Harkonnens' blows depends on where Paul is, not on the battle. At the battle, each blow is shared over the Fremen troops there. In the palace, or anywhere without Fremen troops, [60] is 0 and every blow lands at full strength on each attacking troop. Somewhere with many troops, the blows get weaker than they should be. This fits the players' report that skipping time or flying during a battle loses it: the hours pass while Paul is away from the fight.
- **Measured (engine, BATTLE_D18 with its fort made a close fight, 60 runs each):** with the summary on the battle, 38 won and 22 lost; with Paul at the palace, 10 won and 50 lost, and the losses came in about 6 hours instead of 12. With a stronger garrison: 19/41 against 1/59.
- **Fixed in the remaster (with the Remastered preset):** `751d` divides by the Fremen troops at the battle itself, counted as `34a5` counts [60] (core.js `fremenAt`). Checked in the engine: the same runs now give the same results wherever Paul is (38/22 and 19/41), and in Classic nothing changes.
