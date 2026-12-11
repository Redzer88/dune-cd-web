// Story engine: the game's own dialogue scripts, conditions and story actions (from the decoded text tables).
const get = n => fetch('assets/text/' + n + '.json').then(r => r.json());
const [condit, dialogue, text] = await Promise.all(['condit', 'dialogue', 'text_1_en'].map(get));
/** The Emperor's lines (PHRASE12) and one dialogue line picked by its condition tag. */
export const PHRASE12 = text.PHRASE12, PHRASE11 = text.PHRASE11, COMMAND1 = text.COMMAND1;
// the first phrase number of a person's scripts: voice file number = phrase - this + 1 (seg000:a6e6, table at DS:D7F4)
export const phraseBase = n => { let m = Infinity; for (let k = 8 * n; k < 8 * n + 8; k++) for (const r of dialogue[k] ?? []) if (r.text && r.phrase < m) m = r.phrase; return m; };
export const lineByTag = (script, tag) => (dialogue[script] ?? []).find(r => r.tag === tag)?.text ?? '';
/** The line record of `script` with condition tag `tag` (its text, phrase and voice), or null. */
export const lineRec = (script, tag) => (dialogue[script] ?? []).find(r => r.tag === tag) ?? null;
export const lineStarting = (script, start) => (dialogue[script] ?? []).find(r => (r.text ?? '').startsWith(start))?.text ?? '';

/** Turn the game's text control codes into plain text (docs/FORMATS.md): {06}..{08} an aside (the codes go, the words stay),
 *  {FE} a page break, {91}{xx}/{92}{xx} a byte/word variable, {80}{00}{nn} a name part (1-12 first names, 13+ last names),
 *  {81}-{82} the place being talked about, {8B} what the Fremen call Paul (the word [1201]: 'Paul Atreides', later 'Muad'Dib'); {83}-{8A} and {8C} the COMMAND1 words at [11F1]..[11FF] and [1203] (with ctx.fields; otherwise {83} is ctx.item). */
const FIRSTN = ['', 'Arrakeen', 'Carthag', 'Tuono', 'Habbanya', 'Oxtyn', 'Tsympo', 'Bledan', 'Ergsun', 'Haga', 'Cielago', 'Sihaya', 'Celimyn'];
const LASTN = ['', 'Atreides', 'Harkonnen', 'Tabr', 'Timin', 'Tuek', 'Harg', 'Clam', 'Tsymyn', 'Siet', 'Pyons', 'Pyort'];
export function fmtText(t, st, place = ['', ''], ctx = {}) {
  const hx = x => parseInt(x, 16);
  return (t ?? '')
    .replace(/\{80\}\{([0-9A-F]{2})\}\{([0-9A-F]{2})\}/g, (_, a, b) => { const n = hx(a) || hx(b); return n <= 12 ? FIRSTN[n] : LASTN[n - 12] ?? ''; })
    .replace(/\{91\}(?:\{([0-9A-F]{2})\}|(.))/g, (_, a, c) => st ? st[a ? hx(a) : c.charCodeAt(0)] : '')   // the address byte may be a printable character ("{91}<" = [3C])
    .replace(/\{92\}(?:\{([0-9A-F]{2})\}|(.))/g, (_, a, c) => { if (!st) return ''; const k = a ? hx(a) : c.charCodeAt(0); return st[k] | st[k + 1] << 8; })
    .replace(/\{8C\}/g, () => st ? COMMAND1[(st[0x1203] | st[0x1204] << 8) - 1] ?? '' : '')   // the kind of equipment a troop looks for (seg000:7786: [1203] = 0xE8 + kind)
    .replace(/\{8([3-9A])\}/g, (m, k) => { if (!st || !ctx.fields) return m === '{83}' ? ctx.item ?? '' : ''; const id = st[0x11ed + 2 * (hx(k) - 1)] | st[0x11ee + 2 * (hx(k) - 1)] << 8; let t = COMMAND1[id - 1] ?? '';
      if (k === '5' && id === 0x73 && ctx.days != null) t = t.replace(/\d+(?!.*\d)/, String(ctx.days)); return t.trim(); })   // {83}-{8A}: the words at [11F1]..[11FF] (COMMAND1 numbers; {85} "for N days" gets N, seg000:32fe-3307)
    .replace(/\{81\}/g, place[0]).replace(/\{82\}/g, place[1])
    .replace(/\{8B\}/g, () => (st ? COMMAND1[(st[0x1201] | st[0x1202] << 8) - 1] : null) ?? 'Paul Atreides')   // what the Fremen call Paul: the word [1201] (0x108 'Paul Atreides', from chapter 0x2C 0x109 'Muad\'Dib')
    .replace(/\{FE\}/g, ' ').replace(/\{[0-9A-F]{2}\}/g, '')
    .replace(/[ \t]*\n\s*/g, '\n').replace(/ {2,}/g, ' ').trim();   // a line break (0x0D) stays one: the game starts a new line there (8e30); blank lines and the spaces after it go
}
const conds = condit.map(c => Uint8Array.from(c.raw.split(' ').map(x => parseInt(x, 16))));

export function evalCond(raw, st) {
  let p = 0;
  const operand = () => { const t = raw[p]; if (t < 0x80) { const a = raw[p + 1]; p += 2; return t === 1 ? st[a] : st[a] | st[a + 1] << 8; } if (t === 0x80) { const v = raw[p + 1]; p += 2; return v; } const v = raw[p + 1] | raw[p + 2] << 8; p += 3; return v; };
  const s16 = v => v << 16 >> 16, T = 0xffff;
  const op = (o, a, b) => { switch (o & 0x1f) {
    case 0x00: return a === b ? T : 0; case 0x02: return a < b ? T : 0; case 0x04: return a > b ? T : 0; case 0x06: return a !== b ? T : 0;
    case 0x08: return s16(a) <= s16(b) ? T : 0; case 0x0a: return s16(a) >= s16(b) ? T : 0; case 0x0c: return (a + b) & T; case 0x0e: return (a - b) & T;
    case 0x10: return a & b; case 0x12: return a | b; default: return 0; } };
  const expr = () => { let v = operand(); while (raw[p] !== 0xff && raw[p] < 0x80) { const o = raw[p]; p++; v = op(o, v, operand()); } return v; };
  let v = expr(); while (raw[p] !== 0xff) { const o = raw[p]; p++; v = op(o, v, expr()); } return v !== 0;
}

/** Topic c (0-7) of person n: the first line in script 8n+c whose condition holds, or null. */
/** seg000:9f9e: the first line of person n's list c from position `from` whose condition holds (a line already said, flag 0x80, that is said
 *  once (0x20, not 0x40) is passed over: [47C2] = 0x20); the line said gets 0x80 (a097); returns { line, next } or null at the end of the list. */
export function lineFrom(st, dlg, n, c, from = 0, mask = 0x20) {   // mask = [47C2]: 0x80 for the cutscenes' lines (9786)
  const L = dialogue[8 * n + c] ?? [];
  for (let i = from; i < L.length; i++) { const r = L[i], f = flagsOf(dlg, r) ?? 0; if ((f & 0x80) && !(f & 0x40) && (f & mask)) continue;
    if ((r.text || r.phrase > 948) && (r.tag in conds) && evalCond(conds[r.tag], st)) { if (dlg) dlg[r.off] |= 0x80; return { line: r, next: (r.flags_a & 15) === 6 ? 0 : i + 1 }; } }   // a097: a line said gets bit 0x80; a09a-a0a7: the next line, or the top again after a line with action 6 (a1e8: [47A8])
  return null;
}
export const lineFor = (st, n, c) => (dialogue[8 * n + c] ?? []).find(r => (r.text || r.phrase > 948) && (r.tag in conds) && evalCond(conds[r.tag], st)) ?? null;

/** set_game_phase (seg000:121f): the chapter handlers are ported in core.js (Game.setPhase, emulator-checked); the page hands them in here
 *  with setPhaseHook, so the line actions below reach them. Without a hook only [2A] moves. */
let phaseHook = null, eventHook = null;
export const setPhaseHook = f => { phaseHook = f; };
/** Line action 3 (a1f7) starts an event script through the hook (core's eventScript, seg000:1771). */
export const setEventHook = f => { eventHook = f; };
/** Line action 11 (a227) calls b17a, the book's next page, through the hook (core's Game.book). */
let bookHook = null;
export const setBookHook = f => { bookHook = f; };

/** seg000:b17a -> 96b5 -> 9f9e: the book's next page. With [C6] bit 7 set for the walk (b17a-b187), speaker 0x10's list ([AB84], script 135 = 8 x 16 + 7)
 *  is walked with [47C2] = 0x80 (96bd-96c3; 94f3 sets nothing for a speaker of 0x10 or more): pages already said are passed over (9fb2-9fbe), and the
 *  first whose condition holds is said: its action (a049-a05a), the book's log of noted lines (a05e-a08d, onNote(off, 0x10) when it has a topic and was
 *  not said before), [19] = 0xFF and the said mark (a092-a097). One page per call; null when none holds. */
export function bookPage(st, dlg, onNote, news = () => {}) {
  const c6 = st[0xc6]; st[0xc6] = c6 | 0x80;
  let hit = null;
  for (const r of dialogue[135] ?? []) { const f = flagsOf(dlg, r) ?? 0; if ((f & 0x80) && !(f & 0x40)) continue; if (r.cond in conds && evalCond(conds[r.cond], st)) { hit = r; break; } }
  if (hit) { const f = flagsOf(dlg, hit) ?? 0; say(st, { ...hit, flags_a: f }, news); if (hit.note && !(f & 0x80)) onNote?.(hit.off, 0x10); if (dlg) dlg[hit.off] |= 0x80; st[0x19] = 0xff; }
  st[0xc6] = c6; return hit;
}
/** The speaker whose script holds dialogue record `off` (for the book's log, a073-a07d: [47C4]). */
const WHO = new Map(); dialogue.forEach((recs, sc) => recs.forEach(r => { if (!WHO.has(r.off)) WHO.set(r.off, sc >> 3); }));
export const whoSays = off => WHO.get(off) ?? 0;
export function setPhase(st, ph, news) {
  if (phaseHook) return phaseHook(ph, news);
  if (ph > st[0x2a]) { st[0x2a] = ph; st[0xff] = 0; }
}

// ---- the game's conversation walk (seg000:93aa-94d8 and 9f9e-a0a7) ----
// dlg = the dialogue table as saved (b0 bit 0x80 = the line has been said). A record is skipped when it has been said, is not
// marked repeatable (0x40) and its b0 shares a bit with the walk's mask: 0x80 for "Talk to me", 0x20 for "Come with me"/"Stay here".
const flagsOf = (dlg, r) => dlg ? dlg[r.off] : r.flags_a;
// The game sets these before every line selection (seg000:94f3 and 9417/a092): b[18] = the speaker's flags (record byte 15),
// w[16] = game time minus the person's time stamp (word at +8 when with Paul, else +10), b[19] = 0 until a line has been spoken in
// this conversation, 0xFF after. Conditions read all three.
export function prep(st, n) {
  const o = 0xfd8 + 16 * n, f = st[o + 15], ts = f & 0x40 ? st[o + 8] | st[o + 9] << 8 : st[o + 10] | st[o + 11] << 8, t = st[2] | st[3] << 8, dt = (t - ts) & 0xffff;
  st[0x18] = f; st[0x16] = dt & 255; st[0x17] = dt >> 8;
}
function pick(st, dlg, script, from, mask) {
  const recs = dialogue[script] ?? [];
  for (let k = from; k < recs.length; k++) {
    const r = recs[k], f = flagsOf(dlg, r);
    if (f & 0x80 && !(f & 0x40) && f & mask) continue;
    if (r.cond in conds && evalCond(conds[r.cond], st)) return k;
  }
  return -1;
}
/** Clicking person n starts a conversation at script 8n; each "Talk to me" goes on from the record after the last one spoken,
 *  then on through scripts 8n+1..8n+3; when those run out the conversation is over. */
export const newTalk = n => ({ n, script: 8 * n, ptr: 0, done: false, last: null });
export function talkOn(st, dlg, c) {
  prep(st, c.n);
  if (c.ended) c.done = true;   // the last line spoken had action 6 (count_line): the run is over
  let wrapped = false;
  while (!c.done) {
    const k = pick(st, dlg, c.script, c.ptr, c.mask ?? 0x80);   // [47C2]: 0x80 from the talk's start (9412)
    if (k >= 0) { c.ptr = k + 1; return c.last = dialogue[c.script][k]; }
    c.script++; c.ptr = 0;
    if ((c.script & 3) === 0) {   // 94b9: the four lists are done: the talk ends (94c0 -> d2e2) ...
      if (c.n !== 13 || wrapped) { c.done = true; break; }
      c.script = 8 * c.n; c.mask = 0x20; wrapped = true;   // ... except the smuggler's ([47C4] = 0x0D, 94c3-94d8): back to his first list ([47BE] & 0xF8) with [47C2] = 0x20
    }
  }
  return null;
}
/** Topic t (5 = "Come with me", 6 = "Stay here") of person n: first line of script 8n+t, mask 0x20. */
export function topicLine(st, dlg, n, t) { prep(st, n); const k = pick(st, dlg, 8 * n + t, 0, 0x20); return k < 0 ? null : dialogue[8 * n + t][k]; }

/** Apply a spoken line: run its story action (not again for a line already said) and mark it said. Returns true when the
 *  line ends the conversation (action 6, seg000:a1e8 -> a09d). */
export function speak(st, dlg, r, news, hook) {
  const live = { ...r, flags_a: flagsOf(dlg, r) };
  say(st, live, news); hook?.(r.flags_a & 15); if (dlg) dlg[r.off] |= 0x80; st[0x19] = 0xff;
  return (r.flags_a & 15) === 6;
}

/** Apply a spoken line's story action. */
export function say(st, r, news) {
  const a = r.flags_a & 15, off = r.flags_a & 0x80;
  if (a === 11 && !off) { st[0x2a]++; st[0xff] = 0; bookHook?.(); if (st[0x2a] === 1) { st[0x100b] = 1; news('Duncan Idaho arrives in the palace'); } }   // a219-a231: the next chapter, the book's next page (a227 -> b17a), then 100b at chapter 1
  if (a === 12 && !off) setPhase(st, (st[0x2a] & 0xfc) + 4, news);
  if (a === 14 && !off) st[0xc2]++;
  if (a === 3) { const b = st[0x2a];   // (a1f7 has no 'said' test, unlike a219 / a235 / a1ed: the scene runs every time the line is said)
    eventHook?.(b < 0x14 ? 0x12f8 : b < 0x18 ? 0x134f : b < 0x30 ? 0x1370 : 0x12db); }   // a1f7: the script by phase
}

/** The book (seg000:a05e-a09a, b039): a spoken line whose record has a topic (b2 bits 2-3: 1 Paul, 2 Spice, 3 Fremen) is collected the first time it is said.
 *  Returns the lines said so far as {off, who, topic, text}, in the order of `order` (the offsets collected in play) and then the rest. */
export function bookLines(dlg, order = [], st = null, legacy = false) {
  const all = [];
  dialogue.forEach((recs, sc) => recs.forEach(r => {
    if (!r.note || !r.text) return;
    if (sc === 135 && dlg && dlg[r.off] & 0x80) all.push({ off: r.off, who: 16, topic: r.note, text: r.text, need: 0 });   // the book's own pages: the ones b17a has said
    else if (sc === 135 && (legacy || !dlg)) {   // KEEP: in our older games (no dialogue table, or played before b17a was ported), also a page whose chapter (byte 2A) is reached
      const raw = conds[r.cond], need = raw && raw[0] === 1 && raw[1] === 0x2a ? (raw.length === 3 ? 1 : raw[4]) : 0;
      if (st && st[0x2a] >= need) all.push({ off: r.off, who: sc >> 3, topic: r.note, text: r.text, need });
    } else if (dlg && dlg[r.off] & 0x80) all.push({ off: r.off, who: sc >> 3, topic: r.note, text: r.text });
  }));
  const rank = o => { const i = order.indexOf(o); return i < 0 ? 1e9 : i; };
  return all.sort((a, b) => (b.who === 16) - (a.who === 16) || (a.need ?? 0) - (b.need ?? 0) || rank(a.off) - rank(b.off));   // story pages first, in the order the story reaches them
}
export const noteOf = r => r?.note || 0;

/** The twelve book pages that carry a film strip (table at DS:2426: record index and speaker); strip sprite 14+i and the clip it plays (HNM names from the table at DS:33A3, entries 25-36). */
const CLIP_PAGES = [[1110, 16], [1111, 16], [1113, 16], [132, 1], [313, 3], [1116, 16], [409, 4], [570, 5], [1117, 16], [633, 7], [1121, 16], [174, 1]];
export const CLIP_NAMES = ['IRULAN', 'SEQA', 'SEQL', 'SEQM', 'SEQP', 'SEQG', 'SEQJ', 'SEQK', 'SEQI', 'SEQD', 'SEQN', 'SEQR'];
export const clipOf = l => CLIP_PAGES.findIndex(([k, w]) => k === (l.off - 2) / 4 && w === l.who);

/** The mixer's languages: [text file, PHRASE table suffix, language name]. The mixer list order is AMERICAN, ENGLISH, FRANCAIS, DEUTSCH, ITALIANO, ESPAÑOL, FREMEN (the game's seventh text set). */
export const LANGS = [['text_1_en', 1], ['text_4_en2', 4], ['text_2_fr', 2], ['text_3_de', 3], ['text_5_it', 5], ['text_6_es', 6], ['text_7_fr2', 7]];
/** Switch every text of the game in place: the phrase and command arrays keep their identity (others hold references), and each dialogue record takes its phrase from the new tables. */
export async function setLanguage(i) {
  const [file, n] = LANGS[i] ?? LANGS[0], t = await get(file), a = t['PHRASE' + n + '1'] ?? t.PHRASE11, b = t['PHRASE' + n + '2'] ?? t.PHRASE12, c = t['COMMAND' + n] ?? t.COMMAND1;
  PHRASE11.splice(0, PHRASE11.length, ...a); PHRASE12.splice(0, PHRASE12.length, ...b); COMMAND1.splice(0, COMMAND1.length, ...c);
  dialogue.forEach((recs, sc) => recs.forEach(r => { if (r.text == null || r.phrase == null) return; const tab = (sc >> 3) <= 5 ? a : b; if (tab[r.phrase] != null) r.text = tab[r.phrase]; }));
}
