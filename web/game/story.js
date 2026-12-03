// Story engine: the game's own dialogue scripts, conditions and story actions (from the decoded text tables).
const get = n => fetch('assets/text/' + n + '.json').then(r => r.json());
const [condit, dialogue, reveals, effects, text] = await Promise.all(['condit', 'dialogue', 'phase_reveals', 'phase_effects', 'text_1_en'].map(get));
/** The Emperor's lines (PHRASE12) and one dialogue line picked by its condition tag. */
export const PHRASE12 = text.PHRASE12;
export const lineByTag = (script, tag) => (dialogue[script] ?? []).find(r => r.tag === tag)?.text ?? '';

/** Turn the game's text control codes into plain text (docs/FORMATS.md): {06}..{08} an aside (the codes go, the words stay),
 *  {FE} a page break, {91}{xx}/{92}{xx} a byte/word variable, {80}{00}{nn} a name part (1-12 first names, 13+ last names),
 *  {81}-{82} the place being talked about, {8B} Usul (Paul's Fremen name); the other context fields ({83}-{8C}) are left out until decoded. */
const FIRSTN = ['', 'Arrakeen', 'Carthag', 'Tuono', 'Habbanya', 'Oxtyn', 'Tsympo', 'Bledan', 'Ergsun', 'Haga', 'Cielago', 'Sihaya', 'Celimyn'];
const LASTN = ['', 'Atreides', 'Harkonnen', 'Tabr', 'Timin', 'Tuek', 'Harg', 'Clam', 'Tsymyn', 'Siet', 'Pyons', 'Pyort'];
export function fmtText(t, st, place = ['', '']) {
  const hx = x => parseInt(x, 16);
  return (t ?? '')
    .replace(/\{80\}\{([0-9A-F]{2})\}\{([0-9A-F]{2})\}/g, (_, a, b) => { const n = hx(a) || hx(b); return n <= 12 ? FIRSTN[n] : LASTN[n - 12] ?? ''; })
    .replace(/\{91\}\{([0-9A-F]{2})\}/g, (_, a) => st ? st[hx(a)] : '')
    .replace(/\{92\}\{([0-9A-F]{2})\}/g, (_, a) => st ? (st[hx(a)] | st[hx(a) + 1] << 8) : '')
    .replace(/\{81\}/g, place[0]).replace(/\{82\}/g, place[1]).replace(/\{8B\}/g, 'Usul')
    .replace(/\{FE\}/g, ' ').replace(/\{[0-9A-F]{2}\}/g, '')
    .replace(/\s*\n\s*/g, ' ').replace(/ {2,}/g, ' ').trim();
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
export const lineFor = (st, n, c) => (dialogue[8 * n + c] ?? []).find(r => (r.text || r.phrase > 948) && (r.tag in conds) && evalCond(conds[r.tag], st)) ?? null;

export function setPhase(st, ph, news) {
  if (ph <= st[0x2a]) return;
  st[0x2a] = ph; st[0xff] = 0; news(`Story: chapter ${ph >> 2}.${ph & 3}`);
  for (const [, idx, name] of reveals[ph] ?? []) { const o = 0x100 + 28 * idx; if (st[o + 10] & 0x80) { st[o + 10] &= 0x7f; st[o + 11] = 0; if (st[o + 8] < 0x20) st[0x27]++; news('A new sietch is known: ' + name); } }
  for (const wr of (effects.find(x => x.phase === ph)?.writes) ?? []) {
    const m = wr.replace(/\s+/g, ' ').match(/(mov|or|and) (byte|word) ptr \[([0-9a-f]+)h\], ([0-9a-f]+h?)/i); if (!m) continue;
    const a = parseInt(m[3], 16); if (a < 0xfd8 || a >= 0x10d8) continue;
    const val = m[4].toLowerCase().endsWith('h') ? parseInt(m[4], 16) : parseInt(m[4], 10), n = m[2] === 'word' ? 2 : 1;
    for (let i = 0; i < n; i++) { const b = (val >> (8 * i)) & 255; st[a + i] = m[1] === 'mov' ? b : m[1] === 'or' ? st[a + i] | b : st[a + i] & b; }
  }
  for (const e of (effects.find(x => x.phase === ph)?.effects) ?? []) { const m = e.match(/charisma \+([0-9a-f]+)h/i); if (m) st[0x29] = Math.min(200, st[0x29] + parseInt(m[1], 16)); }
}

/** Apply a spoken line's story action. */
export function say(st, r, news) {
  const a = r.flags_a & 15, off = r.flags_a & 0x80;
  if (a === 11 && !off) { st[0x2a]++; st[0xff] = 0; if (st[0x2a] === 1) { st[0x100b] = 1; news('Duncan Idaho arrives in the palace'); } }
  if (a === 12 && !off) setPhase(st, (st[0x2a] & 0xfc) + 4, news);
  if (a === 14) st[0xc2]++;
}
