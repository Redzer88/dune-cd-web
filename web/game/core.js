// Dune remaster prototype: game state on top of the real save format (see docs/STATE.md), plus a simulation of the strategy layer.
// Everything here works on the decoded 0x1261-byte state area; nothing is invented that the saves do not already carry,
// except the ROUGH MODELS marked "MODEL" (daily update rules not yet decoded from seg000:6c6f).

export const FIRST = ['', 'Arrakeen', 'Carthag', 'Tuono', 'Habbanya', 'Oxtyn', 'Tsympo', 'Bledan', 'Ergsun', 'Haga', 'Cielago', 'Sihaya', 'Celimyn'];
export const LAST = ['', 'Atreides', 'Harkonnen', 'Tabr', 'Timin', 'Tuek', 'Harg', 'Clam', 'Tsymyn', 'Siet', 'Pyons', 'Pyort'];
export const JOBS = { 0: 'Spice Mining', 1: 'Spice Prospecting', 2: 'Search for Equipment', 4: 'Military Training', 5: 'Espionage', 6: 'Attacks', 8: 'Irrigation & Tree Care', 9: 'Bulb growing' };
export const SKILL = ['On trial', 'Novice', 'Average', 'Efficient', 'Skilled', 'Expert'];   // names from COMMAND1[208..213]; thresholds are a MODEL (ability >> 4)
export const skillName = a => SKILL[Math.min(5, a >> 4)];
export const HOURNAME = hr => hr < 2 ? 'dawn' : hr < 11 ? 'day' : hr < 13 ? 'dusk' : 'night';

export function decodeSave(buf) {
  const d = new Uint8Array(buf), marker = d[2], end = 2 + (d[4] | d[5] << 8), out = new Uint8Array(40000);
  let i = 6, o = 0;
  while (i < end) { if (d[i] === marker) { out.fill(d[i + 2], o, o + d[i + 1]); o += d[i + 1]; i += 3; } else out[o++] = d[i++]; }
  // the dialogue table (4496 bytes, with the game's said-marks) is saved 4600 bytes before the state block
  // the image starts with the map plane: bits 4-5 of every MAP byte (who holds that piece of land), two bits per byte, 0x317F bytes (seg000:b427 / b473)
  return { time: d[0] | d[1] << 8, state: out.slice(o - 0x1261, o), dlg: out.slice(o - 0x1261 - 4600, o - 0x1261 - 4600 + 4496), plane: out.slice(0, 0x317f) };
}

// seg000:00e7: how far a troop steps across per step at each row |y|: 65536 / (2 * the row's width in TABLAT), rounded (set from TABLAT by the page; 165 = the equator's until then)
let XSTEP = new Array(99).fill(165);
// DS:1141: the worm risk for harvesters, by the place's first name (index = sietch byte 0: 1 Arrakeen, 2 Carthag, 3 Tuono ... 12 Celimyn); compared with a random byte
const WORM = [0x03, 0x0d, 0x0f, 0x32, 0x64, 0x80, 0x28, 0x14, 0x28, 0x23, 0x32, 0x46, 0x80];
export function setRowWidths(widths, offsets = null) { XSTEP = widths.map(w => Math.floor(65536 / (2 * w)) + (w < 65536 % (2 * w) ? 1 : 0)); ROWW = widths; if (offsets) ROWOFF = offsets; }
// TABLAT (DS:4948): each row's start in MAP (word 0) and half its length (word 1); MAP.HSQ: the planet's bytes (low nibble the height), with row 0 at byte 25340 (DS:DCFE = start + 0x62FC)
let ROWW = null, ROWOFF = null, MAPH = null;
export function setMapBytes(m) { MAPH = m; }
/** seg000:b58b map_func: the MAP byte at map x (a word: the fraction of the way round) on row y; also the row's length. Sietch +6 holds this for its own place. */
export function mapIndex(x, y) { const a = Math.min(98, Math.abs(y)), bp = 2 * ROWW[a], p = bp * x, col = Math.floor(p / 65536) + (p >> 15 & 1); return [25340 + (y < 0 ? -ROWOFF[a] : ROWOFF[a]) + col, bp]; }

export class Game {
  constructor(state, dlg = null, plane = null) { this.st = Uint8Array.from(state); this.dlg = dlg ? Uint8Array.from(dlg) : null; this.plane = plane ? Uint8Array.from(plane) : null; this.log = []; this.extra = { queues: {}, prospectDays: {}, news: [], mv2: true, lists: true }; }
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
  troop(i) {            // i = 0-based index (id = i+1)
    const o = 0x8aa + 27 * i, r = this.st.subarray(o, o + 27), w = a => r[a] | r[a + 1] << 8;
    return { i, o, id: r[0], job: r[3], nib: r[3] & 15, atreides: i < 26, rallied: !(r[3] & 0x80), moving: !!(r[3] & 0x40), harkonnen: (r[3] & 0xfc) === 0x8c,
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
   * NOT PORTED: phase 0x4C when [28] reaches [1178] (set_game_phase). */
  rally(i) {
    const st = this.st, o = 0x8aa + 27 * i; if (!(st[o + 3] & 0x80) || (st[o + 0x10] & 0x80)) return false;
    st[0x28] = st[0x28] + 1 & 255; this.charismaUp(1); st[o + 3] = st[o + 3] & 0x20 | 2; this.jobStart(o); st[o + 0x14] = (this.time >> 4) & 255;
    const d = this.w(o + 4); if (d >= 0x100 && d < 0x100 + 28 * 70 && !st[d + 0xb]) { st[d + 0xb] = 2; this.holdRing(d, 0x20); }
    this.say(`troop ${st[o]} at ${this.sietchByPtr(d)?.name} rallied`); return true;
  }
  /** seg000:7b6a: Paul stops talking to a troop's leader: +10 keeps only bits 0x3F0, +12 loses 0x1A00, the start day (+14) is today. NOT PORTED: 1ebe (phase 0x64 for a released troop in phases 0x60-0x63). */
  endTalk(i) { const o = 0x8aa + 27 * i; this.setw(o + 0x10, this.w(o + 0x10) & 0x3f0); this.setw(o + 0x12, this.w(o + 0x12) & 0xe5ff); this.st[o + 0x14] = (this.time >> 4) & 255; }
  moveTroop(i, dests) {  // army/spice: one destination; prospectors: up to three (queue)
    const t = this.troop(i); const list = (Array.isArray(dests) ? dests : [dests]).filter(Boolean); if (!list.length || !t.rallied) return false;
    this.extra.queues[i] = list.slice(1).map(s => s.k); this.extra.prospectDays[i] = 0;
    this.say(`troop ${t.id} leaves ${t.at?.name} for ${list[0].name}`); this.depart(i, list[0]); return true;
  }
  /** seg000:84a6 / 84ca: a troop sets off for sietch d. One already walking just turns to the new place; one that sets off takes its first 7 steps at once. */
  depart(i, d) {
    const st = this.st, o = 0x8aa + 27 * i, p = 0x100 + 28 * d.k;
    if (st[o + 3] & 0x40) { st[o + 4] = p & 255; st[o + 5] = p >> 8; if ((st[o + 3] & 3) === 3) st[o + 3] &= 0xfc; return; }
    // NOT PORTED: 6ebf (the job figures of troops there), 7f75, 8461 (redraw)
    this.listRemove(o); const from = this.w(o + 4);
    if (st[o + 3] === 6) {
      if (st[from + 10] & 2) { const [h, f] = this.fighters(from); if (h && f - 1 <= 0) this.attackLost(from); }   // 84dc: the last attacker leaving a battle loses it
      if (st[d.o + 8] < 0x28 && !(st[d.o + 10] & 2)) this.lowerMotivation(i, 3);   // attackers sent to a place that is not a fort and not under attack lose heart
    }
    st[o + 4] = p & 255; st[o + 5] = p >> 8; st[o + 3] |= 0x40; st[o + 2] = 0;
    this.equipment(o, from, -1);                          // 7f75
    if (!(st[o + 0x10] & 0x10)) this.walk(i, 7);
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
  /** seg000:6b25: a job starts now (+0A the hour, +0C / +0E cleared: a prospector works out its hours again). Also used on arrival and on a new job (MODEL until 7f5f is decoded). */
  jobStart(o) { this.setw(o + 0xa, this.time); this.setw(o + 0xc, 0); this.setw(o + 0xe, 0); }
  /** seg000:8357: the troop stands on its sietch. At a Harkonnen-held fort or a place under attack (8387) it joins the troops there:
   * spies uncover a hidden place; alone there it has won (7429); otherwise every free troop there turns to attacking (8403).
   * Elsewhere attackers and spies become trainers (6ac5). NOT PORTED: troop 3's prospecting list (8347), 841f (equipment search), 5d44 (map refresh). */
  arrive(i) {
    const st = this.st, o = 0x8aa + 27 * i, d = this.w(o + 4), nib = st[o + 3] & 15;
    st.copyWithin(o + 6, d + 2, d + 6); this.extra.prospectDays[i] = 0;
    this.say(`troop ${st[o]} arrives at ${this.sietchByPtr(d)?.name}`);
    if ((st[d + 10] & 2) || (st[d + 8] >= 0x28 && !(st[d + 10] & 8))) {
      this.settle(o);
      if (nib === 5) { st[d + 10] &= 0x7f; return; }
      if (st[d + 9] === st[o]) return this.attackWon(d);
      for (const q of this.rallied(d)) { if (st[q + 3] & 0x20) continue; const n = st[q + 3] & 15; if (n === 1) st[q + 3] |= 0x10; else if (n !== 6) this.setJobCode(q, 6); }
      return;
    }
    if (nib === 5 || nib === 6) this.setJobCode(o, st[o + 3] & 0xfc);
    this.settle(o);
  }
  /** seg000:83bc: joins the sietch's troop list (851f), stops walking, its equipment is counted at the place (7f5f) and it takes up its job there (6ad4). NOT PORTED: 85cc (a full list), the figure on screen. */
  settle(o) {
    const st = this.st; this.listAdd(o, this.w(o + 4)); st[o + 3] &= 0xbf; this.equipment(o, this.w(o + 4), 1);
    if (st[o + 3] < 0x80) this.setJobCode(o, st[o + 3] & 15, true);
  }
  /** seg000:6acb / 6ad4: a troop takes job cl (the whole +3 byte): flags cleared, whether it can work (6c15), the job clock restarts (6b25),
   * and +12 notes the kind of work it has done (0x2000 spice, 0x4000 army, 0x8000 ecology) for 6d7b. force: 6ad4 (no check for the same job). */
  setJobCode(o, cl, force = false) {
    const st = this.st, d = this.w(o + 4);
    if (!force && (st[o + 3] & 15) === cl) return;
    if (cl === 8 && d === 0x7c8 && !st[d + 0x1a]) cl = 10;
    st[o + 3] = cl; st[o + 0x12] &= 0xcf; this.setw(o + 0x10, this.w(o + 0x10) & 0xfeff);
    const n = cl & 15, ok = n === 0 ? this.canMine(o, d) : n === 1 ? this.canWork(o, !(st[d + 10] & 0x41))
      : n === 8 ? this.canWork(o, !(this.w(o + 0x12) & 0x30) && st[d + 0x1b] >= 1 && !!(st[d + 10] & 0x20) && !!(st[o + 0x19] & 2)) : true;
    if (ok) this.setw(o + 0x10, this.w(o + 0x10) | 0x100);
    this.jobStart(o);
    if (st[o + 3] !== 2) this.setw(o + 0x12, this.w(o + 0x12) | (0x2000 << (n >> 2)) & 0xffff);
  }
  /** seg000:6c6f: every hour each troop, in order: held ones only walk; under 20 men it joins another troop (6d19); walking ones step; the others do their job, then 6d7b. */
  troopHour() {
    const st = this.st, g = this.w(0x101a); this.ecoWorked = false;   // [4737]
    this.gurneyAt = (g & 255) === 0x80 ? 0x100 + 28 * ((g >> 8) - 1 & 255) : 0;   // [473C] (outside the saved block): the sietch Gurney is at (person record DS:1018)
    for (let i = 0; i < 68; i++) { const o = 0x8aa + 27 * i;
      if (this.w(o + 0x12) & 0x430) {            // 6cd3: held troops (0x400: set by the story event 1e43 until Paul visits, 1eb1) still walk; with [00FA] set 0x30 is cleared and the others work
        if (st[o + 3] & 0x40) { this.walk(i, st[o + 0x19] & 0x40 ? 8 : 4); continue; }
        if (!st[0xfa]) continue; st[o + 0x12] &= 0xcf; if (this.w(o + 0x12) & 0x400) continue;
      }
      if (st[o + 0x1a] < 0x14 && this.merge(o)) continue;
      if (st[o + 3] & 0xa0) continue;
      if (st[o + 3] & 0x40) { this.walk(i, st[o + 0x19] & 0x40 ? 8 : 4); continue; }   // NOT PORTED: the troop Paul travels with ([1954]) is skipped
      const d = this.w(o + 4), nib = st[o + 3] & 15;
      if (nib === 0) this.mineHour(i, d); else if (nib === 1) this.prospectHour(i, d);
      else if (nib === 4) this.trainHour(o, d); else if (nib === 6) this.attackHour(o, d);
      else if (nib === 8) this.ecoHour(o, d); else if (nib === 9) this.windtrapHour(o, d); else if (nib === 10) this.bulbWait(o, d);
      // NOT PORTED: 72b0 espionage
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
  holdRing(d, f, r = this.st[d + 0xb]) { this.mapDisc(this.w(d + 2), this.w(d + 4) << 16 >> 16, r, 0x5d, i => { if (this.mapFlag(i) !== 0x10) this.setFlag(i, f); }); }
  /** seg000:6515: the planted land round d's centre (+0C, +0E, radius +0B), rows to +-86: Atreides land (0x20), and on low ground (height & 0x0E < 8) two bytes in eight
   * (the pattern 0x44 rotated) grow plants (0x10). A place inside loses its spice (+12 = 0); a Harkonnen fort inside is taken (7443). */
  plantRing(d) {
    const st = this.st; let pat = 0x44;
    const at = {}; for (let k = 0; k < 70; k++) { const e = 0x100 + 28 * k; if (st[e] === 0xff) break; at[this.w(e + 6)] = e; }   // 01a1 marks each place's byte (+6) with 0x40; 409a finds it
    this.mapDisc(this.w(d + 0xc), st[d + 0xe] << 24 >> 24, st[d + 0xb], 0x56, i => {
      if (this.mapFlag(i) === 0x10) return;
      const e = at[i]; if (e !== undefined) { st[e + 0x12] = 0; if (st[e + 8] >= 0x28 && !(st[e + 10] & 8) && e >= 0x138) { st[e + 10] &= 0x7f; this.attackWon(e); } }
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
  /** seg000:7f5f / 7f75: each piece of equipment the troop carries (+19 bits 0x80 harvester .. 0x02 bulbs) is counted at sietch d (+14 harvesters .. +1A bulbs): +1 arriving, -1 leaving (not below 0). */
  equipment(o, d, k) {
    if (d < 0x100 || d >= 0x100 + 28 * 70) return; const st = this.st, e = st[o + 0x19];
    for (let b = 0; b < 8; b++) if (e & (0x80 >> b)) { const a = d + 0x14 + b; if (k > 0) st[a] = st[a] + 1 & 255; else if (st[a]) st[a]--; }
  }
  /** seg000:6e20: the checks on the first hour of a new day ([46DE]) for a troop mining, training or tending plants at d:
   * a taken fort turns back into a sietch 2 days on ([27] + 1, the people there, 6dbb; meanwhile nothing else is checked); the place's land grows by one ring a day up to 12 (6cfc: not forts or villages, not planted);
   * after 8 days on the job (since +14) motivation - 1; and the first troop in the list checks whether the low-spirited miners there (motivation < 40) are of both kinds (+12 0x80 set and not):
   * then the troops there with motivation < 40 mining or training stop (+12 0x10, idle). NOT PORTED: message 0x302 (029f0). */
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
    this.say(`the troops at ${this.sietchByPtr(d)?.name} refuse to work`);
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
  listAdd(o, d) {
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
    for (let i = 0; i < 68; i++) { const o = 0x8aa + 27 * i, d = this.w(o + 4); if (!(d in keep) || (st[o + 3] & 0x40)) continue; if (!this.listed(d).includes(o)) this.listAdd(o, d); }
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
  forces(d) {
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
    for (let i = 0; i < 68; i++) { const o = 0x8aa + 27 * i, a = st[o + 3]; if (!(a & 0x40)) continue; if (((a & 3) === 3 ? this.w(o + 0xc) : this.w(o + 4)) === d) add(o); }
    st[0x91] = st[0x60] + st[0x7e] & 255; st[0x92] = st[0x61] + st[0x7f] & 255;
  }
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
   * At the Harkonnen palace (record 011C) the war is won: [00C2] + 1. NOT PORTED: 7317 (the battle shown where Paul is), the messages (071b2: 7 victory, 0x0A), the map ring (644e / 6447). */
  attackHour(o, d) {
    const st = this.st; st[0x11bc] |= 1;
    if (d === 0x11c) {
      st[0xc2]++; for (const q of this.rallied(d)) st[q + 3] = 4;
      for (;;) { const hk = this.listed(d).filter(q => st[q + 3] >= 0x80 && (st[q + 0x10] & 0x80)); if (!hk.length) break; hk.forEach(q => this.disband(q)); }
      if (this.plane) for (let i = 0; i < 0xc5f9; i++) if (this.mapFlag(i) === 0x30) { const s = 6 - 2 * (i & 3); this.plane[i >> 2] &= ~(1 << (s + 0)); }   // 73bf: land flag 0x30 -> 0x20
      this.say('the Harkonnen palace has fallen'); return;
    }
    const { h } = this.forces(d); if (!h) return this.attackWon(d);
    const [al] = this.rand();
    if (al < st[0x9c]) {                                  // 73ef: this troop strikes; its force is shared out over the Harkonnen troops there
      const [nh] = this.fighters(d); let a = this.strength(o); if (nh) a = Math.floor(a / nh); a &= 255;
      const dl = a === 255 ? 255 : a + 1; let kills = 0, alive = 0;
      for (const q of this.listed(d)) { if (!(st[q + 0x10] & 0x80)) continue; alive++;
        const k = this.blow(q, dl); kills += k; st[q + 0x1a] -= k; if (st[q + 0x1a] > 0) continue;
        st[q + 3] |= 0x20; st[q + 0x10] |= 0x10; alive--; if (!this.randMasked(3)) st[q + 0x19] &= 0xfb; }   // NOT PORTED: 7f75 (the equipment it leaves)
      this.setw(o + 0xc, this.w(o + 0xc) + kills & 0xffff);
      if (!alive) this.attackWon(d);
      return;
    }
    let dx = this.w(0x94); if (st[0x60]) dx = Math.floor(dx / st[0x60]);   // 751d: the Harkonnens strike back, their force shared by [60] (the Fremen troops counted where Paul last was: 331e)
    const k = this.blow(o, dx); this.setw(o + 0xe, this.w(o + 0xe) + k & 0xffff); st[o + 0x1a] -= k;
    if (st[o + 0x1a] > 0) return;
    st[o + 0x1a] = (this.randMasked(0x7f) & 255) + 0x1e;  // the troop falls back with what is left (30-157 men) and is out of the fight
    this.outOfFight(o); this.say(`troop ${st[o]} is beaten back at ${this.sietchByPtr(d)?.name}`);
    if (!this.fighters(d)[1]) this.attackLost(d);
  }
  /** seg000:668f: a Fremen troop is out of the fight (+3 0x20), loses its equipment, and Paul's charisma drops by 4 (6fb0). */
  outOfFight(o) { const st = this.st; if ((st[o + 3] & 0x20) || (st[o + 0x10] & 0x80)) return; st[o + 3] |= 0x20; st[o + 0x19] = 0; this.setw(o + 0xa, this.time); this.charismaDown(4); }
  /** seg000:6f78 increase_charisma_by_al: [29] + n (at most 200); each 4 points crossed raise every free troop's motivation (6f56). */
  charismaUp(n) { const st = this.st, old = st[0x29], nw = Math.min(200, old + n & 255); st[0x29] = nw; const k = ((nw & 0xfc) - (old & 0xfc) & 255) >> 2; if (k) this.allMotivation(k); }
  /** seg000:6fb0: [29] - n (at least 1); each 4 points crossed lower every free troop's motivation (6f93). */
  charismaDown(n) { const st = this.st, old = st[0x29], nw = old > n ? old - n : 1; st[0x29] = nw; const k = ((old & 0xfc) - (nw & 0xfc) & 255) >> 2; if (k) for (let i = 0; i < 68; i++) if (!(st[0x8aa + 27 * i + 3] & 0xa0)) this.lowerMotivation(i, k); }
  /** seg000:6f56: every free troop's motivation + n (at most 100). */
  allMotivation(n) { const st = this.st; for (let i = 0; i < 68; i++) { const o = 0x8aa + 27 * i; if (!(st[o + 3] & 0xa0)) st[o + 0x15] = Math.min(100, st[o + 0x15] + n); } }
  /** seg000:7429: no Harkonnen left fighting at d. A sietch is freed (+0A bit 2 cleared); a fort is taken (+0A bit 8, charisma +4, all troops' motivation +1, [115A], its Harkonnen troops change sides (75ea)).
   * The victors (75af) go to military training with +3 army skill and +4 motivation; the fallen Harkonnens leave (762a, one stays 1 time in 4). When at most one fort is left: [00C2] = 1 (1cda, 765e). */
  attackWon(d) {
    const st = this.st, fort = st[d + 8] >= 0x28;
    this.say(`${this.sietchByPtr(d)?.name}: the Harkonnens are beaten`);   // NOT PORTED: message 7 (071b2) when Paul is elsewhere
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
  /** seg000:1cda: the forts still held by the Harkonnens (5d36: +8 >= 0x28 and not taken, +0A bit 8); [00A8] their spice: the forts' density / 8, plus a random part. */
  harkonnenForts() {
    const st = this.st; let n = 0, cx = 0;
    for (let k = 0; k < 70; k++) { const d = 0x100 + 28 * k; if (st[d] === 0xff) break; if (st[d + 8] < 0x28 || (st[d + 10] & 8)) continue; n++; cx += st[d + 0x12] >> 3; }
    this.setw(0xa8, cx + this.randRange(cx >> 4) & 0xffff); return n;
  }
  /** seg000:74b6: the attack on d fails (no Fremen attacker left): a sietch falls to the Harkonnens and becomes a fort ([27] - 1); the Fremen there are out of the fight, Harkonnen troops stand down.
   * NOT PORTED: 5d44; at the place Paul is ([114E]) it only sets [46D9] = 6 (the battle screen). */
  attackLost(d) {
    const st = this.st; st[d + 10] &= 0xfd;
    if (d === this.w(0x114e)) { this.extra.battleScreen = 6; return; }   // [46D9] = 6 (outside the saved block)
    const was = st[d + 8] < 0x28; if (was) { st[d + 8] = (st[d + 8] & 7) + 0x28; st[0x27] = st[0x27] - 1 & 255; this.people(d, 3); }
    for (const o of this.listed(d)) { if (st[o + 0x10] & 0x80) st[o + 0x10] |= 0x10; else st[o + 3] |= 0x20; }
    this.holdRing(d, 0x30, 5);                            // 6447
    st[d + 10] &= 0xf6; this.say(was ? `${this.sietchByPtr(d)?.name} has fallen to the Harkonnens` : `the attack on ${this.sietchByPtr(d)?.name} has failed`);
  }
  /** seg000:1e43 (daily, phase 0x5C, from day [1156] on, Paul not at record 0x7C8): the free sietch (not a fort, not hidden, not record 0x2C0) with the most rallied troops at work (job < 8)
   * has all its rallied troops held (+12 |= 0x400, idle): [11DB] = that sietch, [00F8] counts them. NOT PORTED: message 8 (071b2 / 029f0). */
  holdEvent() {
    const st = this.st; if ((this.time >> 4) < this.w(0x1156) || st[0x2a] !== 0x5c || this.w(0x114e) === 0x7c8) return;
    let best = 0, n = 0;
    for (let k = 0; k < 70; k++) { const d = 0x100 + 28 * k; if (st[d] === 0xff) break; if (st[d + 8] >= 0x28 || (st[d + 10] & 0x80) || d === 0x2c0) continue;
      const c = this.stationed(d).filter(o => st[o + 3] < 8).length; if (c > n) { n = c; best = d; } }
    if (!best) return;
    this.setw(0x11db, best); st[0xf8] = st[0xf8] + 1 & 255;
    for (const o of this.stationed(best)) if (st[o + 3] < 0x80) { this.setw(o + 0x12, this.w(o + 0x12) | 0x400); st[o + 3] |= 0x10; }
    this.say(`the troops at ${this.sietchByPtr(best)?.name} stop working`);
  }
  /** seg000:1d9f -> 1e01 / 1eda (hourly, phase 0x5D): while Chani (person 7, record DS:1048: byte 2 = 0x80, byte 3 = sietch number) stays at a sietch with held troops,
   * [00F9] grows by 8 an hour; when it wraps (32 hours) the troops there go back to work (1eb1: +12 0x400 -> 0x800) and [11DB] moves to the next held sietch.
   * NOT PORTED: message 0x709, 011cb when none is left, the +16 at 9551. */
  releaseEvent() {
    const st = this.st, c = 0x1048; if (this.w(0x12) & 0x80 || st[0x2a] !== 0x5d || st[c + 14] !== 7 || st[c + 2] !== 0x80) return;
    const held = d => this.stationed(d).some(o => this.w(o + 0x12) & 0x400), d = 0xe4 + 28 * st[c + 3];
    st[c] = 2; if (!held(d)) return;
    st[0xf9] = st[0xf9] + 8 & 255; if (st[0xf9]) return;
    for (const o of this.stationed(d)) this.setw(o + 0x12, (this.w(o + 0x12) & 0xfbff) | 0x800);
    st[0xf8] = st[0xf8] - 1 & 255; this.say(`Chani: the troops at ${this.sietchByPtr(d)?.name} go back to work`);
    let next = 0; for (let k = 0; k < 70; k++) { const e = 0x100 + 28 * k; if (st[e] === 0xff) break; if (held(e)) { next = e; break; } }
    this.setw(0x11db, next);
  }
  /** seg000:e3cc rand: seed = seed * 0xCBD1 + 1; returns [al, ah] = [bits 8-15 of the new seed, bits 16-23 of the product]. The seed [D826] is not in the save, so it lives in extra. */
  /** seg000:e3b7 rand_masked: a second generator (seed [D824] x 0xE56D + 1), its two bytes masked with bx. */
  randMasked(bx) { const p = (this.extra.mseed ?? 0x1d2b) * 0xe56d, lo = (p + 1) & 0xffff; this.extra.mseed = lo; return ((lo >> 8) | (Math.floor(p / 65536) & 255) << 8) & bx; }
  /** seg000:e3df: a random number 0..bx from a third generator (seed [D828] x 0xCBD1 + 1), drawn again while above bx. */
  randRange(bx) { if (!bx) return 0; let m = 0; while (m < bx) m = m << 1 | 1; for (;;) { const p = (this.extra.qseed ?? 0x3b1d) * 0xcbd1, lo = (p + 1) & 0xffff; this.extra.qseed = lo; const ax = ((lo >> 8) | (Math.floor(p / 65536) & 255) << 8) & m; if (ax <= bx) return ax; } }
  rand() { const p = (this.extra.rseed ?? 0x2b1d) * 0xcbd1, lo = (p + 1) & 0xffff; this.extra.rseed = lo; return [lo >> 8, Math.floor(p / 65536) & 255]; }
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
      if (!(this.w(0) & 7)) { this.setw(o + 0x10, this.w(o + 0x10) | 0x8200); st[o + 3] |= 0x10; st[d + 10] |= 4; this.say(`troop ${t().id} at ${t().at?.name}: message 3`); } }   // NOT PORTED: the message itself (029f0)
    const [, ah] = this.rand(); if (WORM[st[d]] < ah) return;
    this.setw(o + 0x10, this.w(o + 0x10) | 0x4000);
    if (st[o + 0x19] & 0x40) return;                     // ornithopters keep watch
    const k = ah & 3;
    if (k === 1) { this.setw(o + 0x10, this.w(o + 0x10) | 0x2000); if (st[o + 0x1a] > 2) st[o + 0x1a] -= 2; this.say(`a worm attacks troop ${t().id}'s harvester: 20 men lost`); }
    else if (k === 2) { this.setw(o + 0x10, this.w(o + 0x10) | 0x200); st[o + 3] |= 0x10; this.say(`troop ${t().id} stops mining: a worm is near`); }
    else if (k === 3) { this.setw(o + 0x10, this.w(o + 0x10) | 0x1000); st[o + 0x19] &= 0x7f; st[d + 0x14] = st[d + 0x14] - 1 & 255; this.say(`a worm swallows troop ${t().id}'s harvester`); }   // NOT PORTED: message 6 (029f0)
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
    const q = this.extra.queues[i] ?? [];
    if (q.length) { const next = this.sietch(q.shift()); this.say(`prospectors head for ${next.name}`); this.depart(i, next); }   // the game keeps this list at [11D3] for troop 3 (84a6, 848f)
    else if (!(was & 0x10)) this.say(`troop ${st[o]} has finished prospecting ${this.sietchByPtr(d)?.name}`);   // NOT PORTED: message 0x0E (029f0)
  }

  // ---- time ----
  advanceHours(n) { for (let k = 0; k < n; k++) this.tick(); }
  tick() {
    this.setw(2, this.time + 1);                       // seg000:0fd9, then the hourly update 1b23: the daily update first, then the troops
    if ((this.time & 15) === 0) this.dailyUpdate();
    if (this.st[0xc2] < 7) { const c = this.w(0x11ce); this.releaseEvent(); this.troopHour();
      if ((this.time & 15) === 15) this.harkonnensGrow();
      if (c >= 0x100 && c < 0x100 + 28 * 70 && (c - 0x100) % 28 === 0) { this.forces(c); this.counts(c); } }   // 1b86: 331e for the place last looked at ([11CE]): its strengths and troop counts ([60] is used by 751d)           // 1b5e: no troop updates once [00C2] reaches 7. NOT PORTED: 1d9f world events before them, the hour handlers (1db3) after
  }
  // ---- the Emperor's spice shipments (seg000:2090-2165, 22b1, 24a3-24ed, 2566-25dd) ----
  // b[0xbf] bits: 0x80 shipments running, 0x10 demand open, 0x20 demand read in the comms room, 0x01 the Emperor's answer is waiting,
  // 0x02/0x04/0x06 how far the stock covers the demand (Duncan's offers), 0x08 last load short, 0x40 last load generous.
  // w[0xbc] demand (x10 kg), b[0xbe] how pleased the Emperor is (128 = exactly what he asked), w[0x118d] the day the next demand comes,
  // b[0xc3] demands so far, b[0xcf] days until the next one, w[0xc0] the load Duncan is carrying to the comms room, b[0x11bb] doomed.
  get mail() { return this.extra.mail ??= { inbox: [], seen: [] }; }
  post(text) { this.mail.inbox.push(text); this.extra.alert = 'A message has arrived in the palace.'; }
  startShipments() {                                         // story phase 0x15 (seg000:1086): the first demand comes at once
    if (this.st[0xbf] & 0x80) return; this.setw(0x118d, this.day - 1 & 0xffff); this.newDemand();
  }
  newDemand() {                                              // loc_020d2
    const n = this.st[0xc3]; this.st[0xc3] = n + 1 & 255;
    let dem = ((n * 150 + 100) * (224 + Math.floor(Math.random() * 64))) >> 8, be = this.st[0xbe];
    if (be < 0x80) dem = (dem * (511 - 2 * be)) >> 8;         // a short last load makes the next demand bigger (up to x2)
    this.setw(0xbc, Math.min(0xffff, dem)); this.st[0xcf] = 0; this.st[0xbf] |= 0x90; this.st[0xbf] &= ~0x20;
    this.post(this.emperor(be >= 0x80 ? 158 : 159)); this.say(`the Emperor demands ${dem * 10} kg of spice today`);
  }
  mood() { const b = this.st[0xbe]; return (b < 1) + (b < 0x40) + (b < 0x80) + (b < 0x90) + (b < 0xff); }   // loc_024d2: 0 delighted .. 5 betrayed
  shipmentDay() {                                            // loc_020a4, once a day
    const st = this.st; if (!(st[0xbf] & 0x80)) { if (st[0x2a] >= 0x15) this.startShipments(); return; }
    const day = this.day - 1, due = this.w(0x118d), late = day - due;
    if (st[0xc2]) { st[0xcf] = Math.max(0, due - day); return; }
    if (st[0xbf] & 0x10) {                                   // the demand is still open
      if (late <= 0) return;
      const msg = late < 4 ? [[4, 5, 6], [5, 6, 0], [6, 0, 0]][late - 1][Math.min(2, this.mood())] : 0;
      if (!msg) return this.gameOver();
      this.post(this.emperor(156 + msg)); this.say(`the shipment is ${late} day${late > 1 ? 's' : ''} late`);
      return;
    }
    if (st[0x11bb]) return this.gameOver();
    if (late >= 0) this.newDemand(); else st[0xcf] = -late;
  }
  offers() {                                                 // loc_022b1: Duncan's four loads for the stock he has (all x10 kg)
    const st = this.st, have = this.w(0xa0), dem = this.w(0xbc), half = have >> 1, three = (have >> 1) + (have >> 2);
    st[0xbf] &= 0xf9;
    if (have < dem) return [have, three, half, three - half];
    if (have < dem + (dem >> 1)) { st[0xbf] |= 2; return [dem, have, three, half]; }
    if (have < 2 * dem) { st[0xbf] |= 4; return [dem, have, three, dem + (dem >> 1)]; }
    st[0xbf] |= 6; return [dem, have, dem + (dem >> 1), 2 * dem];
  }
  deliver(load) {                                            // loc_02566: the spice leaves from the comms room
    const st = this.st, dem = Math.max(1, this.w(0xbc));
    this.setw(0xa0, this.w(0xa0) - Math.min(load, this.w(0xa0))); this.setw(0xc0, 0);
    let be = Math.min(0x1ff, Math.floor(load * 256 / dem)) >> 1 || 1, ah = 0x40, add = 7;
    if (be >= 0xc0) ;
    else if (be > 0x80) add = 6;
    else if (be === 0x80) { ah = 0; add = 5; }
    else { ah = 8; add = 4; if (st[0xbf] & 8) be = 0; }      // a second short load in a row: the Emperor is betrayed
    st[0xbe] = be; st[0xbf] = ah | 0x80;
    const next = this.w(0x118d) + add + Math.floor(Math.random() * ((st[0xc3] >> 1 & 3) + 1));
    this.setw(0x118d, next); st[0xcf] = Math.max(0, next - (this.day - 1));
    this.say(`shipment of ${load * 10} kg sent (${Math.round(be / 1.28)}% of the demand)`);
  }
  answer() {                                                 // loc_024b0: the Emperor's reply, after the load is sent
    const m = this.mood(); this.st[0xbf] |= 1; if (m === 5) this.st[0x11bb]++;
    this.post(this.emperor(163 + m));
  }
  emperor(n) { return { n, cf: this.st[0xcf], dem: this.w(0xbc) * 10 }; }
  gameOver() { this.extra.over = 'The Emperor has lost patience with House Atreides. The Sardaukar are coming: the game is over.'; this.say('game over: the shipments failed'); }

  /** seg000:1d10 (the hour-15 handler 1dfe): on a coin flip every Harkonnen troop with 10-1990 men gains 10. */
  harkonnensGrow() { if (!this.coin()) return; const st = this.st; for (let o = 0x8aa; o < 0xfa0; o += 27) if ((st[o + 0x10] & 0x80) && (st[o + 0x1a] - 1 & 255) < 0xc7) st[o + 0x1a]++; }
  dailyUpdate() {
    this.shipmentDay();
    this.holdEvent();                                    // 1c46 -> 1e43 (NOT PORTED: 1cda, 1d66)
    // mining, prospecting, training, attacks and ecology all run every hour now (troopHour)

  }
}

export async function loadGame(url) { return new Game(decodeSave(await (await fetch(url)).arrayBuffer()).state); }
