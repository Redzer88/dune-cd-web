// Dune remaster prototype: game state on top of the real save format (see docs/STATE.md), plus a simulation of the strategy layer.
// Everything here works on the decoded 0x1261-byte state area; nothing is invented that the saves do not already carry,
// except the few places marked "MODEL" (see docs/BASELINE_PASS4.md).

export const FIRST = ['', 'Arrakeen', 'Carthag', 'Tuono', 'Habbanya', 'Oxtyn', 'Tsympo', 'Bledan', 'Ergsun', 'Haga', 'Cielago', 'Sihaya', 'Celimyn'];
export const LAST = ['', 'Atreides', 'Harkonnen', 'Tabr', 'Timin', 'Tuek', 'Harg', 'Clam', 'Tsymyn', 'Siet', 'Pyons', 'Pyort'];
export const JOBS = { 0: 'Spice Mining', 1: 'Spice Prospecting', 2: 'Search for Equipment', 4: 'Military Training', 5: 'Espionage', 6: 'Attacks', 8: 'Irrigation & Tree Care', 9: 'Bulb growing' };
export const KIT = ['harvester', 'ornithopter', 'krys knives', 'laser guns', 'weirding module', 'atomics', 'bulbs'];   // +19 bits 0x80 .. 0x02, sietch stock +14 .. +1A
export const SKILL = ['On trial', 'Novice', 'Average', 'Efficient', 'Skilled', 'Expert'];   // names from COMMAND1[208..213]; ability >> 4, as 3310 does (0xD1 + skill / 16)
export const skillName = a => SKILL[Math.min(5, a >> 4)];
export const HOURNAME = hr => hr < 2 ? 'dawn' : hr < 11 ? 'day' : hr < 13 ? 'dusk' : 'night';

export function decodeSave(buf) {
  const d = new Uint8Array(buf), marker = d[2], end = 2 + (d[4] | d[5] << 8), out = new Uint8Array(40000);
  let i = 6, o = 0;
  while (i < end) { if (d[i] === marker) { out.fill(d[i + 2], o, o + d[i + 1]); o += d[i + 1]; i += 3; } else out[o++] = d[i++]; }
  // the dialogue table (4496 bytes, with the game's said-marks) is saved 4600 bytes before the state block
  // the image starts with the map plane: bits 4-5 of every MAP byte (who holds that piece of land), two bits per byte, 0x317F bytes (seg000:b427 / b473)
  return { time: d[0] | d[1] << 8, state: out.slice(o - 0x1261, o), dlg: out.slice(o - 0x1261 - 4600, o - 0x1261 - 4600 + 4496), plane: out.slice(0, 0x317f),
    cs: out.slice(0x317f, 0x317f + 0xa2), dsTail: out.slice(o - 0x1261 - 104, o - 0x1261) };   // cs = the 0xA2 bytes of code-segment data (CS:00AA), dsTail = the last 104 bytes of the DS:AA76 block after the dialogue table: kept as loaded
}

/** seg000:b427 create_save_in_memory + b4ea compress_sav: the game's own save file. The image is the map plane (0x317F), CS:00AA (0xA2 bytes), DS:AA76 (0x11F8 bytes: the dialogue
 *  table, 4496, and 104 more) and the state (0x1261); the stream is run-length coded with marker 0xF7 (a run of 3 or more, or any 0xF7: marker, count, value; a run of 2 is written out),
 *  runs at most 255; the header is the time, the marker, the last count, and the length from byte 2 (the header's 4 bytes included); the file is the time and that stream.
 *  The pieces the page does not model (cs, dsTail) are the ones the file was loaded with (game.extra.savCs / savTail, hex), zeros for a game that has none. */
export function encodeSave(game) {
  const hexb = (h, n) => h ? Uint8Array.from(h.match(/../g), x => parseInt(x, 16)) : new Uint8Array(n);
  const img = new Uint8Array(0x317f + 0xa2 + 0x11f8 + 0x1261); let o = 0;
  img.set(game.plane ?? new Uint8Array(0x317f), o); o += 0x317f; img.set(hexb(game.extra.savCs, 0xa2), o); o += 0xa2;
  img.set(game.dlg ?? new Uint8Array(4496), o); o += 4496; img.set(hexb(game.extra.savTail, 104), o); o += 104; img.set(game.st.subarray(0, 0x1261), o);
  const out = [0xf7, 0, 0, 0]; let i = 0, last = 0;
  while (i < img.length) {
    const v = img[i]; let n = 1; while (i + n < img.length && img[i + n] === v && n < 255) n++; last = n; i += n;
    if (v === 0xf7 || n >= 3) out.push(0xf7, n, v); else for (let k = 0; k < n; k++) out.push(v);   // b504-b52f
  }
  const len = out.length; out[1] = last; out[2] = len & 255; out[3] = len >> 8;
  const f = new Uint8Array(2 + out.length); f[0] = game.st[2]; f[1] = game.st[3]; f.set(out, 2); return f;
}

/** A new game, made as the original makes it at boot (seg000:0000-0029), which ends by saving it as DUNE37S0.SAV (create_save_cl 0xFF):
 *  ds = the program's data segment as loaded (DS:0000, 0x1261 bytes of DNCDPRG.EXE), cs = its bytes at CS:00AA (0xA2), dtab = DIALOGUE.HSQ unpacked (the
 *  table at DS:AA76), map / map2 / tablat = MAP, MAP2 and TABLAT as in the files; bookFn = story.js bookPage for b17a. In the order the program runs:
 *    00b0 -> 00d1: TABLAT at DS:4948 with its words byte-swapped (00d6-00e5); MAP at offset 0 of its segment ([DCFE] = 0x62FC, 0106-0114); DIALOGUE at
 *          DS:AA76 with its first [0] / 2 words made absolute (011a -> 0098: + AA76);
 *    00b3 -> 0169 map2_resource_func: DS:4C60 = 256 words of 7, + 1 per MAP2 byte (0xC5F9 bytes); each place (28-byte records from DS:0100 to 0xFF):
 *          b5c5 -> map_func its x snapped to its MAP column ([si+2] = col x 65536 / row length), [si+6] = the MAP offset, the MAP byte |= 0x40, [si+10] = the
 *          MAP2 byte there (its spice field), [si+11] = that field's count >> 4; then each troop in each place's list (6603, callback 01e0): +4 = the
 *          place, +6 / +8 = its x / y, +12 = (+12 & 0x70) | (the place's first name & 0x0F), bit 7 flipped for first names over 3, over 5 and over 9;
 *    00b9, 00bc: b17a twice, the book's first two pages;
 *    0013 play_intro2 -> 0292-02be: [C5] = 0, [115] + 1, then 08f0 with dx 0x200A, bx 0x180: [4] = dx, [6] = bx, [8] = dh, [114E] = 0x1C x bh + 0xE4;
 *    001e: [2] = 2 (hour 2 of day 1);
 *    [0]: the last rand() of the boot's waits (d84b, dda0; rand e3cc, seeded with the BIOS clock at 00c3): one step of the game's generator from the clock.
 *  OPEN: [11CA] is 0 or 1 in the original's new-game saves (two seen); it stays as the program has it (0). The plane's last byte reads 3 bytes past MAP
 *  (b439: 0xC5FC bytes); APPROXIMATION: those bytes as seen in the original's saves (0, 0x20, 0). The port never reads either. */
export function newGame({ ds, cs, dtab, map, map2, tablat }, bookFn = null, clock = Date.now()) {
  const st = new Uint8Array(0x1261); st.set(ds.subarray(0, 0x1261));
  const w = o => st[o] | st[o + 1] << 8, setw = (o, v) => { st[o] = v & 255; st[o + 1] = v >> 8 & 255; };
  const row = e => [tablat[8 * e] << 8 | tablat[8 * e + 1], tablat[8 * e + 2] << 8 | tablat[8 * e + 3]];   // 00e1: the words byte-swapped
  const mapb = Uint8Array.from(map), dlg = Uint8Array.from(dtab.subarray(0, 4496));
  for (let k = 0, n = (dlg[0] | dlg[1] << 8) >> 1; k < n; k++) { const v = (dlg[2 * k] | dlg[2 * k + 1] << 8) + 0xaa76 & 0xffff; dlg[2 * k] = v & 255; dlg[2 * k + 1] = v >> 8; }   // 0098
  // 0169 map2_resource_func
  const count = new Array(256).fill(7); for (let i = 0; i < 0xc5f9; i++) count[map2[i] ?? 0] = count[map2[i] ?? 0] + 1 & 0xffff;
  for (let si = 0x100; st[si] !== 0xff; si += 0x1c) {
    const dx = w(si + 2), y = w(si + 4) << 16 >> 16, [start, half] = row(Math.abs(y)), bp = 2 * half & 0xffff;
    const p = bp * dx, col = Math.floor(p / 65536) + (Math.floor(p / 32768) & 1), di = 0x62fc + (y < 0 ? -start : start) + col & 0xffff;   // b58b-b59d
    setw(si + 2, Math.floor(col * 65536 / bp) & 0xffff); setw(si + 6, di); mapb[di] |= 0x40;   // b5c8-b5cc, 019e, 01a1
    st[si + 0x10] = map2[di]; st[si + 0x11] = count[map2[di]] >> 4 & 255;   // 01a5-01bd
  }
  for (let di = 0x100; st[di] !== 0xff; di += 0x1c) {
    const dx = w(di + 2), bx = w(di + 4);
    for (let t = st[di + 9], guard = 0; t && guard < 68; guard++) { const s = 0x8aa + 27 * (t - 1);   // 6603 / 6906
      setw(s + 4, di); setw(s + 6, dx); setw(s + 8, bx);   // 01e0-01e6
      const al = st[di] & 0x0f; let ah = st[s + 0x12] & 0x70; for (const lim of [3, 5, 9]) { if (al <= lim) break; ah ^= 0x80; } st[s + 0x12] = al | ah;   // 01e9-0208
      t = st[s + 1]; }
  }
  // the save's map plane: bits 4-5 of each MAP byte, four to a byte (b42d-b450)
  const m = new Uint8Array(0xc5fc); m.set(mapb.subarray(0, 0xc5f9)); m[0xc5fa] = 0x20;   // APPROXIMATION: past MAP's end, as in the original's saves
  const plane = new Uint8Array(0x317f); for (let k = 0; k < 0x317f; k++) plane[k] = (m[4 * k] >> 4 & 3) << 6 | (m[4 * k + 1] >> 4 & 3) << 4 | (m[4 * k + 2] >> 4 & 3) << 2 | (m[4 * k + 3] >> 4 & 3);
  const g = new Game(st, dlg, plane); g.st = st; g.dlg = dlg; g.extra.savCs = Array.from(cs.subarray(0, 0xa2), x => x.toString(16).padStart(2, '0')).join(''); g.bookFn = bookFn;
  g.book(); g.book();   // 00b9, 00bc
  st[0xc5] = 0; st[0x115] = st[0x115] + 1 & 255;   // 02a2, 02b4
  setw(4, 0x200a); setw(6, 0x180); st[8] = 0x20; setw(0x114e, 0x1c * 1 + 0xe4);   // 02b8-02be -> 08f0-090b
  setw(2, 2);   // 001e
  const seed = Math.floor(clock / 54.925) & 0xffff, x = seed * 0xcbd1; setw(0, ((x & 0xffff) + 1 >> 8 & 255) | (Math.floor(x / 65536) & 255) << 8);   // e3cd-e3db
  return g;
}

// seg000:00e7: how far a troop steps across per step at each row |y|: 65536 / (2 * the row's width in TABLAT), rounded (set from TABLAT by the page; 165 = the equator's until then)
let XSTEP = new Array(99).fill(165);
// DS:1141: the worm risk for harvesters, by the place's first name (index = sietch byte 0: 1 Arrakeen, 2 Carthag, 3 Tuono ... 12 Celimyn); compared with a random byte
const ROOMS = [2, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 5, 2, 2, 2, 2, 2, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 12, 1, 1, 1, 1, 1, 1, 1, 3, 3, 3, 3, 3, 3, 3, 3, 2];   // seg000:1d35: the rooms in each kind of place (+8)
const WORM = [0x03, 0x0d, 0x0f, 0x32, 0x64, 0x80, 0x28, 0x14, 0x28, 0x23, 0x32, 0x46, 0x80];
export function setRowWidths(widths, offsets = null) { XSTEP = widths.map(w => Math.floor(65536 / (2 * w)) + (w < 65536 % (2 * w) ? 1 : 0)); ROWW = widths; if (offsets) ROWOFF = offsets; }
// TABLAT (DS:4948): each row's start in MAP (word 0) and half its length (word 1); MAP.HSQ: the planet's bytes (low nibble the height), with row 0 at byte 25340 (DS:DCFE = start + 0x62FC)
let ROWW = null, ROWOFF = null, MAPH = null;
export function setMapBytes(m) { MAPH = m; }
let FIELDS = null;
export function setFieldBytes(m) { FIELDS = m; }   // MAP2: the spice field id of each land cell, at the same indexes as MAP
/** seg000:b58b map_func: the MAP byte at map x (a word: the fraction of the way round) on row y; also the row's length. Sietch +6 holds this for its own place. */
export function mapIndex(x, y) { const a = Math.min(98, Math.abs(y)), bp = 2 * ROWW[a], p = bp * x, col = Math.floor(p / 65536) + (p >> 15 & 1); return [25340 + (y < 0 ? -ROWOFF[a] : ROWOFF[a]) + col, bp]; }

export class Game {
  constructor(state, dlg = null, plane = null) { this.st = Uint8Array.from(state); this.dlg = dlg ? Uint8Array.from(dlg) : null; this.plane = plane ? Uint8Array.from(plane) : null; this.log = []; this.contact = 0; this.extra = { news: [], mv2: true, lists: true }; }   // contact: [1954], the troop in contact on the Dune Map (runtime only, not saved)
  // ---- raw accessors ----
  w(o) { return this.st[o] | this.st[o + 1] << 8; }
  setw(o, v) { this.st[o] = v & 255; this.st[o + 1] = v >> 8 & 255; }
  get time() { return this.w(2); }
  get day() { return (this.time >> 4) + 1; }
  get hour() { return this.time & 15; }
  get phase() { return this.st[0x2a]; }
  get charisma() { return this.st[0x29]; }
  get spice() { return this.w(0xa0) * 10; }
  set spice(kg) { this.setw(0xa0, Math.max(0, Math.round(kg / 10))); }
  get harkSpice() { return this.w(0xa8) * 10; }
  /** The land flags (0, 0x10, 0x20, 0x30) of MAP byte i from the saved map plane, or null when the game has none. */
  mapFlag(i) { return this.plane ? ((this.plane[i >> 2] >> (6 - 2 * (i & 3))) & 3) << 4 : null; }
  say(m) { this.log.push(`day ${this.day} h${this.hour}: ${m}`); if (this.log.length > 200) this.log.shift(); }

  // ---- sietches (70 records of 28 bytes at DS:0100) ----
  sietch(k) {
    const o = 0x100 + 28 * k, r = this.st.subarray(o, o + 28);
    return { k, o, area: r[8], name: `${FIRST[r[0]] ?? r[0]}-${LAST[r[1]] ?? r[1]}`, x: r[3], y: r[4] > 127 ? r[4] - 256 : r[4], status: r[10],
      discovered: !(r[10] & 0x80), visited: !!(r[10] & 0x10), prospected: !!(r[10] & 0x40), windtrap: !!(r[10] & 0x20), density: r[18],
      inv: { harvesters: r[20], ornithopters: r[21], knives: r[22], guns: r[23], weirding: r[24], atomics: r[25], bulbs: r[26] }, water: r[27] };
  }
  /** True when map position (x, y) lies in an area where plants grow (a place with vegetation: the area round it, radius in map cells at +0B). */
  vegetated(x, y) { return this.sietches.some(p => (p.status & 1) && Math.abs(x - this.st[p.o + 3]) <= this.st[p.o + 11] && Math.abs(y - p.y) <= this.st[p.o + 11]); }
  get sietches() { return Array.from({ length: 70 }, (_, k) => this.sietch(k)); }
  sietchByPtr(p) { const k = (p - 0x100) / 28; return Number.isInteger(k) && k >= 0 && k < 70 ? this.sietch(k) : null; }

  // ---- troops (68 records of 27 bytes at DS:08AA) ----
  // (a Fremen troop is one without +10 bit 0x80 (seg000:33be, 8357...), not one of the first 26 records: a Harkonnen troop that joined the Fremen when its fort fell (75ea) is a Fremen troop of any record)
  troop(i) {            // i = 0-based index (id = i+1)
    const o = 0x8aa + 27 * i, r = this.st.subarray(o, o + 27), w = a => r[a] | r[a + 1] << 8;
    return { i, o, id: r[0], job: r[3], nib: r[3] & 15, atreides: i < 67 && r[0] !== 0 && !(r[0x10] & 0x80), rallied: !(r[3] & 0x80), moving: !!(r[3] & 0x40), harkonnen: (r[3] & 0xfc) === 0x8c,
      // +4 is the troop's sietch; while it walks (+3 bit 0x40) it is the sietch it is going to, and +6/+8 its own map position (x word, signed row), moved by seg000:8604
      at: this.sietchByPtr(w(4)), dest: r[3] & 0x40 ? this.sietchByPtr(w(4)) : null, pos: { x: w(6), y: (w(8) << 16) >> 16 }, startDay: r[0x14], motivation: r[0x15], abil: [r[0x16], r[0x17], r[0x18]], flags: r[0x19], men: r[0x1a] * 10, output: w(0xe) };
  }
  get troops() { return Array.from({ length: 68 }, (_, i) => this.troop(i)); }
  setTroop(i, patch) {
    const o = 0x8aa + 27 * i, st = this.st;
    if ('job' in patch) st[o + 3] = patch.job;
    if ('at' in patch) { const s = patch.at, p = 0x100 + 28 * s.k; st[o + 4] = p & 255; st[o + 5] = p >> 8; st.copyWithin(o + 6, s.o + 2, s.o + 6); }
    if ('startDay' in patch) st[o + 0x14] = patch.startDay & 255;
    if ('motivation' in patch) st[o + 0x15] = Math.max(0, Math.min(100, patch.motivation));
    if ('abil' in patch) patch.abil.forEach((v, n) => { if (v != null) st[o + 0x16 + n] = Math.max(0, Math.min(255, v)); });
    if ('men' in patch) st[o + 0x1a] = Math.max(0, Math.min(255, Math.round(patch.men / 10)));
    if ('output' in patch) { st[o + 0xe] = patch.output & 255; st[o + 0xf] = patch.output >> 8 & 255; }
  }

  // ---- distances and travel ----
  dist(a, b) { return Math.hypot(a.x - b.x, (a.y - b.y) * 1.25); }   // map units; y is drawn 1.25x stretched like the game's map
  travelHours(a, b) { return Math.max(1, Math.round(this.dist(a, b) / 6)); }  // MODEL: ornithopter ~6 units/hour; troops on foot slower (x3)
  palace() { return this.sietch(0); }

  // ---- derived statistics (the globe screen) ----
  yieldOf(t) {   // spice troop output per day, from the game's loc_0348a: ((2*motivation-factor + ability) * men/10 / 16) / 256
    const al = Math.min(255, 2 * t.motivation + t.abil[0]);
    return Math.floor(al * (t.men / 10) / 4096);   // = (al*men10 >> 4) >> 8, as the game does (33 for the day-29 save vs the globe's 30)
  }
  miners() { return this.troops.filter(t => t.atreides && t.rallied && !t.moving && t.nib === 0 && t.at?.prospected && t.at.density > 0); }
  production() { return this.miners().reduce((s, t) => s + this.yieldOf(t), 0); }
  menTotals() {
    const T = this.troops; return { atreides: T.filter(t => t.atreides && t.rallied).reduce((s, t) => s + t.men, 0), harkonnen: T.filter(t => t.harkonnen).reduce((s, t) => s + t.men, 0) + 0 };
  }
  controlled() { return { atreides: this.sietches.filter(s => s.discovered).length }; }

  // ---- player orders ----
  setJob(i, nib, { harvester = false } = {}) {
    const t = this.troop(i); if (!t.rallied) return false;
    this.setJobCode(t.o, nib);                            // the order goes through 6acb (the start day is left alone: only rallying and talking set it)
    this.say(`troop ${t.id} at ${t.at?.name} now: ${JOBS[nib] ?? nib}`); return true;
  }
  /** seg000:66ce: an unrallied Fremen troop joins Paul: [28] + 1, charisma + 1, job 2 (+3 keeps 0x20), the job clock and the start day (+14) restart; a place with no land yet gets a ring of radius 2 (644e).
   * When [28] reaches [1178] the story moves to phase 0x4C. */
  rally(i) {
    const st = this.st, o = 0x8aa + 27 * i; if (!(st[o + 3] & 0x80) || (st[o + 0x10] & 0x80)) return false;
    st[0x28] = st[0x28] + 1 & 255; if (st[0x28] >= st[0x1178]) this.setPhase(0x4c); this.charismaUp(1); st[o + 3] = st[o + 3] & 0x20 | 2; this.jobStart(o); st[o + 0x14] = (this.time >> 4) & 255;
    const d = this.w(o + 4); if (d >= 0x100 && d < 0x100 + 28 * 70 && !st[d + 0xb]) { st[d + 0xb] = 2; this.holdRing(d, 0x20); }
    this.say(`troop ${st[o]} at ${this.sietchByPtr(d)?.name} rallied`); return true;
  }
  /** seg000:7b6a: Paul stops talking to a troop's leader: 1ebe (in phases 0x60-0x63 a troop Chani released, +12 0x800, moves the story to phase 0x64),
   * +10 keeps only bits 0x3F0, +12 loses 0x1A00, the start day (+14) is today. */
  /** seg000:1ebe: a troop Chani's release freed (+12 bit 0x800) moves the story to phase 0x64 while it is 0x60-0x63; run when a talk with its leader starts (93a2) or a contact ends (7b79). */
  chiefCheck(o) { if ((this.w(o + 0x12) & 0x800) && (this.st[0x2a] - 0x60 & 255) < 4) this.setPhase(0x64); }
  endTalk(i) { const o = 0x8aa + 27 * i; this.chiefCheck(o); this.setw(o + 0x10, this.w(o + 0x10) & 0x3f0); this.setw(o + 0x12, this.w(o + 0x12) & 0xe5ff); this.st[o + 0x14] = (this.time >> 4) & 255; }
  /** seg000:9584 (the state part of OVERPOWER THE PRISONER): once per person ([EE], bit by picture pic) the captive troop o's motivation and the
   *  captain's resistance [ED] drop by 41; below zero (signed byte) he is held: o+3 and the captain's record +0F (10A7) get bit 0x10. */
  overpowerTry(pic, o) {
    const st = this.st, bit = (1 << pic) & 0xffff; if (this.w(0xee) & bit) return;
    this.setw(0xee, this.w(0xee) | bit); st[o + 0x15] = st[o + 0x15] - 0x29 & 255; st[0xed] = st[0xed] - 0x29 & 255;
    if (st[0xed] & 0x80) { st[o + 3] |= 0x10; st[0x10a7] |= 0x10; }
  }
  /** An order to go: one place; troop 3 (record 08E0) takes up to three, kept as the game keeps them at [11D3] (seg000:8217-822d). */
  moveTroop(i, dests) {
    const t = this.troop(i); const list = (Array.isArray(dests) ? dests : [dests]).filter(Boolean); if (!list.length || !t.rallied) return false;
    if (t.o === 0x8e0) for (let k = 0; k < 3; k++) this.setw(0x11d3 + 2 * k, list[k] ? list[k].o : 0);
    this.say(`troop ${t.id} leaves ${t.at?.name} for ${list[0].name}`); this.depart(i, list[0]); return true;
  }
  /** seg000:8347: troop 3's list loses its first place. */
  routeShift() { this.st.copyWithin(0x11d3, 0x11d5, 0x11db); }
  /** seg000:84a6 / 84ca: a troop sets off for sietch d. One already walking just turns to the new place; one that sets off takes its first 7 steps at once. */
  depart(i, d) {
    const st = this.st, o = 0x8aa + 27 * i;
    if (o === 0x8e0) {                                    // 848f: troop 3 goes to the first place on its list that is not where it stands; none: it stays
      let di = this.w(0x11d3); while (di && this.w(o + 4) === di && !(st[o + 3] & 0x40)) { this.routeShift(); di = this.w(0x11d3); }
      if (!di) return; d = { k: (di - 0x100) / 28, o: di };
    }
    const p = 0x100 + 28 * d.k;
    if (st[o + 3] & 0x40) { st[o + 4] = p & 255; st[o + 5] = p >> 8; if ((st[o + 3] & 3) === 3) st[o + 3] &= 0xfc; return; }
    // 84ca -> 6ebf -> 6ecb: a troop that sets off (not one already walking) gives the troops at the place it leaves with +12 bit 0x10 (stopped for low spirits, 6ea8) a new start: their job starts again (6ad4). NOT PORTED: 8461 (redraw)
    for (const q of this.listed(this.w(o + 4))) if (this.w(q + 0x12) & 0x10) this.setJobCode(q, st[q + 3] & 15, true);
    this.listRemove(o); const from = this.w(o + 4);
    if (st[o + 3] === 6) {
      if (st[from + 10] & 2) { const [h, f] = this.fighters(from); if (h && f - 1 <= 0) this.attackLost(from); }   // 84dc: the last attacker leaving a battle loses it
      if (st[d.o + 8] < 0x28 && !(st[d.o + 10] & 2)) this.lowerMotivation(i, 3);   // attackers sent to a place that is not a fort and not under attack lose heart
    }
    st[o + 4] = p & 255; st[o + 5] = p >> 8; st[o + 3] |= 0x40; st[o + 2] = 0;
    this.equipment(o, from, -1);                          // 7f75
    if (!(st[o + 0x10] & 0x10)) this.walk(i, 7);
  }
  /** seg000:407e get_map_position: at a place ([6] low byte 0x80) the place's x and y ([114E] +2, +4), else Paul's own x [4] and y [6] (low byte, signed). */
  mapPos() { const st = this.st; if (st[6] === 0x80) { const d = this.w(0x114e); return [this.w(d + 2), (this.w(d + 4) << 16) >> 16]; } return [this.w(4), st[6] << 24 >> 24]; }   // seg000:4082 get_map_position (407e)
  /** seg000:7c63: the distance from Paul's map position to troop o's own position (+6, +8): x apart / XSTEP of Paul's row (the table at DS:4880), y apart in rows, the larger;
   * 780a compares it with the reach [1176] (1 at the start: only a troop where Paul stands; Jessica's advice widens it, reachUp). */
  reachDist(o) {
    const [px, py] = this.mapPos(), bp = XSTEP[Math.min(98, Math.abs(py))] || 1, sg = v => { v = (v << 16) >> 16; return v < 0 ? -v : v; };
    const ax = Math.floor(sg(this.w(o + 6) - px) / bp), bx = sg(py - ((this.w(o + 8) << 16) >> 16));
    return Math.max(ax, bx);
  }
  /** seg000:6f93 decrease_troop_motivation: below 5 it is held at 4, the troop stops (7085: idle) and +12 gets 0x20. */
  lowerMotivation(i, n) { const o = 0x8aa + 27 * i; this.st[o + 0x15] = Math.max(0, this.st[o + 0x15] - n); if (this.st[o + 0x15] < 5) { this.st[o + 0x15] = 4; this.st[o + 3] |= 0x10; this.st[o + 0x12] |= 0x20; } }
  /** seg000:0000: the word the game rotates left for its coin flips; returns the bit that falls out. */
  coin() { const v = this.w(0), c = v >> 15; this.setw(0, (v << 1 | c) & 0xffff); return c; }
  /** seg000:8604: one step of a walking troop toward its sietch. Returns [dx, dy] or null on arrival (within 7 steps both ways).
   * x moves by XSTEP[|row|] (half a map pixel at that row), y by one row; the longer way always steps, the other on a coin flip. */
  stepOf(o) {
    const st = this.st, w = a => st[a] | st[a + 1] << 8, d = w(o + 4), y = (w(o + 8) << 16) >> 16;
    const bp = XSTEP[Math.min(98, Math.abs(y))];
    let dy = ((w(d + 4) << 16) >> 16) - y; const sy = dy < 0 ? -1 : 1; dy = Math.abs(dy);
    const dx = ((w(d + 2) - w(o + 6)) << 16) >> 16, ax = Math.floor(Math.abs(dx) / bp), sbp = dx < 0 ? -bp : bp;
    if (ax < dy) { if (dy < 7) return null; if (!ax) return [dx, sy]; return this.coin() ? [sbp, sy] : [0, sy]; }
    if (ax < 7) return null;
    const ry = dy ? sy : 0; return this.coin() ? [sbp, ry] : [sbp, 0];
  }
  /** seg000:8308: n steps (4 an hour, 8 with ornithopters: +19 bit 0x40); arriving ends the walk. */
  walk(i, n) {
    const st = this.st, o = 0x8aa + 27 * i;
    for (let k = 0; k < n; k++) {
      const s = this.stepOf(o); if (!s) return this.arrive(i);
      this.setw(o + 6, this.w(o + 6) + s[0] & 0xffff); this.setw(o + 8, this.w(o + 8) + s[1] & 0xffff);
    }
  }
  /** seg000:6b25: a job starts now (+0A the hour, +0C / +0E cleared: a prospector works out its hours again). Also used on arrival and on a new job (6ad4 / 6b25). */
  jobStart(o) { this.setw(o + 0xa, this.time); this.setw(o + 0xc, 0); this.setw(o + 0xe, 0); }
  /** seg000:8357: the troop stands on its sietch. At a Harkonnen-held fort or a place under attack (8387) it joins the troops there:
   * spies uncover a hidden place (at a known one they attack too); alone there it has won (7429); otherwise every free troop there turns to attacking (8403).
   * Elsewhere attackers and spies become trainers (6ac5). Troop 3 arriving at the first place on its list drops it (8347). An equipment trip goes on in kitTrip (841f). NOT PORTED: 5d44 (map refresh). */
  arrive(i) {
    const st = this.st, o = 0x8aa + 27 * i, d = this.w(o + 4), nib = st[o + 3] & 15;
    if (o === 0x8e0 && this.w(0x11d3) === d) this.routeShift();
    st.copyWithin(o + 6, d + 2, d + 6);
    this.say(`troop ${st[o]} arrives at ${this.sietchByPtr(d)?.name}`);
    if ((st[d + 10] & 2) || (st[d + 8] >= 0x28 && !(st[d + 10] & 8))) {
      this.settle(o);
      if (nib === 5) { if (st[d + 10] & 0x80) { st[d + 10] &= 0x7f; return; } }   // 839a: spies uncover a hidden place; at a known one they join the attack
      else if (st[d + 9] === st[o]) return this.attackWon(d);
      this.allAttack(d); return;
    }
    if (nib === 5 || nib === 6) this.setJobCode(o, st[o + 3] & 0xfc);
    else if ((nib & 3) === 3) return this.kitTrip(o);   // 83b6-83ba -> 841f
    this.settle(o);
  }
  /** seg000:83bc: joins the sietch's troop list (851f), stops walking, its equipment is counted at the place (7f5f) and it takes up its job there (6ad4). NOT PORTED: the figure on screen. */
  settle(o) {
    const st = this.st; this.listAdd(o, this.w(o + 4)); st[o + 3] &= 0xbf; this.fullList(o, this.w(o + 4)); this.equipment(o, this.w(o + 4), 1);
    if (st[o + 3] < 0x80) this.setJobCode(o, st[o + 3] & 15, true);
  }
  /** seg000:85cc: a Fremen troop that has just been listed at d without a free Fremen slot (+2 above 8, +10 bit 0x80 clear) comes out of the list again (858c);
   *  the first troop listed there that is out of the fight (+3 bit 0x20, not a Harkonnen) is disbanded to make room (66b1; the screen's figure calls e270 / e283
   *  are not ported); then the arriving troop is listed again (851f). MODEL: the game's walk has no stop at the end of the list; here it ends there. */
  fullList(o, d) {
    const st = this.st; if ((this.w(o + 0x10) & 0x80) || st[o + 2] <= 8) return;
    this.listRemove(o);
    const q = this.listed(d).find(x => !(this.w(x + 0x10) & 0x80) && (st[x + 3] & 0x20));
    if (q != null) { this.say(`troop ${st[q]} leaves ${this.sietchByPtr(d)?.name} to make room`); this.disband(q); }
    this.listAdd(o, d);
  }
  /** seg000:6acb / 6ad4: a troop takes job cl (the whole +3 byte): flags cleared, whether it can work (6c15), the job clock restarts (6b25),
   * and +12 notes the kind of work it has done (0x2000 spice, 0x4000 army, 0x8000 ecology) for 6d7b. force: 6ad4 (no check for the same job). */
  /** seg000:6c15: an ecology troop can work with no flags 0x30 on +12, water at its place, a wind-trap there and bulbs (+19 bit 2). */
  ecologyCheck(o) { const st = this.st, d = this.w(o + 4); return this.canWork(o, !(this.w(o + 0x12) & 0x30) && st[d + 0x1b] >= 1 && !!(st[d + 10] & 0x20) && !!(st[o + 0x19] & 2)); }
  setJobCode(o, cl, force = false) {
    const st = this.st, d = this.w(o + 4);
    if (!force && (st[o + 3] & 15) === cl) return;
    if (cl === 8 && d === 0x7c8 && !st[d + 0x1a]) cl = 10;
    st[o + 3] = cl; st[o + 0x12] &= 0xcf; this.setw(o + 0x10, this.w(o + 0x10) & 0xfeff);
    const n = cl & 15, ok = n === 0 ? this.canMine(o, d) : n === 1 ? this.canWork(o, !(st[d + 10] & 0x41))
      : n === 8 ? this.ecologyCheck(o) : true;
    if (ok) this.setw(o + 0x10, this.w(o + 0x10) | 0x100);
    this.jobStart(o);
    if (st[o + 3] !== 2) this.setw(o + 0x12, this.w(o + 0x12) | (0x2000 << (n >> 2)) & 0xffff);
  }
  /** Repair for saves made by older versions of this port: a rallied troop at job 4, 5 or 6 (training, spying, attacking) always has +10 bit 0x100 ("can work"): the job's check (6c15, table
   *  6bf5) is a plain ret for them, so 6ad4 sets it (6afb) and nothing in the game clears it but the next job set (6af1). Some saves hold such troops without it (found 2026-12-09: six
   *  former spies at one place, now trainers), so their leaders said "asked to do military training but can't start it right now" (line 122/33, condition 521). Set once. */
  repairCanWork() {
    const st = this.st; if (this.extra.fix100) return 0; this.extra.fix100 = true; let n = 0;
    for (let i = 0; i < 67; i++) { const o = 0x8aa + 27 * i, nib = st[o + 3] & 15;
      if (st[o + 3] < 0x80 && !(st[o + 3] & 0x40) && (nib === 4 || nib === 5 || nib === 6) && !(this.w(o + 0x10) & 0x100)) { this.setw(o + 0x10, this.w(o + 0x10) | 0x100); n++; } }
    if (n) this.say(`${n} troops' work flag repaired (an older save)`); return n;
  }
  /** seg000:6c6f: every hour each troop, in order: held ones only walk; under 20 men it joins another troop (6d19); walking ones step; the others do their job, then 6d7b. */
  troopHour() {
    const st = this.st, g = this.w(0x101a); this.ecoWorked = false;   // [4737]
    this.gurneyAt = (g & 255) === 0x80 ? 0x100 + 28 * ((g >> 8) - 1 & 255) : 0;   // [473C] (outside the saved block): the sietch Gurney is at (person record DS:1018)
    this.gurneyTrainers();                               // 6c46
    for (let i = 0; i < 67; i++) { const o = 0x8aa + 27 * i;   // 6cc6: the 67 troop records end at 0FBB (the 68th, id 0, ends the table)
      if (this.w(o + 0x12) & 0x430) {            // 6cd3: held troops (0x400: set by the story event 1e43 until Paul visits, 1eb1) still walk; with [00FA] set 0x30 is cleared and the others work
        if (st[o + 3] & 0x40) { if (st[o] !== this.contact) this.walk(i, st[o + 0x19] & 0x40 ? 8 : 4); continue; }   // 6ced: the troop in contact on the map ([1954]) does not step
        if (!st[0xfa]) continue; st[o + 0x12] &= 0xcf; if (this.w(o + 0x12) & 0x400) continue;
      }
      if (st[o + 0x1a] < 0x14 && this.merge(o)) continue;
      if (st[o + 3] & 0xa0) continue;
      if (st[o + 3] & 0x40) { if (st[o] !== this.contact) this.walk(i, st[o + 0x19] & 0x40 ? 8 : 4); continue; }   // 6ced
      const d = this.w(o + 4), nib = st[o + 3] & 15;
      if (nib === 0) this.mineHour(i, d); else if (nib === 1) this.prospectHour(i, d);
      else if (nib === 4) this.trainHour(o, d); else if (nib === 6) this.attackHour(o, d);
      else if (nib === 8) this.ecoHour(o, d); else if (nib === 9) this.windtrapHour(o, d); else if (nib === 10) this.bulbWait(o, d);
      else if (nib === 5) this.spyHour(o, d);
      this.unlearn(o);
    }
    st[0xfa] = this.ecoWorked ? 0xff : 0;                 // 6ccc: [00FA] = [4737], set when a troop tended plants this hour (6efd: +20 motivation; 6cd3: held troops work)
  }
  /** seg000:7693: one hour of irrigation and tree care at d. It needs no flags 0x30, water (+1B), a wind-trap (+0A 0x20) and bulbs on the troop (+19 bit 2).
   * The first hour plants the place: vegetated (+0A 1), spice density 0, the centre (+0C x, +0E row) and radius 4 (+0B), and the ring of land is drawn (6515).
   * Then +0F grows by a quarter of the ecology skill (at least 1) an hour; each time it overflows: ecology +1, 12 water used (none left: the troop stops),
   * the radius +1 (at most 12), the centre 2 rows north (not past row -82), and the ring is drawn again. */
  ecoHour(o, d) {
    const st = this.st; if (st[o + 3] & 0x10) return;
    if (!this.canWork(o, !(this.w(o + 0x12) & 0x30) && st[d + 0x1b] >= 1 && !!(st[d + 10] & 0x20) && !!(st[o + 0x19] & 2))) return;
    this.ecoWorked = true; this.setw(o + 0x10, this.w(o + 0x10) | 0x100);
    if (!(st[d + 10] & 1)) { st[d + 10] |= 1; st[d + 0x12] = 0; this.setw(d + 0xc, this.w(d + 2)); this.setw(d + 0xe, st[d + 4]); st[d + 0xb] = 4;
      this.say(`plants take root at ${this.sietchByPtr(d)?.name}`); return this.plantRing(d); }
    this.newDay(o, d);                                   // 76cb: 6e20
    const t = st[d + 0xf] + ((st[o + 0x18] >> 2) || 1); st[d + 0xf] = t & 255; if (t < 256) return;
    this.addSkill(o, 2, 1);
    if (st[d + 0x1b] < 12) { st[d + 0x1b] = 0; st[o + 3] |= 0x10; this.say(`troop ${st[o]} at ${this.sietchByPtr(d)?.name} has no water left for the plants`); return; }
    st[d + 0x1b] -= 12; if (st[d + 0xb] < 12) st[d + 0xb]++;
    const y = (st[d + 0xe] << 24 >> 24) - 2; if (y >= -82) st[d + 0xe] = y & 255;
    this.say(`the plants spread round ${this.sietchByPtr(d)?.name} (radius ${st[d + 0xb]})`); this.plantRing(d);
  }
  /** seg000:72b0 (job 5): a spy at d. Hours on the job = [2] - +0A. After more than (80 - army skill) / 4 hours it counts the Harkonnen troops there still unseen (68d2: +10 bit 0x10, which it clears) into +0C
   * (none: the report is done at once); after more than (80 - army skill) / 2 hours +0E = the Harkonnen strength there (33be [94]) / +0C, and +10 bit 0x40 marks the report done.
   * Unless it is first in the place's list, once the hours pass half its army skill it is caught on any hour a random 0-63 is not below its army skill (668f: out of the fight). NOT PORTED: 846c (redraw). */
  spyHour(o, d) {
    const st = this.st, bx = this.time - this.w(o + 0xa) & 0xffff, bs = bx << 16 >> 16;
    if (!(st[o + 0x10] & 0x40)) {
      const bp = ((0x50 - st[o + 0x17]) << 24 >> 24) >> 1, ax = bp >> 1;
      if (ax < bs) {
        let done = false;
        if (!this.w(o + 0xc)) { let cx = 0; this.eachListed(d, q => { if (st[q + 0x10] & 0x10) { st[q + 0x10] &= 0xef; cx++; } }); if (cx) this.setw(o + 0xc, cx); else done = true; }
        if (!done && bp < bs) { this.forces(d); this.setw(o + 0xe, Math.floor(this.w(0x94) / this.w(o + 0xc))); done = true; }
        if (done) { st[o + 0x10] |= 0x40; this.say(`troop ${st[o]}'s spies report from ${this.sietchByPtr(d)?.name}: ${this.w(o + 0xc)} Harkonnen troops, strength ${this.w(o + 0xe)} each`); }
      }
    }
    if (st[o] === st[d + 9] || (st[o + 0x17] >> 1) >= bx) return;
    const [al] = this.rand(); if ((al & 0x3f) < st[o + 0x17]) return;
    this.outOfFight(o); this.say(`troop ${st[o]}'s spies are caught at ${this.sietchByPtr(d)?.name}`);
  }
  /** seg000:7711 (job 9): where there is no wind-trap yet the troop's work (348a: (2 x motivation + spice skill) x men/10 / 4096, at least 1; motivation +1 an hour) fills +1B;
   * when it overflows the place has a wind-trap (+0A 0x20, +8 bit 8) with 5 water. With a wind-trap the troop turns to irrigation and tree care (6ac5: job 8). */
  windtrapHour(o, d) {
    const st = this.st;
    if (!(st[d + 10] & 0x20)) {
      st[o + 0x15] = Math.min(100, st[o + 0x15] + 1);
      let v = ((Math.min(255, 2 * this.effMotivation(o) + st[o + 0x16]) * st[o + 0x1a]) >> 4) >> 8; if (!v && st[o + 0x1a]) v = 1;
      const t = st[d + 0x1b] + v; st[d + 0x1b] = t & 255; if (t < 256) return;
      st[d + 10] |= 0x20; st[d + 8] |= 8; st[d + 0x1b] = 5; this.say(`a wind-trap is ready at ${this.sietchByPtr(d)?.name}`);
    }
    this.setJobCode(o, st[o + 3] & 0xfc);
  }
  /** seg000:767d (job 10, at record 07C8 with no bulbs): once the place has bulbs (+1A) the troop turns to job 8; [00EC] counts the hours and after 256 the place gets 16 bulbs. */
  bulbWait(o, d) {
    const st = this.st;
    if (!st[d + 0x1a]) { st[0xec] = st[0xec] + 1 & 255; if (st[0xec]) return; st[d + 0x1a] = 0x10; this.say(`bulbs have come to ${this.sietchByPtr(d)?.name}`); }
    this.setJobCode(o, 8);
  }

  // ---- the land flags on the map (MAP bits 4-5, kept in the saved plane): 0x10 plants, 0x20 Atreides, 0x30 Harkonnen ----
  setFlag(i, f) { const s = 6 - 2 * (i & 3); this.plane[i >> 2] = this.plane[i >> 2] & ~(3 << s) | (f >> 4) << s; }
  /** seg000:64b2: the game's filled circle of radius r round map x (word) and row cy, row by row: fn(byte index) for each byte; rows past +-lim are left out. */
  mapDisc(x, cy, r, lim, fn) {
    if (!this.plane || !ROWOFF) return;
    const W = v => v & 0xffff, S = v => v << 16 >> 16;
    const row = (by, start, len) => { const y = S(by) + cy; if (y > lim || y < -lim) return;
      let [i, bp] = mapIndex(x & 0xffff, y), col = i - 25340 - (y < 0 ? -ROWOFF[Math.abs(y)] : ROWOFF[Math.abs(y)]);
      i += start; col += start; while (col < 0) { i += bp; col += bp; }
      for (let n = 0; n < len; n++) { fn(i); col++; i++; if (col >= bp) { col -= bp; i -= bp; } } };
    const both = (bx, si, dx, di) => { const len = W(dx - di + 1), st0 = S(di); row(bx, st0, len); row(si, st0, len); };
    let cx = r, bx = W(-cx), dx = 0, di = 0, si = W(cx - 1), ax = cx, bp = 0, k = 0;
    // a literal walk of 64c3-64ec (16-bit registers; loop = cx - 1, jump while not 0)
    let pc = 'c6';
    while (k++ < 10000) {
      if (pc === 'c3') { bp = W(bp + 1); dx = W(dx + 1); di = W(di - 1); pc = 'c6'; }
      else if (pc === 'c6') { ax = W(ax - bp); if (!(ax & 0x8000)) { pc = 'c3'; continue; }
        both(bx, si, dx, di); bx = W(bx + 1); si = W(si - 1); ax = W(ax + cx); if (ax & 0x8000) { pc = 'd5'; continue; }
        cx = W(cx - 1); pc = cx ? 'c3' : 'd5'; }
      else if (pc === 'd5') { bp = W(bp + 1); cx = W(cx - 1); pc = 'de'; }
      else if (pc === 'd9') { dx = W(dx + 1); di = W(di - 1); ax = W(ax - bp); bp = W(bp + 1); pc = 'de'; }
      else if (pc === 'de') { both(bx, si, dx, di); bx = W(bx + 1); si = W(si - 1); const c = ax + cx > 0xffff; ax = W(ax + cx); if (c) { pc = 'e9'; continue; }
        cx = W(cx - 1); pc = cx ? 'de' : 'e9'; }
      else if (pc === 'e9') { cx = W(cx - 1); if (cx & 0x8000) return; pc = 'd9'; }
    }
  }
  /** seg000:644e / 6447: the ring of land round sietch d (radius +0B, or 5) becomes f (0x20 Atreides, 0x30 Harkonnen), except where plants grow (0x10). */
  holdRing(d, f, r = this.st[d + 0xb]) { this.mapDisc(this.w(d + 2), this.w(d + 4) << 16 >> 16, r, 0x5d, i => { if (this.mapFlag(i) !== 0x10) this.setFlag(i, f); }); }   // seg000:64ef (the ring walker calling the 6515 / 6447 callback twice)
  /** seg000:6515: the planted land round d's centre (+0C, +0E, radius +0B), rows to +-86: Atreides land (0x20), and on low ground (height & 0x0E < 8) two bytes in eight
   * (the pattern 0x44 rotated) grow plants (0x10). A place inside loses its spice (+12 = 0); a Harkonnen fort inside is taken (7443). */
  plantRing(d) {   // seg000:64ef (the same ring walker)
    const st = this.st; let pat = 0x44;
    const at = {}; for (let k = 0; k < 70; k++) { const e = 0x100 + 28 * k; if (st[e] === 0xff) break; at[this.w(e + 6)] = e; }   // 01a1 marks each place's byte (+6) with 0x40; 409a finds it
    this.mapDisc(this.w(d + 0xc), st[d + 0xe] << 24 >> 24, st[d + 0xb], 0x56, i => {
      if (this.mapFlag(i) === 0x10) return;
      const e = at[i]; if (e !== undefined) { st[e + 0x12] = 0; if (st[e + 8] >= 0x28 && !(st[e + 10] & 8) && e >= 0x138) { st[e + 10] &= 0x7f; this.attackWon(e, false); } }
      let f = 0x20; if (MAPH && (MAPH[i] & 0x0e) < 8) { const c = pat >> 7; pat = (pat << 1 | c) & 255; if (c) f = 0x10; }
      this.setFlag(i, f);
    });
  }
  /** seg000:6d7b: every 64 hours a skill the troop has used before (+12 bits 0x2000-0x8000) but is not using now drops by 1. */
  unlearn(o) {
    const st = this.st; if (this.time & 0x3f) return;
    const c = (st[o + 3] & 15) >> 2; let ax = ((0xc000 << c | 0xc000 >>> (16 - c)) & 0xffff) & this.w(o + 0x12);
    for (const k of [0x18, 0x17, 0x16]) { if (ax & 0x8000 && st[o + k]) st[o + k]--; ax = ax << 1 & 0xffff; }
  }
  /** seg000:6d19: a free Fremen troop under 20 men joins the troop at its sietch with the fewest men that still fit (men + its own <= 255): men added, equipment shared, then it is disbanded (66b1). */
  merge(o) {
    const st = this.st; if ((st[o + 3] & 0xe3) || (st[o + 0x10] & 0x80) || o === 0x8e0) return false;
    let best = 0, cl = ~st[o + 0x1a] & 255;
    for (const q of this.rallied(this.w(o + 4))) { if ((st[q + 3] & 0xa0) || q === 0x8e0 || q === o) continue; if (cl >= st[q + 0x1a]) { best = q; cl = st[q + 0x1a]; } }
    if (!best) return false;
    st[best + 0x1a] = st[best + 0x1a] + st[o + 0x1a] & 255; const e = st[o + 0x19]; st[o + 0x19] &= st[best + 0x19]; st[best + 0x19] |= e;
    this.setw(best + 0x12, this.w(best + 0x12) | 0x200); this.say(`troop ${st[o]} joins troop ${st[best]}`); this.disband(o); return true;
  }
  /** seg000:7847: which lines of the troop contact menu (DS:210C-211F) are available for troop o - true = greyed. It starts with CHANGE TROOP OCCUPATION, MODIFY EQUIPMENT and MOVE TROOP greyed;
   * a held troop (+12 0x400, the story's 1e43) stays so. Any job but 1 (the prospectors) can change occupation; a new troop (job 2) is offered SELECT TROOP OCCUPATION (id 0x56) only.
   * From phase 5 it can move; below phase 4, or when it cannot work (+10 0x200), or at a fort not taken (+0A bit 8 clear, area >= 0x28), there is no equipment;
   * otherwise equipment is open when the troop carries any kit or the place has any free kit (7f27). */
  troopMenu(o) {
    const st = this.st, r = { occ: true, equip: true, move: true, occId: null };
    if (this.w(o + 0x12) & 0x400) return r;
    const job = st[o + 3] & 15; if (job !== 1) r.occ = false;
    if (job === 2) { r.occ = false; r.occId = 0x56; return r; }
    if (st[0x2a] >= 5) r.move = false;
    if (st[0x2a] < 4 || (this.w(o + 0x10) & 0x200)) return r;
    const d = this.w(o + 4); if (!(st[d + 10] & 8) && st[d + 8] >= 0x28) return r;
    if (this.freeKit(d).some(n => n) || st[o + 0x19]) r.equip = false;
    return r;
  }
  /** seg000:7f5f / 7f75: each piece of equipment the troop carries (+19 bits 0x80 harvester .. 0x02 bulbs) is counted at sietch d (+14 harvesters .. +1A bulbs): +1 arriving, -1 leaving (not below 0). */
  equipment(o, d, k) {
    if (d < 0x100 || d >= 0x100 + 28 * 70) return; const st = this.st, e = st[o + 0x19];
    for (let b = 0; b < 8; b++) if (e & (0x80 >> b)) { const a = d + 0x14 + b; if (k > 0) st[a] = st[a] + 1 & 255; else if (st[a]) st[a]--; }
  }
  /** seg000:31f6: the summary of troop o the troop's lines read: [2C] its place, [2E] its number, [30] its job byte, [2F] the job, [11F3] the job's
   *  name (COMMAND1 0x18 + job); 32c7: [42] hours on the job ([2] - +0A), [41] in days, [11F5] how long (0x74 when it cannot work, else 0x70 under
   *  3 hours, 0x71 under 16, 0x72 under 32, 0x73 "for N days" with N = hours / 16: returned as this.jobDays); 329d: [48] a miner's output this hour
   *  (708a; +10 bits 2-3 cleared for any other job) and [4A] what it has made an hour; [32]/[34] +10/+12, [31] and [11FF] +12's low nibble, [36]
   *  the motivation it works with (6efd), [38]-[3A] its skills and [11F7]-[11FB] their names (3310: 0xD1 + skill / 16), [44]/[46] +0C/+0E and
   *  [11F1] the kind it carries home (0xE8 + +0E), [37] the skill of its job's group, [3B]/[3C] equipment and men, [40] days since it started;
   *  then 331e for its place. */
  troopSummary(o) {
    const st = this.st, d = this.w(o + 4), nib = st[o + 3] & 15;
    this.setw(0x2c, d); st[0x2e] = st[o]; st[0x30] = st[o + 3]; st[0x2f] = nib; this.setw(0x11f3, nib + 0x18);
    const hrs = (this.time - this.w(o + 0xa)) & 0xffff; this.setw(0x42, hrs); st[0x41] = (hrs >> 4) & 255;
    this.setw(0x11f5, (st[o + 3] & 0x10) ? 0x74 : hrs < 3 ? 0x70 : hrs < 0x10 ? 0x71 : hrs < 0x20 ? 0x72 : 0x73); this.jobDays = hrs >> 4;
    let out = 0;
    if (st[o + 3] !== 0) this.setw(o + 0x10, this.w(o + 0x10) & 0xfff3);
    else { const cx = this.w(0x42); let q = 0; if (cx) { const n = this.w(o + 0xe); q = Math.floor(n / cx); if (cx < 2 * (n % cx)) q++; } this.setw(0x4a, q); out = this.mineOutput(o, d); }
    this.setw(0x48, out);
    this.setw(0x32, this.w(o + 0x10)); this.setw(0x34, this.w(o + 0x12)); st[0x31] = st[o + 0x12] & 15; this.setw(0x11ff, st[o + 0x12] & 15);
    st[0x36] = this.effMotivation(o);
    for (let k = 0; k < 3; k++) { st[0x38 + k] = st[o + 0x16 + k]; this.setw(0x11f7 + 2 * k, (st[o + 0x16 + k] >> 4) + 0xd1); }
    this.setw(0x44, this.w(o + 0xc)); this.setw(0x46, this.w(o + 0xe)); this.setw(0x11f1, st[o + 0xe] + 0xe8);
    st[0x37] = st[o + 0x16 + (nib >> 2)]; st[0x3b] = st[o + 0x19]; st[0x3c] = st[o + 0x1a];
    st[0x40] = ((this.time >> 4) - st[o + 0x14]) & 255;
    if (d >= 0x100 && d < 0x100 + 28 * 70) this.place(d);
  }
  /** seg000:2e98: the place a line talks about: [11ED] its first name (COMMAND1 byte), [11EF] its second (byte + 0x0C). */
  talkPlace(d) { this.setw(0x11ed, this.st[d]); this.setw(0x11ef, this.st[d + 1] + 0x0c); }
  /** seg000:7f27: the free equipment at sietch d ([46FE..4704]): its stock (+14..+1A: harvesters, ornithopters, krys knives, laser guns, weirding
   *  modules, atomics, bulbs) less one of each kind every troop housed there (its list from +9, 6906) carries (+19 bits 0x80..0x02), not below 0. */
  freeKit(d) {
    const st = this.st, f = [...st.subarray(d + 0x14, d + 0x1b)]; let id = st[d + 9], guard = 0;
    while (id && guard++ < 70) { const o = 0x8aa + 27 * (id - 1), e = st[o + 0x19]; for (let b = 0; b < 7; b++) if ((e & (0x80 >> b)) && f[b]) f[b]--; id = st[o + 1]; }
    return f;
  }
  /** GO & SEARCH FOR EQUIPMENT (seg000:776d spice, 7734 army, 775c ecology): the first kind the troop's work wants that it does not carry:
   *  spice a harvester (0) then an ornithopter (1); army krys knives (2), laser guns (3), weirding modules (4), atomics (5); ecology bulbs (6). null: it has all. */
  kitWanted(o) {
    const e = this.st[o + 0x19], g = (this.st[o + 3] & 15) >> 2, want = g === 0 ? [0, 1] : g === 1 ? [2, 3, 4, 5] : [6];
    for (const b of want) if (!(e & (0x80 >> b))) return b; return null;
  }
  /** seg000:7f90 + 8018: the place to fetch kind b from: the nearest (the larger of |dx| / 256 and |dy|, under 50; villages (+8 >= 0x21) count
   *  a quarter as far) known place (+0A bit 0x80 clear), not a fort (+8 < 0x28), not the troop's own, with b free once the troops already walking
   *  there for b (+3 bits 0x40 and 3, +0E low byte b) are counted out; at Paul's place ([1150]) before phase 0x50 one ornithopter stays. Starts at record 0x138. */
  kitSource(o, b) {   // seg000:7fd5 (the nearest place with free kit, a quarter of the distance from 0x21 up) and 8004 (the kit trips already under way)
    const st = this.st, home = this.w(o + 4), hx = this.w(home + 2), hy = this.w(home + 4); let best = 0xffff, at = null;
    for (let d = 0x138; this.w(d) !== 0xffff; d += 28) {   // 7fa5: the place table ends with 0xFFFF (cmp word ptr [di], 0ffh: the byte is sign-extended)
      if ((st[d + 10] & 0x80) || st[d + 8] >= 0x28 || d === home) continue;
      const dx = Math.abs(((this.w(d + 2) - hx) << 16) >> 16) >> 8, dy = Math.abs(((this.w(d + 4) - hy) << 16) >> 16) & 255; let dist = Math.max(dx, dy);
      if (dist >= 0x32) continue; if (st[d + 8] >= 0x21) dist >>= 2; if (dist >= best) continue;
      const f = this.freeKit(d); if (!f[b]) continue;
      for (let q = 0x8aa; q < 0xfbb; q += 27) if ((st[q + 3] & 0x40) && (st[q + 3] & 3) === 3 && this.w(q + 4) === d && this.w(q + 0xc) !== d && st[q + 0xe] === b && f[b]) f[b]--;
      if (d === this.w(0x1150) && st[0x2a] < 0x50 && f[1]) f[1]--;
      if (!f[b]) continue; best = dist; at = d;
    }
    return at;
  }
  /** GO & SEARCH FOR EQUIPMENT (77d7, 7792-77c8): what the troop's work wants is taken at its own place when free there (an ornithopter at
   *  Paul's place [1150] only when two are free), else the troop walks to the nearest place that has it (job low bits 3: 6a33; +0C its home,
   *  +0E the kind | its bit << 8) and back (841f). Returns 'all' (it has everything: message 0x0F), 'took', 'none' (message 0x0E) or 'trip'. */
  searchKit(i, ask = null) {
    const st = this.st, o = 0x8aa + 27 * i, b = this.kitWanted(o); if (b == null) return 'all';
    const home = this.w(o + 4), f = this.freeKit(home);
    if (f[b] >= (b === 1 && home === this.w(0x1150) ? 2 : 1)) { st[o + 0x19] |= 0x80 >> b; this.say(`troop ${st[o]} takes ${KIT[b]} at ${this.sietchByPtr(home)?.name}`); return 'took'; }
    const d = this.kitSource(o, b); if (d == null) return 'none';
    const old3 = st[o + 3], old12 = this.w(o + 0x12);
    this.setJobCode(o, (st[o + 3] & 0x0c) | 3);
    if (ask && !ask()) { this.setw(o + 0x12, old12); this.setJobCode(o, old3, true); return 'refused'; }   // 6a89: the job change is said (code 0x0A, 'Okay'); a refusal (a1e2) puts the old job back
    this.setw(o + 0xe, b | (0x80 >> b) << 8); this.setw(o + 0xc, home);   // 6a33: +0E the kind and its bit, +0C home - where the trip comes back to (841f)
    this.say(`troop ${st[o]} goes to ${this.sietchByPtr(d)?.name} for ${KIT[b]}`); this.depart(i, { k: (d - 0x100) / 28, o: d }); return 'trip';
  }
  /** seg000:841f: a troop on an equipment trip reaches a place. Away from home: it takes the kind it came for if free there (that place's stock
   *  -1, its bit set) and heads home (+4 = +0C), still walking; at home: its job loses the trip bits and it settles (83bc). */
  kitTrip(o) {
    const st = this.st, d = this.w(o + 4);
    if (d !== this.w(o + 0xc)) {
      const b = st[o + 0xe]; let ch = st[o + 0xf];
      if (this.freeKit(d)[b]) { st[d + 0x14 + b] = st[d + 0x14 + b] - 1 & 255; st[o + 0x19] |= ch; ch = 0; this.say(`troop ${st[o]} takes ${KIT[b]} at ${this.sietchByPtr(d)?.name}`); }
      st[o + 0xf] = ch; st.copyWithin(o + 4, o + 0xc, o + 0xe); return;
    }
    st[o + 3] &= 0xfc; this.settle(o);
  }
  /** seg000:6e20: the checks on the first hour of a new day ([46DE]) for a troop mining, training or tending plants at d:
   * a taken fort turns back into a sietch 2 days on ([27] + 1, the people there, 6dbb; meanwhile nothing else is checked); the place's land grows by one ring a day up to 12 (6cfc: not forts or villages, not planted);
   * after 8 days on the job (since +14) motivation - 1; and the first troop in the list checks whether the low-spirited miners there (motivation < 40) are of both kinds (+12 0x80 set and not):
   * then the troops there with motivation < 40 mining or training stop (+12 0x10, idle), and message 0x302. */
  newDay(o, d) {
    const st = this.st; if (this.time & 15) return; const day = (this.time >> 4) & 255;
    if (st[d + 10] & 8) {
      if ((day - st[d + 11] & 255) >= 0xfe) return;
      st[d + 10] &= 0xf7; st[d + 8] &= 7; st[0x27] = st[0x27] + 1 & 255; this.people(d, 1); st[d + 11] = 5;
      for (const q of this.listed(d)) if (this.w(q + 0x10) & 0x20) { this.setw(q + 0x10, this.w(q + 0x10) & 0xdf); this.setw(q + 0x12, this.w(q + 0x12) | 0x1000); }   // 6e0f
      this.say(`${this.sietchByPtr(d)?.name} is a sietch again`);
    }
    if (st[d + 8] < 0x20 && st[d + 11] < 12 && !(st[d + 10] & 1)) { st[d + 11]++; this.holdRing(d, 0x20); }   // 6cfc
    if ((day - st[o + 0x14] & 255) > 8) this.lowerMotivation((o - 0x8aa) / 27, 1);
    if (st[o] !== st[d + 9]) return;
    let dl = 0; for (const q of this.rallied(d)) { if (d === this.w(0x114e) || st[d + 8] >= 0x21 || st[q + 0x15] >= 0x28 || (st[q + 3] & 0x2f)) continue; dl |= st[q + 0x12] & 0x80 ? 2 : 1; }
    if (dl !== 3) return;
    for (const q of this.rallied(d)) if (st[q + 0x15] < 0x28 && !(st[q + 3] & 0x2b)) { st[q + 3] |= 0x10; st[q + 0x12] |= 0x10; }
    this.notice(0x302, d); this.say(`the troops at ${this.sietchByPtr(d)?.name} refuse to work`);   // 6e77: message 0x302
  }
  /** seg000:040ae + 6dbb / 74c7: the person records (12 x 16 bytes at DS:0FD8) and Paul ([4]/[6]) at sietch d get its new area (+8) and the state code c (1 kept as 1, otherwise 2; 3 when it falls). */
  people(d, c) {
    const st = this.st, bx = 0x80 | ((d - 0x100) / 28 + 1) << 8, dh = st[d + 8], code = a => c === 3 ? 3 : a === 1 ? 1 : 2;
    for (let k = 0; k < (c === 3 ? 9 : 12); k++) { const r = 0xfd8 + 16 * k; if (this.w(r + 2) === bx) { st[r] = code(st[r]); st[r + 1] = dh; } }
    if (c !== 3 && this.w(6) === bx) { st[4] = code(st[4]); st[5] = dh; st[0xb] = st[4]; st[8] = dh; }   // NOT PORTED: [473B] |= 0x80 (redraw)
  }
  /** seg000:66b1: the troop is gone (out of its list, +4 = 0FBC, not rallied, no men). */
  disband(o) { this.listRemove(o); this.setw(o + 4, 0xfbc); this.st[o + 3] = 0xa0; this.st[o + 0x1a] = 0; }

  // ---- the sietch troop lists: sietch +9 the first troop id, troop +1 the next, +2 its slot (1-8 Fremen, 9-30 Harkonnen) ----
  /** The troop records in sietch d's list (seg000:6603 walks all of them; 661d only the rallied ones, +3 < 0x80). */
  listed(d) { const st = this.st, out = []; let a = st[d + 9], n = 0; while (a && a <= 68 && n++ < 68) { const o = 0x8aa + 27 * (a - 1); out.push(o); a = st[o + 1]; } return out; }
  rallied(d) { return this.listed(d).filter(o => this.st[o + 3] < 0x80); }
  /** seg000:6603 as the game runs it: the next troop is read after fn, so one that fn moves to the end of the list or takes out of it ends the walk. */
  eachListed(d, fn) { const st = this.st; let a = st[d + 9], n = 0; while (a && a <= 68 && n++ < 68) { const o = 0x8aa + 27 * (a - 1); fn(o); a = st[o + 1]; } }
  stationed(d) { return this.listed(d); }
  /** seg000:851f: adds the troop to the end of d's list in the first free slot (Harkonnen from slot 9). Returns the slot. */
  listAdd(o, d) {   // seg000:852d (tail of 851f: the first free slot of the place's list of 30, Harkonnen from 9)
    const st = this.st, harko = st[o + 0x10] & 0x80; st[o + 1] = 0;
    const L = this.listed(d).filter(q => q !== o); if (!L.length) { st[d + 9] = st[o]; return st[o + 2] = harko ? 9 : 1; }
    const used = new Set(L.map(q => st[q + 2])); st[L[L.length - 1] + 1] = st[o];
    let s = harko ? 9 : 1; while (used.has(s) && s < 30) s++; return st[o + 2] = s;
  }
  /** seg000:858c: takes a troop that is not walking out of its sietch's list. */
  listRemove(o) {
    const st = this.st; if (st[o + 3] & 0x40) { st[o + 1] = 0; return; }
    const d = this.w(o + 4); if (d < 0x100 || d >= 0x100 + 28 * 70) { st[o + 1] = 0; return; }
    if (st[d + 9] === st[o]) st[d + 9] = st[o + 1];
    else for (const q of this.listed(d)) if (st[q + 1] === st[o]) { st[q + 1] = st[o + 1]; break; }
    st[o + 1] = 0;
  }
  /** Older web saves moved troops without keeping the lists: keep each list's valid entries in order, then add the troops stationed there that are missing. */
  rebuildLists() {
    const st = this.st, keep = {};
    for (let k = 0; k < 70; k++) { const d = 0x100 + 28 * k; if (st[d] === 0xff) break; keep[d] = this.listed(d).filter(o => this.w(o + 4) === d && !(st[o + 3] & 0x40)); st[d + 9] = 0; }
    for (const d in keep) for (const o of keep[d]) { const s = st[o + 2]; this.listAdd(o, +d); st[o + 2] = s; }   // kept entries keep their slots
    for (let i = 0; i < 67; i++) { const o = 0x8aa + 27 * i, d = this.w(o + 4); if (!(d in keep) || (st[o + 3] & 0x40)) continue; if (!this.listed(d).includes(o)) this.listAdd(o, d); }
  }

  // ---- army: strength, training and attacks ----
  /** seg000:342d: a troop's fighting strength: (2 x motivation + army skill, at most 255) x men/10 / 16, times 1 + 2 (krys knives 0x20) + 4 (laser guns 0x10) + 8 (weirding modules 0x08) + 16 (atomics 0x04), / 256; at least 1 with men. */
  strength(o) {
    const st = this.st, base = (Math.min(255, 2 * this.effMotivation(o) + st[o + 0x17]) * st[o + 0x1a]) >> 4, e = st[o + 0x19];
    let ax = base; for (const [bit, m] of [[0x20, 2], [0x10, 4], [0x08, 8], [0x04, 16]]) if (e & bit) { ax += base * m; if (ax > 0xffff) { ax = 0xffff; break; } }
    ax >>= 8; return ax || (st[o + 0x1a] >= 1 ? 1 : 0);
  }
  /** seg000:33be: the strengths at sietch d: [94] Harkonnen, [96] Fremen (troops out of the fight, +3 0x20, left out), [5C]/[5E] the Fremen troops' flags; [9C] the balance:
   * 128 x the stronger / the weaker (at most 252), negative when the Harkonnens are stronger (a random byte below it unsigned means a Fremen blow). */
  forces(d) {   // seg000:33d9 (the balance [9C], 128 x stronger / weaker, at most 252) and 3407 (the per-troop callback of 33be)
    const st = this.st; let h = 0, f = 0, f10 = 0, f12 = 0;
    for (const o of this.listed(d)) { if (st[o + 3] & 0x20) continue; const s = this.strength(o); if (st[o + 0x10] & 0x80) h += s; else { f += s; f10 |= this.w(o + 0x10); f12 |= this.w(o + 0x12); } }
    h &= 0xffff; f &= 0xffff; this.setw(0x94, h); this.setw(0x96, f); this.setw(0x5c, f10); this.setw(0x5e, f12);
    const hi = Math.max(f, h), lo = Math.min(f, h); let r = 0xfc;
    if (lo && (hi >> 8) < lo) r = Math.min(0xfc, Math.floor(hi * 256 / lo) >> 1);
    st[0x9c] = f >= h ? r : -r & 255; return { h, f, r: st[0x9c] };
  }
  /** seg000:34a5: the troop counts at sietch d ([60] Fremen, [61] Harkonnen, per job from [62], walking toward it from [7E], [71] by +12 low bits, [90] unrallied), as the game keeps them after each hour for [11CE]. */
  counts(d) {
    const st = this.st; st.fill(0, 0x60, 0x93);
    const add = o => { if (st[o + 3] & 0x20) return; const a = st[o + 3], dx = a & 0x40 ? 0x7f : 0x61, hk = st[o + 0x10] & 0x80;
      if (!hk) { if (a === 0x80) { st[0x90]++; return; } st[dx - 1]++; } else st[dx]++;
      let j = a & 15; if ((a & 3) === 3) j &= 0xfc;
      const bx = dx + j; st[bx + 1]++; if (bx < 0x7f) st[0x71 + (st[o + 0x12] & 15)]++; };
    for (const o of this.listed(d)) add(o);
    for (let i = 0; i < 67; i++) { const o = 0x8aa + 27 * i, a = st[o + 3]; if (!(a & 0x40)) continue; if (((a & 3) === 3 ? this.w(o + 0xc) : this.w(o + 4)) === d) add(o); }
    st[0x91] = st[0x60] + st[0x7e] & 255; st[0x92] = st[0x61] + st[0x7f] & 255;
  }
  /** 34a5's [60] for d alone: the Fremen troops listed at d, not out of the fight (+3 0x20), not walking (+3 0x40), not unrallied (+3 = 0x80). (For the remaster's fairBattles.) */
  fremenAt(d) { const st = this.st; let n = 0; for (const o of this.listed(d)) { const a = st[o + 3]; if (a & 0x20 || st[o + 0x10] & 0x80 || a & 0x40 || a === 0x80) continue; n++; } return n & 255; }
  /** seg000:5098: [Harkonnen troops still fighting, Fremen attackers (job 6) still fighting] at d. */
  fighters(d) { const st = this.st; let h = 0, f = 0; for (const o of this.listed(d)) { if (st[o + 3] & 0x20) continue; if (st[o + 0x10] & 0x80) h++; else if (st[o + 3] === 6) f++; } return [h, f]; }
  /** seg000:758d: the men (in tens) a blow of force dx kills in troop o: dx x (255 - 2 x army skill) / 256, at most 255 and at most its men. */
  blow(o, dx) { const p = dx * ((255 - 2 * this.st[o + 0x17]) & 255), al = p >= 0x10000 ? 255 : p >> 8 & 255; return Math.min(al, this.st[o + 0x1a]); }
  /** seg000:6e20 + 71ef: one hour of military training at d. +0C counts the hours to the next army skill point: 200 (atomics or weirding modules), 250 (laser guns), 300 (krys knives) or 400
   * / (2 x how far the teacher is above the troop + motivation, at least 30); the teacher is the average army skill of the trainers there, or 160 where Gurney is (+10 0x800).
   * At a raided place (sietch +0A bit 4) the trainers stand guard instead: +0E counts 64 - army skill hours, then the raid mark is lifted (727d). */
  trainHour(o, d) {
    const st = this.st; this.newDay(o, d); this.setw(o + 0x10, this.w(o + 0x10) & 0xfdff);
    if (st[d + 10] & 4) {
      let ax = this.w(o + 0xe); if ((ax >> 8) !== 0xff) ax = 0xff00 | (0x40 - st[o + 0x17]) & 255;
      let al = (ax & 255) - 1 & 255;
      if (al & 0x80) { st[d + 10] &= 0xfb; let cx = 0; for (const q of this.rallied(d)) if (this.w(q + 0x12) & 0x40) { this.setw(q + 0x12, this.w(q + 0x12) & 0xbf); cx = 0x100; }
        this.setw(o + 0x12, this.w(o + 0x12) | cx); this.setw(o + 0xe, 0); this.say(`the trainers at ${this.sietchByPtr(d)?.name} have made it safe again`); return; }
      this.setw(o + 0xe, ax & 0xff00 | al); return;
    }
    const c = this.w(o + 0xc) - 1 & 0xffff; this.setw(o + 0xc, c); if (!(c & 0x8000)) return;
    let al;
    if (d === this.gurneyAt) { this.setw(o + 0x10, this.w(o + 0x10) | 0x800); al = 0xa0; }
    else { let n = 0, s = 0; for (const q of this.rallied(d)) if (st[q + 3] === 4) { n++; s += st[q + 0x17]; } al = n ? Math.floor(s / n) & 255 : s & 255; }
    const cx = 2 * Math.max(0, al - st[o + 0x17]) + Math.max(30, this.effMotivation(o)), e = st[o + 0x19];
    const base = e & 0x0c ? 200 : e & 0x10 ? 250 : e & 0x20 ? 300 : 400;
    this.setw(o + 0xc, Math.floor(base / cx)); this.addSkill(o, 1, 1);
  }
  /** seg000:739e: one hour of attacking at d (each attacking troop in turn): a random byte below the balance [9C] means this troop strikes (73ef), otherwise the Harkonnens strike it (751d).
   * At the Harkonnen palace (record 011C) the war is won: [00C2] + 1 and the land flagged 0x30 becomes 0x20 (73bf). 7317 is massiveAttack below (the battle where Paul is). */
  attackHour(o, d, mode) {   // mode: true = this troop strikes (7419 -> 73ef), false = it is struck (7516 -> 751d), undefined = by the random byte against [9C] (739e)
    const st = this.st; st[0x11bc] |= 1;
    if (d === 0x11c) {
      st[0xc2]++; for (const q of this.rallied(d)) st[q + 3] = 4;
      for (;;) { const hk = this.listed(d).filter(q => st[q + 3] >= 0x80 && (st[q + 0x10] & 0x80)); if (!hk.length) break; hk.forEach(q => this.disband(q)); }
      if (this.plane) for (let i = 0; i < 0xc5f9; i++) if (this.mapFlag(i) === 0x30) { const s = 6 - 2 * (i & 3); this.plane[i >> 2] &= ~(1 << (s + 0)); }   // 73bf: land flag 0x30 -> 0x20
      this.notice(0x0f0a, 0x11c); this.say('the Harkonnen palace has fallen'); return;   // 73d1: message 0x0A
    }
    const { h } = this.forces(d); if (!h) return this.attackWon(d);
    const strikes = mode ?? this.rand()[0] < st[0x9c];
    if (strikes) this.attackerStrikes(o, d); else this.harkonnenStrikes(o, d);   // 73ef / 751d
  }
  /** seg000:73ef: the attacking troop o strikes; its force is shared out over the Harkonnen troops at d (also what 7419 runs for each attacker in a MASSIVE ATTACK). */
  attackerStrikes(o, d) {
    const st = this.st;
    const [nh] = this.fighters(d); let a = this.strength(o); if (nh) a = Math.floor(a / nh); a &= 255;
    const dl = a === 255 ? 255 : a + 1; let kills = 0, alive = 0;
    for (const q of this.listed(d)) { if (!(st[q + 0x10] & 0x80)) continue; alive++;
      const k = this.blow(q, dl); kills += k; st[q + 0x1a] -= k; if (st[q + 0x1a] > 0) continue;
      st[q + 3] |= 0x20; st[q + 0x10] |= 0x10; alive--; if (!this.randMasked(3)) { st[q + 0x19] &= 0xfb; this.equipment(q, this.w(q + 4), -1); } }   // 7575-757e: one time in four the fallen troop's kit (but not its atomics, bit 0x04) is lost with it (7f75)
    this.setw(o + 0xc, this.w(o + 0xc) + kills & 0xffff);
    if (!alive) this.attackWon(d);
  }
  /** seg000:751d: the Harkonnens strike the attacking troop o back, their force shared by [60] (the Fremen troops counted where Paul last was: 331e) (also 7516 for each attacker in a MASSIVE ATTACK). */
  harkonnenStrikes(o, d) {
    const st = this.st;
    // REMASTER (a fix that comes with the Remastered preset, docs/REMASTER_FIXES.md 4): the original divides by [60], the Fremen count of the place last summarised (331e -> 34a5,
    // usually where Paul is), so the blows land at full strength while he is away; fixed, the count is 34a5's [60] taken at the battle d itself
    const n = this.fix?.fairBattles ? this.fremenAt(d) : st[0x60];
    let dx = this.w(0x94); if (n) dx = Math.floor(dx / n);
    const k = this.blow(o, dx); this.setw(o + 0xe, this.w(o + 0xe) + k & 0xffff); st[o + 0x1a] -= k;
    if (st[o + 0x1a] > 0) return;
    st[o + 0x1a] = (this.randMasked(0x7f) & 255) + 0x1e;  // the troop falls back with what is left (30-157 men) and is out of the fight
    this.outOfFight(o); this.say(`troop ${st[o]} is beaten back at ${this.sietchByPtr(d)?.name}`);
    if (!this.fighters(d)[1]) this.attackLost(d);
  }
  /** seg000:503c: is there a battle where Paul is ([2B], d = [114E])? [FD] and [2B] = 0; the place under attack (+0A bit 2) raises it (6144 is the tide, ported as battleTide); a fort the Atreides
   *  took (5d36: +8 >= 0x28 and +0A bit 8) leaves it 0; Atreides attackers still fighting there (5098: job 6, not out of the fight) raise it; Harkonnens there with no attacker left set the
   *  screen [46D9] = 4 (Paul is shot, the user's recording; here extra.battleScreen = 4). */
  battleAt(d) {
    const st = this.st; st[0xfd] = 0; st[0x2b] = 0;
    if (st[d + 10] & 2) { st[0x2b]++; this.battleTide(d); this.battleBack(d); return; }
    if (st[d + 8] >= 0x28 && (st[d + 10] & 8)) return;
    const [h, f] = this.fighters(d); if (f) { st[0x2b]++; this.battleTide(d); this.battleBack(d); return; }
    if (h) this.extra.battleScreen = 4;
  }
  /** seg000:505f-5075 (the tail of 5058 after 6144): [11DD], the first sprite of the night-attack screen's icon list (0acd draws DS:11DD: ATTACK sprite [11DD] at (0, 0x4C), then sprite 1 at (0, 0x86)),
   *  the place's skyline by its area class +8: below 0x20 (a sietch) 0x2F, 0x20-0x27 and 0x30 (villages, the Harkonnen palace) 0x30, any other (the forts 0x28-0x2F, above 0x30) 0x33. A new game holds 0x31. */
  battleBack(d) { const a = this.st[d + 8]; this.st[0x11dd] = a < 0x20 ? 0x2f : a === 0x30 || a < 0x28 ? 0x30 : 0x33; }
  /** seg000:6144 -> 60f8 (callback 6155 over the place's list): [FD] = the tide of the battle at d, 0x80 + (F - H) x 128 / max(F, H), | 1. F = the Fremen attackers' survivors
   *  share: men / (men + the blows they took, +0E); H = the Harkonnens' men / (men + the blows the attackers dealt, +0C). 0x80 = even; the gauge the battle screen would draw. */
  battleTide(d) { this.st[0xfd] = this.tideAt(d) | 1; }   // 6144: 60f8, then or al, 1
  /** seg000:60f8 (also called by the place window, 60e4): the tide at d as the byte before 6144's `or al, 1`. */
  tideAt(d) {
    const st = this.st; let men = 0, dealt = 0, taken = 0, hk = 0;
    for (const o of this.listed(d)) { const n = st[o + 0x1a];
      if (st[o + 0x10] & 0x80) hk += n; else if (st[o + 3] === 6) { men += n; dealt += this.w(o + 0xc); taken += this.w(o + 0xe); } }
    const f = (taken + men) & 0xffff ? Math.floor(men * 256 / ((taken + men) & 0xffff)) & 0xffff : 0, h = (dealt + hk) & 0xffff ? Math.floor(hk * 256 / ((dealt + hk) & 0xffff)) & 0xffff : 0;
    const m = Math.max(f, h); let ax = f - h; if (m) ax = Math.trunc(ax * 256 / m); ax >>= 1;
    return (ax + 0x80) & 255;
  }
  /** seg000:1bec (end of every hour, 1b8d after a MASSIVE ATTACK): with a battle on ([2B]), 503c looks again; once it is over [473B] bit 0 is set (the notice that it ended, b21) - extra.battleOver. */
  battleCheck() {
    const st = this.st; if (!st[0x2b]) return;
    this.battleAt(this.w(0x114e));
    if (this.extra.battleScreen) this.extra.battleScreen = 6;   // 1bfa-1c01: a pending [46D9] (503c's 4 too) becomes 6
    if (!st[0x2b] && !this.extra.battleScreen) this.extra.battleOver = true;   // 1b90: with [46D9] set the notice of the battle's end is skipped
  }
  /** seg000:0fc5 FIGHT FOR A WHOLE DAY (command 0x9B, with a battle at Paul's place): up to 16 hours, one at a time (0fd9: [46DA] = 1, the clock + 1, the hour's work 1b23 = tick),
   *  each ending with the battle check (1bec); the loop (loopne) stops as soon as [2B] is 0. The first hour is always taken. */
  fightDay() {
    const st = this.st; let c = 16;
    do { this.tick(); } while (--c > 0 && st[0x2b]);   // (the hour itself ends with 1bec)
  }
  /** seg000:668f: a Fremen troop is out of the fight (+3 0x20), loses its equipment, and Paul's charisma drops by 4 (6fb0). */
  outOfFight(o) { const st = this.st; if ((st[o + 3] & 0x20) || (st[o + 0x10] & 0x80)) return; st[o + 3] |= 0x20; st[o + 0x19] = 0; this.setw(o + 0xa, this.time); this.charismaDown(4); }
  /** seg000:6f78 increase_charisma_by_al: [29] + n (at most 200); each 4 points crossed raise every free troop's motivation (6f56). */
  charismaUp(n) { const st = this.st, old = st[0x29], nw = Math.min(200, old + n & 255); st[0x29] = nw; const k = ((nw & 0xfc) - (old & 0xfc) & 255) >> 2; if (k) this.allMotivation(k); }
  /** seg000:6fb0: [29] - n (at least 1); each 4 points crossed lower every free troop's motivation (6f93). */
  charismaDown(n) { const st = this.st, old = st[0x29], nw = old > n ? old - n : 1; st[0x29] = nw; const k = ((old & 0xfc) - (nw & 0xfc) & 255) >> 2; if (k) for (let i = 0; i < 67; i++) if (!(st[0x8aa + 27 * i + 3] & 0xa0)) this.lowerMotivation(i, k); }
  /** seg000:6f56: every free troop's motivation + n (at most 100). */
  allMotivation(n) { const st = this.st; for (let i = 0; i < 67; i++) { const o = 0x8aa + 27 * i; if (!(st[o + 3] & 0xa0)) st[o + 0x15] = Math.min(100, st[o + 0x15] + n); } }
  /** seg000:7429: no Harkonnen left fighting at d. A sietch is freed (+0A bit 2 cleared); a fort is taken (+0A bit 8, charisma +4, all troops' motivation +1, [115A], its Harkonnen troops change sides (75ea)).
   * The victors (75af) go to military training with +3 army skill and +4 motivation; the fallen Harkonnens leave (762a, one stays 1 time in 4). When at most one fort is left: [00C2] = 1 (1cda, 765e). */
  attackWon(d, at7429 = true) {
    const st = this.st, fort = st[d + 8] >= 0x28;
    // ([2B], the battle where Paul is, is not cleared here: the next 1bec -> 503c finds the place won and clears it with [FD] - checked in the emulator, 7317)
    if (at7429 && d !== this.w(0x114e)) this.notice(0x0f07, d);   // 742f: message 7 when Paul is elsewhere
    this.say(`${this.sietchByPtr(d)?.name}: the Harkonnens are beaten`);
    if (!fort) st[d + 10] &= 0xfd;
    else { this.holdRing(d, 0x20, 5); st[d + 11] = ((this.time >> 4) + 2) & 255; this.charismaUp(4); this.allMotivation(1); st[d + 10] |= 8; const c = st[d] & 15; this.setw(0x115a, (0x8000 << c | 0x8000 >>> (16 - c)) & 0xffff); }   // 7443: +0B = 5 and the ring (644e), then +0B = the day + 2
    this.eachListed(d, o => {                             // 75af
      if (st[o + 3] >= 0x80) return;
      if (o === 0x8e0) { st[o + 3] &= 0xdf; this.canWork(o, !(st[d + 10] & 0x41)); return; }
      if (st[o + 3] & 0x20) { st[o + 3] = 0x22; return; }
      this.setw(o + 0x10, this.w(o + 0x10) | 0x400 | (fort ? 0x20 : 0)); st[o + 0x15] = Math.min(100, st[o + 0x15] + 4); this.addSkill(o, 1, 3); this.setJobCode(o, 4);
    });
    if (fort) this.eachListed(d, o => {                   // 75ea: a Harkonnen troop there joins the Fremen (not rallied); moving it to the end of the list ends the walk, so it is the first one only
      if (st[o + 3] < 0x80 || !(st[o + 0x10] & 0x80)) return;
      this.listRemove(o); st[o + 0x10] &= 0x7f; if (this.listAdd(o, d) >= 8) { this.disband(o); return; }
      st[o + 3] = 0xa0; let r = this.randMasked(0xf7f) + 0x1464; st[o + 0x1a] = r & 255; st[o + 0x15] = r >> 8 & 255;
      r = this.randMasked(0x1f1f) + 0x0a0a; st[o + 0x16] = r & 255; st[o + 0x17] = r >> 8 & 255; st[o + 0x19] = 0; st[o + 0x10] &= 0xef;
    });
    const dx = this.w(0) & 3 ? 0 : 1; let cx;
    do { cx = 0; this.eachListed(d, o => { if (st[o + 3] < 0x80 || !(st[o + 0x10] & 0x80)) return;   // 762a: the beaten Harkonnens leave, one stays behind 1 time in 4
      if (cx < dx) { st[o + 3] = 0xac; st[o + 0x10] |= 0x10; st[o + 0x1a] = 0; this.setw(o + 0xc, 0); st[o + 0x19] = 0; } else this.disband(o); cx++; }); } while (cx > dx);
    if (this.harkonnenForts() <= 1) { st[0xc2] = 1; st[0xff7] &= 0xfd; st[0x1007] &= 0xfd;
      let s = 0; for (let k = 0; k < 70; k++) { const e = 0x100 + 28 * k; s += st[e + 0x19]; if (st[e + 28] === 0xff) break; } s = (s & 255) - 10; if (s >= 0) st[d + 0x19] = st[d + 0x19] + s & 255; }
  }
  /** seg000:5584 (when the Dune Map opens) -> 55c0 / 55dd: [115A] holds a bit for each region (first name 1-12 = bit + 1) in which a fort fell (7443); it is cleared. For each such region
   *  whose places are ALL taken forts (5d36: +8 >= 0x28 and +0A bit 8), every land cell of the MAP2 fields of its places (+10) flagged 0x30 (Harkonnen) loses bit 0x10: it becomes 0x20 (Atreides);
   *  region 7 also takes the field 0x42 (55d5). Needs the saved land plane and MAP2 (setFieldBytes). */
  regionLand() {
    const st = this.st; let ax = this.w(0x115a); this.setw(0x115a, 0); if (!ax || !this.plane || !FIELDS) return;
    for (let k = 0; k < 12; k++) { if (!(ax >> k & 1)) continue; const bl = k + 1, ids = []; let all = true;
      for (let d = 0x100; d < 0x100 + 28 * 70 && st[d] !== 0xff; d += 28) if (st[d] === bl) { if (!(st[d + 8] >= 0x28 && (st[d + 10] & 8))) { all = false; break; } ids.push(st[d + 0x10]); }
      if (!all) continue; if (bl === 7) ids.push(0x42);
      for (const id of ids) if (id) for (let i = 0; i < 0xc5f9 && i < FIELDS.length; i++) if (FIELDS[i] === id && this.mapFlag(i) === 0x30) this.setFlag(i, 0x20); }
  }
  /** seg000:1cda: the forts still held by the Harkonnens (5d36: +8 >= 0x28 and not taken, +0A bit 8); [00A8] their spice: the forts' density / 8, plus a random part. */
  harkonnenForts() {
    const st = this.st; let n = 0, cx = 0;
    for (let k = 0; k < 70; k++) { const d = 0x100 + 28 * k; if (st[d] === 0xff) break; if (st[d + 8] < 0x28 || (st[d + 10] & 8)) continue; n++; cx += st[d + 0x12] >> 3; }
    this.setw(0xa8, cx + this.randRange(cx >> 4) & 0xffff); return n;
  }
  /** seg000:7317 (MASSIVE ATTACK, DS:2218): at Paul's place [114E]: [98] / [9A] = the Harkonnen / Atreides strength ([94] / [96], 33be); a random byte against [9C]
   * picks the side that strikes for the whole fight (bp = 7419: ours, 7516: theirs); up to 16 rounds, each recomputing the strengths (33be) and giving every
   * attacking troop (job 6) its turn, until one side has none; then [98] / [9A] = what each side lost (Gurney's and Chani's lines read them).
   * Returns the numbers for the page's animation (ui massiveUi plays the 20 steps of 7370-738f). */
  massiveAttack() {
    const st = this.st, d = this.w(0x114e); if (!d) return null;
    this.forces(d); const h0 = this.w(0x94), a0 = this.w(0x96); this.setw(0x98, h0); this.setw(0x9a, a0);
    const strike = this.rand()[0] < st[0x9c]; let rounds = 0;
    for (let r = 0; r < 16; r++) {
      this.forces(d); rounds++;
      for (const o of this.listed(d).slice()) if (st[o + 3] === 6) this.attackHour(o, d, strike);
      this.forces(d); if (!this.w(0x94) || !this.w(0x96) || !(st[0x2b])) break;
    }
    this.forces(d);   // 735f: 33be (no 7429 here: the strikes call it when the last Harkonnen falls - checked in the emulator)
    this.setw(0x98, h0 - this.w(0x94) & 0xffff); this.setw(0x9a, a0 - this.w(0x96) & 0xffff);
    const steps = Array.from({ length: 20 }, () => this.randMasked(0x201));   // 7370-738f: 20 animation steps, each a random (rand_masked 0x201): al the sound (0 -> 0x0B, else 0x11), ah + 0x28 the ticks to wait
    this.battleCheck();   // jmp 1b8d -> 1bec: the battle is looked at again (503c)
    return { rounds, steps, harkonnenLost: this.w(0x98), atreidesLost: this.w(0x9a), over: !st[0x2b] };
  }
  /** seg000:74b6: the attack on d fails (no Fremen attacker left): a sietch falls to the Harkonnens and becomes a fort ([27] - 1); the Fremen there are out of the fight, Harkonnen troops stand down.
   * NOT PORTED: 5d44 (a redraw). At the place Paul is ([114E]) 7500 only sets [46D9] = 6: the main loop (d841 -> 0d8e) plays it as the death 'captured in battle' (ui.js gameOver(6)). */
  attackLost(d) {
    const st = this.st; st[d + 10] &= 0xfd;
    if (d === this.w(0x114e)) { this.extra.battleScreen = 6; return; }   // [46D9] = 6 (outside the saved block)
    const was = st[d + 8] < 0x28; if (was) { st[d + 8] = (st[d + 8] & 7) + 0x28; st[0x27] = st[0x27] - 1 & 255; this.people(d, 3); }
    for (const o of this.listed(d)) { if (st[o + 0x10] & 0x80) st[o + 0x10] |= 0x10; else st[o + 3] |= 0x20; }
    this.holdRing(d, 0x30, 5);                            // 6447
    st[d + 10] &= 0xf6; this.say(was ? `${this.sietchByPtr(d)?.name} has fallen to the Harkonnens` : `the attack on ${this.sietchByPtr(d)?.name} has failed`);
  }
  /** seg000:1e43 (daily, phase 0x5C, from day [1156] on, Paul not at record 0x7C8): the free sietch (not a fort, not hidden, not record 0x2C0) with the most rallied troops at work (job < 8)
   * has all its rallied troops held (+12 |= 0x400, idle): [11DB] = that sietch, [00F8] counts them. Message 8 (071b2). */
  holdEvent() {
    const st = this.st; if ((this.time >> 4) < this.w(0x1156) || st[0x2a] !== 0x5c || this.w(0x114e) === 0x7c8) return;
    let best = 0, n = 0;
    for (let k = 0; k < 70; k++) { const d = 0x100 + 28 * k; if (st[d] === 0xff) break; if (st[d + 8] >= 0x28 || (st[d + 10] & 0x80) || d === 0x2c0) continue;
      const c = this.stationed(d).filter(o => st[o + 3] < 8).length; if (c > n) { n = c; best = d; } }
    if (!best) return;
    this.setw(0x11db, best); st[0xf8] = st[0xf8] + 1 & 255;
    for (const o of this.stationed(best)) if (st[o + 3] < 0x80) { this.setw(o + 0x12, this.w(o + 0x12) | 0x400); st[o + 3] |= 0x10; }
    this.notice(0x0f08, best); this.say(`the troops at ${this.sietchByPtr(best)?.name} stop working`);   // 1e9c: message 8 (the disease)
  }
  /** seg000:1d9f -> 1e01 / 1eda (hourly, phase 0x5D): while Chani (person 7, record DS:1048: byte 2 = 0x80, byte 3 = sietch number) stays at a sietch with held troops,
   * [00F9] grows by 8 an hour; when it wraps (32 hours) the troops there go back to work (1eb1: +12 0x400 -> 0x800) and [11DB] moves to the next held sietch.
   * Chani says so (message 0x709). 011cb when none is left is `chaniFree`; the +16 at 9551 is `chaniStays`. */
  releaseEvent() {
    const st = this.st, c = 0x1048; if (this.w(0x12) & 0x80) return;
    const held = d => this.stationed(d).some(o => this.w(o + 0x12) & 0x400), d = this.chaniHolds(c); if (!d) return;
    st[0xf9] = st[0xf9] + 8 & 255; if (st[0xf9]) return;
    for (const o of this.stationed(d)) this.setw(o + 0x12, (this.w(o + 0x12) & 0xfbff) | 0x800);
    st[0xf8] = st[0xf8] - 1 & 255; this.notice(0x709, d); this.say(`Chani: the troops at ${this.sietchByPtr(d)?.name} go back to work`);
    let next = 0; for (let k = 0; k < 70; k++) { const e = 0x100 + 28 * k; if (st[e] === 0xff) break; if (held(e)) { next = e; break; } }
    this.setw(0x11db, next); if (!next) this.chaniFree();   // 1f0d: none held any more -> 11cb
  }
  /** seg000:1e01 (si = a person record): phase 0x5D, the person is Chani (+0E = 7) and stands at a sietch (+2 = 0x80): [si] = 2, and the sietch's number (+3) gives the place d;
   *  carry (returned: d) when some troop listed there is held (+12 bit 0x400). 0 otherwise. */
  chaniHolds(c) {
    const st = this.st; if (st[0x2a] !== 0x5d || st[c + 14] !== 7 || st[c + 2] !== 0x80) return 0;
    st[c] = 2; const d = 0xe4 + 28 * st[c + 3];
    return this.stationed(d).some(o => this.w(o + 0x12) & 0x400) ? d : 0;
  }
  /** seg000:9533 -> 954c -> 9551: the reply Stay here (topic 6) to person n: when it is Chani and 1e01 holds (troops held at her sietch), [00F9] += 0x10, two hours' worth of the release's count. */
  chaniStays(n) { const c = 0xfd8 + 16 * n; if (this.chaniHolds(c)) this.st[0xf9] = this.st[0xf9] + 0x10 & 255; }
  /** seg000:11cb (also the chapter handler for 0x60): [FF] = 0, [2A] = 0x60 written directly (no set_game_phase), and Chani's record DS:1048 is put at the place
   * DS:011C (40ae, state 2). */
  chaniFree() { const st = this.st; st[0xff] = 0; st[0x2a] = 0x60; this.setw(0x1048, st[0x11c + 8] << 8 | 2); this.setw(0x104a, 0x280); }
  /** seg000:e3cc rand: seed = seed * 0xCBD1 + 1; returns [al, ah] = [bits 8-15 of the new seed, bits 16-23 of the product]. The seed [D826] is not in the save, so it lives in extra. */
  /** seg000:e3b7 rand_masked: a second generator (seed [D824] x 0xE56D + 1), its two bytes masked with bx. */
  randMasked(bx) { const p = (this.extra.mseed ?? 0x1d2b) * 0xe56d, lo = (p + 1) & 0xffff; this.extra.mseed = lo; return ((lo >> 8) | (Math.floor(p / 65536) & 255) << 8) & bx; }
  /** seg000:e3df: a random number 0..bx from a third generator (seed [D828] x 0xCBD1 + 1), drawn again while above bx. */
  randRange(bx) { if (!bx) return 0; let m = 0; while (m < bx) m = m << 1 | 1; for (;;) { const p = (this.extra.qseed ?? 0x3b1d) * 0xcbd1, lo = (p + 1) & 0xffff; this.extra.qseed = lo; const ax = ((lo >> 8) | (Math.floor(p / 65536) & 255) << 8) & m; if (ax <= bx) return ax; } }
  rand() { const p = (this.extra.rseed ?? 0x2b1d) * 0xcbd1, lo = (p + 1) & 0xffff; this.extra.rseed = lo; return [lo >> 8, Math.floor(p / 65536) & 255]; }
  /** seg000:d84b / dda0: each pass of the input loops (after the frame tasks) sets the word [0000] to a fresh rand (e3cc): lines and choices that test
   *  its low bits (Thufir's 'The Emperor only seems to be interested in getting spice', (w[0] & 3) == 0) roll again each time. The page calls it on
   *  every press, before acting on it. */
  inputSeed() { const [al, ah] = this.rand(); this.setw(0, al | ah << 8); }
  /** seg000:6efd: the motivation a job works with. +20 when [00FA] is set; attackers +30 where Paul is ([114E]); ecology always 100; others at most 100; phases 0x64-0x67 take 40 off (at least 10). */
  effMotivation(o) {
    const st = this.st, nib = st[o + 3] & 15; let al = st[o + 0x15]; if (st[0xfa]) al += 20;
    if (nib === 6) { if (this.w(o + 4) === this.w(0x114e)) al = Math.min(100, al + 30); }
    else if ((nib & 0xe) === 8) al = 100; else al = Math.min(100, al);
    if (st[0x2a] >= 0x64 && st[0x2a] < 0x68) al = Math.max(10, al - 40);
    return al & 255;
  }
  /** seg000:6edd: skill n (0 spice, 1 army, 2 ecology) grows by k, at most 0x5F; a new skill level (tens nibble) is noted in +10 low bits (n + 1). */
  addSkill(o, n, k) { const st = this.st, dl = st[o + 0x16 + n], a = Math.min(0x5f, dl + k & 255); st[o + 0x16 + n] = a; if ((a ^ dl) & 0xf0) this.setw(o + 0x10, (this.w(o + 0x10) & 0xfffc) | (n + 1)); }
  /** seg000:6b96 (mining) / 6b8a (prospecting) + 6bb6: whether the troop can work; +3 bit 0x10 shows it cannot (the idle figure); an idle troop that can work again restarts its job clock (6b25). NOT PORTED: 8461 redraw. */
  canWork(o, ok) { const st = this.st; if (ok) { if (st[o + 3] & 0x10) { st[o + 3] &= ~0x10; this.jobStart(o); } } else st[o + 3] |= 0x10; return ok; }
  canMine(o, d) { const st = this.st; return this.canWork(o, !(this.w(o + 0x10) & 0x200) && !(this.w(o + 0x12) & 0x30) && st[d + 0x12] >= 1 && (st[d + 10] & 0x41) === 0x40); }
  /** seg000:708a: a miner's output this hour: (motivation + skill tens) x men (a quarter without a harvester), then x (field density tens + 1), >> 15 of a 16-bit product; +0C keeps it, +10 bits 4/8 its trend. */
  mineOutput(o, d) {
    const st = this.st; let ax = ((this.effMotivation(o) + (st[o + 0x16] & 0xf0)) & 255) * st[o + 0x1a]; if (!(st[o + 0x19] & 0x80)) ax >>= 2;
    const v = (((ax >> 8) * ((st[d + 0x12] & 0xf0) + 1)) & 0xffff) >> 7 & 0x1ff, prev = this.w(o + 0xc);
    this.setw(o + 0xc, v); if (prev !== v) this.setw(o + 0x10, (this.w(o + 0x10) & 0xfff3) | (prev < v ? 8 : 4));
    return v;
  }
  /** seg000:6fe5: one hour of spice mining at sietch record d. */
  mineHour(i, d) {
    const st = this.st, o = 0x8aa + 27 * i;
    this.newDay(o, d);                                   // 6e20
    if (this.w(o + 0x10) & 0x200) {                     // halted (a worm came near): it waits for its own hour of the day (id & 15), then tries again
      if ((this.time & 15) !== (st[o] & 15)) { this.setw(o + 0xc, 0); st[o + 3] |= 0x10; return; }
      this.setw(o + 0x10, this.w(o + 0x10) & ~0x200); if (!this.canMine(o, d)) return;
    } else {
      if (!this.canMine(o, d)) { this.setw(o + 0xc, 0); this.setw(o + 0xe, 0); st[o + 3] |= 0x10; return; }
      this.harvesterEvents(i, o, d);
    }
    this.setw(o + 0x10, this.w(o + 0x10) | 0x100);
    const ax = this.mineOutput(o, d), old = this.w(o + 0xe), nw = old + ax & 0xffff;
    this.setw(o + 0xe, nw); if ((nw ^ old) & 0xff80) this.addSkill(o, 0, 1);
    const tot = ax + (this.extra.spiceFrac ?? 0); this.extra.spiceFrac = tot % 10; this.setw(0xa0, this.w(0xa0) + Math.floor(tot / 10) & 0xffff);   // [0A0] in 10 kg, the rest kept in [46E1]
    const size = st[d + 0x11]; if (!size) return;
    const t2 = ax + st[d + 0x13], q = Math.floor(t2 / size); st[d + 0x13] = t2 % size;
    st[d + 0x12] = Math.max(0, st[d + 0x12] - q);       // the field's density drops by output / its size (+11)
  }
  /** seg000:714c / 71bc: once a day (the troop's hour), when [000A] bit 1 is set, a miner with a harvester risks the worms (chance by place: table DS:1141 by the sietch's first name). */
  harvesterEvents(i, o, d) {
    const st = this.st, t = () => this.troop(i);
    if (!(st[0x0a] & 1) || !(st[o + 0x19] & 0x80) || (this.time & 15) !== (st[o] & 15)) return;
    if (st[0x2a] >= 0x35 && (this.w(o + 0x12) & 0x40)) { this.coin(); this.coin(); this.coin();
      if (!(this.w(0) & 7)) { this.setw(o + 0x10, this.w(o + 0x10) | 0x8200); st[o + 3] |= 0x10; st[d + 10] |= 4; this.notice(0x0f03, d); this.say(`troop ${t().id} at ${t().at?.name}: message 3`); } }
    const [, ah] = this.rand(); if (WORM[st[d]] < ah) return;
    this.setw(o + 0x10, this.w(o + 0x10) | 0x4000);
    if (st[o + 0x19] & 0x40) return;                     // ornithopters keep watch
    const k = ah & 3;
    if (k === 1) { this.setw(o + 0x10, this.w(o + 0x10) | 0x2000); if (st[o + 0x1a] > 2) st[o + 0x1a] -= 2; this.say(`a worm attacks troop ${t().id}'s harvester: 20 men lost`); }
    else if (k === 2) { this.setw(o + 0x10, this.w(o + 0x10) | 0x200); st[o + 3] |= 0x10; this.say(`troop ${t().id} stops mining: a worm is near`); }
    else if (k === 3) { this.setw(o + 0x10, this.w(o + 0x10) | 0x1000); st[o + 0x19] &= 0x7f; st[d + 0x14] = st[d + 0x14] - 1 & 255; this.notice(0x0f06, d); this.say(`a worm swallows troop ${t().id}'s harvester`); }
  }
  /** seg000:70cc: one hour of spice prospecting at sietch record d. Hours needed (+0C) = (field size +11) x 16 / (motivation + spice skill); +0E the percent done; +0A the hour the job began. */
  prospectHour(i, d) {
    const st = this.st, o = 0x8aa + 27 * i, s = st[d + 10];
    if (s & 2) return;                                   // the place is under attack
    if (!(s & 0x40)) {
      if (!this.canWork(o, !(s & 1))) return;            // vegetated land cannot be prospected
      let need = this.w(o + 0xc);
      if (!need) { const cl = st[o + 0x15] + st[o + 0x16] & 255; need = cl ? Math.min(255, Math.floor((st[d + 0x11] << 4) / cl)) : 255; this.setw(o + 0xc, need); }
      const el = this.time - this.w(o + 0xa) & 0xffff;
      if (need > el) { if (el) this.setw(o + 0xe, Math.floor(el * 100 / need)); return; }
      this.addSkill(o, 0, 2); st[d + 10] |= 0x40; this.say(`${this.sietchByPtr(d)?.name} prospected (density ${st[d + 0x12]})`);
    }
    const was = st[o + 3]; this.canWork(o, false); this.setw(o + 0xe, 100);   // NOT PORTED: [46EF] (the troop on screen) is left alone
    if (this.w(0x11d3)) { this.say(`troop ${st[o]} moves on from ${this.sietchByPtr(d)?.name}`); this.depart(i, { k: (d - 0x100) / 28, o: d }); }   // 7139 -> 84a6: troop 3 follows its list (another prospector 'leaves' for where it stands, as in the game)
    else if (!(was & 0x10)) { this.notice(0x0f0e, d); this.say(`troop ${st[o]} has finished prospecting ${this.sietchByPtr(d)?.name}`); }   // 7144: message 0x0E
  }

  // ---- time ----
  advanceHours(n) { for (let k = 0; k < n; k++) this.tick(); }
  /** seg000:0fd9 + 1b23: one hour. [1174] keeps the last hour seen; when its day nibble changes the daily update 1c46 runs ([46DE]).
   * While [00C2] < 7: 1d9f (Chani's release), the troops (6c6f), the handler for this hour of the day (1db3: 3 the Emperor, 4 Harkonnen raids, 8 the demand reminder, 15 Harkonnen growth),
   * then 331e for the place last looked at ([11CE]). map_func_qq (63f0, the wind-traps' water and the plants' decay) is mapDay below. NOT PORTED: 38e1, 1c18 and the date panel 1a0f (screen work). */
  tick() {
    const st = this.st; this.setw(2, this.time + 1);
    { let a = (st[0xf4] - 1) & 255; if ((a << 24 >> 24) < 0x10) { a = 0; st[0xf5] = 0; } st[0xf4] = a; }   // 1b23-1b3d (every clock step, ef9b -> [46DD]): the steps in the open [F4] wear off by 1; below 0x11 they go to 0 and [F5] (Jessica's remark on Paul's tired face) with them
    const t = this.time, old = this.w(0x1174); this.setw(0x1174, t);
    const nd = ((old & 0xf0) - (t & 0xf0)) & 255;        // [46DE]
    if (nd) this.dailyUpdate();
    if (st[0xc2] >= 7) return;
    this.releaseEvent();
    const c = this.w(0x11ce); this.troopHour();
    if (nd) this.mapDay();                               // map_func_qq
    const h = t & 15; if (h === 3) this.shipmentDay(); else if (h === 4) this.raidHour(); else if (h === 8) this.demandReminder(); else if (h === 15) this.harkonnensGrow();
    if (c >= 0x100 && c < 0x100 + 28 * 70 && (c - 0x100) % 28 === 0) this.place(c);
    this.battleCheck();   // 1b8d -> 1bec: every hour ends with the battle check (503c when [2B] is up)
  }
  // ---- the story's chapters (set_game_phase seg000:121f and its handlers, the word table at cs:11E7 indexed by [2A] / 2) ----
  /** seg000:121f set_game_phase: only forward; [2A] = ph, [FF] = 0, the book's next page (122d -> b17a, `book`), then the chapter's handler (up to phase 0x6C). */
  /** seg000:1071: chapter 0x15 written directly (from the idle loop 2b2a, see ui.js): [FB]... the records, the Emperor's demands begin (2090: [118D] = the day,
   * then the first demand 20d2), notices on ([0A] bit 1) and notice 1; then the book's next page (2bc1 -> b17a). */
  chapter15(news = m => this.say(m)) {
    const st = this.st; st[0xff] = 0; st[0x2a] = 0x15; st[0xfdb] = 1; this.setw(0x1018, 0x200b); this.setw(0x101a, 0x180); st[0xfe8] = 10; st[0xd5] = 0xff;
    this.setw(0x118d, this.time >> 4); this.newDemand(); st[0x0a] |= 1; this.notice(1); this.book();
  }
  setPhase(ph, news = m => this.say(m)) {
    const st = this.st; if (ph <= st[0x2a]) return;
    st[0x2a] = ph; st[0xff] = 0; this.book();
    if (ph <= 0x6c) this.chapter(ph, news);
  }
  /** seg000:b17a: the book's next page (story.js bookPage, handed in as `bookFn` by the page, which has the dialogue); nothing without it. */
  book() { return this.bookFn?.(this) ?? null; }
  /** seg000:a05e-a08d: a line with a topic, said for the first time, goes on the book's log: the word (record (off - 2) / 4) | (speaker << 11) at
   *  CS:[[11BD]], a 0 word after it, [11BD] += 2. The log lives in the code segment (CS:00AA, the start-up code's bytes reused) and is saved there
   *  (b452); here it is extra.savCs. Writes past the 0xA2 saved bytes are not kept. extra.bookOrder keeps the same lines by offset for the page. */
  noteSaid(off, who) {
    (this.extra.bookOrder ??= []).push(off);
    const p = this.w(0x11bd), cs = this.extra.savCs ? Uint8Array.from(this.extra.savCs.match(/../g), x => parseInt(x, 16)) : new Uint8Array(0xa2), v = ((off - 2) >> 2 | who << 11) & 0xffff;
    for (const [a, b] of [[p, v], [p + 2, 0]]) { const i = a - 0xaa; if (i >= 0 && i + 1 < 0xa2) { cs[i] = b & 255; cs[i + 1] = b >> 8; } }
    this.extra.savCs = Array.from(cs, x => x.toString(16).padStart(2, '0')).join(''); this.setw(0x11bd, p + 2 & 0xffff);
  }
  /** seg000:425b: place record di becomes known (+0A bit 7 cleared, +0B = 0); a sietch (+8 < 0x20) counts in [27], and the one whose first word is 0x603 starts phase 0x10 (4273). */
  reveal(di, news = m => this.say(m)) {   // seg000:105b (a chapter's list of places to reveal)
    const st = this.st; if (!(st[di + 10] & 0x80)) return;
    st[di + 10] &= 0x7f; st[di + 11] = 0; if (st[di + 8] >= 0x20) return;
    st[0x27] = st[0x27] + 1 & 255; news('A new sietch is known: ' + (this.sietchByPtr(di)?.name ?? di.toString(16)));
    if (this.w(di) === 0x603) this.setPhase(0x10, news);
  }
  // ---- where Paul is: [114E] / [1150] the place record, [4] / [6] his position ([4] = 1, [5] its area, [6] = 0x80 | its number << 8), [8] / [9] the place's area and number (FF in the open) ----
  /** seg000:3fd2 (taking off): [E7] = 0, [114E] = 0, [8] = [9] = FF. */
  paulLeaves() { const st = this.st; st[0x2b] = 0; st[0xe7] = 0;   // (471f: a take-off ends the battle flag [2B])
    this.setw(0x114e, 0); st[8] = 0xff; st[9] = 0xff; }
  /** seg000:3f27 (the panel's arrows: bp 1 up, 2 right, 3 down, 4 left, by the click zones DS:1C90-1CBA). At a place ([6] low byte 0x80) the exit is
   * byte bp of the room's record (3efe: DS:13C4 by the area, 5 bytes a room): 0 none; a room (3f72: the place marked visited, [25] counts sietches,
   * [0C] = the room; the move itself is the page's); bit 0x80 out into the desert (3fd2: [E7] = 0, [114E] = 0, [8] = [9] = FF, from the place's
   * position, the direction 0x100 - exit). In the open (3f49: [F4] counts up to 0x14) the arrow is the direction. A step (3ff5) moves by the word
   * at DS:1454 + 2 x direction (b5cf: up and down by 1/256 of a row, right and left by 1 of x); landing exactly on a place's spot (4002: its map
   * cell, 409a, and x) is arriving there (401f); otherwise Paul stands in the open there (4057: his companions with him, [4] / [6], [0B] / [0D]).
   * Returns { room } for a room move, { place: si } on arriving, { open: true } in the desert, or null. NOT PORTED: the saves (create_save_cl). */
  paulWalk(bp, exitByte = null, news) {
    const st = this.st; st[0x26] = 0; let dx = this.w(4), bx = this.w(6), dir = bp;
    if ((bx & 255) === 0x80) {
      const dl = exitByte; if (!dl) return null;
      if (!(dl & 0x80)) { const si = this.w(0x114e); if (!(st[si + 10] & 0x10)) { st[si + 10] |= 0x10; if (st[5] < 0x20) st[0x25] = st[0x25] + 1 & 255; st[0x26] = 0xff; } st[0xc] = dl; st[0x23] = 1; return { room: dl }; }
      st[0xe7] = 0; dir = 0x100 - dl & 255; const si = this.w(0x114e); this.setw(0x114e, 0); dx = this.w(si + 2); bx = st[si + 4]; st[8] = 0xff; st[9] = 0xff;
    } else { const n = ((this.extra.exposure ?? 0) & 0x7f) + 1; this.extra.exposure = Math.min(0x7f, n) | 0x80; if (st[0xf4] < 0x14) st[0xf4]++; }   // 3f49: [4735] the steps in the open (bit 7: just stepped)
    const ax = [0x209, 0xff00, 0x0001, 0x0100, 0x00ff][dir] ?? 0;   // DS:1454
    let ah = ax >> 8 & 255, bl = bx & 255, bh = bx >> 8 & 255;
    if (ah) { const sum = bh + ah; if (!(ah & 0x80)) { bh = sum & 255; if (sum > 255) { const nbl = (bl + 1) & 255; if ((nbl << 24 >> 24) < 0x62) bl = nbl; else bh = bh - ah & 255; } }
      else { bh = sum & 255; if (sum <= 255) { const nbl = (bl - 1) & 255; if ((nbl << 24 >> 24) > -0x62) bl = nbl; else bh = bh - ah & 255; } } }
    dx = dx + (ax << 24 >> 24) & 0xffff; bx = bh << 8 | bl;
    if (!bh) {   // 4002: on a cell's edge: a place there?
      const row = bl << 24 >> 24, [i] = mapIndex(dx, row);
      let si = 0; for (let q = 0x100; this.w(q) !== 0xffff; q += 28) if (this.w(q + 6) === i) { si = q; break; }
      if (si && this.w(si + 2) === dx) { this.paulArrives(si, news); return { place: si }; }
    }
    const px = this.w(4), pb = this.w(6);   // 4057 / 40c3
    for (let k = 0; k < 16; k++) { const p = 0xfd8 + 16 * k; if (this.w(p + 2) === pb && this.w(p) === px && (st[p + 15] & 0x40)) { this.setw(p, dx); this.setw(p + 2, bx); } }
    this.setw(4, dx); st[0xd] = st[0xb]; st[0xb] = dx & 255; this.setw(6, bx);
    this.harvesterInView();
    return { open: true };
  }
  /** seg000:401f-407b (landing at place si): [114E] = [1150] = si, [9A] = [98] = 0, the place becomes known (425b), [8] / [9] its area and number,
   * a fort is marked visited (+0A 0x10), the people move (2170), Paul's companions come with him (40c3), then [4] / [6] and [0B] / [0D].
   * In the page: 503c (shot on arrival) and the drawing (2dbf). The ending at map position 0x3002 (4072) is not reached from a place. */
  /** seg000:4d06 (every desert view, 37eb -> 37f1): [F6] = 1 when the last place [1150] is on Paul's cell ([4] = its +2), it has harvesters
   * ([4733] high = its +14h, set at 4df6), Paul stands on its row ([6] = its +4) and no further out than that count ([7] <= harvesters).
   * Gurney's and Chani's harvester lines read it. The page draws the harvester there (4d57, 4bdf, SN5 4d45). */
  harvesterInView() {
    const st = this.st, d = this.w(0x1150); st[0xf6] = 0; if (!d) return;
    const n = st[d + 0x14]; if (this.w(d + 2) === this.w(4) && n && st[6] === st[d + 4] && st[7] <= n) st[0xf6] = 1;
  }
  paulArrives(si, news = m => this.say(m)) {
    const st = this.st; this.extra.exposure = 0; this.setw(0x114e, si); this.setw(0x1150, si); this.setw(0x9a, 0); this.setw(0x98, 0); this.reveal(si, news);   // 401f: [4735] = 0
    this.place(si);   // MODEL: [11CE] / [4E] = the place Paul is at (the game takes it at 316a when the room's people are built, which ui troopLeaders does on every draw; here also on arriving. Earlier note: the call site was not found; 12 of 13 saves of the original have [11CE] = [1150] and [4E] its name bytes, and the lines that read [4E] - Gurney's hints, Chani's "the place where we met", Harah's "bringing me here" - speak of where Paul is)
    const dh = st[si + 8], bh = (si - 0x100) / 28 + 1, dx = dh << 8 | 1, bx = bh << 8 | 0x80;
    st[8] = dh; st[9] = bh; if (dh >= 0x20) st[si + 10] |= 0x10;
    this.peopleMove();
    const px = this.w(4), pb = this.w(6);   // 36ee: the people at Paul's position; 40c9: those with him (+0F 0x40) go with him
    for (let k = 0; k < 16; k++) { const p = 0xfd8 + 16 * k; if (this.w(p + 2) === pb && this.w(p) === px && (st[p + 15] & 0x40)) { this.setw(p, dx); this.setw(p + 2, bx); } }
    this.setw(4, dx); st[0xd] = st[0xb]; st[0xb] = 1; this.setw(6, bx);
  }
  /** seg000:2170: when Paul lands, the first 9 people not with him move: Duncan at the palace goes to room 4; one in the open goes to the nearest known place
   * (221d / 5344, +0F 4 when it is Paul's); one at the door of a sietch (room 1, area < 0x21, not Paul's, not +0A 2) goes in (room 2), and at the palace to their
   * own room (DS:144D by picture, Liet's 6 is room 10 before 0x24); one inside the palace (from person 5 on) to a random room (21fa). */
  peopleMove() {
    const st = this.st, ROOMS = [0x0a, 0x09, 0x08, 0x04, 0x06, 0x05, 0x05, 0x09, 0x02, 0x00, 0xff, 0x01, 0x00, 0x00, 0x01, 0xff];   // DS:144D
    for (let k = 0; k < 9; k++) {
      const p = 0xfd8 + 16 * k; if (st[p + 15] & 0x40) continue;
      let dl = st[p], dh = st[p + 1]; const bl = st[p + 2], bh = st[p + 3];
      if (p === 0x1008 && this.w(p + 2) === 0x180) { dl = 4; st[p] = dl; st[p + 1] = dh; }
      if (bl !== 0x80) { this.toNearest(p); continue; }
      if (dl === 1) {
        if (dh >= 0x21 || bh === st[9] || (st[0xe4 + 28 * bh + 10] & 2)) continue;
        st[p]++; if (bh !== 1) continue;
        const al = ROOMS[st[p + 14]] ?? 0; st[p] = al; st[p + 15] &= 0xfb; if (al === 6 && st[0x2a] < 0x24) st[p] = 0x0a;
      } else if (p >= 0x1028 && bh === 1) st[p] = this.palaceRoom();
    }
  }
  /** seg000:21fa: a room 2-12 at random (e3df), not 3 before phase 0x54, nor 6 or 11 before 0x24. */
  palaceRoom() { for (;;) { const al = this.randRange(10) + 2; if (this.st[0x2a] >= 0x54) return al; if (al === 3) continue; if (this.st[0x2a] >= 0x24) return al; if (al !== 11 && al !== 6) return al; } }
  /** seg000:221d: person p in the open goes to the nearest known place (5344: from its map position, the larger of the x distance's high byte and the y distance). */
  toNearest(p) {
    const st = this.st, dx = this.w(p), bx = this.w(p + 2); let bp = 0xffff, di = 0;
    for (let si = 0x100; this.w(si) !== 0xffff; si += 28) {   // 5344: to the table's end, 0xFFFF (cmp word ptr [si], 0ffh, sign-extended)
      if (st[si + 10] & 0x80) continue;
      const cx = Math.abs((this.w(si + 2) - dx) << 16 >> 16) & 0xffff, ax = Math.abs((this.w(si + 4) - bx) << 16 >> 16) & 0xffff;
      let c = cx >> 8; if (c < (ax & 255)) c = ax; if (c < bp) { bp = c; di = si; }
      if (si > 0x100 + 28 * 80) break;
    }
    if (!di) return;
    this.setw(p, st[di + 8] << 8 | 1); this.setw(p + 2, ((di - 0x100) / 28 + 1) << 8 | 0x80); if (((di - 0x100) / 28 + 1) === st[9]) st[p + 15] |= 4;
  }
  /** seg000:2e62 -> 3723 (drawing the view after a step in the open): [4735] loses its bit 7; from 20 steps, every 16 (20, 36, 52, 68...) the sun
   * (SUN.HSQ) shows for min(10, (steps - 20) / 16 + 1) x 256 timer ticks (wait_a_bit e387), and from 55 steps that moment is the collapse.
   * Returns { sun: units, collapse } or null. ([4735] lives outside the saved block: extra.exposure.) */
  exposure() {
    let v = this.extra.exposure ?? 0; if (!(v & 0x80)) return null; v &= 0x7f; this.extra.exposure = v;
    const a = v - 0x14; if (a < 0 || (a & 15)) return null;
    return { sun: Math.min(10, (a >> 4) + 1), collapse: v >= 0x37 };
  }
  /** seg000:3771-37a3, after the collapse (WORMSUIT, DEAD3 0e77) and 5 hours (0fd9): Paul is carried to the last place ([1150], 401f), inside it (dl 2, or
   * 10 at the palace; a village or fort stays outside), his companions with him (4057), [E7] + 1 (the "found unconscious" lines). */
  rescue(news = m => this.say(m)) {
    this.paulArrives(this.w(0x1150), news);
    let dx = this.w(4); const dh = dx >> 8; if (dh < 0x21) dx = dh << 8 | (dh === 0x20 ? 0x0a : 2);
    this.standAt(dx, this.w(6)); this.st[0xe7] = this.st[0xe7] + 1 & 255;
  }
  /** seg000:4057 (without 2dbf / the ending check): Paul's companions where he is go with him to (dx, bx) (40c3), then [4] = dx, [0D] = [0B], [0B] = dl, [6] = bx. */
  standAt(dx, bx) {
    const st = this.st, dl = dx & 255;
    const px = this.w(4), pb = this.w(6);
    for (let k = 0; k < 16; k++) { const p = 0xfd8 + 16 * k; if (this.w(p + 2) === pb && this.w(p) === px && (st[p + 15] & 0x40)) { this.setw(p, dx); this.setw(p + 2, bx); } }
    this.setw(4, dx); st[0xd] = st[0xb]; st[0xb] = dl; this.setw(6, bx);
  }
  /** seg000:1771: an event script (a cutscene: byte code at cs:ax, tools/eventscripts.py) starts: [477A] = ax, [4778] = 0 (no cast yet), [4774] + 1 and
   * [4776] = Paul's room [4] (and [46E0]) to come back to at its end (1736). The page plays it (ui.js runScript) and clears extra.script. */
  eventScript(ax) { this.extra.script = { pc: ax, cast: 0, back: this.st[4] }; }
  /** The chapter handlers (cs:11E9..121D), by the phase they start. */
  chapter(ph, news) {
    const st = this.st, reveal = list => list.forEach(d => this.reveal(d, news)), b = (a, v) => { st[a] = v & 255; };
    switch (0x11e7 + (ph >> 1)) {
      case 0x11e9: st[0x122a] = st[0x122a] - 1 & 255; reveal([0x218, 0x2dc]); b(0xfe8, 9); break;                        // 1011
      case 0x11eb: st[0x122e] &= 0x7f; break;                                                                                // 1027 (then 2ffb: the screen)
      case 0x11ed: st[0x124a] &= 0x7f; st[0x1247] &= 0x7f; this.setw(0x121d, 0xffff); this.eventScript(0x1321); break;     // 102f
      case 0x11ef: b(0xfd8, 5); b(0xfe8, 9); this.postCode(0x10b); break;                                                  // 1045 (101b)
      case 0x11f1: b(0xfd8, 10); reveal([0x34c, 0x368, 0x384]); break;                                                      // 1053
      case 0x11f5: st[0x1245] &= 0x7f; this.setw(0x1217, 0xffff); break;                                                    // 10a4 (then 2ffb)
      case 0x11f7: b(0xffb, 1); break;                                                                                       // 10b2
      case 0x11fb: reveal([0x800]); break;                                                                                   // 10b8
      case 0x11fd:                                                                                                           // 10be
        this.setw(0x1154, this.time); this.setw(0x1018, 0x2006); this.setw(0xff8, 0x2008); this.setw(0xffa, 0x180); b(0xfe8, 10); this.setw(0xfea, 0x180);
        this.setw(0x1201, 0x109); this.charismaUp(0x14); st[0x0a] |= 0x10; reveal([0x5ec, 0x5d0, 0x608, 0x640, 0x65c]); break;
      case 0x11ff: this.notice(4); this.postCode(0x1409); break;                                                            // 1103
      case 0x1201: if (st[0xfe8] !== 8) { b(0xfe8, 10); this.setw(0xfea, 0x180); } this.postCode(0x280a); break;          // 110f
      case 0x1203: b(0xfdb, 0xff); break;                                                                                    // 1127
      case 0x1207: st[0x1067] |= 2; break;                                                                                   // 112d
      case 0x1209: reveal([0x3d8]); break;                                                                                   // 1133
      case 0x120b:                                                                                                           // 1139
        this.charismaUp(10); this.eventScript(0x1313); st[0x1057] = (st[0x1057] | 0x10) & 0xfd; b(0x1178, st[0x28] + 2);
        reveal([0x3f4, 0x410, 0x3bc, 0x88c]); break;
      case 0x120d: st[0x1141] = st[0x1141] + 1 & 255; b(0xfe8, 2); this.setw(0xfea, 0x180); this.notice(0x105); break;     // 1166
      case 0x120f: st[0x0a] |= 0x40; this.charismaUp(0x28); b(0xfe8, 9); break;                                            // 117b
      case 0x1211: st[0x1259] &= 0x7f; this.setw(0x1211, 0xffff); break;                                                    // 1188 (then 2ffb)
      case 0x1213: st[0x0a] |= 0x20; this.eventScript(0x12fb); reveal([0x7e4, 0x790, 0x7ac, 0x854, 0x81c]); break;        // 1196
      case 0x1215: b(0x1038, 5); st[0x11d0] = st[0x11d0] + 12 & 255; this.setw(0x1156, (this.time >> 4) + 3); st[0x1141] = st[0x1141] + 1 & 255; break;   // 11b3
      case 0x1217: this.chaniFree(); break;                                                                                 // 11cb
      case 0x1219: this.feydTarget(); break;                                                                                 // 11e6 -> 1f13
    }
  }
  /** seg000:1f13: the place (from DS:0138 while its first byte < 8) with the largest +4 (signed, above -100) that is a fort the Harkonnens still hold (5d36: no carry) and has no Fremen attackers (5098);
   * [1048] / [104A] point there (40ae, state 3), [F2] its name bytes, and message 0x2B0A (Feyd) is posted. */
  feydTarget() {
    const st = this.st, s16 = v => v << 16 >> 16; let bx = -100, si = 0x100;
    for (let di = 0x138; ; ) {
      const ax = s16(this.w(di + 4));
      if (ax > bx && st[di + 8] >= 0x28 && !(st[di + 10] & 8) && this.fighters(di)[1] === 0) { bx = ax; si = di; }
      di += 28; if (st[di] >= 8) break;
    }
    if (bx === 0x9c) si = 0x100;   // NOTE: with no place found the game keeps the caller's si (not modelled: DS:0100)
    this.setw(0x1048, st[si + 8] << 8 | 3); this.setw(0x104a, ((si - 0x100) / 28 + 1) << 8 | 0x80);
    this.setw(0xf2, st[si] << 8 | st[si + 1]); this.postCode(0x2b0a);
  }
  /** seg000:6c46: in phases 0x2D-0x2F (and [0010] bit 0x10 clear), once Gurney is at a sietch ([473C]) where troops are training ([66], from 331e) the story moves to phase 0x30. */
  gurneyTrainers() {
    const st = this.st; if (st[0x2a] - 0x2d >>> 0 >= 3 || (this.w(0x10) & 0x10) || !this.gurneyAt) return;
    this.place(this.gurneyAt); if (st[0x66]) this.setPhase(0x30);
  }
  /** seg000:63f0 map_func_qq (the first hour of a day, after the troops): each place with a wind-trap (+0A 0x20) and under 250 water gains 1 + half the planted bytes
   * among the 6 map bytes from its own (+6) - 1, at most 250; then 65b6: 70 steps of a shift register (taps 0x402, kept in the game's code segment, so not in the save)
   * each turn the plants (0x10) in one column of map bytes (every 0x7FF from it) back into Atreides land (0x20). */
  mapDay() {
    const st = this.st; if (!this.plane) return;
    for (let s = 0x100; this.w(s) !== 0xffff; s += 28) {
      if (!(st[s + 10] & 0x20) || st[s + 0x1b] >= 0xfa) continue;
      let dx = 0; const i = this.w(s + 6) - 1 & 0xffff; for (let k = 0; k < 6; k++) if (this.mapFlag(i + k) === 0x10) dx++;
      st[s + 0x1b] = Math.min(0xfa, st[s + 0x1b] + (dx >> 1) + 1);
    }
    let si = this.extra.fade ?? 1;
    for (let n = 0; n < 0x46; n++) { si = si & 1 ? si >> 1 ^ 0x402 : si >> 1; for (let di = si; di < 0xc5f9; di += 0x7ff) if (this.mapFlag(di) === 0x10) this.setFlag(di, 0x20); }
    this.extra.fade = si;
  }
  /** seg000:bfe3: the shares of the land: [A2] Atreides (0x10 or 0x20) and [A4] Harkonnen (0x30), each x 65536 / 50290 x 100 / 65536 rounded; [A2] + 1. */
  landShares() {
    if (!this.plane) return; let any = 0, at = 0; for (let i = 0; i < 0xc5f9; i++) { const f = this.mapFlag(i); if (f) { any++; if (f !== 0x30) at++; } }
    const pct = n => { const q = Math.floor(n * 65536 / 0xc472) & 0xffff, p = q * 100; return (p >>> 16) + ((p & 0xffff) >= 0x8000 ? 1 : 0); };
    this.setw(0xa4, pct(any - at)); this.setw(0xa2, pct(at) + 1);
  }
  /** seg000:331e: the summary of sietch d the game keeps for the screens ([11CE] = d): [4D] area, [4E] its two name bytes, [50] its worm risk (DS:1141 by the second name),
   * [51] flags, [52] density, [54] water, [55-5B] equipment; the strengths (33be) and troop counts (34a5); [53] the equipment not carried by its troops (7f27);
   * [F7] which of Gurney, person 0x1028 and Chani are there (3385); the nearest places (5274). */
  place(d) {   // seg000:33ad (which of Gurney / 1028 / Chani are at the place -> [F7]); 3365 is its middle
    const st = this.st; this.setw(0x11ce, d);
    st[0x4e] = st[d + 1]; st[0x4f] = st[d]; st[0x50] = st[0x1141 + st[d + 1]]; st[0x51] = st[d + 10]; st[0x52] = st[d + 0x12]; st[0x54] = st[d + 0x1b]; st[0x4d] = st[d + 8];
    st.copyWithin(0x55, d + 0x14, d + 0x1b);
    this.forces(d); this.counts(d);
    const free = Array.from({ length: 7 }, (_, k) => st[d + 0x14 + k]);
    for (const o of this.listed(d)) for (let k = 0; k < 7; k++) if (st[o + 0x19] & (0x80 >> k) && free[k]) free[k]--;
    st[0x53] = free.reduce((a, v, k) => a | (v ? 0x80 >> k : 0), 0);
    st[0xf7] = 0;
    if (d !== this.w(0x1150)) { const bx = 0x80 | ((d - 0x100) / 28 + 1) << 8; for (const p of [0x1018, 0x1028, 0x1048]) if (this.w(p + 2) === bx) st[0xf7] |= st[p + 14] < 8 ? 1 << st[p + 14] : 0; }
    this.nearest(d);
  }
  /** seg000:5274: the nearest places to d (distance = the larger of |dx| / 256 and |dy|, as the game compares them): [CA] any, [D0] a known sietch, [D6] a hidden one
   * the story has reached (phase >= its +0B), [DC] a known fort, [E2] a hidden fort; each is distance, place, direction (5323: one of 8, from 5133); [11FD] = 0xDA + the direction of [D6]. */
  nearest(d) {
    const st = this.st, S = v => v << 16 >> 16, abs = v => (v & 0x8000 ? -v : v) & 0xffff, dx = this.w(d + 2), by = this.w(d + 4);
    for (const a of [0xca, 0xd0, 0xd6, 0xdc, 0xe2]) this.setw(a, 0xffff);
    for (let s = 0x100; this.w(s) !== 0xffff; s += 28) {   // cmp word [si], -1
      if (s === d) continue;
      let cx = abs(this.w(s + 2) - dx & 0xffff) >> 8; const ax = abs(this.w(s + 4) - by & 0xffff); if (cx < (ax & 255)) cx = ax;
      let bp; if (st[s + 8] >= 0x28) bp = st[s + 10] & 0x80 ? 0xe2 : 0xdc;
      else if (!(st[s + 10] & 0x80)) bp = 0xd0; else { if (st[0x2a] < st[s + 0xb]) continue; bp = 0xd6; }
      if (cx < this.w(bp)) { this.setw(bp, cx); this.setw(bp + 2, s); }
      if (cx < this.w(0xca)) { this.setw(0xca, cx); this.setw(0xcc, s); }
    }
    const dir = bp => this.dirFrom(dx, by, bp);
    dir(0xde); dir(0xe4); this.setw(0x11fd, dir(0xd8) + 0xda); dir(0xcc); dir(0xd2);
  }
  /** seg000:5323 -> 5133: the direction (0-7, from 0 north) from the point (dx, by) to the place whose pointer is at [bp]; stored at [bp+2]. */
  dirFrom(dx, by, bp) { const st = this.st, S = v => v << 16 >> 16, t = this.w(bp), cx = this.w(t + 4), di = this.w(t + 2);
      let bx = S(cx - by), ddx = S(di - dx); if (bx < -0x80 || bx >= 0x80) { bx >>= 1; ddx >>= 1; }   // 83 FB 80 = cmp bx,-80h (the listing prints 80h), then 81 FB 80 00
      bx = S((bx & 255) << 8); const ax = Math.abs(bx), c = Math.abs(ddx); let al;
      if (c >= ax) { if (c < 1) al = 0; else { al = Math.trunc(32 * bx / ddx) & 255; al = al + (ddx >= 0 ? 0x40 : 0xc0) & 255; } }
      else { al = Math.trunc(32 * ddx / bx) & 255; if (bx >= 0) al = al - 0x80 & 255; al = -al & 255; }
      const r = (al + 0x10 & 255) >> 5; st[bp + 2] = r; return r; }
  /** seg000:932e-936b (the Harkonnen captain's talk starts, person 0x0C, his troop o = [4768]): the troop's summary (31f6); with no place kept in the troop's +0C ([44] = 0)
   *  and a hidden fort within 30 ([E2], from the place summary) the troop's +0C = that fort ([E4]); [11CE] then becomes the fort ([44] or [E4], 331e: its Harkonnen troop
   *  count [61] is the "N troops there", and his action 8 at a146 clears its +0A bit 0x80, so it shows on the map) and [11FD] = 0xDA + its direction from Paul (5323). No fort within
   *  reach and nothing kept: the summary stays on Paul's place. */
  captainTalk(o) {
    const st = this.st; this.troopSummary(o);
    let bp = 0x44; if (!this.w(0x44)) { if (this.w(0xe2) >= 30) return; bp = 0xe4; this.setw(o + 0xc, this.w(0xe4)); }
    const [px, py] = this.mapPos(), dir = this.dirFrom(px, py, bp), d = this.w(bp);
    if (d >= 0x100) { this.place(d); this.setw(0x11fd, dir + 0xda); }
  }
  // ---- the Emperor's spice shipments (seg000:2090-2165, 22b1, 24a3-24ed, 2566-25dd) ----
  // b[0xbf] bits: 0x80 shipments running, 0x10 demand open, 0x20 demand read in the comms room, 0x01 the Emperor's answer is waiting,
  // 0x02/0x04/0x06 how far the stock covers the demand (Duncan's offers), 0x08 last load short, 0x40 last load generous.
  // w[0xbc] demand (x10 kg), b[0xbe] how pleased the Emperor is (128 = exactly what he asked), w[0x118d] the day the next demand comes,
  // b[0xc3] demands so far, b[0xcf] days until the next one, w[0xc0] the load Duncan is carrying to the comms room, b[0x11bb] doomed.
  /** The messages as the game keeps them, read from its own list each time (DS:1179, [C8] words: the low byte the sender 9 / 0x0A / 0x0B with bit 7 once
   * read, the high byte the message's number): unread in `inbox`, read in `seen`, each in the list's order. Nothing is kept beside it, so a save of the
   * original brings its messages with it. The Emperor's texts read [CF] when shown, as the game's interpolation does (no copy taken when posted). */
  get mail() {
    const st = this.st, inbox = [], seen = [];
    for (let k = 0; k < st[0xc8]; k++) { const lo = st[0x1179 + 2 * k], hi = st[0x117a + 2 * k], kind = lo & 0x3f;
      const m = { ax: hi << 8 | kind, k, ...(kind === 0x0b ? { n: 156 + hi, cf: st[0xcf], dem: this.w(0xbc) * 10 } : {}) }; (lo & 0x80 ? seen : inbox).push(m); }
    return { inbox, seen };
  }
  /** seg000:26da: a message waits in the comms room. The game's list at DS:1179 ([C8] entries, [C9] unread): a word each, the low byte the kind (0x0B the Emperor; bit 7 read),
   * the high byte its number; not listed twice; a full list loses its oldest (272f). From phase 0x38, unless Paul is in room 8, notice 0x201 says so. */
  post(m) { this.postCode((m.n - 156) << 8 | 0x0b, m); }
  /** 26da with any code: the low byte the person who sends it (9 the Baron, 0x0A Feyd, 0x0B the Emperor), the high byte the message ([24] when it is read). */
  postCode(ax, m = { ax }) {
    const st = this.st; let n = st[0xc8];
    for (let k = 0; k < n; k++) if (this.w(0x1179 + 2 * k) === ax) return;
    if (n >= 10) { st[0xc8]--; st.copyWithin(0x1179, 0x117b, 0x118d); this.setw(0x118b, 0); n = 9; }
    this.setw(0x1179 + 2 * n, ax); st[0xc8] = n + 1; st[0xc9] = st[0xc9] + 1 & 255;
    if (st[0x2a] >= 0x38 && st[0xb] !== 8) this.notice(0x201);
  }
  /** seg000:292f-2951: reading a message marks it (bit 7) and lowers [C9]; reading a demand (0x020B / 0x030B) sets [BF] bit 0x20. */
  mailRead(m) {
    const st = this.st, ax = m.ax ?? (m.n - 156) << 8 | 0x0b;
    for (let k = 0; k < st[0xc8]; k++) if (this.w(0x1179 + 2 * k) === ax) { st[0x1179 + 2 * k] |= 0x80; st[0xc9] = st[0xc9] - 1 & 255; break; }
    if ((ax & 0x3f) === 0x0b && ((ax >> 8) - 2 & 255) < 2) st[0xbf] |= 0x20;   // 2945-2951: an Emperor's message (kind 0x0B) number 2 or 3
  }
  // ---- notices (seg000:29ee / 29f0, 2a34, 2a51, 2a7f): up to 10 entries at DS:1190 (count), each the code word (low byte the line of script 0x84 by [EA], high byte the speaker: a person, or 0x0F a place's troop) and the place ----
  /** seg000:29f0 (29ee: no place): queued only while [000A] bit 1 is set, not twice; a full queue loses its oldest. */
  notice(ax, di = 0) {
    const st = this.st; if (!(st[0x0a] & 1)) return; let n = st[0x1190];
    for (let k = 0; k < n; k++) if (this.w(0x1191 + 4 * k) === ax && this.w(0x1193 + 4 * k) === di) return;
    if (n >= 10) { this.noticeDrop(); n = 9; }
    st[0x1190] = n + 1; this.setw(0x1191 + 4 * n, ax); this.setw(0x1193 + 4 * n, di);
  }
  /** seg000:2a34: the oldest notice goes ([118F] = 0 when none is left). */
  noticeDrop() { const st = this.st; if (!st[0x1190]) return; st[0x1190]--; if (!st[0x1190]) st[0x118f] = 0; st.copyWithin(0x1191, 0x1195, 0x11b9); st.fill(0, 0x11b5, 0x11b9); }
  /** seg000:2a51 / 2a7f: the notices matching fn go (talking to the speaker, entering the comms room drops code 1). */
  noticeRemove(fn) {
    const st = this.st, keep = []; for (let k = 0; k < st[0x1190]; k++) { const ax = this.w(0x1191 + 4 * k), di = this.w(0x1193 + 4 * k); if (!fn(ax, di)) keep.push([ax, di]); }
    if (keep.length === st[0x1190]) return; st[0x1190] = keep.length; keep.forEach(([ax, di], k) => { this.setw(0x1191 + 4 * k, ax); this.setw(0x1193 + 4 * k, di); }); st.fill(0, 0x1191 + 4 * keep.length, 0x1195 + 4 * keep.length);
  }
  /** The first notice waiting: { code, who, place }. */
  get nextNotice() { const st = this.st; if (!st[0x1190]) return null; const ax = this.w(0x1191); return { code: ax & 255, who: ax >> 8, place: this.w(0x1193) }; }
  /** seg000:20d2: the next demand: ([C3] x 150 + 100) x (224 + rand_masked 0-63) / 256; after a short load ([BE] < 128) x (511 - 2 x [BE]) / 256; 0xFFFF on overflow.
   * ([BF] bit 0x20, the demand read, is cleared only when a load is sent: 25b6.) */
  newDemand() {
    const st = this.st, n = st[0xc3]; st[0xc3] = n + 1 & 255;
    let dx = 0xffff, cx = n * 150;
    if (cx <= 0xffff && (cx += 100) <= 0xffff) { const p = (this.randMasked(0x3f) + 0xe0) * cx;
      if (p < 0x1000000) { dx = p >> 8 & 0xffff; if (st[0xbe] < 0x80) { const q = (0x100 + (~(st[0xbe] << 1) & 255)) * dx; dx = q >= 0x1000000 ? 0xffff : q >> 8 & 0xffff; } } }
    const be = st[0xbe]; this.setw(0xbc, dx); st[0xcf] = 0; st[0xbf] |= 0x90;
    this.post(this.emperor(be >= 0x80 ? 158 : 159)); this.say(`the Emperor demands ${dx * 10} kg of spice today`);
  }
  mood() { const b = this.st[0xbe]; return (b < 1) + (b < 0x40) + (b < 0x80) + (b < 0x90) + (b < 0xff); }   // loc_024d2: 0 delighted .. 5 betrayed
  /** seg000:20a4 (the hour-3 handler): the Emperor's day. [CF] the days left to the next demand ([118D] the day it comes); with a demand open each late day brings a harsher message
   * (table 2165 by days late and mood) until none is left or 4 days pass: game over ([46D9] = 7); a doomed House ([11BB]) is over at once.
   * The first demand comes with chapter 0x15 (1071 -> 2090). */
  shipmentDay() {
    const st = this.st; if (!(st[0xbf] & 0x80)) return;
    const ax = (this.time >> 4) - this.w(0x118d) & 0xffff;
    if (st[0xc2]) { if (ax) st[0xcf] = -ax & 255; return; }
    if (st[0xbf] & 0x10) {
      if (!ax) return; if (ax >= 4) return this.gameOver();
      const msg = [0, 0, 0, 0, 4, 5, 6, 0, 5, 6, 0, 0, 6, 0, 0][4 * ax + Math.min(2, this.mood())];
      if (!msg) return this.gameOver();
      this.post(this.emperor(156 + msg)); this.say(`the shipment is ${ax} day${ax > 1 ? 's' : ''} late`); return;
    }
    if (st[0x11bb]) return this.gameOver();
    if (!ax) this.newDemand(); else st[0xcf] = -ax & 255;
  }
  /** seg000:1dda (the hour-8 handler): with a demand open ([BF] 0x10), [0010] bit 8 clear, Paul not in room 8 and [00C2] = 0, message 0x30B reminds Paul of it. */
  demandReminder() {   // seg000:1de1 (hour 8: [10] & 8, [0B] = 8, [C2], message 0x30B)
    const st = this.st; if (!(st[0xbf] & 0x10) || (this.w(0x10) & 8) || st[0xb] === 8 || st[0xc2]) return;
    this.notice(0x30b); this.say('reminder: the Emperor\'s demand is still open');
  }
  /** seg000:1f64 (the hour-4 handler): a Harkonnen raid. Before phase 0x3C only from 7 days after [1154]; only on even days; not the day after a battle hour ([11BC], set by 739e); on a coin flip.
   * The target (2017): the known Fremen sietch furthest north (+4 below 100) not under attack and with no held troops, with Fremen troops other than prospectors,
   * and a Harkonnen fort within 30 (a hidden one first, 5274) other than record 011C that has Harkonnen troops and no Fremen attackers.
   * Up to two Harkonnen troops from that fort go there at once (84a6 + 8357, +3 = 0x8D), the place is under attack (+0A 2), its free troops turn to attacking (83fd), the people there get code 1.
   * When Paul is at that place (1ffa-2010) he is put in its room 1 with [0B] = 1 and the battle flag [2B] up (the page then shows the night attack: MASSIVE ATTACK / FIGHT FOR A WHOLE DAY). NOT PORTED: 5d50 (map marker). */
  raidHour() {
    const st = this.st;
    if (st[0x2a] < 0x3c) { const ax = this.time - this.w(0x1154); if (ax < 0x70) return; }
    if (this.time & 0x10) return;
    const skip = st[0x11bc]; st[0x11bc] = 0; if (skip) return;
    if (!this.coin()) return;
    let di = 0, bp = 0, bx = 100;
    for (let s = 0x100; st[s] < 8; s += 28) {
      if (st[s + 8] >= 0x20 || (st[s + 10] & 0x82) || bx <= (this.w(s + 4) << 16 >> 16)) continue;
      if (this.listed(s).some(o => this.w(o + 0x12) & 0x400)) continue;   // 1e24
      this.place(s); if (st[0x60] === st[0x63]) continue;
      let f = this.w(0xe4); if (this.w(0xe2) >= 0x1e) { if (this.w(0xdc) >= 0x1e) continue; f = this.w(0xde); }
      if (f === 0x11c) continue;
      const [h, a] = this.fighters(f); if (!h || a) continue;
      bx = this.w(s + 4) << 16 >> 16; di = s; bp = f;
    }
    if (!di) return;
    st[0xc4] = st[0xc4] + 1 & 255;
    for (let n = 0; n < 2; n++) {
      const o = this.listed(bp).find(q => st[q + 0x10] & 0x80); if (!o) break;
      const i = (o - 0x8aa) / 27; st[o + 3] = 0x8d; this.depart(i, { k: (di - 0x100) / 28, o: di }); st[o + 0x10] &= 0xef; this.arrive(i);
    }
    st[di + 10] |= 2; this.allAttack(di);
    const id = 0x80 | ((di - 0x100) / 28 + 1) << 8; for (let k = 0; k < 9; k++) { const r = 0xfd8 + 16 * k; if (this.w(r + 2) === id) { st[r] = 1; st[r + 1] = st[di + 8]; } }
    this.notice(di === this.w(0x8e0 + 4) ? 0x0f0d : 0x0f0c, di);   // 1fe7: 0x0D when troop 3 (the prospectors) is there
    if (this.w(6) === id) { this.setw(4, 1 | st[di + 8] << 8); st[0x0b] = 1; st[0x2b] = 1; this.extra.battleStart = true; this.battleTide(di); }   // 1ffa-2010: Paul is at the raided place: [4] = room 1 of its kind, [0B] = 1, [473B] |= 1, [2B] = 1, 6144
    this.say(`the Harkonnens attack ${this.sietchByPtr(di)?.name} from ${this.sietchByPtr(bp)?.name}`);
  }
  /** seg000:83fd -> 8403: every rallied troop at d still in the fight turns to attacking (6acb job 6); prospectors stop instead (7085). */
  allAttack(d) { const st = this.st; for (const q of this.rallied(d)) { if (st[q + 3] & 0x20) continue; const n = st[q + 3] & 15; if (n === 1) st[q + 3] |= 0x10; else if (n !== 6) this.setJobCode(q, 6); } }
  offers() {                                                 // loc_022b1: Duncan's four loads for the stock he has (all x10 kg)
    const st = this.st, have = this.w(0xa0), dem = this.w(0xbc), half = have >> 1, three = (have >> 1) + (have >> 2);
    st[0xbf] &= 0xf9;
    if (have < dem) return [have, three, half, three - half];
    if (have < dem + (dem >> 1)) { st[0xbf] |= 2; return [dem, have, three, half]; }
    if (have < 2 * dem) { st[0xbf] |= 4; return [dem, have, three, dem + (dem >> 1)]; }
    st[0xbf] |= 6; return [dem, have, dem + (dem >> 1), 2 * dem];
  }
  deliver(load) {                                            // loc_02566: the spice leaves from the comms room
    this.setw(0x1158, 0);                                    // 25d7
    const st = this.st, dem = Math.max(1, this.w(0xbc));
    load = Math.min(load, this.w(0xa0)); this.setw(0xa0, this.w(0xa0) - load); this.setw(0x1172, this.w(0x1172) + load & 0xffff);   // 2524 ([C0] stays: Duncan's lines after the scene read it (cond 152 / 155) and his 'the answer has just come' (a183 -> 24b0) clears it): [1172] counts the spice shipped today
    let be = Math.min(0x1ff, Math.floor(load * 256 / dem)) >> 1 || 1, ah = 0x40, add = 7;
    if (be >= 0xc0) ;
    else if (be > 0x80) add = 6;
    else if (be === 0x80) { ah = 0; add = 5; }
    else { ah = 8; add = 4; if (st[0xbf] & 8) be = 0; }      // a second short load in a row: the Emperor is betrayed
    st[0xbe] = be; st[0xbf] = ah | 0x80;
    const next = this.w(0x118d) + add + this.randMasked(st[0xc3] >> 1 & 3);   // 25c8
    this.setw(0x118d, next); st[0xcf] = Math.max(0, next - (this.day - 1));
    this.say(`shipment of ${load * 10} kg sent (${Math.round(be / 1.28)}% of the demand)`);
  }
  answer() {                                                 // loc_024b0: the Emperor's reply, after the load is sent
    this.setw(0xc0, 0);                                      // 24b3
    const m = this.mood(); this.st[0xbf] |= 1; if (m === 5) this.st[0x11bb]++;
    this.post(this.emperor(163 + m));
  }
  emperor(n) { return { n, cf: this.st[0xcf], dem: this.w(0xbc) * 10 }; }
  /** A spoken line's action (seg000:a055 -> table CS:A107 by the low nibble of the line's flags) for the parts that change the game's state, by the
   * speaker [47C4] = who. 1 / 2 / 7 (a1d0 / a1d6 / a1dc): the answer [47A5] = FF / 0 / 80 (outside the saved block: extra.answer), which "Come with
   * me" / "Stay here" and orders check after the reply (a1c4 sets FF first, a1e2 compares). 8 (a125): Jessica (1) widens Paul's reach (a186); the
   * Fremen guide (0x0C) makes the sietch at [11CE] known (+0A bit 7, without 425b's count). 15 (a172): Jessica [F5] + 1 (her remark on Paul's tired face
   * is said once); Duncan (3) before phase 0x10 sets his record's +0F bit 4 (24a3; from 0x10 on the Emperor's answer, which the page sends with the load).
   * The rest (3, 6, 11, 12, 14 in story.js; Duncan's, Stilgar's and the smuggler's trade and screens in the page) is handled elsewhere. */
  /** seg000:24ee: Duncan's answer ([9F] from ARGUE 3 / ACCEPT 1 / REFUSE 2) taken in, for the menu it came from - [476D] = 0 his offer of a
   *  shipment (a244), 1 a bill (a248): ACCEPT (or none) on an offer is the load he will carry ([C0] = [B4 + 2 x (([1A] - 1) & 3)], [1158] = FFFF);
   *  on a bill it is paid (2517: the vendor's +0E taken, [22] - 1, [A0] less it, [1172] more); REFUSE marks the bill refused (+2 bit 0x40),
   *  ARGUE 'later' (0x20); on an offer they do nothing. ([476D] is outside the saved block: extra.m476d.) */
  duncanAnswer() {
    const st = this.st, bill = !!this.extra.m476d, v = this.w(0x10b4), f = st[0x9f];
    if (f === 2) { if (bill) st[v + 2] = st[v + 2] & 0x9f | 0x40; return; }   // 2541
    if (f > 2) { if (bill) st[v + 2] = st[v + 2] & 0x9f | 0x20; return; }      // 252d
    if (!bill) { this.setw(0xc0, this.w(0xb4 + 2 * ((st[0x1a] - 1) & 3))); this.setw(0x1158, 0xffff); return; }   // 24fe-2510
    const ax = this.w(v + 0xe); this.setw(v + 0xe, 0); st[0x22] = st[0x22] - 1 & 255;   // 2517-2520
    this.setw(0xa0, this.w(0xa0) - ax & 0xffff); this.setw(0x1172, this.w(0x1172) + ax & 0xffff);   // 2524-2528
  }
  lineAction(a, who) {
    const st = this.st;
    if (a === 4 || a === 5) this.extra.m476d = a === 5 ? 1 : 0;   // a244 / a248: [476D] = 0 (the offers' menu) or 1 (a bill's); then [9F] = 0 (a24d)
    if (a === 1 || a === 2 || a === 7) this.extra.answer = a === 1 ? 0xff : a === 2 ? 0 : 0x80;
    else if (a === 3) { const p = st[0x2a]; this.eventScript(p < 0x14 ? 0x12f8 : p < 0x18 ? 0x134f : p < 0x30 ? 0x1370 : 0x12db); }   // a1f7 -> 1771: the script of the story's stage
    else if (a === 8 && who === 1) this.reachUp();
    else if (a === 8 && who === 0x0c) { const d = this.w(0x11ce); if (d) st[d + 10] &= 0x7f; }
    else if (a === 9 && who === 5) this.stilgarAttack();
    else if (a === 9 && who === 3) this.duncanAnswer();   // a157 -> 24ee (the table's action 9 = index 8)
    else if (a === 15 && who === 1) st[0xf5] = st[0xf5] + 1 & 255;
    else if (a === 15 && who === 3) { if (st[0x2a] < 0x10) st[0xff7] |= 0x10; else this.answer(); }   // a183 -> 24a3: before phase 0x10 a flag; from then on the Emperor's answer (24b0)
  }
  /** seg000:2d2c (Stilgar's action 9, after "Do you want to launch the attack now?" is accepted): [C2] + 1; the rallied military troops (job 4) with
   * kit bit 2 at the three places from DS:0138 (1258 -> 2d62), at most 7, set off for the place at DS:011C (84a6) and take their first steps (8308). */
  stilgarAttack() {
    const st = this.st; st[0xc2] = st[0xc2] + 1 & 255; const list = [];
    for (let di = 0x138, n = 0; n < 3; n++, di += 28) for (const o of this.rallied(di)) if (st[o + 3] === 4 && (st[o + 0x19] & 4)) list.push(o);
    for (const o of list.slice(0, 7)) { const i = (o - 0x8aa) / 27; this.depart(i, { k: (0x11c - 0x100) / 28, o: 0x11c }); this.walk(i, st[o + 0x19] & 0x40 ? 8 : 4); }
    this.say(`Stilgar: ${Math.min(7, list.length)} troops set off for the attack`);
  }
  /** a1c4 / a1e2: the answer is FF before the reply; the reply's action 2 or 7 changes it, and only FF is a yes. */
  askStart() { this.extra.answer = 0xff; }
  /** seg000:9f40 -> 1243: before Thufir (person 2) speaks with [C2] = 4: the men of the military troops (job 4) carrying kit bit 4 at the three
   *  places from DS:0138 (661d -> 1269: +1A added); 1000 or more moves [C2] to 5 */
  thufirCount() { const st = this.st; if (st[0xc2] !== 4) return; let men = 0;
    for (let di = 0x138, n = 0; n < 3; n++, di += 28) for (const o of this.rallied(di)) if (st[o + 3] === 4 && (st[o + 0x19] & 4)) men += st[o + 0x1a];
    if (men >= 1000) st[0xc2]++; }
  get answeredYes() { return (this.extra.answer ?? 0xff) === 0xff; }
  /** seg000:a186 (Jessica's action 8): with [0A] bit 1 the reach [1176] becomes -30 (no limit) and charisma + 40; otherwise from 1 it becomes 30 with
   * charisma + 10, and from more it grows by 20. [D5] = 0 from 100 on, else 0x80 - reach / 6. */
  reachUp() {
    const st = this.st; let ax;
    if (st[0x0a] & 2) { this.charismaUp(0x28); ax = 0xffce; }
    else { ax = this.w(0x1176); if (ax === 1) { this.charismaUp(10); ax = 10; } }
    ax = ax + 0x14 & 0xffff; this.setw(0x1176, ax);
    st[0xd5] = ax >= 0x64 ? 0 : 0x80 - Math.floor(ax / 6) & 255;
  }
  gameOver() { this.extra.gameOverEv = 7; this.say('game over: the shipments failed'); }   // 215f: [46D9] = 7, played by the main loop as every death (0d8e -> 0db0): DEAD.HNM, the event's line (phrase 0xBA + 7), the menu DS:20A2

  /** seg000:1d10 (the hour-15 handler 1dfe): on a coin flip every Harkonnen troop with 10-1990 men gains 10. */
  harkonnensGrow() { if (!this.coin()) return; const st = this.st; for (let o = 0x8aa; o < 0xfa0; o += 27) if ((st[o + 0x10] & 0x80) && (st[o + 0x1a] - 1 & 255) < 0xc7) st[o + 0x1a]++; }
  /** seg000:1c46: the daily update. [FF] the days in this phase ([FE] the phase seen), 1d66 (the people's rooms), 1e43 (the troops held), [D5] counts days once started,
   * [A6] the spice made today ([1172] shipped + stock - yesterday's stock [1170]) and against yesterday's ([AE]): [B0] up / [B2] down, 1cda (the Harkonnen forts and [A8]),
   * c02e ([AA] Fremen / [AC] Harkonnen men), bf26 (the figures' trends), and the smugglers' empty stock refilled. */
  dailyUpdate() {
    const st = this.st, ph = st[0x2a];
    if (st[0xfe] !== ph) st[0xff] = 0; st[0xfe] = ph; st[0xff] = st[0xff] + 1 & 255;
    this.peopleRooms(); this.holdEvent();
    const a = st[0xd5] + 1 & 255; if (a >= 2) st[0xd5] = a;
    const a0 = this.w(0xa0), was = this.w(0x1170); let ax = this.w(0x1172) + a0 & 0xffff; this.setw(0x1172, 0); this.setw(0x1170, a0);
    ax = ax >= was ? ax - was : 0; this.setw(0xa6, ax);
    const prev = this.w(0xae); this.setw(0xae, ax);
    if (prev >= ax) { this.setw(0xb2, prev - ax); this.setw(0xb0, 0); } else { this.setw(0xb2, 0); this.setw(0xb0, ax - prev); }
    this.harkonnenForts();
    this.menCount(); this.trends();
    let [lo, hi] = this.rand(), bx = lo | hi << 8;       // the smugglers (DS:10D8, 17 bytes each, while the first byte < 0x14) with flag 8: an item out of stock (+4..+8) whose +9..+0D has bit 7 gets 0-3
    for (let s = 0x10d8; ; ) {
      if (st[s + 2] & 8) for (let k = 4; k >= 0; k--) if (!st[s + 4 + k] && st[s + 9 + k] >= 0x80) { bx = (bx << 2 | bx >> 14) & 0xffff; st[s + 4 + k] = bx & 3; }
      s += 17; if (st[s] >= 0x14) break;
    }
  }
  /** seg000:1d66: each person at a sietch (byte 2 = 0x80, byte 3 its number) whose area byte (1) is not the sietch's (+8), or whose room (0) is past the rooms of that kind of place (table 1d35), goes back to room 1. */
  peopleRooms() {
    const st = this.st;
    for (let k = 0; k < 12; k++) { const r = 0xfd8 + 16 * k; if (st[r + 2] !== 0x80 || st[r + 3] === 0xff) continue;
      const bl = st[0xe4 + 28 * st[r + 3] + 8]; if (st[r + 1] === bl && st[r] <= (ROOMS[bl] ?? 0)) continue; st[r] = 1; st[r + 1] = bl; }
  }
  /** seg000:c02e: the land shares (bfe3), [A6] at least today's spice so far; [AA] the men (tens) in rallied Fremen troops, [AC] in Harkonnen troops, out-of-the-fight troops left out. */
  menCount() {
    this.landShares();
    const st = this.st, t = this.w(0xa0) + this.w(0x1172) & 0xffff, was = this.w(0x1170), ax = t >= was ? t - was : 0; if (ax >= this.w(0xa6)) this.setw(0xa6, ax);
    let f = 0, h = 0; for (let o = 0x8aa; st[o]; o += 27) { if (st[o + 3] & 0x20) continue; if (st[o + 0x10] & 0x80) h += st[o + 0x1a]; else if (!(st[o + 3] & 0x80)) f += st[o + 0x1a]; }
    this.setw(0xaa, f & 0xffff); this.setw(0xac, h & 0xffff);
  }
  /** seg000:bf26: the six figures [A4], [A2], [A8], [A6], [AC], [AA] against the last ones (DS:115E..): trend bytes DS:116A.. 1 up, 2 down, 3 the same (unless [115C] is today). NOT PORTED: the strings. */
  trends() {
    const st = this.st;
    [0xa4, 0xa2, 0xa8, 0xa6, 0xac, 0xaa].forEach((a, k) => { const v = this.w(a), old = this.w(0x115e + 2 * k); this.setw(0x115e + 2 * k, v);
      if (v !== old) st[0x116a + k] = v < old ? 2 : 1; else if (this.w(0x115c) !== (this.time & 0xfff0)) st[0x116a + k] = 3; });
  }
}

export async function loadGame(url) { return new Game(decodeSave(await (await fetch(url)).arrayBuffer()).state); }
