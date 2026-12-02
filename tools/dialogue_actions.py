#!/usr/bin/env python3
"""List the dialogue lines that trigger an action when spoken.

The low nibble of the first byte of each DIALOGUE record (`flags_a & 0x0F`) selects an action (0 = none) from the
table at cs:A107 (seg000:a055-a05a: `al = [si] & 0xF; call word ptr cs:[A107 + 2*(al-1)]`).

Usage: python3 -I tools/dialogue_actions.py <text_dir> <out.json>
"""
import json
import os
import sys

ACTIONS = {
    1: ("set_speech_flag_FF", "[47A5]=0xFF"), 2: ("clear_speech_flag", "[47A5]=0"),
    3: ("start_event_by_phase", "runs an event chosen by phase (<0x14, <0x18, <0x30, else) via seg000:1771"),
    4: ("comm_reset_0", "[476D]=0, b[0x9F]=0 and redraw"), 5: ("comm_reset_1", "[476D]=1, b[0x9F]=0 and redraw"),
    6: ("count_line", "inc [47A8]"), 7: ("set_speech_flag_80", "[47A5]=0x80"),
    8: ("special_by_character_A", "per [47C4]: 0x0C reveals the sietch at [11CE]; 0x0D jumps to chapter 15 (phase 0x3C)"),
    9: ("special_by_character_B", "per [47C4] (3 -> routine at seg000:24EE)"), 10: ("icon_table_setup", "UI table lookup at seg000:A25B"),
    11: ("phase_substep", "[2A] += 1, [FF] = 0 (unless the record has bit 0x80)"),
    12: ("phase_next_chapter", "[2A] = ([2A] & ~3) + 4, runs the chapter handler"),
    13: ("open_sietch_screen", "opens the map/sietch screen for the record at [47E6]"),
    14: ("inc_C2", "inc b[0xC2]"), 15: ("action_15", "seg000:A172 (not read)"),
}


def main(tdir, out):
    d = json.load(open(os.path.join(tdir, "dialogue.json")))
    c = {e["index"]: e["expr"] for e in json.load(open(os.path.join(tdir, "condit.json")))}
    res = []
    for sc, recs in enumerate(d):
        for i, r in enumerate(recs):
            a = r["flags_a"] & 15
            if a:
                res.append({"script": sc, "record": i, "action": a, "action_name": ACTIONS[a][0], "tag": r["tag"],
                            "condition": c.get(r["tag"]), "text": r["text"]})
    json.dump({"actions": {k: {"name": v[0], "effect": v[1]} for k, v in ACTIONS.items()}, "lines": res}, open(out, "w"), indent=1)
    print(len(res), "action lines")


if __name__ == "__main__":
    main(*sys.argv[1:3])
