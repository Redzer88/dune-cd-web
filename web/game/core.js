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
export function setRowWidths(widths) { XSTEP = widths.map(w => Math.floor(65536 / (2 * w)) + (w < 65536 % (2 * w) ? 1 : 0)); }

export class Game {
  constructor(state, dlg = null, plane = null) { this.st = Uint8Array.from(state); this.dlg = dlg ? Uint8Array.from(dlg) : null; this.plane = plane ? Uint8Array.from(plane) : null; this.log = []; this.extra = { queues: {}, prospectDays: {}, news: [], mv2: true }; }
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
    this.setTroop(i, { job: nib === 0 ? 0 : nib | (nib === 8 ? 0 : 0), startDay: this.day });
    this.say(`troop ${t.id} at ${t.at?.name} now: ${JOBS[nib] ?? nib}`); return true;
  }
  rally(i) { const t = this.troop(i); if (t.rallied) return false; this.setTroop(i, { job: 0, startDay: this.day, motivation: Math.max(t.motivation, 30) }); this.st[0x28]++; this.st[0x29] = Math.min(200, this.st[0x29] + 1); this.say(`troop ${t.id} at ${t.at?.name} rallied`); return true; }
  moveTroop(i, dests) {  // army/spice: one destination; prospectors: up to three (queue)
    const t = this.troop(i); const list = (Array.isArray(dests) ? dests : [dests]).filter(Boolean); if (!list.length || !t.rallied) return false;
    this.extra.queues[i] = list.slice(1).map(s => s.k); this.extra.prospectDays[i] = 0;
    this.say(`troop ${t.id} leaves ${t.at?.name} for ${list[0].name}`); this.depart(i, list[0]); return true;
  }
  /** seg000:84a6 / 84ca: a troop sets off for sietch d. One already walking just turns to the new place; one that sets off takes its first 7 steps at once. */
  depart(i, d) {
    const st = this.st, o = 0x8aa + 27 * i, p = 0x100 + 28 * d.k;
    if (st[o + 3] & 0x40) { st[o + 4] = p & 255; st[o + 5] = p >> 8; if ((st[o + 3] & 3) === 3) st[o + 3] &= 0xfc; return; }
    // NOT PORTED: 6ebf and 858c (the troop leaves its sietch's troop list), 074b6 (an attacking troop leaving a battle), 7f75, 8461 (redraw)
    if ((st[o + 3] & 0x4f) === 6 && st[d.o + 8] < 0x28 && !(st[d.o + 10] & 2)) this.lowerMotivation(i, 3);   // attackers sent to a place that is not a fort and not under attack lose heart
    st[o + 4] = p & 255; st[o + 5] = p >> 8; st[o + 3] |= 0x40; st[o + 2] = 0;
    if (!(st[o + 0x10] & 0x10)) this.walk(i, 7);
  }
  /** seg000:6f93 decrease_troop_motivation. NOT PORTED: below 5 it is held at 4 and 7085 + [+12] |= 0x20 follow. */
  lowerMotivation(i, n) { const o = 0x8aa + 27 * i; this.st[o + 0x15] = Math.max(0, this.st[o + 0x15] - n); if (this.st[o + 0x15] < 5) { this.st[o + 0x15] = 4; this.st[o + 0x12] |= 0x20; } }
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
  /** seg000:8357 / 83bc: the troop stands on its sietch and stops walking.
   * NOT PORTED: 851f (joins the sietch's troop list, slot +2), 85cc, 7f5f, 6ad4 (job figure), 5d36 (a Harkonnen-held place: 6ac5 / 841f),
   * 5d44 (spies reveal a hidden sietch), 661d + 8403 and 7429 (meeting the troops already there), 7085 (prospectors start). */
  arrive(i) {
    const st = this.st, o = 0x8aa + 27 * i, d = this.w(o + 4);
    st.copyWithin(o + 6, d + 2, d + 6); st[o + 3] &= 0xbf;
    const t = this.troop(i); this.setTroop(i, { startDay: this.day }); this.extra.prospectDays[i] = 0;   // MODEL: the start day (7f5f not decoded)
    this.say(`troop ${t.id} arrives at ${t.at?.name}`);
  }
  /** seg000:6c6f, the part that is ported: every hour each walking troop moves (skipped: +12 bits 0x430, not rallied, +3 bit 0x20). */
  troopHour() {
    const st = this.st;
    for (let i = 0; i < 68; i++) { const o = 0x8aa + 27 * i;
      if (this.w(o + 0x12) & 0x430) continue; if (st[o + 3] & 0xa0) continue;
      if (st[o + 3] & 0x40) this.walk(i, st[o + 0x19] & 0x40 ? 8 : 4);
    }
  }

  // ---- time ----
  advanceHours(n) { for (let k = 0; k < n; k++) this.tick(); }
  tick() {
    this.setw(2, this.time + 1);                       // seg000:0fd9, then the hourly update 1b23: the daily update first, then the troops
    if ((this.time & 15) === 0) this.dailyUpdate();
    this.troopHour();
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

  dailyUpdate() {
    const day = this.day, T = this.troops;
    this.shipmentDay();
    let output = 0;
    for (const t of this.troops.filter(t => t.atreides && t.rallied && !t.moving)) {
      const s = t.at; if (!s) continue;
      if (t.nib === 0 && s.prospected && s.density > 0) {                   // spice mining (needs the field prospected; density depletes while mined)
        const y = this.yieldOf(t); output += y;
        this.setTroop(t.i, { output: t.output + y });
        const o = s.o; this.st[o + 18] = Math.max(0, s.density - (y > 6 ? 2 : 1) * 1);   // MODEL: about 1.3 density per day per miner (Carthag-Tuek 52 -> 34 in 14 days)
        this.setTroop(t.i, { motivation: t.motivation + (y ? 0 : 0) });
      } else if (t.nib === 1) {                                              // prospecting: 3 days per field, then next in the queue
        const d = this.extra.prospectDays[t.i] = (this.extra.prospectDays[t.i] ?? 0) + 1;
        if (d >= 3) {
          this.st[s.o + 10] |= 0x40; this.say(`${s.name} prospected (density ${s.density})`); this.extra.prospectDays[t.i] = 0;
          const q = this.extra.queues[t.i] ?? []; if (q.length) { const next = this.sietch(q.shift()); this.depart(t.i, next); this.say(`prospectors head for ${next.name}`); }
        }
      } else if (t.nib === 8) {                                              // ecology (seg000:7693): needs a wind-trap, some water and bulbs
        const o = s.o, st = this.st, bulbs = s.inv.bulbs > 0 || this.extra.equip?.[t.i]?.bulbs > 0;
        if (!(st[o + 10] & 0x20) || st[o + 27] < 1 || !bulbs) continue;
        if (!(st[o + 10] & 1)) {   // the first step: the place is marked as vegetated, its spice density drops to 0 and an area of radius 4 starts round it
          st[o + 10] |= 1; st[o + 18] = 0; st[o + 12] = st[o + 2]; st[o + 13] = st[o + 3]; st[o + 14] = st[o + 4]; st[o + 11] = 4;
          this.say(`vegetation starts at ${s.name}`);
        } else {   // then the progress byte grows by a quarter of the troop's ecology skill (at least 1); each overflow grows the area, uses 12 water and raises the skill
          const prog = st[o + 15] + Math.max(1, t.abil[2] >> 2); st[o + 15] = prog & 255;
          if (prog > 255) {
            this.setTroop(t.i, { abil: [null, null, Math.min(95, t.abil[2] + 1)] });
            if (st[o + 27] < 12) { st[o + 27] = 0; this.setTroop(t.i, { job: 0x03, startDay: day }); this.say(`troop ${t.id} at ${s.name} has no water left for the plants`); }
            else { st[o + 27] -= 12; if (st[o + 11] < 12) st[o + 11]++; this.say(`vegetation spreads round ${s.name} (radius ${st[o + 11]})`); }
          }
        }
      } else if (t.nib === 4) {                                              // military training: ability grows, morale drifts to 60 (Gurney present x2)
        const gain = this.extra.gurneyAt === s.k ? 2 : 1;
        this.setTroop(t.i, { abil: [null, t.abil[1] + gain], motivation: t.motivation + Math.sign(60 - t.motivation) });
      }
    }
    // spice stock: output units are 10 kg-ish per day (MODEL; the day-27 -> 29 saves show +100 kg for a production of 30)
    this.spice += Math.round(output * 1.6);
    // Harkonnens grow slowly (+285 men/day observed)
    const hk = this.troops.filter(t => t.harkonnen && t.men < 2500); if (hk.length) { const t = hk[(day * 7) % hk.length]; this.setTroop(t.i, { men: t.men + 280 }); }
    this.extra.lastOutput = output;
  }
}

export async function loadGame(url) { return new Game(decodeSave(await (await fetch(url)).arrayBuffer()).state); }
