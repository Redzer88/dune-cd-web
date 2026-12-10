# Story-advancing lines (dialogue action 11 = +1 sub-step, 12 = next chapter), ordered by the phase window in their condition

Generated from `source_assets/text/dialogue_actions.json`. Phase = 4 x chapter + sub-step. A line can only be said when its whole condition holds; "script" is the DIALOGUE script number (one per character conversation).

| phase window | action | script | line | other conditions |
|---|---|---|---|---|
| 0 | next chapter | 49 | Paul, let me look at you… | (b[0x25] > 0) AND (((w[0x10] OR w[0x12]) AND 16) == 0) |
| 0-3 | next chapter | 41 | I really don't understand… |  |
| 0-7 | sub-step | 57 | I don't think I need to be at… | (b[0x18] AND 16) |
| 0-19 | sub-step | 25 | This communication room will… | (b[0x08] == 255) AND b[0xf6] AND  |
| 0-19 | next chapter | 25 | We're almost ready for the… | ((b[0x18] AND 32) == 0) AND  |
| 0-35 | sub-step | 65 | Now, remember that you can… | (b[0x0b] != 11) AND (w[0x00] AND 16) |
| 3 | sub-step | 121 | Why don't you try to find a… | (w[0x4e] != 771) |
| 4 | sub-step | 92 | Chani kidnapped by… | (b[0x25] < 5) |
| 4-7 | sub-step | 1 | We've got the stillsuits… |  < 4) |
| 4-108 | sub-step | 33 | I understand the final attack… | (b[0x0a] == 0) AND  |
| 8 | next chapter | 65 | Paul, listen to me. I feel… | (b[0x0b] == 12) OR  OR (b[0x08] == 255) |
| 12-13 | sub-step | 9 | This vision stuff is beyond… |  < 2) AND (b[0x0b] == 8) |
| 12-15 | sub-step | 1 | Well, your mother Jessica has… |  < 4) |
| 13 | sub-step | 121 | Here are our current stocks… | (w[0x4e] < 771) |
| 16-19 | sub-step | 1 | This crime cannot go… |  < 4) |
| 16-19 | next chapter | 56 | Oh Paul how I miss our… |  < 4) |
| 20-31 | sub-step | 17 | Where do you want me to sit? |  < 12) |
| 20-108 | sub-step | 17 | Oh no Paul!  {06}I don't like… |  |
| 21-23 | sub-step | 9 | Now Paul! THAT'S ENOUGH! I… |  < 3) AND (b[0x23] == 5) |
| 24 | next chapter | 9 | Right Duncan!. Thanks to… | ((w[0x10] AND 2) == 0) |
| 24 | next chapter | 52 | I don't think this is the… |  |
| 24 | sub-step | 122 | You don't walk very fast. | (b[0x0b] != 7) AND (b[0x18] AND 64) |
| 24-28 | sub-step | 7 | It's useless to insist, I… |  < 5) AND (b[0x0b] == 7) |
| 24-28 | sub-step | 33 | We must wait until our troops… |  < 5) AND (b[0x0b] == 7) |
| 24-31 | sub-step | 41 | Now that the shield is down… |  < 8) |
| 28-32 | next chapter | 1 | Gurney Halleck has… |  < 5) |
| 44 | sub-step | 57 | Wait Paul, I want to stay… |  |
| 49-50 | next chapter | 1 | Go and see Thufir Hawat our… |  < 2) |
| 53-59 | next chapter | 38 | If this was a race, I won! |  < 7) |
| 56-59 | next chapter | 9 | Did you want me to get lost… |  < 4) |
| 56-59 | next chapter | 9 | This is a communication room… |  < 4) |
| 76-77 | next chapter | 57 | (no text) |  < 2) |
| ? | sub-step | 1 | So you've seen the message. | (b[0x0b] == 5) |
| ? | next chapter | 9 | Paul, I tell you these… | ((b[0xc2] - 1) < 3) |
| ? | next chapter | 17 | DON'T USE THIS DOOR! I can… | (b[0x23] == 6) AND (b[0xe9] == 11) AND ((w[0x00] AND 3) == 0 |
| ? | sub-step | 17 | PAUL! I was sure you were… | ((b[0xc2] - 1) < 2) |
| ? | sub-step | 17 | OK! | (w[0xc0] > 0) AND ((b[0xbe] - 64) < 64) AND (b[0x0b] == 8) |
| ? | next chapter | 17 | We both will try to examine… | (w[0xc0] > 0) AND (b[0xbe] > 143) AND (b[0x0b] == 8) |
| ? | sub-step | 25 | These Fremen do have… | (b[0x2b] > 0) AND (b[0x9c] < 30) |
| ? | sub-step | 41 | I've just come into contact… | (w[0xc0] > 0) AND ((b[0xbe] - 128) < 16) AND (b[0x0b] == 8) |
| ? | next chapter | 45 | (no text) | (b[0x23] == 5) AND ((w[0x10] AND 8) == 0) AND w[0xc0] |
| ? | sub-step | 62 | PAUL! I was sure you were… | (b[0x23] == 7) AND ((b[0x18] AND 66) == 66) |
| ? | next chapter | 69 | The trap was easy to locate… | (b[0xc2] == 4) |
| ? | next chapter | 70 | Anyway, you surely must be… | (w[0x12] AND 128) |
| ? | sub-step | 76 | As far as I know, the Duke… | (b[0x23] == 6) AND (b[0xe9] == 11) AND ((w[0x00] AND 3) == 0 |
| ? | next chapter | 113 | You don't walk very fast. | (b[0x23] == 103) |
| ? | sub-step | 117 | You told me you saw one… | ((b[0x25] - 2) < 8) |
