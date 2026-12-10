// The smugglers' trade and Duncan's bills, from the game's own code (seg000:2239-2570), on the saved state.
//
// Vendor table at DS:10D8, 17 bytes per vendor, ended by 0xFF; one vendor per smuggler village (id = the village's first name byte):
//   +0 id  +1 stubbornness (how many haggles he allows)  +2 flags (0x08 visited, 0x20 bill answered "later", 0x40 bill refused)
//   +3 day of the last visit  +4..+8 stock of the five items  +9..+0D prices (low 7 bits, times 2, in units of 10 kg)
//   +0E,0F the bill you owe him (word, units of 10 kg)  +10 day the bill was made
// Items 0-4 = spice-harvester, orni, krys, laser-guns, weirding modules (the sietch equipment bytes +0x14..+0x18).
// Working variables the dialogue conditions read: [9D] current price, [9E] haggle step, [9F] answer (1 deal/pay, 2 refused, 3 later),
// [1A] offers so far, [1C] flags and w[20] amount and [1F] bill age and [1D] stubbornness of the vendor being discussed,
// [1E] days since the last visit, [11F1] current item (+0xE8), [10B4] vendor, [114E] the village record, [22] vendors with unpaid bills.
export const ITEMS = ['a spice-harvester', 'an orni', 'some krys', 'several laser-guns', 'weirding modules'];
const V0 = 0x10d8, VS = 17;
const w16 = (st, o) => st[o] | st[o + 1] << 8;
const put16 = (st, o, v) => { st[o] = v & 255; st[o + 1] = v >> 8 & 255; };
const day = g => (g.time >> 4) & 255;
// the game's own generator (rand_masked, seg000:... seed [D824+], core.randMasked): bx = the mask, as 2390 / 2466 / 2445 pass it (3, 3, 7)
const rand = (g, n) => g.randMasked(n - 1);

export const vendorList = st => { const o = []; for (let p = V0; st[p] !== 0xff && o.length < 16; p += VS) o.push(p); return o; };
export const vendorOf = (st, id) => vendorList(st).find(p => st[p] === id) ?? -1;
export const itemNow = st => (w16(st, 0x11f1) - 0xe8) & 255;

/** loc_0235f: make the vendor v the one being discussed. */
export function loadBill(g, v) {
  const st = g.st; put16(st, 0x10b4, v); st[0x1c] = st[v + 2];
  const bill = w16(st, v + 0xe); put16(st, 0x20, bill); st[0x1f] = bill ? (day(g) - st[v + 0x10]) & 255 : 0; st[0x1d] = st[v + 1];
}

/** loc_02318: arriving at a smuggler's (village record k). Returns false when the village has no vendor. */
export function beginVisit(g, k) {
  const st = g.st, rec = 0x100 + 28 * k, v = vendorOf(st, st[rec]); if (v < 0) return false;
  loadBill(g, v);
  let since = (day(g) - st[v + 3]) & 255;
  if (!(st[v + 2] & 8)) { since = 1; st[v + 2] |= 8; }
  st[0x1e] = since; st[0x9d] = 0;
  const n = st[0x1141] || 5; put16(st, 0x11f1, 0xe8 + ((st[0] & 7) % n)); st[0x9f] = 0; put16(st, 0x114e, rec);
  return true;
}

/** Action 8 of the smuggler (seg000:2388 -> 23ae-23d4): the next item he has in stock and its price; false when the scan fails. The scan starts after the item just discussed
 *  and walks on (23ae: inc ax; 23af: wrap at [1141] with the `loop` counter cx = 2, so the SECOND wrap gives up, 23b9 -> 23bb ret): it passes every item including the current one
 *  again, so a smuggler whose only stock is the item you just refused or argued offers it again (checked in the emulator, tools/emu_trade.sh; pass 6 restored this: an edit of
 *  3 December ('a refused lone item ends the smuggler's offers') had replaced it with a rule of ours). The game's own text for 9F = 2 and the talk's exits are in the dialogue script. */
export function nextOffer(g) {
  const st = g.st, v = w16(st, 0x10b4), n = st[0x1141] || 5;
  st[0x9e] = rand(g, 4); st[v + 3] = day(g); st[0x1a] = 0;
  let a = itemNow(st), wraps = 2;
  for (;;) {
    a++;
    while (a >= n) { a -= n; if (--wraps === 0) return false; }
    if (st[v + 4 + a] !== 0) { put16(st, 0x11f1, a + 0xe8); st[0x9d] = ((st[v + 9 + a] & 0x7f) << 1) & 255; return true; }
  }
}

/** ACCEPT (loc_02426 -> 023e6): the sale. The bill grows, the vendor's stock drops, the item lands at this village. */
export function accept(g) {
  const st = g.st, v = w16(st, 0x10b4), p = st[0x9d], a = itemNow(st);
  st[v + 2] &= 0x9f; st[0x9d] = 0; put16(st, 0x20, w16(st, 0x20) + p);
  const nb = (w16(st, v + 0xe) + p) & 0xffff; put16(st, v + 0xe, nb); if (p === nb) st[0x22]++;
  st[v + 0x10] = day(g); st[v + 4 + a]--; st[w16(st, 0x114e) + 0x14 + a]++;
  st[0x9f] = 1; st[0x1a]++;
}
/** ARGUE (loc_02453): a quarter of the time he calls it his final price, otherwise 12.5 percent off while his patience lasts. */
export function argue(g) {
  const st = g.st, v = w16(st, 0x10b4), r = rand(g, 4);
  if (r === 0) st[0x9e] |= 0x10;
  else {
    st[0x9e] = (st[0x9e] + 1) & 3;
    if (((r & 1) + st[0x1a]) < st[v + 1]) st[0x9d] -= st[0x9d] >> 3; else st[0x9d] = 0;
  }
  st[0x9f] = 3; st[0x1a]++;
}
/** REFUSE (loc_02431): usually he withdraws the offer; one time in eight it becomes his final price. */
export function refuse(g) {
  const st = g.st;
  if (rand(g, 8) === 0) { st[0x9e] |= 0x10; st[0x9f] = 3; } else { st[0x9d] = 0; st[0x9f] = 2; }
  st[0x1a]++;
}

/** Action 8 of Duncan (loc_02239): find the oldest unanswered bill, else the next one in turn, and make it the current one. */
export function loadOldestBill(g) {
  const st = g.st, list = vendorList(st); st[0x9f] = 0; put16(st, 0x20, 0); st[0x1a] = 0; if (w16(st, 0xa0)) st[0x9f] = 3;
  let best = -1, dl = 0;
  for (const v of list) if (w16(st, v + 0xe) && !(st[v + 2] & 0x60)) { const age = (day(g) - st[v + 0x10]) & 255; if (age > dl) { dl = age; best = v; } }
  if (dl > 0) { loadBill(g, best); put16(st, 0x11f7, st[best]); return; }
  let si = w16(st, 0x113f) || V0;
  for (let i = 0; i < list.length; i++) { si = list[(list.indexOf(si) + 1) % list.length]; if (w16(st, si + 0xe)) { put16(st, 0x113f, si); loadBill(g, si); put16(st, 0x11f7, st[si]); return; } }   // 22a3-22ad: and [11F7] = the vendor's number
}
/** Duncan's three answers (loc_024ee): 1 pay now, 2 refuse ("I hope he'll wait"), 3 later. The answer is only noted first: the game
 *  settles it when Duncan has said his reply (action 9), so the reply's own conditions still see the open bill. */
export function billAnswer(g, which) { g.st[0x9f] = which; }
export function billSettle(g) {
  const st = g.st, which = st[0x9f], v = w16(st, 0x10b4);
  if (which === 1) { const amt = w16(st, v + 0xe); put16(st, v + 0xe, 0); st[v + 2] &= 0x9f; st[0x22] = (st[0x22] - 1) & 255; put16(st, 0xa0, Math.max(0, w16(st, 0xa0) - amt)); put16(st, 0x1172, w16(st, 0x1172) + amt); }
  else if (which === 2 || which === 3) st[v + 2] = (st[v + 2] & 0x9f) | (which === 2 ? 0x40 : 0x20);
}
/** A vendor who is owed nothing has no 'refused' or 'later' mark (saves made before paying cleared them kept the mark). */
export function tidyVendors(g) { const st = g.st; for (const v of vendorList(st)) if (!w16(st, v + 0xe)) st[v + 2] &= 0x9f; }
