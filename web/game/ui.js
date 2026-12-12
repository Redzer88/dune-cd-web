// Dune remaster prototype UI: outside views, sietch caves, the Dune Map (troops, spice density, orders), the ornithopter and the globe.
import { lineFor, lineFrom, lineRec, say, PHRASE12, COMMAND1, lineByTag as rawLine, lineStarting, phraseBase, fmtText, newTalk, talkOn, topicLine, speak, setPhase, setPhaseHook, setEventHook, setBookHook, bookPage, whoSays, prep, bookLines, noteOf, clipOf, CLIP_NAMES, setLanguage, LANGS } from './story.js';
import * as T from './trade.js';
import * as R from './remaster.js';
import { crtCanvas, P3_OK } from './crt.js';
import { zoomedMap, flatMap } from './zmap.js';
import { xbrScale, xbrScaleAlpha } from './xbr.js';
import { drawPanel, drawPlan, PANEL, PANELDATA, compassArrows, drawBookPage, loadBookArt, peelFrame, drawMixer, MIXER, tallText, tallWidth, smallText, smallWidth, panelSprite } from './panel.js';
import { Game, decodeSave, encodeSave, newGame as makeNewGame, JOBS, KIT, skillName, HOURNAME, setRowWidths, setMapBytes, setFieldBytes, mapIndex } from './core.js';

// pictures are requested with a fresh version number on every page load, so a changed room or sprite always shows up
const ASSET_V = Date.now().toString(36);
let bookOverlay = null;
/** The game's clips are 320x200 (960x600 here); the book keeps its panel, so a clip fills the scene like the pages do: the picture's 152 rows, the 200-row frame's lower part hidden behind the panel. */
// Each video's speed is in the HNM table (DS:33A3, the entry's second byte, [DBFF]: 5 ms ticks between pictures, hnm_wait_for_frame cad4); our files
// are all at 12 pictures a second, so a silent clip plays at its own rate / 12 (clips with voice, flag 0x80, are paced by their sound instead).
const HNM_TICKS = { DFL2: 18, MNT1: 16, MNT2: 16, MNT3: 16, MNT4: 16, SIET: 16, PALACE: 16, FORT: 16, DEAD3: 10, DEAD: 66, DEAD2: 10, VER: 25, TITLE: 10, PLANT: 25, CREDITS: 7, VIRGIN: 16, CRYO: 17, CRYO2: 4, PRESENT: 22 };
const hnmRate = src => { const n = /([A-Z0-9]+)\.mp4/.exec(src)?.[1]; return HNM_TICKS[n] ? 200 / HNM_TICKS[n] / 12 : 1; };
function playFull(src, sc, { sound = true, onEnd, rate = hnmRate(src), keep = false } = {}) {
  bookOverlay?.remove();
  const v = h('video', { src, autoplay: true, muted: !sound || muted, style: 'position:absolute;left:0;top:0;width:100%;height:131.58%;object-fit:fill;background:#000;z-index:2;cursor:none' });
  if (rate !== 1) v.addEventListener('loadedmetadata', () => { v.playbackRate = rate; });
  const end = () => { v.pause(); if (!keep) v.remove(); if (bookOverlay === v) bookOverlay = null; onEnd?.(v); }; v.onended = end; v.onclick = end; bookOverlay = v; sc.append(v); v.play().catch(() => {}); return v;
}
let mixBg = null, testAudio = null;   // the Mixer's voice test is Gurney's line 'The Harkonnen forces seem to be much stronger than ours'
/** The picture under the Mixer Panel is the scene it was opened from: copies of its pictures (canvases copied pixel by pixel). */
function snapScene() {
  const sc = document.getElementById('scene'); if (!sc) return [];
  return [...sc.querySelectorAll(':scope > img, :scope > canvas.pic, :scope > canvas.p3c')].map(n => { if (n.tagName === 'IMG') return n.cloneNode(); const c = document.createElement('canvas'); c.width = n.width; c.height = n.height; c.className = n.className; const st0 = n.getAttribute('style'); if (st0) c.setAttribute('style', st0); c.getContext('2d').drawImage(n, 0, 0); return c; });   // (the copy keeps its place and size: a person's canvas without them was stretched over the whole view)
}
// When the hour turns the game fades to the new time-of-day palette (driver call [394d] instead of the instant [38bd], seg000:39b9): here the old picture is laid over the new one and fades out
/* 38e1 -> 38f1: a new sky palette starts [46d7] = 0x40 steps of frame task 3916 (bp 0x10 = 16 ticks of 5 ms), 64 x 80 ms = 5.12 s */
async function fadeToNewHour() {
  const old = snapScene(); await render(); const sc = document.getElementById('scene'); if (!sc || !old.length) return;
  const first = sc.querySelector(':scope > .cap, :scope > .tag, :scope > div');
  // the old pictures go in one box that fades (0x40 steps of 80 ms), each picture itself staying opaque: a picture with the CRT filter (#crt) and its
  // own opacity under 1 is drawn without the filter's softening, so the view turned blocky for the fade's length, then soft again
  const box = h('div', { style: 'position:absolute;inset:0;z-index:1;pointer-events:none' }); box.append(...old); first ? sc.insertBefore(box, first) : sc.append(box);
  let k = 0; const t = setInterval(() => { k++; box.style.opacity = String(Math.max(0, 1 - k / 0x40)); if (k >= 0x40 || !box.isConnected) { clearInterval(t); box.remove(); } }, 80);
}
const MIXDEF = [0.89, 0.79, 0.44];
let muted = (() => { try { return localStorage.getItem('dune.mute') === '1'; } catch { return false; } })();   // the page's own mute (not the game's mixer): every sound goes through mixVol
const mixVol = i => muted ? 0 : (V.mix?.vol ?? MIXDEF)[i];
// ---- the game clock runs in real time (timer interrupt seg000:ef6a: the PIT at 200.3 Hz (divisor 0x1745, e8a5), 12001 ticks ([146E] = 12000) make one
// clock unit = about 60 s, 16 units a day = 16 minutes). It stands still while [2788] is raised (b2b9), which only these do: the mirror (0ea6), an event
// script (177e, until 1755), a notice (2c5d, its 3000-tick wait), the globe (aeec), the load/save menu (b2aa) and the P pause (de8e). Talks, the book and
// the Mixer Panel do not stop it. (A hidden browser tab also stops ours, the flight's steps too (V.fly.timer): not the game's behaviour, but the
// tab's timers are throttled there.) ----
let clockOn = (() => { try { return localStorage.getItem('dune.clock') !== '0'; } catch { return true; } })(), clockLast = performance.now();
setInterval(() => {
  const now = performance.now(), still = document.hidden || !clockOn || !g || V.mirror || V.script || V.notice || V.kind === 'globe' || V.globeMenu || V.overLoad;
  if (still) { clockLast = now; return; }
  if (now - clockLast >= 60000 && V.kind === 'gameover') clockLast = now;   // the game has ended: time stands still
  if (now - clockLast >= 60000) { clockLast += 60000; g.advanceHours(1); persist(); if ((V.kind === 'outside' || V.kind === 'cave') && !V.conv && !V.plan) fadeToNewHour(); }
}, 1000);
// ---- the Mixer's settings: kept in the browser (not in the game save), applied at start ----
const MIXKEY = 'dune.mix';
function mixLoad() { try { const m = JSON.parse(localStorage.getItem(MIXKEY)); if (m) V.mix = { voice: true, subs: true, ...m }; if (V.mix) V.mix.menu = null; } catch {} cdList(); }
function mixSave() { try { localStorage.setItem(MIXKEY, JSON.stringify(V.mix)); } catch {} }
// ---- music: the ten tunes in the game's order (resource numbers 1-10 = SEKENCE ... CRYOMUS; WORMSUIT = 3 and MORNING = 6 are called by name in the code) ----
const TUNES = ['SEKENCE', 'WATER', 'WORMSUIT', 'WORMINTR', 'WARSONG', 'MORNING', 'SIETCHM', 'BAGDAD', 'ARRAKIS', 'CRYOMUS'];
const CD_STD = [9, 6, 8, 1, 4, 3, 7, 5, 2].map(n => TUNES[n - 1]);   // the play list at DS:3804 (copied to 37FA): STANDARD ORDER; SHUFFLE swaps its entries at random (seg000:acbf)
let CD_ORDER = CD_STD.slice();
function cdList() { CD_ORDER = CD_STD.slice(); if (V.mix?.shuffle) for (let k = 0; k < 18; k++) { const i = Math.floor(Math.random() * 9), j = Math.floor(Math.random() * 9); [CD_ORDER[i], CD_ORDER[j]] = [CD_ORDER[j], CD_ORDER[i]]; } cdIdx = 0; }
let musicAudio = null, musicName = null, musicOverride = null, cdIdx = 0;
/** "Game relative" music: seg000:aa96 turns the game state into a screen number 0-13 and the table at DS:375C maps it to a tune (low 6 bits; resource numbers 1 SEKENCE, 2 WATER, 3 WORMSUIT,
 *  4 WORMINTR, 5 WARSONG, 6 MORNING, 7 SIETCHM, 8 BAGDAD, 9 ARRAKIS). Decoded: book/special screens (c6, 4774) -> WATER; [ea] > 0 -> WORMINTR; outdoors and the cockpit (screen 5) -> WORMINTR;
 *  an ornithopter flight (screen 6: [11C9] & 3 = 1, from the destination pick, 4703 -> 4709 -> 4715, until the landing scene, 2e20) -> WARSONG; inside a place by its area (the high byte of the room word, [5]): area < 7 SIETCHM, 7-0x1F BAGDAD (but MORNING from story phase 0x48 when [6] bit 0 is clear),
 *  0x20 (the palace) ARRAKIS (MORNING in room 3), above 0x20 (villages, fortresses) WORMSUIT. null = nothing decided here (the music goes on). */
function tuneFor() {
  if (musicOverride) return musicOverride;
  if (V.kind === 'book' || V.kind === 'globe' || V.kind === 'map') return 'WATER';
  if (V.orniFlight) return 'WARSONG';
  if (V.kind === 'flight' || V.kind === 'flying') return 'WORMINTR';
  if (V.kind === 'outside') return 'WORMINTR';
  if (V.kind === 'cave') {
    const s = here(), a = s.area, room = V.rec || 0;
    if (a > 0x20) return 'WORMSUIT';
    if (a === 0x20) return room === 3 ? 'MORNING' : 'ARRAKIS';
    if (g.phase >= 0x48 && !(g.st[6] & 1)) return 'MORNING';
    return a < 7 ? 'SIETCHM' : 'BAGDAD';
  }
  return null;
}
function applyMusic() {
  const m = V.mix?.music ?? 1;
  if (m === 0 || musicOverride === 'SILENT') { try { musicAudio?.pause(); } catch {} musicAudio = null; musicName = null; return; }
  const want = musicOverride || (m === 2 ? (musicName && CD_ORDER.includes(musicName) ? musicName : CD_ORDER[cdIdx % CD_ORDER.length]) : tuneFor());
  if (want && want !== musicName) {
    // WARSONG's entry (0x85 at DS:375C) has bit 7: the tune playing is faded out over 0x12C ticks (adbe -> the driver, 1.5 s) before it starts
    if (want === 'WARSONG' && !musicOverride && musicAudio && !musicAudio.paused) { const old = musicAudio, v0 = old.volume, t0 = performance.now(); musicName = want; musicAudio = null;
      const step = setInterval(() => { const k = (performance.now() - t0) / 1500; if (k < 1 && musicName === want) { old.volume = Math.max(0, v0 * (1 - k)); return; } clearInterval(step); try { old.pause(); } catch {} if (musicName === want && !musicAudio) { musicName = null; applyMusic(); } }, 50); return; }
    try { musicAudio?.pause(); } catch {}
    musicName = want; const a = new Audio(`assets/music/${want}_adlib.flac`); a.loop = m === 1 || !!musicOverride;
    a.onended = () => { if (m === 2 && !musicOverride) { cdIdx = (CD_ORDER.indexOf(musicName) + 1) % CD_ORDER.length; musicName = null; applyMusic(); } };
    musicAudio = a; a.volume = musicVol(); a.play().catch(() => {});
  } else if (musicAudio && musicAudio.paused && !musicAudio.ended) musicAudio.play().catch(() => {});
}
// while a voice plays the music goes to the 'music during voices' slider ([289E], ade0 -> the driver's fade, DNADP 0x35B), back to the music slider
// after ([2896], aded). MODEL (the user's tests of the original, several characters): with the music slider at zero there is no music during
// voices either. Not found in the code: the game hands the driver [289E] alone and DNADP's fade replaces the level ([19D]) - open question
const musicVol = () => { const talking = voice && voice.audio && !voice.audio.paused && !voice.audio.ended; const m = mixVol(1); return Math.max(0, Math.min(1, talking ? (m <= 0.02 ? 0 : mixVol(2)) : m)); };
setInterval(() => { if (musicAudio) musicAudio.volume = musicVol(); }, 120);   // "music during voices" while someone speaks
const fresh = u => typeof u === 'string' && u.startsWith('assets/') && !u.includes('?') ? u + '?v=' + ASSET_V : u;
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : (tag === 'img' && k === 'src' ? fresh(v) : v)); }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
};
const root = document.getElementById('game');
const M = await (await fetch('assets/manifest.json')).json();
const SKY = await (await fetch('assets/' + M.sky)).json();
const skyPix = {};
const siet = M.rooms.find(r => r.name === 'SIET'), palaceRooms = M.rooms.find(r => r.name === 'PALACE'), hark = M.rooms.find(r => r.name === 'HARK'), vilg = M.rooms.find(r => r.name === 'VILG');
// The game's own rule (seg000:40ae, the room table at DS:13C4): a sietch's area is byte 8 of its record. 0x00-0x10 cave types,
// 0x20 the palace, 0x21-0x27 Harkonnen villages ("Pyons"), 0x28-0x30 a sietch the Harkonnens hold (the game rewrites byte 8 to
// 0x28 + (type & 7) when they take it, seg000:74c0, and back to the type when it is freed, seg000:6e3c).
const held = s => s.k !== 0 && s.area >= 0x21;
const village = s => s.k !== 0 && s.area >= 0x21 && s.area <= 0x27;   // the smuggler villages ("Pyons"): a landscape picture with the village room set's markers for the people
const salOf = s => s.k === 0 ? palaceRooms : held(s) ? hark : siet, areaOf = s => s.k === 0 ? palaceTable() : ROOMS[s.area], firstRec = s => 2;   // from outside (record 1) the way in is record 2: the palace's equipment room, a sietch's first chamber
// Palace rooms by record (dl), as named in docs/STATE.md and checked against the playthrough captures (record 1 = outside).
const PALACE_NAMES = { 1: 'outside', 2: 'equipment room', 3: 'greenhouse', 4: 'pillared hall', 5: 'balcony', 6: 'armoury', 7: 'corridor', 8: 'communications room', 9: 'bedchamber', 10: 'throne room', 11: 'empty room', 12: 'hidden passage' };
// Outside pictures, from the game (seg000:380c, table DS:1972 by area class): picture i is the place seen from i steps back
// ([7], the row's fraction; see outdoorPic). Sietch DS0-DS4, palace DP1 DP0 DP2 DP3, villages VILn then DV1-DV4, Harkonnen-held DF1-DF4,
// the Harkonnen capital (0x30+) DH0-DH3.
// Out in the open desert the game picks the landscape from the party's map position (seg000:3878): hash = ((y with its bytes swapped) xor x) + 1.
// DN20-DN38 (hash mod 19, picture numbers 66-84) is the plain desert; with vegetation at the place (status bit 0; the game also looks at the 4 map
// cells beside you, which are not modelled) the picture is VG01-VG10 (hash mod 10, numbers 136-145): plants on black, drawn over the desert behind.
// A step in the heading you face stands for the position away from the place.
function desertHash(s) {
  const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][((V.view ?? 0) % 4 + 4) % 4], X = (s.x + dx) & 0xffff, Y = (s.y + dy) & 0xffff;
  return (((((Y & 255) << 8) | (Y >> 8)) ^ X) + 1) & 0xffff;
}
const desertBase = s => 'DN' + (20 + desertHash(s) % 19);
const desertPic = s => (s.status & 1) || g.vegetated(s.x + [[0, -1], [1, 0], [0, 1], [-1, 0]][((V.view ?? 0) % 4 + 4) % 4][0], s.y + [[0, -1], [1, 0], [0, 1], [-1, 0]][((V.view ?? 0) % 4 + 4) % 4][1]) ? 'VG' + String(desertHash(s) % 10 + 1).padStart(2, '0') : desertBase(s);
async function pngCanvas(name) {   // a 320x152 picture with its own palette; black is see-through (the VG plants)
  const im = new Image(); im.src = fresh(`assets/img/${name}.png`); const cv = h('canvas', { class: 'pic', width: 320, height: 152 });
  try { await im.decode(); const x = cv.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, 320, 152); for (let i = 0; i < d.data.length; i += 4) if (!(d.data[i] | d.data[i + 1] | d.data[i + 2])) d.data[i + 3] = 0; x.putImageData(d, 0, 0); } catch {}
  return cv;
}
/** seg000:380c: the outdoor picture by Paul's position. At the place ([6] low byte 0x80): its picture 0 (table DS:1972 by kind, 5e4f).
 * In the open at the last place's x ([1150] + 2) with the row's fraction n ([7], each step back + 1) under the kind's count: picture n, the place
 * further away (a village's picture 0 is VIL by its first name byte, 383f). Anywhere else (384a): hash = (([6] with its bytes swapped) xor [4]) + 1;
 * by the last place's vegetation (+0A bit 0) or land 0x10 in the 4 map cells from the one before Paul's, VG01-VG10 (hash mod 10), else
 * DN20-DN38 (hash mod 19). Returns { pic, n, hash }. */
function outdoorPic() {
  const st = g.st, si = g.w(0x1150), s = g.sietches.find(q => q.o === si) ?? here(), vs = views(s);
  if (st[6] === 0x80) return { pic: vs[0], n: 0, s };
  const dx = g.w(4), n = st[7];
  if (dx === g.w(si + 2) && n < vs.length) return { pic: vs[n], n, s };
  let veg = st[si + 10] & 1; if (!veg) { const [i] = mapIndex(dx, st[6] << 24 >> 24); for (let k = -1; k < 3; k++) if (g.mapFlag(i + k) === 0x10) veg = 1; }
  const hash = ((st[6] << 8 | st[7]) ^ dx) + 1 & 0xffff;
  return { pic: veg ? 'VG' + String(hash % 10 + 1).padStart(2, '0') : 'DN' + (20 + hash % 19), n: -1, s, hash };
}
function views(s) {
  if (s.k === 0) return ['DP1', 'DP0', 'DP2', 'DP3'];
  if (s.area >= 0x30) return ['DH0', 'DH1', 'DH2', 'DH3'];
  if (s.area >= 0x28) return ['DF1', 'DF2', 'DF3', 'DF4'];
  if (s.area >= 0x21) return ['VIL' + Math.min(6, (g.st[0x100 + 28 * s.k] >> 1) + 1), 'DV1', 'DV2', 'DV3', 'DV4'];
  return ['DS0', 'DS1', 'DS2', 'DS3', 'DS4'];
}
// The story edits the palace's room records (phase handlers, docs/PHASES.md): phase 4 swaps in the stocked equipment room
// (room number 58 -> 57), and bit 0x80 on a neighbour = a closed way that later phases open: 8 equipment room -> hidden passage,
// 12 corridor <-> communications room, 28 corridor -> empty room, 84 empty room -> greenhouse.
const PALACE_EDITS = [[4, 0x122a, 'dec'], [8, 0x122e, 'open'], [12, 0x124a, 'open'], [12, 0x1247, 'open'], [28, 0x1245, 'open'], [84, 0x1259, 'open']];
function palaceTable() {
  const t = structuredClone(ROOMS[0x20]), K = ['number', 'up', 'right', 'down', 'left'];
  for (const [ph, a, op] of PALACE_EDITS) {
    if (g.phase < ph) continue;
    const r = t.rooms[Math.floor((a - 0x1225) / 5)], b = (a - 0x1225) % 5;
    if (b === 0) { r.number -= 1; r.layout = (r.number - 1) & 15; } else r.neighbours[K[b]] &= 0x7f;
  }
  return t;
}
const canEnter = s => { const nb = (areaOf(s)?.rooms[0]?.neighbours.up ?? 0) & 0x7f; return s.k === 0 || (nb >= 1 && nb < 100); };
const ROOMS = await (await fetch('assets/text/room_table.json')).json();
const PERS = M.images.find(s => s.name === 'PERS').sprites, ORNY = M.images.find(s => s.name === 'ORNY').sprites, ORNYTK = M.images.find(s => s.name === 'ORNYTK').sprites;
const SCALE = [0x100, 0x120, 0x140, 0x160, 0x180, 0x1C0, 0x200, 0x280];
const PEOPLE = ['Duke Leto', 'Lady Jessica', 'Thufir Hawat', 'Duncan Idaho', 'Gurney Halleck', 'Stilgar', 'Kynes', 'Chani', 'Harah', 'Baron Harkonnen', 'Feyd-Rautha', 'Emperor', 'Harkonnen', 'Smuggler'];
const PALACE_NAMES_OLD = { 76: 'balcony', 58: 'equipment room', 207: 'greenhouse', 98: 'pillared hall', 75: 'side balcony', 21: 'entrance hall', 93: 'corridor', 38: 'communications room', 99: 'bedchamber', 97: 'throne room', 100: 'empty room', 94: 'hidden passage' };

let g = null;                       // the Game
const bookFn = gm => bookPage(gm.st, gm.dlg, (o, w) => gm.noteSaid(o, w));   // b17a: the book's next page, and its log (a05e)
const wire = game => { game.bookFn = bookFn; game.fix = { get fairBattles() { return R.fixes(); } };   // the remaster's rule fixes the engine reads (core.js: this.fix)
  // KEEP (our own saves): a game played here before b17a was ported never had the book's chapter pages said, and most pages' conditions hold only in
  // their chapter, so they cannot be said afterwards; its book keeps the old rule (bookLegacy, story.bookLines) as well. start() marks games from files.
  if (!game.extra.b17a) { game.extra.b17a = 1; game.extra.bookLegacy = 1; }
  setPhaseHook((ph, news) => game.setPhase(ph, news)); setEventHook(ax => game.eventScript(ax)); setBookHook(() => game.book()); };   // the line actions in story.js reach the chapter handlers ported in core (121f) and b17a (a227)
// seg000:0000-0029: the program makes a new game at every start and saves it as DUNE37S0.SAV; core newGame does the same from the program's own bytes and
// data (assets/newgame, made by the build from the player's DNCDPRG.EXE). Without them, the save file made by the original is used.
async function newGameFile() {
  try { const get = async n => { const r = await fetch(fresh('assets/' + n)); if (!r.ok) throw new Error(n); return new Uint8Array(await r.arrayBuffer()); };
    const [ds, cs, dtab, map, map2, tablat] = await Promise.all(['newgame/ds.bin', 'newgame/cs.bin', 'newgame/dialogue.bin', 'map/MAP.bin', 'map/MAP2.bin', 'map/TABLAT.bin'].map(get));
    return encodeSave(makeNewGame({ ds, cs, dtab, map, map2, tablat }, bookFn)).buffer; } catch { return null; } }
// play mode (the default): only the game's own screen, the picture and its control panel, filling the window at the DOS 4:3 aspect; none of our toolbar, status
// lines, logs or notes. Add ?debug to the address for the old page with those (the tools and tests use it).
const PLAY = !/[?&]debug\b/.test(location.search); document.body.classList.toggle('play', PLAY);
let origUI = PLAY || (() => { try { return localStorage.getItem('dune.origui') !== '0'; } catch { return true; } })();   // the original control panel instead of buttons
let crt = (() => { try { return localStorage.getItem('dune.crt') !== '0'; } catch { return true; } })();   // DOSBox-like CRT look
const V = { kind: 'outside', k: 0, chamber: 0, rec: 2, overlay: false, sel: null, order: null, flight: null, msg: '', tip: '', saveName: '' };

// ---------- persistence ----------
const hex = u => Array.from(u, b => b.toString(16).padStart(2, '0')).join('');
// Your saves: each Save also keeps a copy in the browser's list (the last 10, newest first), labelled by day, hour and place; Load offers them above the
// game's own files
const slots = () => { try { return JSON.parse(localStorage.getItem('dune.saves') || '[]'); } catch { return []; } };
function saveSlot() { try { const data = localStorage.getItem('dune.game'); if (!data) return null; const s = here(), label = `Day ${g.day} · hour ${g.hour} · ${s?.name ?? '?'}${V.kind === 'cave' ? ' (inside)' : ''}`;
  const list = [{ id: Date.now(), label, data }, ...slots()].slice(0, 10); localStorage.setItem('dune.saves', JSON.stringify(list)); return label; } catch { return null; } }
function loadSlot(id) { const q = slots().find(x => x.id === id); if (!q) return; try { stopFlight(); localStorage.setItem('dune.game', offGlobe(q.data)); sessionStorage.setItem('dune.loadOnBoot', '1'); } catch { return; } location.reload(); }
// The game's save files (create_save_cl b389 / b30f): Log 1 and Log 2 (DUNE37S1 / S2) written by SAVE GAME, DUNE37S3 'LAST ENTERING INTO A PLACE' and
// DUNE37S4 'LAST ENTERING NEW SIETCH' written by the game itself (3f7e / 3fa4). Ours keep them in the browser; a slot never written falls back to the
// game's own file of that number. A Log's label gets its day and time (b2c4: day ((t + 3) >> 4) + 1, the time from COMMAND1 0x117's list)
const gameSlotKey = k => 'dune.slot' + k;
function writeGameSlot(k) { try { persist(); const d = localStorage.getItem('dune.game'); if (d) localStorage.setItem(gameSlotKey(k), d); return !!d; } catch { return false; } }
async function slotTime(k) {
  try { const d = localStorage.getItem(gameSlotKey(k)); if (d) { const q = JSON.parse(d); return parseInt(q.st.slice(6, 8) + q.st.slice(4, 6), 16); } } catch {}
  return null; }   // only the saves made here: the game's own files (an old DOSBox game's) stay in the top bar's Load list
function slotLabel(k, t) { const base = COMMAND1[0x10d + k] ??`Log ${k}`; if (t == null || k > 2) return base; const times = (COMMAND1[0x116] ?? '').match(/.{1,10}/g) ?? [];
  return base.replace(/DAY\s+\d+/, 'DAY ' + String(((t + 3) >> 4) + 1).padStart(2, ' ')).replace(/\d+\.\d+ [ap]\.m\./, (times[t & 15] ?? '').trim()); }
// a load (b3b0) starts the game again where the save left Paul, never on the Globe (saves made before the fix kept 'globe' as the view)
const offGlobe = d => { try { const q = JSON.parse(d); if (q.V?.kind === 'globe') { q.V.kind = 'outside'; return JSON.stringify(q); } } catch {} return d; };
function loadGameSlot(k) { let d = null; try { d = localStorage.getItem(gameSlotKey(k)); } catch {} if (d) { d = offGlobe(d); stopFlight(); try { if (V.kind === 'globe') sessionStorage.setItem('dune.toGlobe', '1'); } catch {} localStorage.setItem('dune.game', d); try { sessionStorage.setItem('dune.loadOnBoot', '1'); } catch {} location.reload(); } }
async function slotMenu(kind, done) {   // DS:207C (save: Log 1, Log 2) / DS:208C (load: the four), then Cancel (COMMAND1 0xA3); a slot without a save greyed
  // after a save (b371) the command box holds only SAVE SUCCESSFUL / SAVE ERROR for 0x12C ticks (1.5 s; a click ends it), then the menu before (d2e2)
  if (kind.note) { clearTimeout(V.noteTimer); V.noteTimer = setTimeout(done, 1500); return [[kind.note, () => { clearTimeout(V.noteTimer); done(); }]]; }
  if (kind === 'savefile') {   // OURS (the original wrote its files to disk itself): the games held here as the original's own DUNE37S?.SAV files, to download
    const ks = [1, 2, 3, 4], ts = await Promise.all(ks.map(slotTime));
    return [['Current game', () => { persist(); let d = null; try { d = localStorage.getItem('dune.game'); } catch {} if (d) downloadSave('DUNENOW.SAV', d); done(); }],
      ...ks.map((k, i) => [slotLabel(k, ts[i]), () => { let d = null; try { d = localStorage.getItem(gameSlotKey(k)); } catch {} if (d) downloadSave(`DUNE37S${k}.SAV`, d); done(); }, ts[i] == null]),
      [COMMAND1[0xa2].trim(), done]]; }
  const ks = kind === 'save' ? [1, 2] : [1, 2, 3, 4], ts = await Promise.all(ks.map(slotTime));
  return [...ks.map((k, i) => [slotLabel(k, ts[i]), () => { if (kind === 'save') { V.globeMenu = { note: (writeGameSlot(k) ? COMMAND1[0x112] : COMMAND1[0x113]).trim() }; render(); } else loadGameSlot(k); }, kind === 'load' && ts[i] == null]),
    kind === 'save' ? ['Save to file...', () => { V.globeMenu = 'savefile'; render(); }] : ['Load from file...', () => loadSaveFile()],
    [COMMAND1[0xa2].trim(), done]]; }
// the page's saves as the original's own file format (core.encodeSave: checked byte for byte against the original's files)
const unhex = t => t ? Uint8Array.from(t.match(/../g), x => parseInt(x, 16)) : null;
function downloadSave(name, json) {
  try { const q = JSON.parse(json), bytes = encodeSave({ st: unhex(q.st), dlg: unhex(q.dlg), plane: unhex(q.plane), extra: q.extra ?? {} });
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); } catch {} }
function loadSaveFile() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.sav,.SAV'; inp.style.display = 'none';
  inp.onchange = async () => { const f = inp.files?.[0]; inp.remove(); if (!f) return; try { V.globeMenu = null; V.overLoad = false; if (V.gl) V.gl.results = false; await start(f.name, await f.arrayBuffer()); } catch { V.globeMenu = { note: COMMAND1[0x113].trim() }; render(); } };
  document.body.append(inp); inp.click(); }
// OURS: the Mixer's "Remaster options…" opens the launcher, where the remaster's switches are chosen. The game is saved first (persist) and the
// marker for loading it on the next page load is set (dune.loadOnBoot, as a load from the menus does), so Play brings the same game back.
function toLauncher() { mixSave(); persist(); try { sessionStorage.setItem('dune.loadOnBoot', '1'); } catch {} location.href = 'launcher.html'; }
function persist() { persistView(V.comm?.back ? { ...V, ...V.comm.back } : V); }   // OURS (sendAnywhere): while a call shows the palace, the view saved is where Paul is
function persistView(V) { try { localStorage.setItem('dune.game', JSON.stringify({ st: hex(g.st), dlg: g.dlg ? hex(g.dlg) : null, plane: g.plane ? hex(g.plane) : null, extra: g.extra, V: { kind: V.kind === 'mixer' ? (V.back || 'outside') : V.kind === 'globe' ? (V.globeBack && V.globeBack !== 'globe' ? V.globeBack : 'outside') : V.kind, k: V.k, chamber: V.chamber, rec: V.rec, mapFrom: V.mapFrom ?? null, desert: !!V.desert, view: V.view ?? 0 } })); } catch {} }
// a new or loaded game ends any flight or take-off of the old one (it went on in the new game: its timer landed it there, adding an ornithopter to a stock
// and keeping the flight music on)
function stopFlight() { V.gen = (V.gen ?? 0) + 1; clearInterval(V.fly?.timer); V.fly = null; clearInterval(V.flyBox?.timer); V.flyBox?.remove(); V.flyBox = null; V.orniFlight = false; V.airborne = false; V.takeoff = null; V.landing = false; }
async function start(name, buf = null) {
  stopFlight(); V.saveName = name; V.globeMenu = null; V.overLoad = false; if (V.gl) V.gl.results = false; clearInterval(globeTimer);
  if (!buf && name === 'DUNE37S0.SAV') buf = await newGameFile();
  const sv = decodeSave(buf ?? await (await fetch('assets/saves/' + name)).arrayBuffer()); g = new Game(sv.state, sv.dlg, sv.plane); g.extra.savCs = hex(sv.cs); g.extra.savTail = hex(sv.dsTail); g.extra.b17a = 1; wire(g); V.conv = null; T.tidyVendors(g);
  const st = g.st; V.chamber = 0; V.sel = null; V.order = null; V.view = 0; V.ship = null;   // seg000:80c8 (troop 3's route list [4718..471C] and [4738] cleared)
  // where the save left Paul: [11CE] = pointer to the sietch record he is at, [4] = room record (dl), [5] = area (dh); room 1 is outside
  const pk = (g.w(0x11ce) - 0x100) / 28; V.k = Number.isInteger(pk) && pk >= 0 && pk < 70 ? pk : 0;
  if (st[4] > 1 && g.sietch(V.k).area === st[5]) { V.kind = 'cave'; V.rec = st[4]; } else V.kind = 'outside';
  V.msg = '';   // (no message: the original shows none)
  // a game started or loaded plays the music of ITS place from the beginning: the ending's / credits' WORMSUIT (musicOverride) and whatever played before are dropped
  musicOverride = null; V.endScene = null; V.finalUp = null; V.blocked = false; try { musicAudio?.pause(); } catch {} musicAudio = null; musicName = null; applyMusic();
  g.extra.gurneyAt = null; V.mp = null; V.mapFrom = null; V.takeoff = null; V.bust = 10; V.desert = false; V.mode = null; V.overlay = false; V.conv = null; V.orniTot = null;
  persist(); render();
}
function restore() {
  try { const s = JSON.parse(localStorage.getItem('dune.game')); if (!s) return false;
    g = new Game(Uint8Array.from(s.st.match(/../g), x => parseInt(x, 16)), s.dlg ? Uint8Array.from(s.dlg.match(/../g), x => parseInt(x, 16)) : null, s.plane ? Uint8Array.from(s.plane.match(/../g), x => parseInt(x, 16)) : null); g.extra = s.extra; wire(g);
    if (!g.extra.mv2) { for (let i = 0; i < 26; i++) { const o = 0x8aa + 27 * i, c = g.w(o + 0xc); if ((g.st[o + 3] & 0x40) && c >= 0x100 && (c - 0x100) % 28 === 0 && c < 0x100 + 28 * 70) { g.st[o + 4] = g.st[o + 0xc]; g.st[o + 5] = g.st[o + 0xd]; } } g.extra.mv2 = true; }   // older web saves kept the destination in +0C; the game keeps it in +4
    if (!g.extra.lists) { g.rebuildLists(); g.extra.lists = true; }
    if (!g.extra.mv10) { let m = 0; for (let n = 0; n < 16; n++) { const o = 0xfd8 + 16 * n; if (g.st[o + 15] & 0x40 && g.st[o + 3] !== 0xff) m |= 1 << n; } g.setw(0x10, g.w(0x10) | m); g.extra.mv10 = true; }   // older web saves did not keep [10] (who is with Paul): set it from the companions once
    if (g.extra.equip) {   // the old stand-in equipment screen took kit out of a place's stock into extra.equip: put it back where the troop is (the game keeps it in the troop's +19 bits)
      const IDX = { harvesters: 20, ornithopters: 21, knives: 22, guns: 23, weirding: 24, atomics: 25, bulbs: 26 };
      for (const [i, eq] of Object.entries(g.extra.equip)) { const d = g.w(0x8aa + 27 * i + 4); if (d < 0x100) continue; for (const [k, n] of Object.entries(eq)) if (IDX[k] && n > 0) g.st[d + IDX[k]] = Math.min(255, g.st[d + IDX[k]] + n); }
      delete g.extra.equip; }   // older web saves moved troops without keeping the sietch troop lists
    Object.assign(V, s.V); T.tidyVendors(g);
    if (g.extra.over && g.extra.over !== 'THE END') { delete g.extra.over; g.extra.gameOverEv = 7; }   // an end of the shipments shown as a caption before 2026-12-07: played as the game's event 7
    // the map's troop words (9719) did not run their line's action before 2026-12-07: a chief's 'his name is Stilgar' (0xEA8, action 11: a219) was marked said
    // with the chapter left at 0x25, which a219 never runs again for a said line - done here once, as it would have been
    // equipment trips from 2026-12-07 never recorded their home (+0C, 6a33: a line swallowed by a comment), so on reaching the source (841f) they set out
    // for place 0 and walked for ever, gone from every room and the map: each is sent to the nearest known place that is not a fort (APPROXIMATION: its
    // real home was never saved), where it arrives home and settles as 841f does
    g.repairCanWork();   // older saves: troops at training / spying / attacking without 'can work' (+10 bit 0x100)
    if (!g.extra.fixKit0) { const st = g.st;
      for (let i = 0; i < 67; i++) { const o = 0x8aa + 27 * i; if (!(st[o + 3] & 0x40) || (st[o + 3] & 3) !== 3 || g.w(o + 4)) continue;
        const x = g.w(o + 6), y = g.w(o + 8); let best = 0xffff, at = 0;
        for (let d = 0x100; g.w(d) !== 0xffff; d += 28) { if ((st[d + 10] & 0x80) || st[d + 8] >= 0x28) continue;
          const c = Math.max(Math.abs((g.w(d + 2) - x) << 16 >> 16) >> 8, Math.abs((g.w(d + 4) - y) << 16 >> 16) & 255); if (c < best) { best = c; at = d; } }
        if (at) { g.setw(o + 4, at); g.setw(o + 0xc, at); g.say(`troop ${st[o]} (lost on an equipment trip) heads for ${g.sietchByPtr(at)?.name}`); } }
      g.extra.fixKit0 = true; }
    // any troop whose place is not a record of the place table (the table ends with 0xFFFF) is sent to the nearest known place that is not a fort (same approximation)
    if (!g.extra.fixKit2) { const st = g.st; let end = 0x100; while (g.w(end) !== 0xffff && end < 0x8aa) end += 28;
      for (let i = 0; i < 67; i++) { const o = 0x8aa + 27 * i, a = g.w(o + 4); if (a === 0xfbc || (a >= 0x100 && a < end && (a - 0x100) % 28 === 0)) continue; if (st[o + 3] === 0xa0 && !st[o + 0x1a]) continue;
        const x = g.w(o + 6), y = g.w(o + 8); let best = 0xffff, at = 0;
        for (let d = 0x100; d < end; d += 28) { if ((st[d + 10] & 0x80) || st[d + 8] >= 0x28) continue;
          const c = Math.max(Math.abs((g.w(d + 2) - x) << 16 >> 16) >> 8, Math.abs((g.w(d + 4) - y) << 16 >> 16) & 255); if (c < best) { best = c; at = d; } }
        if (!at) continue; g.listRemove(o); g.setw(o + 4, at); g.setw(o + 0xc, at);
        if (st[o + 3] & 0x40) { if ((st[o + 3] & 3) !== 3) st[o + 3] = st[o + 3] & 0xfc | 3; } else g.settle(o);
        g.say(`troop ${st[o]} (sent to no place) heads for ${g.sietchByPtr(at)?.name}`); }
      g.extra.fixKit2 = true; }
    // [9F] left at 3 by Duncan's offers set up when a talk opened (before 2026-12-07) let Stilgar's reply 'You are wise...' (0x7E6, action 8 -> 2ccf) set the
    // Water of Life invitation ([0A] bit 8) without his offer (0x7E2) ever being said: cleared once in that case, so Jessica does not speak of it early
    if (!g.extra.fixWoL) { if (g.dlg && (g.st[0x0a] & 0x0a) === 8 && !(g.dlg[0x7e2] & 0x80)) g.st[0x0a] &= ~8; g.extra.fixWoL = true; }
    if (!g.extra.fixEA8) { if (g.dlg && g.dlg[0xea8] & 0x80 && g.st[0x2a] === 0x25) { g.st[0x2a] = 0x26; g.st[0xff] = 0; } g.extra.fixEA8 = true; }
    // our autosave can fall inside a talk (the game only saves from the mirror, never during one) and the talk itself is not kept: its end (97cf) is
    // done here for everyone, so the companion boxes ([1152]/[1153]) agree with who is with Paul (record +0F bit 0x40) - else someone told STAY HERE
    // stays in a box (shown as a companion, not one), or someone told COME WITH ME is never boxed
    for (let n = 0; n < 14; n++) { const r = 0xfd8 + 16 * n, pic = g.st[r + 14], boxed = g.st[0x1152] === pic || g.st[0x1153] === pic, wth = !!(g.st[r + 15] & 0x40);
      if (boxed !== wth && g.st[r + 3] !== 0xff) talkEnd({ n }); }
    // LOAD GAME on the Globe (b404: [FB] kept across the load): the results closed if open (b40f), then opened (b96b: globe_slide_decorations_open, [DD02] set) -
    // the results Globe, turned to the loaded game's position (ba9e)
    try { if (sessionStorage.getItem('dune.toGlobe')) { sessionStorage.removeItem('dune.toGlobe'); V.globeBack = V.kind; V.kind = 'globe'; V.gl = { ...globeHome(), results: true, last: performance.now() }; } } catch {}
    // a page reloaded during a flight: the flight is not kept, but Paul had left his place (3fd2: [8] = FF, [114E] = 0) and the ornithopter its stock -
    // he is put down again where he took off ([1150]) with the ornithopter back, so a reload cannot lose it
    if (!V.desert && g.st[8] === 0xff && !g.w(0x114e) && g.w(0x1150) >= 0x100) { const d = g.w(0x1150), k = g.sietches.find(q => q.o === d)?.k; if (k != null) {
      if (g.st[d + 21] < 255) g.st[d + 21]++; g.paulArrives(d, () => {}); V.k = k; V.kind = 'outside'; V.view = 0; V.airborne = false; } }
    return true; } catch { return false; }
}

// CRT look in Display-P3: swap each picture of the scene for a canvas with the fitted colours (same position, size and order)
function p3Swap(el) {
  const put = src => { if (!el.isConnected) return; const cv = crtCanvas(src); cv.className = el.className + ' p3c'; cv.setAttribute('style', el.getAttribute('style') || ''); el.replaceWith(cv); };
  if (el.tagName === 'CANVAS') put(el); else if (el.complete && el.naturalWidth) put(el); else el.addEventListener('load', () => put(el), { once: true });
}

// ---------- scene pictures ----------
// 1ad1 (get_ingame_day_in_ax): the day the game shows is ([2] + 3) >> 4, plus one (the globe's text, bdfa: 'N-th day') - so it turns over at hour 13, three hours before the clock does; the panel's number (1a62) is that
// day modulo 365 (0x16D). The game's other day counts (the job start day, 1ac5: [2] >> 4; the story's) stay g.day.
const shownDay = () => ((g.time + 3) >> 4) + 1, panelDay = () => (((g.time + 3) >> 4) % 365) + 1;
const skyPhase = () => SKY.table[g.hour] - 8 + 4 * ((g.day - 1) & 7);   // seg000:395f (the sky palette id from the clock)
async function skyCanvas(name) {
  const cv = h('canvas', { class: 'pic', width: 320, height: 152 });
  const px = skyPix[name] ??= new Uint8Array(await (await fetch('assets/sky/' + name + '.bin', { cache: 'no-cache' })).arrayBuffer());
  const pal = SKY.palettes[skyPhase()], img = new ImageData(320, 152);
  for (let i = 0; i < px.length; i++) { const c = px[i] * 3; img.data.set([pal[c], pal[c + 1], pal[c + 2], 255], i * 4); }
  cv.getContext('2d').putImageData(img, 0, 0); return cv;
}
// The cave sheets leave palette index 176 black but the game paints it with the time-of-day light colour (sun patches): the room's
// light mask (white where index 176 is drawn) is tinted here with the current sky palette entry
const LIGHT_SLOT = 176;
async function lightLayer(file) {
  const im = new Image(); im.src = fresh('assets/rooms/' + file.replace('.png', '_light.png'));
  const cv = h('canvas', { class: 'pic', width: 320, height: 200, style: 'height:131.58%' });
  try { await im.decode(); } catch { return cv; }
  const x = cv.getContext('2d'), pal = SKY.palettes[skyPhase()];
  x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-in';
  x.fillStyle = `rgb(${pal[LIGHT_SLOT * 3]},${pal[LIGHT_SLOT * 3 + 1]},${pal[LIGHT_SLOT * 3 + 2]})`; x.fillRect(0, 0, 320, 200);
  return cv;
}

// an indexed sprite (0 = transparent) with the current time-of-day palette
async function spriteCanvas(name, sw, sh) {
  const cv = h('canvas', { class: 'pic', width: sw, height: sh });
  const px = skyPix[name] ??= new Uint8Array(await (await fetch('assets/sky/' + name + '.bin', { cache: 'no-cache' })).arrayBuffer());
  const pal = SKY.palettes[skyPhase()], img = new ImageData(sw, sh);
  for (let i = 0; i < px.length; i++) { if (!px[i]) continue; const c = px[i] * 3; img.data.set([pal[c], pal[c + 1], pal[c + 2], 255], i * 4); }
  cv.getContext('2d').putImageData(img, 0, 0); return cv;
}
const SKYPICS = ['DV1', 'DV2', 'DV3', 'DV4'];



// ---------- voices (the game's spoken lines, with the lip-sync data stored in each file; tools/voices.py) ----------
const LIPS = await fetch('assets/voice/lip.json').then(r => r.json()).catch(() => ({}));
let voice = null;   // { audio, lip, name, segs, stop }: the line being spoken
let voiceWatch = null;
let sfxLoopSrc = null;   // a sound script that repeats without end (SN 0A: its 'rep' of 65536 turns) plays until the next sound starts (audio_start_voc replaces it)
const stopSfxLoop = () => { try { sfxLoopSrc?.stop(); } catch {} sfxLoopSrc = null; };
const stopVoice = () => { stopSfxLoop(); clearInterval(voiceWatch); if (voice) { try { voice.audio.pause(); } catch {} voice = null; } };
// 8a3b / 8acc / 89d3: a line whose record has flag 0x10 ([47DE], our flags_a) has several takes, chosen by the first word filled in that the game knows:
// {84} the job (the job number: 'spice mining' plain, 'Military Training' E, ecology I...), {83}/{8C} an item, {86}-{88} a skill and {85} the time
// (lines with action 1), {89}, {8B}, and the numbers at [CF], [55] / [61], [44]; none of them: a take at random (0-3). The take is the file's 8th
// letter, 'A' + take (a8fa: none for 0).
function voiceVariant(r) {
  const st = g.st, fl = r.flags_a ?? 0; if (!(fl & 0x10)) return 0;
  const lo = fl & 15, w = a => st[a] | st[a + 1] << 8, re = /\{(8[3-9A-C])\}|\{9([12])\}(?:\{([0-9A-F]{2})\}|(.))/g; let m;
  while ((m = re.exec(r.text || ''))) {
    let v = null;
    if (m[1]) { const code = parseInt(m[1], 16), ax = w(0x11ed + 2 * (code - 0x81));
      if (code === 0x8b) v = (ax - 0x108) & 0xff;
      else if (code === 0x84) { let a = (ax - 0x48) & 0xffff; if (!a) v = 0; else { a = (a - 1) & 0xffff; if ((a & 0xff) < 3) v = a & 0xff; else { a = (a + 0x31) & 0xffff; if (a < 0x0c) v = a; } } }
      else if (code === 0x83 || code === 0x8c) { const a = (ax - 0xe8) & 0xff; if (a < 7) v = a; }
      else if (code >= 0x86 && code <= 0x88) { if (lo === 1) { const a = (ax - 0xd1) & 0xff; if (a < 7) v = a; } }
      else if (code === 0x85) { if (lo === 1) v = ax === 0x74 ? 1 : 0; }
      else if (code === 0x89) { const a = (ax - 0xda) & 0xff; if (a < 8) v = a; }
    } else { const addr = m[3] ? parseInt(m[3], 16) : m[4].charCodeAt(0), al = (m[2] === '2' ? w(addr) : st[addr]) & 0xff;
      if (addr === 0xcf) v = Math.min(al, 8);
      else if (addr === 0x55 || addr === 0x61) v = Math.min((al - 1) & 0xff, 4);
      else if (addr === 0x44 && lo === 1) v = Math.min((al - 1) & 0xff, 8); }
    if (v != null) return v;
  }
  return Math.floor(Math.random() * 4);
}
function voiceName(n, r, inside) {
  n = Math.min(n, 14);   // a6e6: persons 14 and up (the troop leaders) share person 14's letter and its first phrase (the table at DS:D7F4)
  const b = phraseBase(n); if (!isFinite(b) || r.phrase == null) return null;
  const base = `P${String.fromCharCode(65 + n)}${(r.phrase - b + 1).toString(16).toUpperCase().padStart(3, '0')}`;   // 'I' inside, 'O' outside; the other one when a line has only one
  const take = voiceVariant(r), tl = take ? String.fromCharCode(65 + take) : '';
  // a8fa: the take letter is part of the name; a take not recorded is not found (a91f: open fails) and the line has no voice. No fallback to the plain
  // take: PO04A ('asked to do {84}') has only spice mining (plain) and ecology (I), so a training troop's line is silent, not 'spice mining'.
  for (const k of [inside ? 'I' : 'O', inside ? 'O' : 'I']) if (base + k + tl in LIPS) return base + k + tl;
  return null;
}
// a28e (line action 13) for persons 14 and up: when the line ends, the place's name is said (a789: clip [DC30] = 0x2BC + (first name - 1) * 16 + second)
function placeClip(d, inside) { if (!d) return null; const st = g.st, b = 'PO' + (0x2bc + ((st[d] - 1) << 4 | st[d + 1])).toString(16).toUpperCase().padStart(3, '0');
  for (const k of [inside ? 'I' : 'O', inside ? 'O' : 'I']) if (b + k in LIPS) return b + k; return null; }
// A line with several pages ({FE}) is one voice file with a silence between the sentences: the longest silences of the sound are the page breaks
function voiceSegments(strict, loose, pages) {
  const longest = l => [...l].sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
  let cuts = longest(strict).slice(0, pages - 1);
  for (const q of longest(loose)) if (cuts.length < pages - 1 && !cuts.some(c => q[0] < c[1] && c[0] < q[1])) cuts.push(q);   // looser silences only to make up the number
  if (cuts.length < pages - 1) return null;
  cuts.sort((a, b) => a[0] - b[0]);
  const segs = []; let a = 0; for (const [s0, e0] of cuts) { segs.push([a, s0]); a = e0; } segs.push([a, null]); return segs;   // [first step, step where it stops]
}
// ---------- event scripts: the cutscenes (seg000:1771 / 171a, byte code at cs:128F from tools/eventscripts.py) ----------
const SCRIPTS = await fetch(fresh('assets/text/event_scripts.json')).then(r => r.ok ? r.json() : null).catch(() => null);
const sb = a => SCRIPTS?.bytes[a - SCRIPTS.base] ?? 0xff;
/** The cast of the script's last room op (3d9c: the bytes go straight into the person slots; 0xFF empty; 0x0F a Fremen). */
function castSlots() {
  const a = g.extra.script.cast, n = sb(a); return Array.from({ length: n }, (_, k) => { const v = sb(a + 1 + k); return v === 0xff ? null : { id: v, name: PEOPLE[v] ?? 'A Fremen', sprite: PERS[2 * v], sprite2: PERS[2 * v + 1] }; });
}
/** 9761: person n says the first line of script 8n+7 that holds, lines said once passed over ([47C2] = 0x80); its action runs (a055). */
function scriptSay(n) {
  const st = g.st; prep(st, n); const pick = lineFrom(st, g.dlg ? g.dlg.slice() : null, n, 7, 0, 0x80)?.line; if (!pick) return false;
  const ev = []; if (noteOf(pick) && g.dlg && !(g.dlg[pick.off] & 0x80)) g.noteSaid(pick.off, n);   // a05e-a08d: the book's log
  speak(st, g.dlg, pick, e => ev.push(e), a => g.lineAction(a, n)); st[0x23] = n;
  const w = { id: n, name: PEOPLE[n] ?? 'A Fremen' }; V.conv = { n, script: true, last: pick }; startVoice(w, pick);
  V.msg = `${w.name}: ${fmtText(pick.text.replace(/\{FE\}/g, ' '), st, placeNames(), ctx())}`; return true;
}
function scriptReplay() { const r = V.conv?.last; if (r) return startVoice({ id: V.conv.n }, r); const q = V.lastRemark; if (q) startVoice({ id: 15, troopO: q.o }, q.line); }   // (before the script's first line: the troop's answer that started it)   // 9ed5: " WHAT ? " says the line again
/** 171a: runs ops until one waits for a click. */
async function scriptStep() {
  if (V.blocked) return; V.picture = null;   // the final picture or the credits are playing
  const S = g.extra.script; if (!S) return scriptEnd(); if (S.credits) return;   // 167c never returns to the script
  for (;;) {
    const op = sb(S.pc++);
    if ([0, 4, 6, 0x0a, 0x0c, 0x12].includes(op)) V.scriptWhat = false; else if (op === 2 || op === 0x0e) V.scriptWhat = true;   // 1392 / 1399: DS:1FBA (Continue...) or DS:1FAE (with " WHAT ? ")
    if (op === 0 || op === 0x12) {                       // 13c8: the room and its cast; 148d (0x12): after a transition, and Paul's companions leave
      const room = sb(S.pc); S.cast = S.pc + 1; S.pc += 2 + sb(S.pc + 1); g.st[4] = room; V.kind = 'cave'; V.rec = room; V.conv = null; V.msg = ''; stopVoice();
      if (op === 0) continue;
      g.st[0xe8] = 0; g.setw(0x1152, 0xffff); for (let n = 0; n < 14; n++) g.st[0xfd8 + 16 * n + 15] &= ~0x40; break;   // NOT PORTED: d763 (the panel)
    }
    if (op === 4) { V.conv = null; V.msg = ''; stopVoice(); continue; }   // 13db: the room again
    if (op === 6) { V.conv = { n: sb(S.pc++), script: true }; V.msg = ''; continue; }   // 140b: the person shown, no line
    if (op === 8) break;                                  // 1474: a click goes on
    if (op === 2) { if (scriptSay(sb(S.pc++))) break; continue; }
    if (op === 0x0e || op === 0x10) {   // 13a0 / 13aa: a Fremen troop's leader speaks (0x0F); on the Dune Map 13a0 opens the spice density window ([46EB] |= 0x40)
      if (V.kind === 'map' && V.mp) { V.overlay = op === 0x0e; V.mp.dens = null; V.mp.intro = false;   // 13aa: 58fa closes it again, the box (5,5)-(232,72) for the line
        if (scriptSay(0x0f)) { V.mp.infoText = V.msg.replace(/^[^:]*: /, ''); V.msg = ''; break; } continue; }
      if (scriptSay(0x0f)) break; continue; }
    if (op === 0x0a) { while (g.hour < 13) g.advanceHours(1); V.conv = null; V.msg = ''; V.picture = { n: 0, x: 0x4e, y: 0x21 }; break; }   // 1422: time passes to the evening, then the outdoor picture with CHANKISS (resource 0x27) sprite 0 at (0x4e, 0x21): the list DS:2290
    if (op === 0x0c) { V.conv = null; V.msg = ''; V.picture = { n: 1, x: 0x1a, y: 4 }; break; }   // 1442 chankiss: the outdoor picture (37b2) and CHANKISS sprite 1 at (0x1A, 4): the list DS:2298 - Paul and Chani
    if (op === 0x14) { persist(); await finalPicture(); return; }   // 14c9 (then 178e: the next click goes on)
    if (op === 0x16) { S.credits = true; persist(); return creditsRoll(); }   // 167c
    return scriptEnd();                                   // 0xFF the end; 0x14 / 0x16 the ending (not ported here)
  }
  persist(); render();
}
/** 1736: the end: Paul's room [4] back as it was ([4776]), [4774] = 0. */
function scriptEnd() {
  const S = g.extra.script; g.extra.script = null; V.script = null; V.scriptWhat = undefined; V.conv = null; V.msg = ''; stopVoice();
  if (S) { g.st[4] = S.back; if (V.kind === 'cave') { if (S.back > 1) V.rec = S.back; else V.kind = 'outside'; } }
  persist();
  // 1758: in a room ([FB] >= 0) the view comes back through transition 0x2A (0fa7 -> 189a: the 8x8 spiral to black and back); on the Dune Map
  // it goes straight back to the troop's box (780a)
  if (V.kind === 'map') render(); else dissolve(async () => { await render(); }, true);
}
function playSegment(k) {
  if (!voice) return;
  // a8fd-a909: the page counter is the phrase word's high nibble, so page k of a line has its own file, take letter 'A' + k (Gurney's stillsuit line:
  // PE015I then PE015IB); it plays when the page comes up
  if (voice.pageFiles) { const nm = voice.pageFiles[k]; if (!nm) return; if (k > 0) { try { voice.audio.pause(); } catch {} const a = new Audio(fresh(`assets/voice/${nm}.wav`)); a.volume = mixVol(0); voice.audio = a; voice.lip = LIPS[nm]?.l || []; voice.name = nm; } voice.audio.currentTime = 0; voice.audio.play().catch(() => {}); return; }
  const seg = voice.segs?.[k]; if (!seg && k > 0) return; clearInterval(voiceWatch);   // no split found: the voice just runs on
  const t0 = seg ? seg[0] * 0.04 : 0; voice.audio.currentTime = t0; voice.stop = seg && seg[1] != null ? seg[1] * 0.04 + 0.1 : null;
  voice.audio.play().catch(() => {});
  if (voice.stop != null) voiceWatch = setInterval(() => { if (!voice || voice.audio.currentTime >= voice.stop) { try { voice?.audio.pause(); } catch {} clearInterval(voiceWatch); } }, 25);
}
// ---------- the dialogue log (a tool of the page, not of the game): every line spoken, by whom, the words and the voice file played ----------
const DLOG = (() => { try { return JSON.parse(localStorage.getItem('dune.dialogue') || '[]'); } catch { return []; } })();
const speakerName = w => w.troopO ? (w.id === 12 ? 'Harkonnen captain' : `Troop ${g.st[w.troopO]} leader`) : (w.name ?? PEOPLE[w.id] ?? `Person ${w.id}`);
function logDialogue(w, r, file) {
  if (!r?.text) return;
  let text; try { text = fmtText(r.text.replace(/\{FE\}/g, ' '), g.st, placeNames(), w.troopO ? { fields: true, days: g.jobDays } : ctx()); } catch { text = r.text; }
  const e = { t: `Day ${g.day} h${g.hour}`, who: speakerName(w), text, file: file || '(no voice)' };
  DLOG.push(e); if (DLOG.length > 1000) DLOG.splice(0, DLOG.length - 1000);
  try { localStorage.setItem('dune.dialogue', JSON.stringify(DLOG)); } catch {}
  const list = document.getElementById('dlog-list'); if (list) list.prepend(dlogRow(e));
  const cnt = document.getElementById('dlog-n'); if (cnt) cnt.textContent = DLOG.length;
}
const dlogRow = e => h('div', {}, h('span', { class: 'dim' }, e.t + ' · '), h('b', {}, e.who), ': ', e.text, h('span', { class: 'dim' }, ` [${e.file}]`));
function dlogPanel() {
  return h('details', { class: 'news dlog', open: (() => { try { return localStorage.getItem('dune.dlogOpen') !== '0'; } catch { return true; } })(),
      ontoggle: e => { try { localStorage.setItem('dune.dlogOpen', e.target.open ? '1' : '0'); } catch {} } },
    h('summary', {}, 'Dialogue log (', h('span', { id: 'dlog-n' }, DLOG.length), ') ',
      h('button', { onclick: ev => { ev.preventDefault(); navigator.clipboard?.writeText(DLOG.map(e => `${e.t} | ${e.who}: ${e.text} [${e.file}]`).join('\n')); }, title: 'Copy the whole log' }, 'Copy'),
      h('button', { onclick: ev => { ev.preventDefault(); DLOG.length = 0; try { localStorage.removeItem('dune.dialogue'); } catch {} render(); }, title: 'Empty the log' }, 'Clear')),
    h('div', { id: 'dlog-list' }, DLOG.slice().reverse().map(dlogRow)));
}
function startVoice(w, r) {
  const name = voiceName(w.id, r, V.kind === 'cave'); logDialogue(w, r, name);
  stopVoice(); if (V.mix?.voice === false) return; if (!name) return;
  const audio = new Audio(fresh(`assets/voice/${name}.wav`)); audio.volume = mixVol(0); const pages = (r.text || '').split('{FE}').length, lip = LIPS[name]?.l || [];
  const pageFiles = pages > 1 ? Array.from({ length: pages }, (_, k) => k ? name.replace(/[A-Z]?$/, m => /[IO]$/.test(name) ? m + String.fromCharCode(65 + k) : String.fromCharCode(65 + k)) : name) : null;
  const ownPages = pageFiles && pageFiles.slice(1).every(n => n in LIPS);
  voice = { audio, lip, name, pageFiles: ownPages ? pageFiles : null, segs: pages > 1 && !ownPages ? voiceSegments(LIPS[name]?.p || [], LIPS[name]?.q || [], pages) : null }; playSegment(0);
  const next = w.id >= 14 && (r.flags_a & 15) === 13 ? placeClip(w.troopO ? g.w(0x2c) : g.w(0x114e), V.kind === 'cave') : null;
  if (next) { const v0 = voice; audio.addEventListener('ended', () => { if (voice !== v0) return; const a2 = new Audio(fresh(`assets/voice/${next}.wav`)); a2.volume = mixVol(0); voice = { audio: a2, lip: LIPS[next]?.l || [], name: next, segs: null }; a2.play().catch(() => {}); }); }
}

// ---------- dialogue close-ups (the talking heads, seg000:9197-9c25; data from tools/heads.py) ----------
// A conversation shows the person's head and shoulders over a magnified copy of the place. The picture is assembled from the person's own
// sprite sheet: a frame table (sprite, x, y entries) and sequences (many short frame lists; the game picks one at random every 8 ticks,
// so the head blinks now and then). The smuggler's head is chosen by his village: sequence = first name byte >> 1 (seg000:9123).
const HEADSHEET = { 0x2d: 'PAUL', 0: 'LETO', 1: 'JESS', 2: 'HAWA', 3: 'IDAH', 4: 'GURN', 5: 'STIL', 6: 'KYNE', 7: 'CHAN', 8: 'HARA', 9: 'BARO', 10: 'FEYD', 11: 'EMPR', 13: 'SMUG' };
const HEADS = await fetch('assets/heads.json').then(r => r.json()).catch(() => null);
const headPics = {};
// OURS (switch hdSprites): a head piece's hqx 4x version (tools/build_hd.py -> assets/img/hd), or null when it has not been built
const headPicsHD = {};
async function headPicHD(sheet, i) { const k = sheet + i; if (!(k in headPicsHD)) { const im = new Image(); im.src = fresh(`assets/img/hd/${sheet}_${String(i).padStart(3, '0')}.png`); try { await im.decode(); headPicsHD[k] = im; } catch { headPicsHD[k] = null; } } return headPicsHD[k]; }
async function headPic(sheet, i) { const k = sheet + i; if (!headPics[k]) { const im = new Image(); im.src = fresh(`assets/img/${sheet}_${String(i).padStart(3, '0')}.png`); try { await im.decode(); } catch {} headPics[k] = im; } return headPics[k]; }
// frames that replace the mouth while the person speaks (single-sprite frames in the sheet): SMUG per head, IDAH replaces frame 3
const MOUTHS = { SMUG: [[6, 7, 8, 9], [12, 13, 14, 15], [19, 20, 21, 23], [12, 13, 14, 15], [32, 34, 35, 33], [32, 34, 35, 33]] };
// the mouth: the largest group of single-sprite frames drawn at one spot (the idle lists contain one of them; speaking swaps it at random)
const mouthGroups = {};
function mouthGroup(sheet, H) {
  if (mouthGroups[sheet]) return mouthGroups[sheet];
  if (sheet === 'PAUL') return mouthGroups[sheet] = [];
  if (sheet === 'EMPR') return mouthGroups[sheet] = H.frames.map((f, k) => [f, k + 2]).filter(([f]) => f.some(q => q[1] === 66 && q[2] === 61)).map(([, id]) => id);   // the Emperor's mouth frames all have a sprite at (66, 61), one or two sprites: the single-sprite rule found his eyes (58, 22) and left his idle mouth moving   // PAUL's one-sprite frames at (127,57) are the eye strips (sprites 1-9, chosen by 917a), not mouths: its lists are drawn as they are
  const by = {}; H.frames.forEach((f, k) => { if (f.length === 1) (by[f[0][1] + ',' + f[0][2]] ??= []).push(k + 2); });
  return mouthGroups[sheet] = Object.values(by).sort((a, b) => b.length - a.length)[0] || [];
}
// the resting mouth: the one the idle lists use most
const rests = {};
function restMouth(sheet, H) {
  if (rests[sheet]) return rests[sheet];
  const mg = mouthGroup(sheet, H), n = {}; for (const q of H.seqs.slice(0, 4)) for (const l of q) for (const id of l) if (mg.includes(id)) n[id] = (n[id] || 0) + 1;
  return rests[sheet] = +Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] || mg[0];
}
let headTimer = null;
const headSeq = w => w.seq ?? w.face ?? (w.id === 13 ? (g.st[0x100 + 28 * V.k] >> 1) % 6 : 0);   // a troop leader: 9123 (troop number / 3, mod 15 or 17)
const headWho = () => V.conv && HEADS && (V.conv.headSheet ?? HEADSHEET[V.conv.n]) ? (V.conv.headSheet ?? HEADSHEET[V.conv.n]) : null;
// the number on the price card, in units of 10 kg (the card's own last 0 is printed in the sprite): the smuggler's price, Duncan's bill, the spice stock he reports
// Line action 10 (seg000:a25b): the line's phrase number + 0x801 ([4780]) looked up in the table at DS:197C (10 bytes: key, code, x, y, colours); a code
// under 0x38 is a COMMAND1 string drawn on the card at (x, y) (9ae7: the small font), 0x38 / 0x39 a number on the card's digit sprites, the bill [20] /
// the price [9D] (9b09). Duncan's purple card: 0x30 the stock {A0}, 0x31 / 0x32 yesterday's production up / down, 0x33-0x36 the shipments {B4}-{BA},
// 0x37 the demand {BC}; the smuggler: his price. (The Emperor's demand card, phrases 158-162 at (13, 91), needs his close-up, which the comms room
// does not show yet.)
const CARDS = { 0x89f: [0x37, 13, 91], 0x8a0: [0x37, 13, 91], 0x8a1: [0x37, 13, 91], 0x8a2: [0x37, 13, 91], 0x8a3: [0x37, 13, 91],
  0x8c6: [0x39, 86, 113], 0x8c7: [0x39, 86, 113], 0x8c8: [0x39, 86, 113], 0x8c9: [0x39, 86, 113], 0x8ca: [0x39, 86, 113], 0x8cb: [0x39, 86, 113],
  0x8e8: [0x30, 113, 89], 0x8ea: [0x31, 113, 86], 0x8eb: [0x32, 113, 86], 0x8f0: [0x37, 113, 89], 0x8f1: [0x33, 113, 89], 0x8f2: [0x34, 113, 89],
  0x8f3: [0x35, 113, 89], 0x8f4: [0x36, 113, 89], 0x8f5: [0x33, 113, 89], 0x8f6: [0x34, 113, 89], 0x8f7: [0x34, 113, 89], 0x8f8: [0x35, 113, 89],
  0x8f9: [0x36, 113, 89], 0x8fa: [0x36, 113, 89], 0x8fb: [0x35, 113, 89], 0x8fc: [0x36, 113, 89],
  0x909: [0x38, 151, 119] };   // DS:197C to its end (0xFFFF): 0x909 is Duncan's 'Look at this bill...' - the ledger with the bill [20]
function cardFor(w) {
  const r = V.conv?.last ?? (V.comm?.stage === 'show' ? V.comm.line : null); if (!r || ![4, 5, 10].includes(r.flags_a & 15)) return null;   /* actions 4 and 5 (a244 / a248, the menus) fall through into a25b, the card, as action 10 (a25b) does */
  const e = CARDS[r.phrase + 0x801]; if (!e) return null;
  if (e[0] >= 0x38) return { n: e[0] === 0x38 ? g.w(0x20) : g.st[0x9d] };
  return { n: 0, id: e[0], text: fmtText(COMMAND1[e[0] - 1], g.st, placeNames()), x: e[1], y: e[2] };
}
function cardNumber(w) {
  const c = cardFor(w); if (c) { V.cardText = c.text ? c : null; return c.n; }
  return null;
}
// the card rises and lowers with the sequences of the sheet: SMUG 6+2h / 7+2h (h = head), IDAH 5 / 6 for the purple card and 8 / 9 for the ledger
// DS:27FA: each head's mouth box (x0, y0, x1, y1 from the head's origin [1BF0]), by head number (9123); the lip-sync draws inside it (9de3 -> 9d2d)
const LIPRECT = [[66, 55, 99, 86], [47, 84, 105, 114], [63, 89, 140, 136], [68, 13, 101, 69], [40, 80, 104, 112], [56, 71, 114, 118], [38, 82, 109, 152], [72, 75, 114, 101],
  [48, 72, 101, 106], [68, 9, 113, 36], [82, 91, 126, 134], [66, 61, 120, 102], [56, 13, 84, 43], [44, 51, 86, 83], [68, 97, 119, 143], [91, 59, 137, 96], [72, 54, 100, 89]];
// 9123: the head number - persons 0-12 their own, the smuggler 0x0D, a Fremen troop leader 0x0E + (troop number mod 3) (FRM1-3); Paul (>= 0x11) has none
const LIPHEAD = { LETO: 0, JESS: 1, HAWA: 2, IDAH: 3, GURN: 4, STIL: 5, KYNE: 6, CHAN: 7, HARA: 8, BARO: 9, FEYD: 10, EMPR: 11, HARK: 12, SMUG: 13, FRM1: 14, FRM2: 15, FRM3: 16 };
const CARDSEQ = (sheet, seq, purple) => sheet === 'EMPR' ? [5, 5] : sheet === 'SMUG' ? [6 + 2 * seq, 7 + 2 * seq] : purple ? [5, 6] : [8, 9];
async function headCanvas(w, still = false, raw = false) {   // raw: without the CRT look (a vision draws it into its own picture, which gets the look once)   // still: no lip sync (a vision's speaker: his mouth stays at rest)
  const sheet = w.headSheet ?? HEADSHEET[w.id], H = HEADS[sheet], seq = headSeq(w);
  // 91a6-91b2: for the Harkonnen captain (person 0x0C) once held ([10A7] bit 0x10) [0F0] = 0x0A, and 995f / 9aa2 add it to the sequence's word index: the sheet's
  // second set of sequences (5-9: the handcuffed captain) is used instead of the first (0-4)
  const heldOff = () => sheet === 'HARK' && (g.st[0x10a7] & 0x10) && H.seqs.length > 9 ? 5 : 0, lists = H.seqs[seq + heldOff()];
  const pieces = [...new Set(H.frames.flat().map(e => e[0] - 1)), 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
  // HD sprites (switch): the head drawn at 4x from the hqx pieces - not for a vision's head (raw), which is drawn into its own 320 x 152 picture
  const HDH = !raw && R.on('hdSprites') ? 4 : 1;
  await Promise.all(pieces.map(i => headPic(sheet, i))); if (HDH > 1) await Promise.all(pieces.map(i => headPicHD(sheet, i)));
  const src = document.createElement('canvas'); src.width = 320 * HDH; src.height = 152 * HDH; const sx = src.getContext('2d'); sx.imageSmoothingEnabled = false; sx.setTransform(HDH, 0, 0, HDH, 0, 0);
  const p3 = crt && P3_OK && !raw, shown = h('canvas', { class: raw ? 'raw' : p3 ? 'p3c pic' : 'pic', width: 320 * HDH, height: 152 * HDH, style: raw ? 'z-index:2;position:absolute;left:0;top:0' : 'z-index:2' }), dx = shown.getContext('2d', p3 ? { colorSpace: 'display-p3' } : undefined);
  const fixedSeq = sheet === 'SMUG' || w.face != null || w.seq != null;
  // 9e12 / 9e75: with [47D0] set the mouth shape is offset by 4 per face in the sheet's last list (FRM1: 15 faces = 60 entries, FRM2/3: 17 = 68),
  // so a troop leader only ever uses his own four mouths
  const faceMouths = w.face != null && sheet !== 'SMUG' ? H.seqs[H.seqs.length - 1].slice(4 * seq, 4 * seq + 4) : null, faceMouthIds = faceMouths?.flat();
  let list = lists[0], tick = 0, up = !!V.cardUp, anim = null, last = V.cardLast || { n: null, purple: false };   // (what was on the card is kept across lines, so the right card lowers)
  let dropN = null; if (V.cardDrop) { V.cardDrop = false; dropN = last.n; const [, l] = CARDSEQ(sheet, seq, last.purple); anim = { lists: sheet === 'EMPR' ? [...H.seqs[l]].reverse() : H.seqs[l], i: 0 }; }   // 9b49: the card held over from the last line goes down first (talk)
  const put = (k, x, y) => { const im = headPics[k]; if (!im?.naturalWidth) return; const hd = HDH > 1 ? headPicsHD[k] : null; if (hd?.naturalWidth) sx.drawImage(hd, x, y, im.width, im.height); else sx.drawImage(im, x, y); };   // (the HD piece in the original's place and size)
  const paint = () => {
    const vo = still ? null : voice, playing = !!vo && !vo.audio.paused && !vo.audio.ended;
    const lipV = playing && vo.lip.length ? vo.lip[Math.min(Math.floor(vo.audio.currentTime * 25), vo.lip.length - 1)] : null;   // one mouth shape per 40 ms of the voice
    const talking = still ? false : vo ? playing && !vo.lip.length : Date.now() < (V.talkUntil || 0), n = cardNumber(w), purple = sheet === 'IDAH' && (n != null ? !(V.conv?.menu === 'choice' && g.extra.m476d) : last.purple);
    if (n != null) last = V.cardLast = { n, purple };
    if (n != null && !up && !anim) { up = true; dropN = null; V.cardUp = true; const [r] = CARDSEQ(sheet, seq, purple); anim = { lists: H.seqs[r], i: 0 }; }       // the card rises (frames from the sheet)
    else if (n == null && up) { up = false; V.cardUp = false; const [, l] = CARDSEQ(sheet, seq, last.purple); anim = { lists: sheet === 'EMPR' ? [...H.seqs[l]].reverse() : H.seqs[l], i: 0 }; }   // and lowers (the Emperor's canister: MODEL, the same frames backwards)
    const shownN = dropN ?? n ?? last.n, cardOn = n != null || anim;
    let ids;
    if (anim) { ids = [...anim.lists[anim.i]]; if (++anim.i >= anim.lists.length) anim = null; }
    else if (n != null) ids = sheet === 'EMPR' ? [...list, 45] : purple ? [2, 3, 5, 37] : sheet === 'IDAH' ? [2, 3, 5, 55] : [...list, 56];   // risen: the purple card in Duncan's raised hand, the ledger, the smuggler's card
    else ids = [...list];
    let lipIds = [];
    if (lipV != null) {   // the voice's own lip data: shape v is entry v (+5 per head for the smuggler) of the sheet's last sequence
      const L = H.seqs[H.seqs.length - 1], mg = mouthGroup(sheet, H);
      // 9e12-9e31: entry v, + 4 x (face) for a head with faces ([47D0]), + the face once more for the smuggler ([22A6] = 0x0D); drawn last, over the
      // frame as it stands (its own mouth included), inside the head's mouth box (below)
      lipIds = (sheet === 'SMUG' ? L[lipV + 5 * seq] : faceMouths ? L[lipV + 4 * seq] : L[lipV]) || [];
      if (LIPHEAD[sheet] == null) { ids = ids.filter(id => !(faceMouthIds ?? mg).includes(id)); ids.push(...lipIds); lipIds = []; }   // (no box known: Paul, 917a - as before)
    } else if (sheet === 'SMUG') { const set = MOUTHS.SMUG[seq], f = talking ? set[Math.floor(Math.random() * set.length)] : seq === 5 ? 33 : null; if (f != null) ids.push(f + 2); }
    else if (faceMouths) { if (talking) { ids = ids.filter(id => !faceMouthIds.includes(id)); ids.push(...faceMouths[Math.floor(Math.random() * 4)]); } }   // at rest: the face's own list as it is
    else { const mg = mouthGroup(sheet, H), k = ids.findIndex(id => mg.includes(id)); if (k >= 0) ids[k] = talking ? mg[Math.floor(Math.random() * mg.length)] : restMouth(sheet, H); }   // the mouth only moves while a line is spoken (until the voice audio drives it)
    sx.clearRect(0, 0, 320, 152);
    const digits = shownN == null || (cardFor(w) ?? V.cardText)?.text ? '' : String(shownN).padStart(5, ' ');   // a text card has no digits
    for (const id of ids) for (const [s, x, y] of H.frames[id - 2] || []) {
      if (s >= 1 && s <= 5 && (sheet === 'SMUG' || sheet === 'IDAH')) { const d = digits[s - 1]; if (cardOn && d && d !== ' ') put(sheet + (+d + 6), x, y); continue; }   // digit glyphs are sprites 6 (zero) to 15; 5 is the blank (seg000:9b2a)
      if (sheet === 'SMUG' && seq === 5 && s === 17 && id === 38) continue;   // the goggled head has no beard of its own: its lower face comes from the mouth frames
      put(sheet + (s - 1), x, y);
    }
    // a72e -> a73c / 9de3 -> 9d2d: a mouth shape from the voice's lip data is drawn clipped to the head's mouth box ([DC28] = DS:27FA + 8 x head: x0, y0,
    // x1, y1), so shapes that carry more of the body (the smuggler's sprite 57 at 0,50; Kynes', Gurney's, Stilgar's) only ever repaint the mouth
    if (lipIds.length) { const [x0, y0, x1, y1] = LIPRECT[LIPHEAD[sheet]]; sx.save(); sx.beginPath(); sx.rect(x0, y0, x1 - x0, y1 - y0); sx.clip();
      for (const id of lipIds) for (const [s, x, y] of H.frames[id - 2] || []) put(sheet + (s - 1), x, y);
      sx.restore(); }
    if ((purple && cardOn && ids.includes(37)) || (sheet === 'EMPR' && cardOn && ids.includes(45))) { const c = cardFor(w) ?? V.cardText; if (c?.text) { V.cardText = c; const P = H.pal || [], col = k => P[k] ? `rgb(${P[k]})` : null, cw = c.id === 0x37 ? 0x3338 : 0x462c;
      c.text.split('\n').forEach((t, k) => smallText(sx, t, c.x, c.y + 7 * k, col(cw & 255), col(cw >> 8))); } }   // 9afb: the card's text at (x, y) in the small font (d075), colours from the record's 4th word (DS:1984 table: 0x462C for 0x30-0x36, 0x3338 for 0x37): low byte the glyph, high byte the cell (DNVGA 1bf5); a new line goes back to x and 7 rows down (d1d1)
    dx.clearRect(0, 0, shown.width, shown.height); dx.drawImage(p3 ? crtCanvas(src) : src, 0, 0);
  };
  // (the timer stops when the head leaves the page, not before it is put there: the intro builds the next head while the screen fades)
  paint(); clearInterval(headTimer);
  headTimer = setInterval(() => { if (!shown.isConnected) { if (shown._on) clearInterval(headTimer); return; } shown._on = true; if (tick++ % 4 === 0) { const pool = fixedSeq ? H.seqs[seq + heldOff()] : H.seqs[Math.floor(Math.random() * Math.min(4, H.seqs.length)) + heldOff()]; list = pool[Math.floor(Math.random() * pool.length)]; } paint(); }, 80);   // 994f: with [47D0] = 0 one of the first four sequences at random; with [47D0] set (a troop leader, 9123; the smuggler) always sequence [47D0] - 1, so his face stays his
  if (!V.cuOn && V.mirror) { shown.style.transition = 'none'; shown.style.transform = 'translateX(-25%)'; shown.style.opacity = '0'; requestAnimationFrame(() => requestAnimationFrame(() => { shown.style.transition = 'transform .35s ease-out, opacity .25s'; shown.style.transform = ''; shown.style.opacity = ''; })); }   // the head slides in: only in Paul's mirror (the user's recording). A close-up conversation shows the head at once - nothing in 9197-9c25 slides it in (baseline: the slide was added by an early guess and is gone)
  return shown;
}
// the backdrop (what is behind the person) magnified about three times, as the real close-ups show it
// 3af9-3b55: the close-up's background. The room is drawn without its people (37b5) and, when the speaker has a spot in it ([47F8 + 4 x person], the
// troop leader's 0x0F + [476C]; none in a battle, [2B]), DNVGA's mode 6 (3949 -> 3b46) blows the 80 x 38 area at that spot (x up to 0xF0, y up to
// 0x71) up 4 times over the whole view, at once. Someone without a spot there (a companion) talks over the room as it is.
function zoomBack(sc, w) {
  const id = w == null ? null : typeof w === 'number' ? w : (w.slot ?? w.id), p = id != null && !g.st[0x2b] ? V.roomSpots?.[id] : null; if (!p || p[0] < 0 || p[1] < 0) return;
  const dx = Math.min(0xf0, p[0]), by = Math.min(0x71, p[1]), all = [...sc.children], keep = all.filter(n => n.classList?.contains('tag') || n.classList?.contains('cap')), kids = all.filter(n => !keep.includes(n));
  const z = h('div', { class: 'zoom', style: `position:absolute;inset:0;overflow:hidden;transform:scale(4);transform-origin:${(4 * dx / 3) / 320 * 100}% ${(4 * by / 3) / 152 * 100}%` }, kids); sc.replaceChildren(z, ...keep);   // (the place tag and the captions are the page's own, not part of the picture)
}

// ---------- helpers ----------
const roomImg = s => salOf(s).files[(areaOf(s).rooms[firstRec(s) - 1] ?? areaOf(s).rooms[0]).layout];
/** The panel's arrows outside (seg000:3f27, core walk): at the place an exit into the room list enters it, an exit with bit 0x80 steps out into the
 * desert that way; in the open each arrow is a step, and stepping back onto a place's spot arrives there (4002 -> 401f, shot on arrival 503c). */
function outsideArrow(bp) {
  if (V.blocked) return;
  const s = here(), d = ['', 'up', 'right', 'down', 'left'][bp], ex = V.desert ? null : areaOf(s)?.rooms[0]?.neighbours[d] ?? 0;
  if (!V.desert && !(ex & 0x80)) { if (ex && canEnter(s)) enter(s); return; }
  const r = g.paulWalk(bp, ex);
  if (r?.place) { const k = g.sietches.find(q => q.o === r.place)?.k ?? V.k; V.desert = false; V.k = k; V.view = 0; V.msg = ''; if (shotOnArrival(g.sietch(k))) V.pendingShot = true; persist(); render().then(shotAfterLanding); return; }
  V.desert = true; V.view = 0; V.msg = ''; persist();
  const sun = g.exposure(); if (sun) return sunPause(sun);
  render();
}
// seg000:3723: from 20 steps in the open, every 16 the sun (SUN.HSQ in the hour's palette) for units x 256 timer ticks (1.28 s each); at 55 steps or more
// that moment ends in the collapse (3757)
async function sunPause(ex) {
  V.blocked = true; V.sun = true; await render();
  setTimeout(() => { V.sun = false; if (ex.collapse) collapse(); else { V.blocked = false; render(); } }, ex.sun * 1280);
}
// seg000:3757-37a7: WORMSUIT and DEAD3's pictures one by one (0e77: 5 times the next picture brought in by transition 0x3c; about 2 s a picture on the
// user's recording - the transition's own timing is not decoded), 5 hours pass, Paul is carried to the last place (core rescue), and the view comes in
// with transition 0x34 (the dissolve)
async function collapse() {
  const gen = V.gen; V.blocked = true; musicOverride = 'WORMSUIT'; applyMusic();
  await dead3Stages(); if (V.gen !== gen) return;
  g.advanceHours(5); g.rescue();
  const s = g.sietches.find(q => q.o === g.w(0x1150)); V.k = s.k; V.desert = false; V.view = 0;
  if (g.st[4] > 1) { V.kind = 'cave'; V.rec = g.st[4]; } else V.kind = 'outside';
  musicOverride = null; applyMusic(); V.blocked = false; persist();
  await dissolve(() => render()); greetOnArrival();
}
// ---------- the ending (event script 128F, ops 14 and 16) ----------
async function finalSprite(k) { const im = new Image(); im.src = fresh(`assets/img/FINAL_${String(k).padStart(3, '0')}.png`); try { await im.decode(); } catch {} return im; }
// 14c9: FINAL.HSQ sprites 0-2 (the red landscape) faded in from black (157e / 1566), the hawk (sprite 3 at (52, 0)) brought in by driver effect 0x22, 300 ticks
// (1.5 s), then "THE END" (sprite 4 at (90, 64)) faded in. MODEL: the fades' exact steps and effect 0x22 (not decoded) are approximated by opacity.
async function finalPicture() {
  V.blocked = true; stopVoice(); V.conv = null; V.msg = ''; musicOverride = 'WORMSUIT'; applyMusic();
  const sc = document.getElementById('scene'); if (!sc) return;
  const cv = h('canvas', { width: 320, height: 152, style: 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:9;background:#000;image-rendering:pixelated;transition:opacity 1.2s linear;opacity:0' }), x = cv.getContext('2d');
  for (const k of [0, 1, 2]) x.drawImage(await finalSprite(k), 0, 0);
  sc.append(cv); await new Promise(r => requestAnimationFrame(() => { cv.style.opacity = 1; setTimeout(r, 1300); }));
  const hawk = await finalSprite(3), end = await finalSprite(4), top = h('canvas', { width: 320, height: 152, style: 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:10;image-rendering:pixelated;transition:opacity .8s linear;opacity:0' });
  top.getContext('2d').drawImage(hawk, 52, 0); sc.append(top); await new Promise(r => requestAnimationFrame(() => { top.style.opacity = 1; setTimeout(r, 900); }));
  await new Promise(r => setTimeout(r, 1500));
  const t2 = h('canvas', { width: 320, height: 152, style: 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:11;image-rendering:pixelated;transition:opacity 1s linear;opacity:0' });
  t2.getContext('2d').drawImage(end, 90, 64); sc.append(t2); await new Promise(r => requestAnimationFrame(() => { t2.style.opacity = 1; setTimeout(r, 1100); }));
  for (const c of [cv, top, t2]) { c.style.pointerEvents = 'auto'; c.style.cursor = 'pointer'; c.onclick = () => scriptStep(); }   // 178e: any click goes on
  V.blocked = false; V.finalUp = [cv, top, t2];
}
// 167c: WORMSUIT, then the cast list CS:165A, one scene each 600 ticks (3 s) brought in by driver effect 0x3a (ours: the dissolve), the name ([11EB], from
// COMMAND1 0x121 on, + 1 a scene) at (10, 157) (15a8); at the list's end the game waits for a key and quits to DOS (16f1).
const CREDITS = [
  { final: 5 }, { sky: true, head: 0x2d }, { area: 0x20, room: 10, head: 0 }, { area: 0x20, room: 3, head: 1 }, { area: 0x20, room: 6, head: 4 },
  { area: 0x20, room: 4, head: 3 }, { area: 0x30, room: 2, head: 11 }, { area: 7, room: 3, head: 8 }, { area: 0x20, room: 8, head: 2 },
  { area: 8, room: 2, head: 5 }, { back: true, head: 9 }, { area: 0x30, room: 2, head: 10 }, { area: 8, room: 3, head: 7 }, { area: 0x10, room: 5, head: 6 }];
async function creditsRoll() {
  V.finalUp = null; V.blocked = true; musicOverride = 'WORMSUIT'; applyMusic(); const gen = V.gen;
  for (let i = 0; i < CREDITS.length; i++) {
    if (V.gen !== gen) return; const c = CREDITS[i], name = COMMAND1[0x121 + i - 1] ?? '';
    await dissolve(async () => {
      const sc = h('div', { id: 'scene', class: 'room' });
      if (c.final != null) { const cv = h('canvas', { class: 'pic', width: 320, height: 152, style: 'background:#000' }); cv.getContext('2d').drawImage(await finalSprite(c.final), 64, 52); sc.append(cv); }
      else {
        if (c.sky) { const cv = h('canvas', { class: 'pic', width: 320, height: 152 }); await introDesert(cv.getContext('2d')); sc.append(cv); }   // 094a: the sky bands and INTDS sprite 0 at (0, 60)
        else if (c.back) { const cv = h('canvas', { class: 'pic', width: 320, height: 152, style: 'background:#000' }), x = cv.getContext('2d');   // 09ad: BACK.HSQ by the list DS:153A (4 mirrored at 0, 4 at 236, 3 at 83)
          for (const [k, X, fl] of [[4, 0, true], [4, 236, false], [3, 83, false]]) { const im = new Image(); im.src = fresh(`assets/img/BACK_${String(k).padStart(3, '0')}.png`); try { await im.decode(); } catch {} x.save(); if (fl) { x.translate(X + im.width, 0); x.scale(-1, 1); x.drawImage(im, 0, 0); } else x.drawImage(im, X, 0); x.restore(); }
          sc.append(cv); }
        else { const fake = c.area === 0x20 ? g.sietch(0) : { k: 1, area: c.area }, rec = areaOf(fake)?.rooms[c.room - 1]; if (rec) sc.append(h('img', { src: 'assets/rooms/' + salOf(fake).files[rec.layout] })); }
        V.cuOn = false; zoomBack(sc, c.head); V.cuOn = true; sc.append(await headCanvas({ id: c.head, name }));
      }
      // 15a8: the cast name ([11EB]) at (10, 157) with the font selected by 0d08f ([2518] = d16a): resource 0x13 = GENERIC.HSQ, one gold sprite per character (sprite
      // char - 0x20, advance = its width + 2). The game draws it below the picture on a cleared screen; our scene has no rows below 152, so it is drawn at the picture's
      // bottom (y 134): APPROXIMATION of the row only.
      { const nm = h('canvas', { width: 320, height: 152, class: 'pic', style: 'z-index:3;background:none' }), nx = nm.getContext('2d'); nx.imageSmoothingEnabled = false; let px = 10;
        for (const ch of name.trim()) { const k = ch.charCodeAt(0) - 0x20; if (k < 0 || k > 90) continue; const gi = await loadImg(`assets/img/GENERIC_${String(k).padStart(3, '0')}.png`); if (gi?.naturalWidth) { nx.drawImage(gi, px, 134); px += gi.naturalWidth + 2; } else px += 6; }
        sc.append(nm); }
      document.getElementById('scene')?.replaceWith(sc);
    });
    await new Promise(r => setTimeout(r, 3000));
  }
  V.endScene = document.getElementById('scene'); g.extra.script = null; V.script = null; V.blocked = false; V.cuOn = false;
  g.extra.over = 'THE END'; persist(); render();   // (the game waits for a key and quits; ours offers the saves)
}
// ---------- the story before a new game (play_intro2, seg000:021c) ----------
// WORMSUIT plays; pages 1-8 each: copy_pal_and_transition (the screen through black) to the page drawn by the table CS:020C, its text COMMAND1 0x116 +
// page (088af; get_phrase_or_command_string counts from 1, so page 1 is entry 0x117, the tall font, from the screen's top-left of the area below the picture), the narrator's voice PZ00<page>I (ab4f: bx 0x19 = 'Z'), then
// wait_interruptable 0xFA0 (4000 ticks, 20 s; a click goes on to the next page, Esc ends it all, 0241). After page 8 XPLAIN9 comes in (transition 0x10),
// 200 ticks, the sunrise over it (038f1 with bl 0x0C, 1200 ticks), then the game in the palace's throne room (008f0: dx 0x200A, room 10).
const introImgs = {};
const introImg = name => introImgs[name] ??= (async () => { const im = new Image(); im.src = fresh(`assets/img/${name}.png`); try { await im.decode(); } catch {} return im; })();
const starsImg = k => introImg('STARS_' + String(k).padStart(3, '0'));
// 0a44 (cx = c): STARS sprites 0-2 side by side from x = -c*c/2; sprite 0x24 centred at (4x + 0x45, 0x4E); sprite 0x25 + c/4 at (c*4 + 0xF2 while c <= 0x14,
// else 2x + 0x3E2; y 0x67); sprite c + 3 at (-x/16 + 0x80, 0x4F) (c343 centres a sprite on the point)
async function introStars(x, c) {
  const d0 = -((c * c) >> 1); x.fillStyle = '#000'; x.fillRect(0, 0, 320, 152);
  for (let k = 0; k < 3; k++) x.drawImage(await starsImg(k), d0 + 304 * k, 0);
  const ctr = async (k, cx, cy) => { const im = await starsImg(k); if (im.naturalWidth) x.drawImage(im, Math.round(cx - (im.width >> 1)), Math.round(cy - (im.height >> 1))); };
  await ctr(0x24, d0 * 4 + 0x45, 0x4e); await ctr(0x25 + (c >> 2), c <= 0x14 ? c * 4 + 0xf2 : d0 * 2 + 0x3e2, 0x67); await ctr(c + 3, (-d0 >> 4) + 0x80, 0x4f);
}
// 02e3: the stars at c = 0x20, then the globe (setup_globe_draw, draw_globe_with_atmosphere) turning (frame task b9ae); its land in palette 16 + height,
// STARS.HSQ's colours (the recording's globe has exactly those)
async function introGlobe(x, timers) {
  await introStars(x, 0x20); await groundCanvas(); if (!GLOBDATA) GLOBDATA = new Uint8Array(await (await fetch(fresh('assets/map/GLOBDATA.bin'))).arrayBuffer());
  const gl = { ...globeHome() }, M = MAPTEX.d, T = MAPTEX.t, bg = x.getImageData(96, 25, 128, 109), SP = await fetch(fresh('assets/sky/STARS_pal.json')).then(r => r.json());
  const draw = () => { if (globePixTilt !== gl.tilt) { globePix = globePixels(gl.tilt); globePixTilt = gl.tilt; }
    const im = new ImageData(new Uint8ClampedArray(bg.data), 128, 109), d = im.data, P = globePix, rot = ((Math.round(gl.rot) % 398) + 398) % 398, F = Math.floor(((rot << 16) + 0x8000) / 0x18e);
    const put = (px, py, b) => { const c = SP[16 + (b & 15)], o = ((py - 25) * 128 + (px - 96)) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; };
    for (let i = 0; i < P.length; i += 7) { const e = P[i + 2], off = T.getUint16(e * 8), wid = T.getUint16(e * 8 + 2), st = e === 0 ? rot : Math.floor(2 * wid * F / 65536) & 0xffff;
      const bx = P[i + 3] ? -off : off, ax = P[i + 4] ? wid - P[i + 5] : P[i + 5], n = 2 * wid; let L = st - ax; if (L < 0) L += n; let R = st + ax; if (R - n >= 0) R -= n;
      put(P[i], P[i + 1], M[25340 + bx + L]); put(P[i + 6], P[i + 1], M[25340 + bx + R]); }
    x.putImageData(im, 96, 25); };
  draw(); let last = performance.now();
  timers.push(setInterval(() => { const n = performance.now(); gl.rot = (gl.rot + (n - last) / 1000 * 1.85) % 398; last = n; draw(); }, 120));
}
async function introBack(x, list, fill = '#000') { x.fillStyle = fill; x.fillRect(0, 0, 320, 152);   // draw_icons_list_at_si on BACK.HSQ: sprite (0x4000 = mirrored), x, y
  for (const [k, X, Y] of list) { const im = await introImg('BACK_' + String(k & 0x1ff).padStart(3, '0')); x.save(); if (k & 0x4000) { x.translate(X + im.width, Y); x.scale(-1, 1); x.drawImage(im, 0, 0); } else x.drawImage(im, X, Y); x.restore(); } }
// 094a: draw_sky (38b4: SKY bands 0-3, 40 wide, 8 times across at y 0, 20, 40, 60), then INTDS sprite 0 at (0, 60)
// draw_sky (38b4): SKY sprites 0-3, 40 wide, 8 times across at y 0, 20, 40, 60, in the time of day's palette
async function skyBands() { const cv = h('canvas', { class: 'pic', width: 320, height: 152 }), x = cv.getContext('2d');
  for (const [k, hh] of [[0, 20], [1, 20], [2, 20], [3, 18]]) { const band = await spriteCanvas('SKY_' + String(k).padStart(3, '0'), 40, hh); for (let px = 0; px < 320; px += 40) x.drawImage(band, px, 20 * k); }
  return cv; }
async function introDesert(x) { x.fillStyle = '#000'; x.fillRect(0, 0, 320, 152);
  for (const [k, hh] of [[0, 20], [1, 20], [2, 20], [3, 18]]) { const band = await spriteCanvas('SKY_' + String(k).padStart(3, '0'), 40, hh); for (let px = 0; px < 320; px += 40) x.drawImage(band, px, 20 * k); }
  x.drawImage(await introImg('INTDS_000'), 0, 60); }
const STORY = [
  { draw: x => introStars(x, 0) },                                                    // 02de: the stars, c = 0
  { draw: (x, t) => introGlobe(x, t) },                                               // 02e3
  { draw: x => introDesert(x) },   // 094a
  { draw: x => introBack(x, [[0, 0, 0], [1, 52, 25], [2, 108, 51]]), head: 0x2d },     // 07ee: BACK by DS:1526, Paul
  { draw: x => introBack(x, [[0x4004, 0, 0], [4, 236, 0], [3, 83, 0]]), head: 9, dx: 0x52 },   // 09ad: BACK by DS:153A, the Baron (09c7 dx 0x52: the head's rect DS:1BF0 moved 82 right, its right end kept within 320)
  { draw: (x, t) => introGlobe(x, t) },                                               // 02e3
  { draw: x => introBack(x, [[0, 0, 0], [1, 52, 25], [2, 108, 51]]), head: 0x2d },     // 07ee
  { draw: async x => { x.fillStyle = '#000'; x.fillRect(0, 0, 320, 152); x.drawImage(await introImg('INT15'), 0, 0); } },   // 02fe -> 076a: INT15
];
async function storyPages() {
  const host = document.getElementById('scene'); if (!host) return;
  const gen = V.gen; V.blocked = true; V.story = true; musicOverride = 'WORMSUIT'; applyMusic();
  // the whole window, as the game fills the monitor: the 320 x 200 screen at the DOS aspect (4:3), centred on black, outside #scene (which every render replaces)
  const ov = h('div', { class: 'storyov', style: 'position:fixed;inset:0;background:#000;z-index:50;cursor:none;display:flex;align-items:center;justify-content:center' }), timers = [];
  const box = h('div', { style: 'position:relative;width:min(100vw,133.333vh);aspect-ratio:4/3' });
  const layer = h('div', { style: 'position:absolute;inset:0;overflow:hidden;opacity:0;transition:opacity .7s linear' }); box.append(layer); ov.append(box); document.body.append(ov);
  let next = null, quit = false; const wake = () => next?.();
  ov.onclick = wake; const onKey = e => { if (e.key === 'Escape') { quit = true; wake(); } else wake(); }; addEventListener('keydown', onKey);
  const wait = ms => new Promise(r => { const t = setTimeout(r, ms); next = () => { clearTimeout(t); r(); }; });
  const fade = to => new Promise(r => { layer.style.opacity = String(to); setTimeout(r, 720); });
  const pic = () => h('canvas', { width: 320, height: 152, style: 'position:absolute;left:0;top:0;width:100%;height:76%;image-rendering:pixelated' });
  try {
    for (let i = 0; i < STORY.length && !quit && V.gen === gen; i++) {
      timers.splice(0).forEach(clearInterval); const p = STORY[i], cv = pic(), x = cv.getContext('2d'); x.imageSmoothingEnabled = false; await p.draw(x, timers);
      const tx = h('canvas', { width: 320, height: 48, style: 'position:absolute;left:0;top:76%;width:100%;height:24%;image-rendering:pixelated' }), tc = tx.getContext('2d');
      gameLines(COMMAND1[0x117 + i] ?? '', 320).forEach((l, k) => { const n = l.words.length, base = l.rest == null || n < 2 ? 6 : 6 + Math.floor(l.rest / (n - 1)), extra = l.rest == null || n < 2 ? 0 : l.rest % (n - 1); let px = 0;
        l.words.forEach((wd, j) => { tallText(tc, wd, px, 14 + 10 * k, 'rgb(170,85,0)'); px += tallWidth(wd) + base + (j < extra ? 1 : 0); }); });
      const kids = [cv]; if (p.head != null) { V.cuOn = true; const hc = await headCanvas({ id: p.head, name: '' }); hc.style.cssText += `;position:absolute;left:${(p.dx ?? 0) / 3.2}%;top:0;width:100%;height:76%`; kids.push(hc); }
      layer.replaceChildren(...kids, tx); await fade(1); if (quit || V.gen !== gen) break;
      playNoticeVoice('PZ00' + (i + 1) + 'I'); await wait(20000); stopVoice(); if (quit) break; await fade(0);
    }
    if (!quit && V.gen === gen) {   // 0264: XPLAIN9 (resource 0x1B, in its own palette), 200 ticks, then 038f1 with bl 0x0C: SKYDN's entry 12 (resource 0x28 +
      // [22E3], which remove_all_frame_tasks sets to 1; our sky phase 4) as the target of colours 73-223 and 240-255 (39b9), faded in 0x40 steps, one each
      // 0x10 ticks (3916 / 391d), for 1200 ticks (your recording's last picture is this palette exactly)
      timers.splice(0).forEach(clearInterval); const cv = pic(), x = cv.getContext('2d'), im = x.createImageData(320, 152);
      const px = new Uint8Array(await fetch(fresh('assets/sky/XPLAIN9.bin')).then(r => r.arrayBuffer())), cur = Float32Array.from((await fetch(fresh('assets/sky/XPLAIN9_pal.json')).then(r => r.json())).flat()), tgt = SKY.palettes[4];
      const paint = () => { const d = im.data; for (let i = 0; i < px.length; i++) { const c = px[i] * 3; d[4 * i] = cur[c]; d[4 * i + 1] = cur[c + 1]; d[4 * i + 2] = cur[c + 2]; d[4 * i + 3] = 255; } x.putImageData(im, 0, 0); };
      paint(); layer.replaceChildren(cv); await fade(1); await wait(1000);
      let left = 0x40; const t0 = performance.now(); const tm = setInterval(() => { const due = 0x40 - Math.floor((performance.now() - t0) / 80); if (left <= 0) return clearInterval(tm);   // the steps by the clock (a slowed timer still arrives)
        while (left > Math.max(0, due)) { for (let i = 73 * 3; i < 224 * 3; i++) cur[i] += (tgt[i] - cur[i]) / left; for (let i = 240 * 3; i < 768; i++) cur[i] += (tgt[i] - cur[i]) / left; left--; } paint(); }, 40);
      timers.push(tm); await wait(6000); await fade(0);
    }
  } finally {
    timers.forEach(clearInterval); removeEventListener('keydown', onKey); stopVoice(); ov.remove(); V.cuOn = false; V.story = false; V.blocked = false; musicOverride = null; applyMusic(); render();
  }
}
window.openingIntro = () => openingIntro();
async function newGame() { await start('DUNE37S0.SAV'); await storyPages(); }
// ---------- the opening (play_intro, seg000:0580, the script CS:0337) ----------
// Each step is six words: a music time, the drawing (into the back buffer, the picture area 24 rows down: [3939] = 0x18), a second music time, the
// transition (negative: none), what plays, and the wait (wait_for_pcm_voice_interruptable: to the end of the voice when one is open, else that many
// ticks of 5 ms). With the CD's voices ([DBCD] >= 0) check_midi does not wait for the music, so the times are not used. Any key or click ends it all
// (stc_on_user_input, 05e4); at the end it starts again (05a1).
let SUNRS = null;
async function sunrsData() {
  if (SUNRS) return SUNRS; const m = await fetch(fresh('assets/sky/SUNRS.json')).then(r => r.json());
  m.px = await Promise.all(m.sprites.map((_, k) => fetch(fresh(`assets/sky/SUNRS_${String(k).padStart(3, '0')}.bin`)).then(r => r.arrayBuffer()).then(b => new Uint8Array(b)))); return SUNRS = m; }
const sunrsPal = (m, step) => { const p = m.base.map(c => [...c]); if (step != null) { const [first, cols] = m.steps[step]; cols.forEach((c, j) => { p[first + j] = c; }); } return p.flat(); };
// a picture of SUNRS sprites in its palette; .fade(step, n, ms): the palette stepped toward entry `step` n times, one step every ms (3916 / 391d)
async function sunrsScene(list) {
  const m = await sunrsData(), buf = new Uint8Array(320 * 152), cv = h('canvas', { width: 320, height: 152 }), x = cv.getContext('2d'), im = x.createImageData(320, 152);
  for (const [k, X, Y] of list) { const [w, hh] = m.sprites[k], px = m.px[k]; for (let y = 0; y < hh; y++) { const yy = Y + y; if (yy < 0 || yy >= 152) continue; for (let xx0 = 0; xx0 < w; xx0++) { const v = px[y * w + xx0], xx = X + xx0; if (v && xx >= 0 && xx < 320) buf[yy * 320 + xx] = v; } } }
  let cur = Float32Array.from(sunrsPal(m, null)); const paint = () => { const d = im.data; for (let i = 0; i < buf.length; i++) { const c = buf[i] * 3; d[4 * i] = cur[c]; d[4 * i + 1] = cur[c + 1]; d[4 * i + 2] = cur[c + 2]; d[4 * i + 3] = 255; } x.putImageData(im, 0, 0); };
  cv.setPal = step => { cur = Float32Array.from(sunrsPal(m, step)); paint(); };
  cv.fade = (step, n, ms) => new Promise(r => { const t = sunrsPal(m, step); let left = n; const tm = setInterval(() => { if (!cv.isConnected && left < n) { clearInterval(tm); return r(); } for (let i = 0; i < 768; i++) cur[i] += (t[i] - cur[i]) / left; paint(); if (--left <= 0) { clearInterval(tm); r(); } }, ms); });
  paint(); return cv;
}
const SUNRS_LIST = [[2, 0, 0], [3, 0, 0x19], [4, 0, 0x32], [5, 0, 0x4a], [6, 0x86, 0x5c], [0, 0, 0x66]];   // DS:1500
async function introPic(name) { const cv = h('canvas', { width: 320, height: 152 }), x = cv.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 320, 152); const im = await introImg(name); if (im.naturalWidth) x.drawImage(im, 0, 0); return cv; }
async function introRoom(area, room) { const fake = area === 0x20 ? g.sietch(0) : { k: 1, area }, rec = areaOf(fake)?.rooms[room - 1], cv = h('canvas', { width: 320, height: 152 }), x = cv.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, 320, 152); if (rec) { const im = new Image(); im.src = 'assets/rooms/' + salOf(fake).files[rec.layout]; try { await im.decode(); x.drawImage(im, 0, 0); } catch {} } return cv; }   // 008f0 + 037b2: the room dl of area dh (our room files are 320 x 200, the picture in their top 152 rows)
async function introBackCv(list, fill) { const cv = h('canvas', { width: 320, height: 152 }), x = cv.getContext('2d'); await introBack(x, list); if (fill) { /* drawn first by the caller */ } return cv; }
// 0acd: the night attack opens ATTACK.HSQ in ONMAP's place (the resource number at cs:C13C patched to 0x2B): sprite 2 tiled over rows 0-0x51 (DS:1582),
// sprite 3 over 0x51-0x86 (158A), then DS:11DD: sprite 0x31 at (0, 0x4C), sprite 1 at (0, 0x86); then the frame task 0b45 every 3 ticks:
//  - every 8 updates (0c3b) a launch from one of the 4 points of DS:1592 (rand & 0x0C): with bit 4 of the launch word clear a rocket, sprite 4 + 4k
//    (k = bits 1-2 of its high byte) moving (dx, dy) of DS:15A2 a step, its picture one of its four at random each step; with it set flak, sprite 0x14
//    moving 1 a step up and the swinging angle across (5198, speeds in 1/32, 0cea), its picture one of 0x14-0x1B; a launch sets the flash count
//    [+7] to 0x11 or 0x0B (rand)
//  - the flash (0d0d): at 0x10 palette 0x37, at 0x0A palette 0x36, laid at once, then each step faded toward 0x35 (colours 128-155)
//  - bursts (0b6b): after a pause of rand >> 8 updates, rand & 0x7F updates in which an explosion (0x1C + rand & 7, then its frames up to 0x2D) may
//    start at x < 320, y 0x30-0x5F
// a sprite is removed when it leaves the screen (0c1d). MODEL: rand is Math.random; a tick of the frame task taken as 5 ms
let ATTACK = null;
async function attackData() {
  if (ATTACK) return ATTACK; const m = await fetch(fresh('assets/sky/ATTACK.json')).then(r => r.json());
  m.px = await Promise.all(m.sprites.map((sz, k) => sz ? fetch(fresh(`assets/sky/ATTACK_${String(k).padStart(3, '0')}.bin`)).then(r => r.arrayBuffer()).then(b => new Uint8Array(b)) : null)); return ATTACK = m; }
// o.massive(): [473A] is up (MASSIVE ATTACK, 7317): 0c5b clears bit 4 of every launch word, so each launch is a rocket volley. cv.setFlash(v) writes
// [485D] (= [+7], 7382). Also the battle at Paul's place (2dd3 -> 0acd, the same scene and frame task).
async function introNight(o = {}) {
  const m = await attackData(), bg = new Uint8Array(320 * 152), buf = new Uint8Array(320 * 152), cv = h('canvas', { width: 320, height: 152 }), x = cv.getContext('2d'), im = x.createImageData(320, 152);
  const blit = (to, k, X, Y, clip = [0, 0, 320, 152]) => { const [w, hh] = m.sprites[k] ?? [0, 0], px = m.px[k]; if (!px) return; for (let y = 0; y < hh; y++) { const yy = Y + y; if (yy < clip[1] || yy >= clip[3]) continue; for (let xx0 = 0; xx0 < w; xx0++) { const v = px[y * w + xx0], xx = X + xx0; if (v && xx >= clip[0] && xx < clip[2]) to[yy * 320 + xx] = v; } } };
  for (let X = 0; X < 320; X += m.sprites[2][0]) blit(bg, 2, X, 0, [0, 0, 320, 0x51]);
  for (let X = 0; X < 320; X += m.sprites[3][0]) blit(bg, 3, X, 0x51, [0, 0x51, 320, 0x86]);
  blit(bg, o.battle ? g.st[0x11dd] : 0x31, 0, 0x4c); blit(bg, 1, 0, 0x86);   // 0af5: the list at DS:11DD (503c -> 5075 sets its sprite, core.battleBack; a new game holds 0x31)
  const palOf = k => { const p = m.base.map(c => [...c]); if (k != null) { const [first, cols] = m.steps[k]; cols.forEach((c, j) => { p[first + j] = c; }); } return p.flat(); };
  let cur = Float32Array.from(palOf(0x35)), target = palOf(0x35);   // the colours the flashes fade back to (your recording's steady green)
  const st = { t: 0, n: 0, launch: 0, pause: 0, burst: 0, flash: 0xff, angle: 0x20, swing: 0, dir: 0 }, parts = [];
  const rnd = n => Math.floor(Math.random() * n);
  const spawn = (k, cx, cy, vx, vy) => { const [w, hh] = m.sprites[k]; parts.push({ k, x: cx - (w >> 1), y: cy - (hh >> 1), vx, vy, fx: 0, fy: 0 }); };   // c60b: centred on the point
  const VEL = [[4, -6], [6, -4], [-6, -4], [-4, -6]], AT = [[0x7d, 0x65], [0x64, 0x65], [0xef, 0x7a], [0x10f, 0x7d]];   // DS:15A2, DS:1592
  const step = () => {
    if (--st.flash < 0) st.flash = 0xff;   // [+7], a byte
    if (st.flash <= 0x10) { if (st.flash === 0x10 || st.flash === 0x0a) { cur = Float32Array.from(palOf(st.flash === 0x10 ? 0x37 : 0x36)); target = palOf(0x35); } else { const n = st.flash + 1; for (let i = 0; i < 768; i++) cur[i] += (target[i] - cur[i]) / n; } }
    if (--st.pause < 0) { if (--st.burst < 0) { st.burst = rnd(128); st.pause = rnd(256); } else { const y = rnd(128), xx = rnd(512); if (y >= 0x30 && y < 0x60 && xx < 320) spawn(0x1c + (y & 7), xx, y, 0, 0); } }
    if (--st.t < 0) { st.t = 8;   // 0c3b
      if (--st.launch < 0) { st.flash = rnd(4) ? st.flash : rnd(4) ? 0x0b : 0x11; st.launch = rnd(8); st.word = (rnd(65536) & (o.massive?.() ? ~0x10 : ~0)) | (st.launch >= 4 ? 0x4000 : 0); }   // 0c58-0c76
      const w = st.word ?? 0, at = AT[(w & 0x0c) >> 2];
      if (!(w & 0x10)) { const k = (w >> 8) & 6, [vx, vy] = VEL[k >> 1]; spawn(4 + 2 * k, at[0], at[1], vx, vy); parts.at(-1).rocket = true; }
      else { if ((w & 0x4000) && Math.random() < .5) { st.angle += st.dir ? -10 : 10; if (st.angle < 0) { st.angle = 0; st.dir ^= 1; } if (st.angle >= 0x40) { st.angle = 0x3f; st.dir ^= 1; } }
        const a = (st.angle + 0xe0) & 255, b = (a + 0x20) & 255, s8 = v => (v & 0x80 ? v - 256 : v); let vx, vy;   // 5198
        if ((b & 0x7f) >= 0x40) { vx = b & 0x80 ? -0x20 : 0x20; let q = (a - 0x40) & 255; if (b & 0x80) q = (-(q - 0x80)) & 255; vy = s8(q); } else { vy = b & 0x80 ? 0x20 : -0x20; let q = a; if (b & 0x80) q = (-(q - 0x80)) & 255; vx = s8(q); }
        spawn(0x14, at[0], at[1], vx, vy); parts.at(-1).flak = true; } }
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i];   // 0bbe
      if (p.k >= 0x1c) { if (++p.k > 0x2d) { parts.splice(i, 1); continue; } }
      else if (p.flak) { const mv = (v, f) => { const t = Math.abs(v) + f, n = t >> 5; return [Math.sign(v) * n, t & 31]; }; let dx, dy; [dx, p.fx] = mv(p.vx, p.fx); [dy, p.fy] = mv(p.vy, p.fy); p.x += dx; p.y += dy; p.k = 0x14 + rnd(8); }
      else { p.k = (p.k & ~3) | rnd(4); }
      if (!p.flak) { p.x += p.vx; p.y += p.vy; }
      const [w, hh] = m.sprites[p.k]; if (p.x >= 320 || p.x + w < 0 || p.y + hh < 0) parts.splice(i, 1); }
  };
  const paint = () => { buf.set(bg); for (const p of parts) blit(buf, p.k, p.x, p.y); const d = im.data; for (let i = 0; i < buf.length; i++) { const c = buf[i] * 3; d[4 * i] = cur[c]; d[4 * i + 1] = cur[c + 1]; d[4 * i + 2] = cur[c + 2]; d[4 * i + 3] = 255; } x.putImageData(im, 0, 0); if (out) { const d = out.getContext('2d'); d.clearRect(0, 0, 320, 152); d.drawImage(p3 ? crtCanvas(cv) : cv, 0, 0); } };
  const p3 = o.battle && crt && P3_OK, out = o.battle ? h('canvas', { class: (p3 ? 'p3c ' : '') + 'pic battle', width: 320, height: 152, style: 'z-index:2' }) : null, shown = out ?? cv;
  shown.setFlash = v => { st.flash = v; };
  paint(); const tm = setInterval(() => { if (!shown.isConnected && shown._on) { clearInterval(tm); o.end?.(); return; } if (shown.isConnected) shown._on = true; step(); paint(); }, 15);
  return shown;
}
const HEADV = n => n < 0x10 ? `P${String.fromCharCode(65 + Math.min(n, 14))}190I` : null;   // 9efd: load_voc_and_lipsync_data with phrase [4780] = 0x190 of person [47C4]
async function openingIntro() {
  const gen = V.gen; V.blocked = true; V.story = true;
  const ov = h('div', { class: 'storyov', style: 'position:fixed;inset:0;background:#000;z-index:50;cursor:none;display:flex;align-items:center;justify-content:center' });
  const box = h('div', { style: 'position:relative;width:min(100vw,133.333vh);aspect-ratio:4/3;overflow:hidden' });
  const layer = h('div', { style: 'position:absolute;inset:0;opacity:1;transition:opacity .35s linear' }); box.append(layer); ov.append(box); document.body.append(ov);
  // the game ends the whole opening on any input; here (the user's wish) a click or key goes on to the next part, and Esc ends it and goes on to the
  // story pages (as the user describes the original: Esc, the VGA intro, Esc, the game); a skip lasts until the next part starts (put / video)
  let quit = false, skip = false, next = null; const onSkip = () => { skip = true; next?.(); }, onKey = e => { if (e.key === 'Escape') quit = true; onSkip(); };
  ov.onclick = onSkip; addEventListener('keydown', onKey);
  const wait = ms => new Promise(r => { if (quit || skip) return r(); const t = setTimeout(r, ms); next = () => { clearTimeout(t); r(); }; });
  const music = name => { musicOverride = name; applyMusic(); };
  const at = (el, y = 24) => { el.style.cssText += `;position:absolute;left:0;top:${y / 2}%;width:100%;height:${(y ? 152 : 200) / 2}%;image-rendering:pixelated`; return el; };
  // The driver's transitions (DNVGA entry 0x51 -> the table CS:25A9 by type):
  //  0x10 (CS:2DC3) / 0x34 (2DC0): an ordered dither - 16 steps each blacking one pixel of every 4 x 4 block in the order of CS:2FD7, then the new
  //       palette and 16 steps copying the new picture in the same order, 3 ticks a step (2572); 0x10 over the picture's 152 rows, 0x34 all 200
  //  0x30 (2757): the new palette and picture at once
  //  0x36 (2628): the new picture with its palette faded in from black; 0x38 (26B0): the palette faded out, then the new one at once;
  //  0x3A (272E): faded out, then the new faded in (palette steps; MODEL: their speed from your recording - 0x3A 0.7 s each way, 0x36 3.5 s)
  const DITHER = [321, 960, 643, 2, 320, 962, 0, 641, 3, 961, 322, 963, 642, 1, 323, 640];
  const veil = h('canvas', { width: 320, height: 200, style: 'position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated;pointer-events:none;z-index:5' }); box.append(veil);
  const vx = veil.getContext('2d'), veilOp = (to, ms) => new Promise(r => { veil.style.transition = `opacity ${ms}ms linear`; requestAnimationFrame(() => { veil.style.opacity = String(to); setTimeout(r, ms); }); });
  const dither = async (y0, y1, out) => { for (let k = 0; k < 16; k++) { const ox = DITHER[k] % 320, oy = Math.floor(DITHER[k] / 320);
      for (let y = y0 + oy; y < y1; y += 4) for (let x = ox; x < 320; x += 4) { if (out) vx.fillRect(x, y, 1, 1); else vx.clearRect(x, y, 1, 1); }
      await new Promise(r => setTimeout(r, 15)); } };
  const put = async (kids, tr) => { skip = false; vx.fillStyle = '#000'; veil.style.transition = 'none'; veil.style.opacity = '1';
    if (tr === 0x10 || tr === 0x34) { const [y0, y1] = tr === 0x10 ? [24, 176] : [0, 200]; vx.clearRect(0, 0, 320, 200); await dither(y0, y1, true); layer.replaceChildren(...kids); await dither(y0, y1, false); return; }
    vx.clearRect(0, 0, 320, 200);
    if (tr === 0x36) { vx.fillRect(0, 0, 320, 200); layer.replaceChildren(...kids); await veilOp(0, 3500); vx.clearRect(0, 0, 320, 200); veil.style.opacity = '1'; return; }
    if (tr === 0x3a || tr === 0x38) { veil.style.opacity = '0'; vx.fillRect(0, 0, 320, 200); await veilOp(1, 700); layer.replaceChildren(...kids); if (tr === 0x3a) await veilOp(0, 700); vx.clearRect(0, 0, 320, 200); veil.style.transition = 'none'; veil.style.opacity = '1'; return; }
    layer.replaceChildren(...kids); };   // 0x30 and none: at once
  const voiceWait = async (ticks, name) => { if (name && V.mix?.voice !== false) { playNoticeVoice(name); await new Promise(r => { const a = voice?.audio; if (!a) return r(); const done = () => r(); a.addEventListener('ended', done); a.addEventListener('error', done); const t = setInterval(() => { if (quit || skip || a.ended || a.paused && a.currentTime > 0) { clearInterval(t); if (skip) stopVoice(); r(); } }, 100); }); } else await wait(ticks * 5); };
  // the clips 06f3 / 0711 load are drawn 24 rows down ([DBDA] += 0x1E0 paragraphs): their pictures are the top 152 rows of our files; IRULAN's sits 5 rows
  // higher in the game than in ours (rows 5-185 in your recording, its subtitles below at 190)
  const VY = { MTG1: 24, MTG2: 24, MTG3: 24, PLANT: 24, VER: 24, IRULAN: -5 };
  const video = (name, { subs, fadeIn } = {}) => new Promise(r => { skip = false; const v = at(h('video', { src: `assets/video/${name}.mp4`, autoplay: true, muted: name !== 'IRULAN' || muted, playsinline: true, style: 'object-fit:fill;background:transparent' }), 0); v.style.top = (VY[name] ?? 0) / 2 + '%';
    v.addEventListener('loadedmetadata', () => { v.playbackRate = hnmRate(name + '.mp4'); });
    const kids = [v]; let tm = 0; if (subs) { const sc = at(h('canvas', { width: 320, height: 18 }), 0); sc.style.top = '95%'; sc.style.height = '9%'; kids.push(sc); const sx = sc.getContext('2d'); let shown = -1;
      tm = setInterval(async () => { if (!v.duration) return; const f = v.currentTime / v.duration * subs.frames; let k = -1; for (let i = 0; i + 1 < subs.at.length; i += 2) if (f >= subs.at[i] && f < subs.at[i + 1]) k = i >> 1; if (k === shown) return; shown = k; sx.clearRect(0, 0, 320, 18); if (k >= 0) { const im = await introImg(`IRUL1_${String(k).padStart(3, '0')}`); if (shown !== k) return; sx.drawImage(im, 0, 0); const c = subs.pal?.[118], id = sx.getImageData(0, 0, 320, 18); if (c) for (let i = 0; i < id.data.length; i += 4) { const on = id.data[i + 3] > 128 && id.data[i] + id.data[i + 1] + id.data[i + 2] > 0; id.data[i] = c[0]; id.data[i + 1] = c[1]; id.data[i + 2] = c[2]; id.data[i + 3] = on ? 255 : 0; } sx.putImageData(id, 0, 0); } }, 40); }   // the letters are colour 118, in IRULAN.HNM's palette
    layer.replaceChildren(...kids); layer.style.opacity = '1'; let q = 0; const end = () => { clearInterval(tm); clearInterval(q); r(); }; v.onended = end; v.onerror = end; q = setInterval(() => { if (quit || skip) { clearInterval(q); v.pause(); end(); } }, 100);
    if (fadeIn) { v.autoplay = false; v.pause(); vx.fillStyle = '#000'; vx.fillRect(0, 0, 320, 200); veil.style.transition = 'none'; veil.style.opacity = '1'; veilOp(0, fadeIn).then(() => { vx.clearRect(0, 0, 320, 200); veil.style.opacity = '1'; return wait(2000); }).then(() => { if (!quit && !skip) v.play().catch(end); }); } else v.play().catch(end); });
  // IRULn_HSQ (cefc / cf4b): the subtitles of IRULAN.HNM, sprite k of IRUL1 (the language's file) at (0, 190) from frame F[2k] to F[2k + 1], the table DS:35A8
  const IRUL_AT = [119, 137, 138, 173, 186, 238, 248, 269, 270, 305, 314, 338, 348, 358, 360, 388, 389, 415, 425, 460, 470, 518, 528, 571, 576, 604, 605, 659, 660, 685, 693, 744, 746, 757, 761, 818, 827, 866, 875, 945, 950, 1000, 1012, 1042, 1044, 1075, 1085, 1119, 1120, 1142, 1147, 1169, 1172, 1214, 1226, 1259, 1266, 1285, 1294, 1315];
  // a room behind a speaker is drawn as it is (your recording: Leto before the whole throne room)
  const closeRoom = async (area, room) => at(await introRoom(area, room));
  const head = async (id, dx = 0) => { V.cuOn = true; const hc = await headCanvas({ id, name: '' }); at(hc); if (dx) hc.style.left = dx / 3.2 + '%'; return hc; };
  try {
    while (!quit && V.gen === gen) {
      music('MORNING'); await video('VIRGIN');                                         // 0: VIRGIN.HNM (061c: MORNING)
      if (quit) break; await put([], 0x3a);                                             // 1: the screen cleared
      music('CRYOMUS'); await video('CRYO'); if (quit) break; await video('CRYO2');     // 2-3: CRYO.HNM (064d: tune 10), CRYO2.HNM
      if (quit) break; await video('PRESENT');                                          // 5: PRESENT.HNM
      if (quit) break; music('SILENT'); await video('IRULAN', { subs: { at: IRUL_AT, frames: 1319, pal: await fetch(fresh('assets/sky/IRULAN_pal.json')).then(r => r.json()).catch(() => null) } });   // 6: Irulan (cefc / cf1b), then MORNING (cf42)
      if (quit) break; music('MORNING'); await put([], 0x3a);                            // 7
      await video('TITLE', { fadeIn: 3500 });                                           // 8-10: TITLE.HNM's first picture (069e) brought in by 0x36, 400 ticks, then to frame 0x56 and on to its end
      if (quit) break;
      { const sr = at(await sunrsScene(SUNRS_LIST)); sr.setPal(8); await put([sr], 0x3a); sr.fade(9, 30, 45).then(() => sr.fade(10, 30, 45)); await wait(6000); }   // 11: 07fd / 085d: SUNRS palette 8, then the frame task (9 ticks) fades to 9 and 10, 30 steps each
      if (quit) break; await video('MTG1'); await wait(Math.max(0, 32000 - 26800));      // 12: MTG1.HNM (06ce) for 6400 ticks
      if (quit) break; await put([at(await introRoom(0x20, 2))], 0x10); await wait(665);                    // 13: the palace's equipment room (0972)
      if (quit) break; await put([at(await introRoom(0x20, 4))], 0x10); await wait(665);                    // 14: room 4 (098a)
      if (quit) break; await put([await closeRoom(0x20, 10), await head(0)], 0x10); await voiceWait(600, HEADV(0));   // 15: Leto in room 10 (0995)
      if (quit) break; await put([await closeRoom(0x20, 4), await head(1)], 0x10); await voiceWait(600, HEADV(1));   // 16: Jessica in room 4 (0771)
      if (quit) break; await put([at(await introBackCv([[0, 0, 0], [1, 52, 25], [2, 108, 51]])), await head(0x2d)], 0x10); await wait(1000);   // 17: Paul on BACK (07ee)
      if (quit) break; await put([at(await introPic('PALAIS'))], 0x10); await wait(665);                     // 18: the palace outside (09a5)
      if (quit) break; await video('MTG2'); await wait(Math.max(0, 49000 - 40500));                          // 19: MTG2.HNM (06d3), 9800 ticks
      if (quit) break; await put([at(await introRoom(8, 3))], 0x10); await wait(665);                        // 20: inside a sietch (077c: area 8, room 3)
      if (quit) break; await put([await closeRoom(8, 3), await head(7)], -1); await voiceWait(600, HEADV(7));   // 21: Chani (0788)
      if (quit) break; { const k = at(await sunrsScene([...SUNRS_LIST, [1, 0x54, 0x0b]])); await put([k, await head(6)], 0x10); await voiceWait(600, HEADV(6)); }   // 22: Kynes over SUNRS sprite 1 (07a3)
      if (quit) break; await put([await closeRoom(8, 2), await head(5)], 0x10); await voiceWait(600, HEADV(5));    // 23: Stilgar in room 2 (07c6)
      if (quit) break; { const mn = at(await sunrsScene([...SUNRS_LIST, [7, 0x13, 0x4a]])); mn.setPal(0x0b); await put([mn], 0x10); mn.fade(0x0c, 30, 80).then(() => mn.fade(0x0d, 10, 80)); await wait(4000); }   // 24: midnight (0868 / 087b)
      if (quit) break; { const cv = h('canvas', { width: 320, height: 152 }), x = cv.getContext('2d'), bp = await fetch(fresh('assets/sky/BACK_pal.json')).then(r => r.json()).catch(() => null);
        await introBack(x, [[0x4004, 0, 0], [4, 236, 0]], `rgb(${bp?.[0xde] ?? [0, 0, 0]})`);   // 0886: DS:1470 filled with colour 0xDE, BACK by DS:154E, then the list DS:155C
        for (const [k, X, Y] of [[5, -58, 12], [6, -58, 12], [5, -5, 17], [6, -5, 17], [7, 204, 14], [8, 204, 14]]) x.drawImage(await introImg('BACK_' + String(k).padStart(3, '0')), X, Y);
        await put([at(cv), await head(0x0a, 0x3a)], 0x30); await voiceWait(600, HEADV(0x0a)); }               // 25: Feyd (09c7 dx 0x3A)
      if (quit) break; await put([at(await introBackCv([[0x4004, 0, 0], [4, 236, 0], [3, 83, 0]])), await head(9, 0x52)], 0x30); await voiceWait(600, HEADV(9));   // 26: the Baron (09ad)
      if (quit) break; { const gc = at(h('canvas', { width: 320, height: 152 })), gx = gc.getContext('2d'); layer.append(gc);   // 27 (08b6): BACK 5 and 6 at x -0x60, -0x40, -0x20, 0, row 0x0D, one picture each (c4dd) over the Baron's scene
        const g5 = await introImg('BACK_005'), g6 = await introImg('BACK_006');
        for (let dx = -0x60; dx <= 0; dx += 0x20) { gx.clearRect(0, 0, 320, 152); gx.drawImage(g5, dx, 0x0d); gx.drawImage(g6, dx, 0x0d); await wait(70); }   // MODEL: c4dd's wait taken as 70 ms
        await wait(250); }
      if (quit) break; await put([at(await introNight())], 0x10); playSfx(3); await wait(10000);             // 28: the night attack (0acd, sound 3)
      if (quit) break; await video('MTG3'); await wait(Math.max(0, 16000 - 30000));                           // 29: MTG3.HNM (06d8)
      for (const [name, tr] of [['INT05', 0x3a], ['INT10', 0x10], ['INT08', 0x10], ['INT04', 0x10], ['INT09', 0x10], ['INT11', 0x10], ['INT02', 0x10], ['INT06', 0x10]]) { if (quit) break; await put([at(await introPic(name))], tr); await wait(2000); }   // 30-37: INT05 .. INT06 (0x58 ..), 400 ticks each
      if (quit) break; playSfx(4); await put([at(await introRoom(8, 4))], 0x10); await wait(6000);           // 38: water in the cave (07e0: sound 4, area 8 room 4)
      if (quit) break; await video('PLANT'); await wait(2500);                                               // 39: PLANT.HNM (06ea)
      if (quit) break; await put([at(await introPic('INT07'))], 0x10); await wait(2000);                     // 40: INT07
      if (quit) break; playSfx(8, [11 / 12 / hnmRate('assets/video/VER.mp4')]); await video('VER');                                                       // 41: VER.HNM with sound 8 (0711 / 071d)
      for (const [name, tr, ms] of [['INT15', 0x3a, 2000], ['INT13', 0x10, 2000], ['INT14', 0x10, 1000]]) { if (quit) break; await put([at(await introPic(name))], tr); await wait(ms); }   // 42-44
      if (quit) break; await put([], 0x3a); await put([at(await introPic('INT15'))], 0x36); await wait(2000); await put([], 0x38);   // 45-47
      if (!quit) await video('CREDITS');   // 0010: play_CREDITS_HNM after the intro
    }
  } finally {
    removeEventListener('keydown', onKey); stopVoice(); ov.remove(); V.cuOn = false; V.story = false; V.blocked = false; musicOverride = null; applyMusic();
  }
  if (V.gen === gen) await storyPages(); else render();   // 0013: play_intro2 (the story pages) follows either way, then the game (0019-0037)
}
async function dead3Stages() {
  const sc = document.getElementById('scene'); if (!sc) return;
  const cv = h('canvas', { width: 320, height: 152, style: 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:8;background:#000;image-rendering:pixelated' }); sc.append(cv);
  const x = cv.getContext('2d'), vid = h('video', { src: fresh('assets/video/DEAD3.mp4'), muted: true, preload: 'auto' }), tmp = h('canvas', { width: 320, height: 152 }), tx = tmp.getContext('2d');
  await new Promise(r => { vid.onloadeddata = r; vid.onerror = r; vid.load(); });
  const frame = k => new Promise(r => { vid.onseeked = () => { tx.drawImage(vid, 0, 0, 320, 152); r(); }; vid.currentTime = (k + 0.5) / 12; });
  await frame(0); x.drawImage(tmp, 0, 0);
  for (let k = 1; k < 6; k++) {
    await new Promise(r => setTimeout(r, 1200)); const prev = x.getImageData(0, 0, 320, 152); await frame(k);
    for (let t = 1; t <= 16; t++) { x.putImageData(prev, 0, 0); x.globalAlpha = t / 16; x.drawImage(tmp, 0, 0); x.globalAlpha = 1; await new Promise(r => setTimeout(r, 50)); }
  }
  await new Promise(r => setTimeout(r, 1500)); cv.remove();
}
// After the rescue the person in the room speaks their arrival line (script 8n + 4; with [E7] set: "You were found unconscious in the desert..."), as
// the user's recording shows Leto doing. NOT DECODED: the game's general rule for who speaks on arriving in a room.
function greetOnArrival() {
  if (V.kind !== 'cave') return; const s = here(), rec = areaOf(s)?.rooms[V.rec - 1]; if (!rec) return;
  for (const w of peopleHere(s, rec, V.rec)) { if (w.id >= 16) continue; prep(g.st, w.id); const r = lineFor(g.st, w.id, 4); if (!r) continue;
    const ev = []; V.conv = newTalk(w.id); V.talkTo = w; speak(g.st, g.dlg, r, e => ev.push(e), a => g.lineAction(a, w.id)); V.conv.last = r; startVoice(w, r);
    V.msg = `${w.name}: ${fmtText(r.text.replace(/\{FE\}/g, ' '), g.st, placeNames(), ctx())}`; persist(); render(); return; }
}
function enter(s) { roomMove(s, 'up', firstRec(s)); }
// seg000:3f27 -> 3f72 (a move to another room of the place, the way in and the way out included): the place marked visited, [0C] = the room aimed at,
// [23] = 1 (Paul is leaving) and the answer [47A5] = FF (a1c4); everyone at Paul's spot may react (36d3 -> 3520 for each, the first with a line
// speaks it: 96f1 -> script 8n + 4, mask 0x20); a reply with action 2 or 7 keeps Paul there (a1e2: Leto's "Where are you going so fast? I have to
// talk to you!"). Otherwise he moves ([23] = 5, 4057: [4], his companions with him) and the people there may react in turn ("Look! Paul is back!").
function reactAtSpot(code, s, recIdx) {
  const st = g.st; st[0x23] = code; let spoke = null;
  // 36ee: every person record (DS:0FD8, in order) whose position words are Paul's ([4] / [6]) - his companions among them, who stand where he does, and
  // one just left behind (9673 -> 969e: the first companion, now off the party, still there: 'I'll stay here'); the troop leaders (records 14 / 15)
  // come last, as ours keeps them apart
  if (s?.k === 0 && V.kind === 'cave') peopleAt(s, recIdx);   // (the palace: the companions' room words follow Paul)
  const here_ = [];
  for (let n = 0; n < 14; n++) { const o = 0xfd8 + 16 * n; if (st[o + 3] !== 0xff && g.w(o) === g.w(4) && g.w(o + 2) === g.w(6)) here_.push({ id: n, name: PEOPLE[n] }); }
  for (const n of companions()) if (!here_.some(w => w.id === n)) here_.push({ id: n, name: PEOPLE[n] });   // (a companion whose words lag behind Paul's in ours)
  if (V.kind === 'cave') here_.push(...peopleHere(s, areaOf(s)?.rooms[recIdx - 1], recIdx).filter(w => w.troopO && w.id < 16));
  for (const w of here_) { if (w.troopO) g.troopSummary(w.troopO); prep(st, w.id); const r = lineFrom(st, g.dlg ? g.dlg.slice() : null, w.id, 4)?.line; if (!r) continue;   // 3520: a troop's leader gets the troop's figures first (31f6: [2E] its number, [36] its motivation - 'Welcome to our sietch!' needs more than 35)
    const ev = []; V.conv = newTalk(w.id); V.conv.slot = w.slot ?? w.id; V.conv.headSheet = w.headSheet; V.conv.face = w.face; V.talkTo = w; speak(st, g.dlg, r, e => ev.push(e), a => tradeAct(w, a, ev)); V.conv.last = r; startVoice(w, r);   // (the same set-up as talk(): a troop leader's own head sheet and face, so the greeting is a close-up with its subtitles)
    V.msg = `${w.name}: ${fmtText(r.text.replace(/\{FE\}/g, ' '), st, placeNames(), ctx())}`; spoke = w;
    if (w.id === 3 && (r.flags_a & 15) === 15 && st[0x2a] >= 0x10) { const c = V.conv; c.answerEnd = true; const len = Math.max(2500, 60 * (r.text || '').length); (voice ? commVoiceDone(len) : commWait(len)).then(() => { if (V.conv === c) { talkEnd(c); V.conv = null; V.talkTo = null; V.msg = ''; persist(); render(); } }); }   // the same cut when the line comes as a reaction
    break; }
  if (code === 1 || code >= 0x64) st[0x23] = 0;   // 36d3 (the leaving reactions, and 9898's for a companion left behind) ends with 36e8   // 36e8: cleared after the reactions to Paul leaving; after the arrival (3fca: 5), Viewed (29be: 6) ... [23] stays as set, and lines read it
  return spoke;
}
function roomMove(s, d, nb) {
  if (V.comm?.back) return;   // OURS (sendAnywhere): the console seen on a call - Paul is not in the palace
  if (V.pendingLeave) { const p = V.pendingLeave; stopVoice(); return finishMove(p.s, p.nb); }   // an arrow while the remark on the way out is said: Paul goes on at once (the remark was one already)
  const st = g.st, bp = { up: 1, right: 2, down: 3, left: 4 }[d] ?? 1, from = V.kind === 'cave' ? V.rec : 1;
  const left = talkEnd(V.conv, true); V.conv = null; V.msg = '';   // 3f28 -> d2bd: the talk menu goes, its exit 97cf runs
  // 97cf -> 9849 -> 9673 -> 9870 -> 9898: a companion put off the full party (COME WITH ME to a third) says so in the room, at once (36d3), and the move
  // waits for it and 0xC8 ticks more (98a1) - so Duncan asked along with two companions already: 'I'll stay here' before Paul walks off
  if (left && reactAtSpot(left, s, from)) { const c = V.conv, len = Math.max(1500, 60 * (V.msg || '').length); V.blocked = true; persist(); render();
    (voice ? commVoiceDone(len) : commWait(len)).then(() => commWait(1000)).then(() => { V.blocked = false; if (V.conv === c) { talkEnd(c); V.conv = null; V.msg = ''; stopVoice(); } roomMove(s, d, nb); });
    return; }
  if (st[6] === 0x80 && nb > 0 && nb < 0x80) {   // 3f72-3fa4: the game saves before the move - from outside into the place: DUNE37S3; a place not visited yet: DUNE37S4
    if (from === 1) writeGameSlot(3);
    if (!(st[g.w(0x114e) + 10] & 0x10)) writeGameSlot(4); }
  if (st[6] === 0x80) { g.paulWalk(bp, nb); g.askStart(); }   // 3f84-3fb3: visited, [0C], [23] = 1, [47A5] = FF
  else { st[0xc] = nb; g.askStart(); }
  reactAtSpot(1, s, from);
  if (!g.answeredYes) { persist(); return render(); }   // 3fbd: stopped
  // 36d3 -> 3520 -> 96f1: a person staying here who spoke on the way out (Duncan: 'Paul! What about this spice shipment?...') says it in close-up with
  // the voice, here, before Paul goes; the move goes on when the talk is closed (STOP TALKING or the talk running out)
  if (V.conv && !companions().includes(V.conv.n)) {
    const p = V.pendingLeave = { s, nb }; persist(); render();
    (voice ? commVoiceDone(Math.max(2500, 60 * (V.msg || '').length)) : commWait(Math.max(2500, 60 * (V.msg || '').length))).then(() => { if (V.pendingLeave === p) finishMove(s, nb); });   // the line is said (its voice, or the time to read it), then Paul walks on
    return; }
  finishMove(s, nb);
}
// 2efb -> 2f5d-2f83: building the room's menu in palace room 8 also picks the room's picture, kept in the room table ([1248], saved with the game):
// 0x28 (PALACE layout 7, the console lit bright) while a caller is on the screen ([47A9]), else 0x27 (layout 6, lit green) with a message unread
// ([C9]), else 0x26 (layout 5, dark); not while there are no messages at all ([C8] = 0). It is run only where the game rebuilds the room's menu (2eb2):
// entering a room, a talk ending (97cf), Viewed / Cancel, the shipment's redraws (2677) - so after the shipment Duncan's close-ups keep the bright
// console until his talk ends (traced from the user's save, tools/emu_scene.py).
function room8Pic(caller = false) {
  const st = g.st; if (V.kind !== 'cave' || here()?.k !== 0 || V.rec !== 8 || !st[0xc8]) return;
  st[0x1248] = caller ? 0x28 : st[0xc9] ? 0x27 : 0x26;
}
function finishMove(s, nb) {
  const st = g.st; V.pendingLeave = null; document.body.classList.remove('nocursor'); if (V.conv && !companions().includes(V.conv.n)) { talkEnd(); V.conv = null; V.talkTo = null; V.msg = ''; stopVoice(); }
  st[0x23] = 5;   // 3fca: Paul is moving on - set before the move, whether anyone reacts or not (the shipment's 35ad -> 2566 -> 36ee reads it too)
  if (st[6] === 0x80) g.standAt(st[5] << 8 | nb, g.w(6));   // 4057
  if (nb === 1) { V.kind = 'outside'; } else { V.kind = 'cave'; V.rec = nb; room8Pic(); if (endingCheck(s, nb)) return; }   // 2dbf -> 2eb2 before the arrival (35ad)
  if (!V.conv && !(s.k === 0 && nb === 8 && g.w(0xc0) && companions().includes(3))) reactAtSpot(5, s, nb);   // 3fca: [23] = 5 in the new room (not before the shipment scene of 35ad: the people greet after it)
  persist(); render();
}
// seg000:4072 -> 16fc: Paul's position becoming 0x3002 (room 2 of the Harkonnen capital, area 0x30) with the Dune Map closed ends the game: [2A] = 0xC8
// written directly (no chapter handler) and the event script 128F (the throne room, then the final picture and the credits, ops 14 / 16)
function endingCheck(s, rec) {
  if (s.area !== 0x30 || rec !== 2 || g.st[0x2a] >= 0xc8 || g.extra.script) return false;
  g.st[0xff] = 0; g.st[0x2a] = 0xc8; g.st[4] = 2; g.st[5] = 0x30; g.eventScript(0x128f); V.script = null; persist(); render(); return true;
}
// The two companion boxes (DS:1152/1153, drawn by loc_0d763 as ICONES 65 + portrait, empty frame = 64). Joining (loc_09673):
// first free box; with both full the first one leaves, the second moves up and the newcomer takes the second. Leaving (loc_09655).
const boxes = () => [g.st[0x1152], g.st[0x1153]];
function join(n) {
  const st = g.st, pic = st[0xfd8 + 16 * n + 14]; let out = null;
  if (st[0x1152] !== pic && st[0x1153] !== pic) {
    if (st[0x1152] === 0xff) st[0x1152] = pic; else if (st[0x1153] === 0xff) st[0x1153] = pic;
    else { out = st[0x1152]; st[0x1152] = st[0x1153]; st[0x1153] = pic; st[0xfd8 + 16 * out + 15] &= ~0x40; g.setw(0x10, g.w(0x10) & ~(1 << out)); }
  }
  st[0xfd8 + 16 * n + 15] |= 0x40; g.setw(0x10, g.w(0x10) | 1 << n); return out;   // 9608-9616: +0F bit 0x40 and the bit of the person in [10] (who is with Paul)
}
// 97cf (a talk ends): the companion boxes ([1152] / [1153], the people's picture numbers) follow the talked-to person only now - 9673 for one who is
// now with Paul (record +0F bit 0x40: the first free box; with both taken the first one's person stays behind, [23] = 0x64 + his picture, 9556, and he
// reacts once the room is drawn: 9870 -> 9898 -> 36d3), 9655 for one who is not (his box emptied, the second moving up). COME WITH ME / STAY HERE only
// set or clear the bit and [10] (9608-9616 / 9556-9568); the panel's boxes, and the person leaving or joining the room's picture, wait for this.
function talkEnd(c = V.conv, defer = false) {   // defer: the reaction of a companion left behind is not scheduled - its code is returned for the caller (an arrow: 9898 before the move)
  const n = c?.n; if (n == null || n >= 14 || c.troopO) return; const st = g.st, rec = 0xfd8 + 16 * n, pic = st[rec + 14];
  if (st[rec + 15] & 0x40) {   // 9673
    if (st[0x1152] === pic || st[0x1153] === pic) return;
    if (st[0x1152] === 0xff) st[0x1152] = pic; else if (st[0x1153] === 0xff) st[0x1153] = pic;
    else { const out = st[0x1152]; st[0x23] = 0x64 + out; companionOff(out); st[0x1152] = st[0x1153]; st[0x1153] = pic; const code = 0x64 + out; if (defer) return code; setTimeout(() => { if (reactAtSpot(code, here(), V.kind === 'cave' ? V.rec ?? 2 : 1)) { persist(); render(); } }, 0); }   // 9870 -> 9898: the room drawn, then at once 36d3 - he says he stays behind
  } else if (st[0x1153] === pic) st[0x1153] = 0xff; else if (st[0x1152] === pic) { st[0x1152] = st[0x1153]; st[0x1153] = 0xff; }   // 9655
}
const companionOn = n => { g.st[0xfd8 + 16 * n + 15] |= 0x40; g.setw(0x10, g.w(0x10) | 1 << n); };   // 9608-9616
const companionOff = n => { g.st[0xfd8 + 16 * n + 15] &= ~0x40; g.setw(0x10, g.w(0x10) & ~(1 << n)); };   // 9556-9568
function leave(n) {
  const st = g.st, pic = st[0xfd8 + 16 * n + 14];
  if (st[0x1153] === pic) st[0x1153] = 0xff; else if (st[0x1152] === pic) { st[0x1152] = st[0x1153]; st[0x1153] = 0xff; }
  st[0xfd8 + 16 * n + 15] &= ~0x40; g.setw(0x10, g.w(0x10) & ~(1 << n));   // 9556-9568: the bit cleared in [10] too
}
const ICON = M.images.find(s => s.name === 'ICONES').sprites;
function partyBoxes() {
  return h('div', { class: 'party' }, boxes().map(p => {
    const n = p === 0xff ? null : [...Array(14).keys()].find(k => g.st[0xfd8 + 16 * k + 14] === p);
    return h('button', { class: 'pbox', title: n == null ? 'Nobody' : `${PEOPLE[n]}: talk`, disabled: n == null, onclick: () => n != null && talk({ id: n, name: PEOPLE[n] }) },
      h('img', { src: 'assets/img/' + ICON[n == null ? 64 : 65 + p].f }), h('span', {}, n == null ? '' : PEOPLE[n].split(' ')[0]));
  }));
}
const companions = () => { const o = []; for (let n = 0; n < 14; n++) { const r = 0xfd8 + 16 * n; if (g.st[r + 15] & 0x40 && g.st[r + 3] !== 0xff) o.push(n); } return o; };
// 30a1: the command list takes the people at Paul's place in two passes (36ee over the person records): first those not with him
// ([si+0F] bit 0x40 clear, troop leaders among them), then his companions; so a companion comes after everyone else
function peopleHere(s, rec, recIdx) {
  const all = peopleAt(s, recIdx), comp = w => !w.troopO && w.id < 16 && g.st[0xfd8 + 16 * w.id + 15] & 0x40;
  // 3093 -> 30a1 / 30da: [12] is rebuilt each time from both passes of 36ee (30b9: those not with Paul; 3120: his companions, which jumps to the same 30ca): the bit of every person here, with Paul or not (troop leaders as persons 14 / 15) - Jessica's 'Paul with a girl!' reads [12] & 0x180 with Harah along
  let m12 = 0; for (const w of all) if (w.id < 16) m12 |= 1 << w.id; g.setw(0x12, m12);
  return [...all.filter(w => !comp(w)), ...all.filter(comp)];
}
function peopleAt(s, recIdx) {
  if (s.k === 0) {   // palace: the character table (DS:0FD8, 16 bytes each): room dl, area 0x20, byte 3 != 0xFF
    const out = []; const dl = recIdx;
    for (let n = 0; n < 14; n++) { const o = 0xfd8 + 16 * n; if (g.st[o + 15] & 0x40 && g.st[o + 3] !== 0xff) { g.st[o] = dl; g.st[o + 1] = 0x20; } }   // companions walk with Paul
    for (let n = 0; n < 14; n++) { const r = g.st.subarray(0xfd8 + 16 * n, 0xfd8 + 16 * n + 16); if (r[1] === 0x20 && r[0] === dl && r[3] !== 0xff) out.push({ id: n, name: PEOPLE[n], sprite: PERS[2 * n] }); }
    return [...out, ...troopLeaders(s, recIdx)];
  }
  // 36ee: the person records (DS:0FD8, 16 of them) whose position words equal Paul's ([4] room / area, [6] place) - Gurney waits in Carthag-Tuek's
  // room 2 at the start; then the companions, who are in whatever room Paul is in
  const comp = companions(), out = [];
  for (let n = 0; n < 16; n++) { const o = 0xfd8 + 16 * n; if (comp.includes(n) || g.st[o + 3] === 0xff) continue; if (g.w(o) === g.w(4) && g.w(o + 2) === g.w(6) && PEOPLE[n]) out.push({ id: n, name: PEOPLE[n], sprite: PERS[2 * n] }); }
  out.push(...comp.map(n => ({ id: n, name: PEOPLE[n], sprite: PERS[2 * n] })));
  return [...out, ...troopLeaders(s, recIdx)];   // 3127: the troops' leaders by the code's rooms
}
// The game's rule (seg000:3d83 and 3d12): person n takes slot (n + low nibble of [C5h]) mod markers (first free slot if taken;
// characters are 0-15, other people 16 up), and the script's markers read the slots from the LAST one backwards.
// Checked: pillared hall, [C5]&15 = 2 -> Jessica at marker 3 and Duncan at marker 1, as in the real capture.
// seg000:3127 / 316e (building the people at Paul's place): each troop listed there stands in room 2 - room 3 for one out of the fight at a fort,
// room 1 (outside) for the others while the place is under attack ([2B]); Harkonnen troops still fighting are not shown. In Paul's room: a
// Harkonnen one (out of the fight) is the captain held there (person 12); the last troop not rallied is the 'Fremen' (person 14, [4756]); rallied
// ones are 'Fremen Chief', '2nd Fremen Chief'... (person 15 and on, [4758], up to 8; troop 3 the 'Prospector Chief' from phase 5). Each leader's
// figure and face come from the troop number (9123): kind = number mod 3 (PERS 28 / 30 / 32, heads FRM1-3), face = number / 3 mod 15 or 17.
function troopLeaders(s, recIdx) {
  const st = g.st, d = s.o, out = []; let un = null, hark = null, cnt = 0, pros = 0; const ra = [];
  for (const o of g.listed(d)) {
    const al = st[o + 3]; let ah = 2;
    if (al & 0x20) { if (st[d + 8] >= 0x28) ah = 3; }
    else { if (st[o + 0x10] & 0x80) continue; if (st[0x2b]) ah = 1; }
    if (ah !== recIdx) continue;
    if (st[o + 0x10] & 0x80) hark = o;
    else if (al >= 0x80) un = o;
    else { const k = cnt & 7; cnt = k + 1; ra[k] = o; if (o === 0x8e0) pros = k + 1; }
  }
  const look = o => { const n = st[o], kind = n % 3, q = Math.floor(n / 3) % (kind ? 17 : 15); return { sprite: PERS[28 + 2 * kind], sprite2: PERS[29 + 2 * kind], headSheet: 'FRM' + (kind + 1), face: q }; };
  if (hark) out.push({ id: 12, slot: 12, name: COMMAND1[0x83], troopO: hark, leader: 'hark', sprite: PERS[24], sprite2: PERS[25], headSheet: 'HARK' });
  // 31c9-31ea, once each time the room's people are placed: the captain's record (1098) +0F bit 0x10 = the troop's +3 bit 0x10, [EE] (who has tried to
  // overpower him) = 0, [ED] (his resistance) = the troop's motivation, or 0xFF once it is held (bit 0x10)
  const key = `${d}:${recIdx}`; if (hark && V.harkSetup !== key) { V.harkSetup = key; st[0x10a7] = (st[0x10a7] & 0xef) | (st[hark + 3] & 0x10); st[0xee] = 0; st[0xef] = 0; st[0xed] = st[hark + 3] & 0x10 ? 0xff : st[hark + 0x15]; }
  if (!hark && V.harkSetup?.startsWith(d + ':' + recIdx)) V.harkSetup = null;
  if (un) out.push({ id: 14, slot: 14, name: COMMAND1[0x85], troopO: un, leader: 'un', ...look(un) });
  ra.forEach((o, j) => { if (o) out.push({ id: 15, slot: 15 + j, name: j + 1 === pros && st[0x2a] >= 5 ? COMMAND1[0x8e] : COMMAND1[0x86 + j], troopO: o, leader: 'ra', ...look(o) }); });
  if (st[6] === 0x80 && g.w(0x114e) === d && !(V.conv && V.talkTo?.leader === 'hark')) g.place(d);   // (not while the captain talks: the room is not drawn again, so his fort summary 9332-9367 stands until the talk ends)   // 3157-316a: the people of Paul's place built, its summary taken (331e: [11CE] = the place, [4E] its name bytes) - the call that keeps [4E] on the place Paul is in, every time a room there is drawn
  return out;
}
// 95c1 (before WORK FOR ME / RALLY ME is answered): with the Harkonnens at 1000 men or more ([AC]) and (100 - charisma) / 4 above the troop's [36]
// (31f6 -> 6efd), [23] = 2 (the refusal lines), else 0
function rallyCheck() { const st = g.st; if (g.w(0xac) < 1000 || st[0x29] > 100) return 0; return ((100 - st[0x29]) >> 2) > st[0x36] ? 2 : 0; }
// 961b: a yes rallies the troop (66ce); troop 3 (the prospectors) gets 24 more motivation
function rallyLeader(w, ev) { const o = w.troopO, i = (o - 0x8aa) / 27; g.rally(i); V.forceFlip = true;   // 964f-9652: the talk menu rebuilt (90bd), then d280
  if (o === 0x8e0) { g.st[o + 0x15] = g.st[o + 0x15] + 0x18 & 255; g.st[0x36] = g.st[0x36] + 0x18 & 255; } ev.push(`troop ${g.st[o]} joins Paul`); }
function placePeople(sc, sheet, layout, who, skip = null) {
  who = who.filter(w => w.troopO || !(w.id < 16 && g.st[0xfd8 + 16 * w.id + 15] & 0x40));   // (a troop leader is never one of Paul's companions)   // people mask = in the room XOR with Paul (w[10]^w[12]): companions are not drawn
  const markers = sheet.markers[layout] ?? [], n = markers.length, slots = new Array(n).fill(null);
  who.forEach((w, i) => { const id = w.slot ?? (w.id < 16 ? w.id : 16 + i); let k = (id + (g.st[0xc5] & 15)) % (n || 1); if (slots[k] != null) k = slots.indexOf(null); if (k >= 0) slots[k] = w; });
  drawSlots(sc, sheet, layout, slots, skip);
}
/** The room's person slots drawn at the layout's markers (the slots are read from the last marker backwards). */
// seg000:d50f -> 9285: on the main view, the pointer over the picture (y < 152) is tested against the people's marker positions in their order (DS:47F8,
// 23 of them): the first whose x - pointer x (unsigned) is at least 0xFFE0 and y - pointer y at least 0xFFB0 (the pointer 1-32 right of and 1-80 below the marker) is the one pointed at, and the command list's row
// with that person's name (COMMAND1 0x78 + number) is highlighted (d554-d5dd; none: no row). The figure itself is not redrawn.
function figureAt(mx, my) {
  if (my >= 0x98) return null;
  for (let id = 0; id < 23; id++) { const p = V.figPos?.[id]; if (!p) continue; if ((p[0] - mx & 0xffff) >= 0xffe0 && (p[1] - my & 0xffff) >= 0xffb0) return id;   /* 929d / 92a4: cmp di, 0FFE0h and cmp bp, 0FFB0h (83 FF E0 / 83 FD B0: the byte is sign-extended): the pointer is 1-32 right of and 1-80 below the marker */ }
  return null;
}
document.addEventListener('mousemove', e => {
  const sc = document.getElementById('scene'); if (!sc || !V.panelSelName || V.conv || V.script || V.notice || V.picture || V.comm || (V.kind !== 'cave' && V.kind !== 'outside')) return;
  const r = sc.getBoundingClientRect(); if (e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom) return;
  const id = figureAt(Math.floor((e.clientX - r.left) / r.width * 320), Math.floor((e.clientY - r.top) / r.height * 152));
  V.panelSelName(id != null && id < 23 ? COMMAND1[119 + id] : null);
});
// d50f: the person under the pointer is the panel's command (0x78 + the person's number): a click on the picture runs it, as a click on the row does
// d84b: the input loop draws [0000] anew on each pass before a press is acted on (capture: before any handler of the page)
for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { try { g?.inputSeed(); } catch {} }, true);
// a transition (the dissolves, the mosaic, the TV collapse) is a loop of its own: the game reads no input until it is over (d83e only runs in
// the main loop), so a click or key meant for the screen going away cannot reach the one coming, nor the menu
let inputLock = 0;
for (const ev of ['click', 'mousedown', 'pointerdown', 'keydown']) document.addEventListener(ev, e => { if (inputLock > 0) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
document.addEventListener('click', e => {
  const sc = document.getElementById('scene'); if (!sc || !V.panelRunName || V.conv || V.script || V.notice || V.picture || V.comm || V.blocked || (V.kind !== 'cave' && V.kind !== 'outside')) return;   // (a notice, a scene's picture or the comm screen own the picture: d50f is not the handler then)
  const r = sc.getBoundingClientRect(); if (e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom) return;
  const id = figureAt(Math.floor((e.clientX - r.left) / r.width * 320), Math.floor((e.clientY - r.top) / r.height * 152));
  if (id != null && id < 23) V.panelRunName(COMMAND1[119 + id]);
});
function drawSlots(sc, sheet, layout, slots, skip = null) {
  V.roomSpots = [];   // [47F8] filled again for this room seg000:3ae9 (the 23 person spots [47F8] cleared before a room is drawn)
  const markers = sheet.markers[layout] ?? [], n = markers.length;
  const HDP = R.on('hdSprites');   // OURS (HD sprites): the people drawn from their 4x hqx versions (tools/build_hd.py, PERS), the original if one is missing
  // drawn in the script's marker order (as the SAL is played), so people further back come first and nearer ones cover them
  markers.forEach((m, mi) => { const w = slots[n - 1 - mi]; if (!w) return; { const pid = w.slot ?? w.id; if (pid < 23) V.figPos[pid] = [m.x, m.y]; } (V.roomSpots ??= [])[w.slot ?? w.id] = [m.x, m.y];   // 3d3c: the marker's position by the person's number (DS:47F8), kept for the close-up
    if (w.leader === 'ra') V.chiefIdx = w.slot - 15;   // 3d53: [476C] = the chief drawn last
    // 3d58-3d70: the figure by the person's state - Gurney (4) lying injured while [2A] is 0x15 up to 0x20 (127c), picture 0x11 drawn 0x35 lower;
    // the Harkonnen captain (0x0C) once held ([10A7] bit 0x10), picture 0x12
    const ph = g.st[0x2a], lying = w.id === 4 && !w.troopO && ph >= 0x15 && ph < 0x20, held = w.id === 12 && (g.st[0x10a7] & 0x10);
    const sp = lying ? PERS[0x22] : held ? PERS[0x24] : w.sprite, sp2 = lying ? PERS[0x23] : held ? PERS[0x25] : w.sprite2, my = m.y + (lying ? 0x35 : 0), f = SCALE[(m.f >> 1) & 7];
    // a figure is a pair of sprites drawn at the same place (the game draws 2n and 2n+1): usually the second is a tiny 4x3 detail, but the
    // third kind of Fremen chief (sprites 32 + 33) is a body plus a head-and-hands sprite
    for (const q of w === skip ? [] : [sp, sp2].filter(x => x && x.w > 10))   // (the speaker of a close-up is not drawn in the zoomed room: his head is the picture of him)
      sc.append(h('img', { class: 'pers', src: (HDP ? 'assets/img/hd/' : 'assets/img/') + q.f, onerror: HDP ? e => { const im = e.target; if (/\/hd\//.test(im.src)) { im.style.imageRendering = 'pixelated'; im.src = fresh('assets/img/' + q.f); } } : null, style: `position:absolute;inset:auto;left:${m.x / 320 * 100}%;top:${my / 152 * 100}%;width:${q.w * 256 / f / 320 * 100}%;height:${q.h * 256 / f / 152 * 100}%;object-fit:fill;image-rendering:${HDP ? 'auto' : 'pixelated'};${m.f & 0x20 ? 'transform:scaleX(-1)' : ''}` }));
    if (m.ov) sc.append(h('img', { src: 'assets/rooms/' + m.ov })); });   // items drawn after the marker cover the person (pillars, desks)
}
// A conversation as in the game: clicking a person opens it (menu: Talk to me / Come with me or Stay here / What? / Stop talking).
function talk(w, topic) {
  const st = g.st, ev = [], dlg = g.dlg, key = w.slot ?? w.id, fresh = V.conv?.script === true || (V.conv?.slot ?? V.conv?.n) !== key;   // (a scene's speaker, 9761, is no talk: a talk with him starts at his own lists, 93df)
  if (!fresh && V.conv?.answerEnd) { stopVoice(); talkEnd(); V.conv = null; V.talkTo = null; V.msg = ''; room8Pic(); persist(); return render(); }   // after 'Ah! The answer has just come' the talk is over (a1e8): a click goes back to the room, lit by the message
  if (fresh) { V.conv = newTalk(w.id); V.conv.come = w.id < 16 && !w.troopO ? !!(st[0xfd8 + 16 * w.id + 15] & 0x40) : undefined; V.conv.slot = key; V.conv.headSheet = w.headSheet; V.conv.face = w.face; st[0x19] = 0; st[0x1b] = 0; }   // 947a: [1B] (the times asked to come / stay in this talk) back to 0
  if (w.leader === 'ra') { V.chiefIdx = w.slot - 15; if (fresh) g.chiefCheck(w.troopO); }   // 9394: [476C] = the chief talked to; 93a2: 1ebe (phase 0x64)
  if (w.leader === 'hark' && fresh) g.captainTalk(w.troopO);   // 932e-936b: the captain's talk opens with his troop's summary and the summary of the hidden fort near him ([61] = its Harkonnen troops, his action 8 uncovers it)
  if (w.troopO && w.leader !== 'hark') g.troopSummary(w.troopO);   // 96f1 / 3520: the troop's figures for its leader's lines (31f6; the captain (0x0C) has none per line: 9332 only)
  if (w.id === 2) g.thufirCount();   // 9f40: Thufir and the final attack's count
  if (fresh && w.id === 13) T.beginVisit(g, V.k);   // arriving at the smuggler: his bill, his stock, the first item (loc_02318)
  st[0xe] |= (1 << w.id) & 255; st[0xf] |= (1 << w.id) >> 8; st[0x14] |= (1 << w.id) & 255; st[0x15] |= (1 << w.id) >> 8; V.talkTo = w;   // persons met (seg000:93df)
  // (Duncan's offers are not set up here: line action 8 does it, 2239 - traced from the user's save, tools/emu_scene.py)
  // a phrase with page breaks ({FE}) is shown one page per Talk before the walk goes on to the next record
  if (topic == null && !fresh && V.conv.pages?.length) { const pg = V.conv.pages.shift(); V.msg = `${w.name}: ${fmtText(pg, st, placeNames(), ctx())}`; V.conv.pageNo = (V.conv.pageNo || 0) + 1; playSegment(V.conv.pageNo); V.talkUntil = Date.now() + 60 * pg.length; persist(); return render(); }
  if (topic === 5 || topic === 6) g.askStart();   // a1c4 before the reply to Come with me (95e2) / Stay here (9533)
  if (topic === 5 && w.leader === 'un') st[0x23] = rallyCheck();   // 95c1
  const roomWas = st[0x0b]; if (V.conv?.remote) st[0x0b] = 8;   // OURS (sendAnywhere): on a call Duncan's lines are picked as if Paul were in the comms room, where the call's console is (cond 155's answer line, not 193's 'let's go to the communication room')
  const r = topic != null ? topicLine(st, dlg, w.id, topic) : talkOn(st, dlg, V.conv);
  if (topic === 5 || topic === 6) st[0x1b] = st[0x1b] + 1 & 255;   // 95ee / 953f: after the reply is picked, [1B] counts the request (Leto's "THAT'S ENOUGH!", Gurney's "as you insist")
  if (topic === 5) st[0x23] = 0;   // 95f2: the answer to COME WITH ME said, [23] back to 0 (for everyone: 95c1 and 95e2 both reach it)
  if (r) {
    if (noteOf(r) && dlg && !(dlg[r.off] & 0x80)) g.noteSaid(r.off, whoSays(r.off));   // the book collects it (a05e-a08d: its log)
    if (r.tag === 622) noteRumour();   // OURS: 'There is a sietch not far from here {89}' (person 15, list 2: cond 622, [D6] 10-19 away) - remembered for the notebook and the map
    if (speak(st, dlg, r, e => ev.push(e), act => tradeAct(w, act, ev)) && topic == null) V.conv.ended = true;
    st[0x0b] = roomWas;
    V.conv.menu = w.id === 13 && (r.flags_a & 15) === 4 ? 'offer' : w.id !== 13 && ((r.flags_a & 15) === 4 || (r.flags_a & 15) === 5) ? 'choice' : null;   // a244 / a248: offers and bills alike get the list DS:1FFE (ARGUE / ACCEPT / REFUSE / WHAT ?), [476D] telling them apart   // Duncan's action 4 lines (the offers) ask ARGUE / ACCEPT / REFUSE / WHAT? (DS:2000), his action 5 the bill's   // the lines that ask for an answer (a244 / a248: the menu DS:2000)
    if (topic === 5 && g.answeredYes && w.leader === 'un') { rallyLeader(w, ev);   // 961b-9652: the troop rallied, the talk goes on with it as a Fremen Chief:
      // [476C] = its place in the list DS:4758, person 15's record (10C8), its menu (090bd) and the panel's flip (d280)
      const nw = troopLeaders(here(), V.kind === 'cave' ? V.rec ?? 2 : 1).find(x => x.troopO === w.troopO && x.leader === 'ra');
      if (nw) { (V.roomSpots ??= [])[nw.slot] = V.roomSpots[w.slot ?? w.id] ?? V.roomSpots[nw.slot]; /* the figure stays where he stood: the close-up's zoom (3d3c: [47F8] by person) goes on with the chief's number, the room is not drawn again in the middle of the talk */ if (V.figPos && V.figPos[w.slot ?? w.id]) V.figPos[nw.slot] = V.figPos[w.slot ?? w.id]; V.conv.slot = nw.slot; V.conv.n = nw.id; V.chiefIdx = nw.slot - 15; V.talkTo = nw; V.forceFlip = true; w = nw; } }
    else if (topic === 5 && g.answeredYes) { companionOn(w.id); ev.push(w.name + ' comes with you'); }   // 9608-9616 (the box when the talk ends: talkEnd)   // 9673 -> 969e: both places taken, the first companion stays behind; [23] = 0x64 + his picture, he says so (on the next click)   // 95f7: a1e2, joins only if the reply's action left [47A5] at FF
    if (topic === 6 && g.answeredYes) { g.chaniStays(w.id); companionOff(w.id); ev.push(w.name + ' stays here'); }   // 9556-9568 (the box when the talk ends: talkEnd)   // 9543: the same check for Stay here
    // OURS (sendAnywhere): on a call Duncan's reply to ACCEPT is said as line 34, 'OK that'll be done.' (cond 203, his answer to a bill paid), not line 23's
    // 'let's go to the communication room at once...' (cond 192); line 23's own action (9 -> 2510: the load booked, [C0] / [1158]) has run above as it does
    const said = V.conv.remote && w.id === 3 && r.tag === 192 ? lineRec(26, 203) ?? r : r;
    const pages = (said.text || '').split('{FE}'); if (topic == null) V.conv.pages = pages.slice(1);
    V.conv.pageNo = 0;
    // 949f -> 9b49: before the next line of a talk (TALK TO ME, and the replies after ACCEPT / ARGUE / REFUSE: 2496 -> 24a0 -> 9472) a card held up
    // ([47E1] = 0x80) is lowered first, and the line waits for that (9b6e); the line's own action raises it again (a25b). MODEL: the subtitle shows at once
    if (topic == null && V.cardUp && HEADS) { const H = HEADS[w.headSheet ?? HEADSHEET[w.id]]; const sheet = w.headSheet ?? HEADSHEET[w.id], [, l] = CARDSEQ(sheet, headSeq(w), !!V.cardLast?.purple), ms = 80 * (H?.seqs[l]?.length ?? 0);
      V.cardDrop = true; V.cardUp = false; const c = V.conv; setTimeout(() => { if (V.conv === c && c.last === said) { startVoice(w, said); V.talkUntil = Date.now() + 60 * (V.msg || '').length; } }, ms); }
    else startVoice(w, said);
    if (w.id === 3 && (r.flags_a & 15) === 15 && st[0x2a] >= 0x10) { V.conv.answerEnd = true; const c = V.conv, len = Math.max(2500, 60 * (r.text || '').length);   // 'Ah! The answer has just come': 24b0 -> a1e8 ([47A8] + 1) ends the talk - once said, the picture is the room again, lit by the new message
      (voice ? commVoiceDone(len) : commWait(len)).then(() => { if (V.conv === c && c.last === r) { if (c.remote) { stopVoice(); V.conv = null; V.talkTo = null; V.msg = ''; return messageAnywhere(); } talkEnd(c); V.conv = null; V.talkTo = null; V.msg = ''; room8Pic(); persist(); render(); } }); }   // (OURS, a call: the message is read at once)
    V.conv.last = said; V.msg = `${w.name}: ${fmtText(pages[0], st, placeNames(), ctx())}`
      + (HEADS && HEADSHEET[w.id] ? '' : V.conv.menu === 'offer' ? `  [price ${fmt(st[0x9d] * 10)} kg of spice]` : V.conv.menu === 'choice' && w.id === 3 && g.extra.m476d ? `  [bill ${fmt(g.w(0x20) * 10)} kg; our stock ${fmt(g.spice)} kg]` : '');
  } else { st[0x0b] = roomWas; talkEnd(); V.conv = null; V.talkTo = null; room8Pic(); V.msg = topic != null ? '' : ''; if (V.pendingLeave && topic == null) { const p = V.pendingLeave; return finishMove(p.s, p.nb); } }   // nothing left: the conversation closes by itself (real game)
  V.talkUntil = Date.now() + 60 * (V.msg || '').length; persist(); render();
  if (V.conv?.remote && (g.w(0xc0) & g.w(0x1158))) { const c = V.conv, v0 = voice, len = Math.max(2500, 60 * (V.msg || '').length);   // OURS (sendAnywhere): his line after ACCEPT, then the load goes
    // (his reply's voice starts only once the offer card is down, 9b49: wait for that voice to begin, then to end - not the last line's, already over)
    (async () => { const t0 = Date.now(); while (V.conv === c && voice === v0 && Date.now() - t0 < 3000) await commWait(40);
      if (voice !== v0) await commVoiceDone(8000); else await commWait(Math.max(0, len - (Date.now() - t0)));
      if (V.conv === c) { stopVoice(); V.conv = null; V.talkTo = null; V.msg = ''; sendAnywhere(); } })(); }
}
// OURS, remaster switch 'sendAnywhere' (docs/REMASTER_PLAN.md 1): while the Emperor's demand is open ([BF] bit 0x10, 20d2 / 25b6; not in the war, [C2]) and
// there is spice ([A0]), 'Answer the Emperor' in any room calls Duncan: his own spice talk (list 2, script 26: 'The Emperor asked for a spice
// shipment...', action 8 -> 2239 the four loads) with ARGUE / ACCEPT / REFUSE as in the palace (a244, 24ee). An accepted load ([C0], [1158]: 2510) is sent at
// once (2566 deliver) with the send scene (25dd) shown in the palace's comms room, and the view goes back to where Paul is: he does not move.
const canCallDuncan = () => R.on('sendAnywhere') && (V.desert || here()?.k !== 0) && !!(g.st[0xbf] & 0x10)   /* not at the palace (out in the desert counts as away, whatever place he left last): Duncan and the comms room are there */ && !g.st[0xc2] && g.w(0xa0) > 0 && !(g.w(0xc0) & g.w(0x1158));
function callDuncan(open = false) {
  stopVoice(); V.msg = ''; const w = { id: 3, name: PEOPLE[3] };
  V.conv = newTalk(3); V.conv.script = 26; V.conv.slot = 3; V.conv.remote = true; V.conv.callOpen = open; V.conv.ptr = 6; g.st[0x19] = 0; g.st[0x1b] = 0;   // 947a: as at a talk's start   (open: the call goes on from the Emperor's message, no new SN 0A)   (ptr 6, OURS: the talk starts at 'The Emperor asked for a spice shipment didn't he?' (cond 175, action 8 -> 2239 the offers), not at line 0's stock card)
  talk(w);
}
// OURS (sendAnywhere): the call opens on the Emperor's latest demand (message 0x0B number 2-6: the demand, 20d2, or a late reminder, 20a4) in the
// call's window, as the console shows it (290b-296f, commPick: his line said and its action run, [E9] the caller). Unread, it is VIEW NEW MESSAGES
// (283a: marked read, [BF] bit 0x20 by 2945-2951, the comms notice dropped); already read, MESSAGES ALREADY SEEN (283e). VIEWED (29b8: [EB] = [C9])
// then hands the call to Duncan's spice talk.
const isDemand = m => (m.ax & 0x3f) === 0x0b && (m.ax >> 8) >= 2 && (m.ax >> 8) <= 6;
function sendSpiceCall() { const m = g.mail.inbox.filter(isDemand).pop(); if (m) return callEmperor(m, true); const o = g.mail.seen.filter(isDemand).pop(); if (o) return callEmperor(o, false); callDuncan(); }
async function callEmperor(m, isNew, last = false) {   // last: the reply, after which the call ends
  stopVoice(); V.cardUp = false; V.cardLast = null; V.cardText = null;   // no card left over from an earlier talk to lower on his head
  const st = g.st, sender = senderOf(m), w = { id: sender, name: PEOPLE[sender] };
  if (isNew) { g.extra.alert = null; g.noticeRemove(a => (a & 255) === 1); g.mailRead(m); }   // 2a7f; 292f-2951
  st[0x24] = m.ax >> 8; const line = lineFor(st, sender, 4), text = line ? fmtText(line.text, st, placeNames()) : emperorText(m); st[0x24] = 0;
  if (line) { const ev = []; if (noteOf(line) && g.dlg && !(g.dlg[line.off] & 0x80)) g.noteSaid(line.off, sender);
    speak(st, g.dlg, line, e => ev.push(e), a => g.lineAction(a, sender)); for (const e of ev) g.say(e); }   // as commPick (9f9e -> a055)
  st[0xe9] = sender;
  noteLog(`${PEOPLE[sender]} (message): ${text}`); const mail = { line, text, isNew, last, stage: 'call', o: { glow: 2, tick: 0, flick: true, portrait: null } };
  V.conv = newTalk(sender); V.conv.slot = sender; V.conv.remote = true; V.conv.callOpen = true; V.conv.mail = mail; V.talkTo = w; V.msg = ''; persist();
  const c = V.conv, live = () => V.conv === c, paint = async o => { mail.o = o; const cv = document.querySelector('#scene canvas.callcomm'); if (cv) await commPaint(cv, o); };
  await render();
  playNoticeVoice(isNew ? 'PZ02AI' : 'PZ02BI'); const t0 = Date.now();   // 283a / 283e -> 2848: the voice 0x2A ('searching new messages', unread) / 0x2B (old, already read), then 2806: 20 pictures of static, 9 ticks apart
  for (let n = 0; n < 20 && live(); n++) { await paint({ glow: 2, tick: n, flick: true, portrait: null }); await commWait(Math.max(0, t0 + (n + 1) * 45 - Date.now())); }
  if (!live()) return; await commVoiceDone(5000);
  playNoticeVoice('PZ0' + (0x1a + sender).toString(16).toUpperCase().padStart(2, '0') + 'I');   // 28a1: the caller announced (0x1A + the sender), 27a1: the glow fades in
  for (let n = 0; n < 13 && live(); n++) { await paint({ glow: commFade(n), tick: n, flick: true, portrait: null }); await commWait(45); }
  if (!live()) return; await commVoiceDone(5000);
  await insetDissolve(mail.o, { glow: commFade(12), tick: 0, flick: false, portrait: sender }, () => playSfx(10)); mail.o = { glow: commFade(12), tick: 0, flick: false, portrait: sender };   // 28b5: his picture (sprite 0x1E + sender), SN 0A - transition 8 inside the call's window only
  if (!live()) return; await commWait(600);   // as commPick: the picture stays, then the close-up at once
  mail.stage = 'show'; V.conv.last = line; if (line) startVoice(w, line); V.msg = `${w.name}: ${text}`; persist(); render();   // 296f -> 96f1: he speaks, the canister showing the amount
}
// Transition 8 (the LFSR dissolve, as lfsrDissolve: 15 bits, taps 0x4400, two pixels a step, 150 steps every 5 ms) inside the call's window only: the
// console's picture without and with the caller. (lfsrDissolve snapshots the whole scene at 320 x 152, which blurred the rest of the view while it ran.)
async function insetDissolve(o1, o2, sound) {
  const mk = async o => { const c = h('canvas', { width: 320, height: 152 }); await commPaint(c, o); return c; };
  const a = await mk(o1), b = await mk(o2), cv = document.querySelector('#scene canvas.callcomm'); if (!cv) return;
  const ctx = cv.getContext('2d'), out = a.getContext('2d').getImageData(0, 0, 320, 152), now = b.getContext('2d').getImageData(0, 0, 320, 152), N = 320 * 152;
  sound?.(); let reg = 1, done = 0; const t0 = performance.now(), total = 32767;
  await new Promise(res => { const tick = () => { if (!cv.isConnected) return res();
    const to = Math.floor((performance.now() - t0) / 5) * 150;
    while (done < to && done < total) { for (const p of [reg, reg + 0x7fff]) if (p < N) for (let k = 0; k < 4; k++) out.data[p * 4 + k] = now.data[p * 4 + k]; const c = reg & 1; reg >>= 1; if (c) reg ^= 0x4400; done++; }
    ctx.putImageData(out, 0, 0); if (done >= total) res(); else setTimeout(tick, 16); }; tick(); });
}
async function emperorViewed() {   // 29b8 (Viewed) as commEnd: 29b2 his picture on the console again (28b5, SN 0A), 29b5 -> 28e1 transition 8 to the console without him, 2773 the glow out (SN 09, 5 steps)
  const c = V.conv, mail = c?.mail; if (!mail || mail.stage !== 'show') return; stopVoice();
  V.cardUp = false; V.cardLast = null; V.cardText = null;   // the canister is the Emperor's: Duncan's head starts with no card to lower (else his ledger, the bill, shows as it goes down)
  if (mail.isNew) g.st[0xeb] = g.st[0xc9];   // 2999
  const live = () => V.conv === c, glow = commFade(12), paint = async o => { mail.o = o; const cv = document.querySelector('#scene canvas.callcomm'); if (cv) await commPaint(cv, o); };
  mail.stage = 'call'; c.last = null; V.msg = ''; mail.o = { glow, tick: 0, flick: false, portrait: c.n }; await render(); playSfx(10); await commWait(300);
  if (!live()) return; await insetDissolve(mail.o, { glow, tick: 0, flick: false, portrait: null }); mail.o = { glow, tick: 0, flick: false, portrait: null };
  playSfx(9); for (let n = 4; n >= 0 && live(); n--) { await paint({ glow: commFade(n), tick: n, flick: true, portrait: null }); await commWait(45); }
  if (!live()) return; V.conv = null; V.talkTo = null; if (mail.last) { V.msg = ''; persist(); return render(); } callDuncan(true);   // then Duncan in the window, without SN 0A (2.5 s, it ran under his first line)
}
async function sendAnywhere() {
  const load = g.w(0xc0) & g.w(0x1158); if (!load) return;
  g.deliver(load); persist();
  const w = { id: 3, name: PEOPLE[3] }; V.conv = newTalk(3); V.conv.slot = 3; V.conv.remote = true; V.conv.callOpen = true; V.conv.send = { last: null }; V.talkTo = w; V.msg = ''; await render();
  await insetSend(); if (!V.conv?.send) return; V.conv = null; V.talkTo = null; callAfterSend();
}
// OURS (sendAnywhere): the send scene (25dd-26a3, as commSend) inside the call's window: the incoming-call static (2806), the glow in (25e0), Arrakis on the
// screen (25e6-25f7, transition 8, SN 0A), the space scene by transition 6 (25fd-2605) and its 24 steps (2608), voice 0x27 (2619), the carrier and SN 01
// (2636-265c), the 25 steps back (2666), the room again (2677-268d, SN 0A; 2690 transition 8) and the glow out (26a3 -> 2773, SN 09). The transitions
// are done on the window's own picture, not the whole view.
// a plain 320 x 152 frame onto a call-window canvas with the CRT look: in Display-P3 drawn through crtCanvas (the 'p3c' pictures carry the look
// themselves), otherwise the CSS filter does it ('pic', #scene.crt canvas.pic)
const callP3 = () => crt && P3_OK;
function drawCall(cv, f) { const x = cv.getContext('2d', callP3() ? { colorSpace: 'display-p3' } : undefined); x.clearRect(0, 0, 320, 152); x.drawImage(callP3() ? crtCanvas(f) : f, 0, 0); }
const callCanvas = cls => h('canvas', { class: (callP3() ? 'p3c pic ' : 'pic ') + cls, width: 320, height: 152, style: 'position:absolute;inset:0;width:100%;height:100%' });
const room8File = () => { const pal = g.sietch(0), r8 = areaOf(pal)?.rooms[7]; return r8 ? salOf(pal).files[(0x28 - 1) & 15] ?? salOf(pal).files[r8.layout] : null; };
async function insetSend() {
  const c = V.conv, s = c.send, live = () => V.conv === c, file = room8File(), roomIm = file ? await loadImg('assets/rooms/' + file) : null;
  const base = { glow: 1, tick: 0, flick: false, portrait: null, planet: false, space: null };
  const comp = async o => { const off = h('canvas', { width: 320, height: 152 }); await commPaint(off, { ...base, ...o }); const out = h('canvas', { width: 320, height: 152 }), x = out.getContext('2d');
    if (o.space == null && roomIm?.naturalWidth) x.drawImage(roomIm, 0, 0, 320, 152, 0, 0, 320, 152); x.drawImage(off._src ?? off, 0, 0); return out; };   // the frames are plain (commPaint's own source, without its CRT pass); the look is put on at display (put)
  const put = f => { s.last = f; const cv = document.querySelector('#scene canvas.callsend'); if (cv) drawCall(cv, f); };
  const show = async o => put(await comp(o));
  const mosaic = async (f, sizes) => { const px = f.getContext('2d').getImageData(0, 0, 320, 152); let k = 0;   // transition 6 (as mosaicEffect), on the window's picture
    for (const b of sizes) { const offs = MOSAIC_OFFS[b], t0 = performance.now();
      while (performance.now() - t0 < 180 && live()) { const off = offs[k++ % offs.length], ox = off % 320, oy = Math.floor(off / 320), o = h('canvas', { width: 320, height: 152 }), ox2 = o.getContext('2d'), out = ox2.createImageData(320, 152);
        for (let y = 0; y < 152; y += b) for (let x = 0; x < 320; x += b) { const i = (Math.min(151, y + oy) * 320 + Math.min(319, x + ox)) * 4;
          for (let yy = y; yy < Math.min(152, y + b); yy++) for (let xx = x; xx < Math.min(320, x + b); xx++) { const j = (yy * 320 + xx) * 4; out.data[j] = px.data[i]; out.data[j + 1] = px.data[i + 1]; out.data[j + 2] = px.data[i + 2]; out.data[j + 3] = 255; } }
        ox2.putImageData(out, 0, 0); put(o); await commWait(45); } } };
  const dissolve = async (a, b, sound) => { const out = a.getContext('2d').getImageData(0, 0, 320, 152), now = b.getContext('2d').getImageData(0, 0, 320, 152), N = 320 * 152;   // transition 8 (as lfsrDissolve)
    sound?.(); let reg = 1, done = 0; const t0 = performance.now();
    while (done < 32767 && live()) { const to = Math.floor((performance.now() - t0) / 5) * 150;
      while (done < to && done < 32767) { for (const p of [reg, reg + 0x7fff]) if (p < N) for (let k = 0; k < 4; k++) out.data[p * 4 + k] = now.data[p * 4 + k]; const q = reg & 1; reg >>= 1; if (q) reg ^= 0x4400; done++; }
      const o = h('canvas', { width: 320, height: 152 }); o.getContext('2d').putImageData(out, 0, 0); put(o); await commWait(16); }
    put(b); };
  for (let n = 0; n < 20 && live(); n++) { await show({ glow: 2, tick: n, flick: true }); await commWait(45); }   // 2806
  for (let n = 0; n < 13 && live(); n++) { await show({ glow: commFade(n), tick: n, flick: true }); await commWait(45); }   // 25e0
  const glow = commFade(12); if (!live()) return;
  await dissolve(s.last, await comp({ glow, planet: true }), () => playSfx(10)); await commWait(500);   // 25e6-25f7
  if (!live()) return; await mosaic(s.last, [2, 4, 8]); const sp = await comp({ space: 24 }); await mosaic(sp, [8, 4, 2]); put(sp);   // 25fd-2605
  for (let k = 23; k >= 0 && live(); k--) { await show({ space: k }); await commWait(60); }   // 2608-2617
  if (!live()) return; playNoticeVoice('PZ027I'); await commWait(1000); await commVoiceDone(5000);   // 2619-2633
  playSfx(1, [18 * 0.06]); for (const e of SHIP) { if (!live()) return; await show({ space: 0, ship: e }); await commWait(60); }   // 2636-265c
  await show({ space: 0 });
  for (let k = 1; k <= 25 && live(); k++) { await show({ space: k }); await commWait(60); }   // 2666-2675
  if (!live()) return; await mosaic(s.last, [2, 4, 8]); const rm = await comp({ glow, planet: true }); playSfx(10); await mosaic(rm, [8, 4, 2]); put(rm);   // 2677-268d
  await dissolve(rm, await comp({ glow }));   // 2690-269e
  playSfx(9); for (let n = 4; n >= 0 && live(); n--) { await show({ glow: commFade(n), tick: n, flick: true }); await commWait(45); }   // 26a3 -> 2773
}
// OURS (sendAnywhere): after the send scene the call comes back as the room's reaction would (35e3 -> 36ee -> 3520, [23] = 5): Duncan's list 4 line
// ('The spice has been shipped. Now let's wait for the Emperor's reaction.'), the talk then open from his first list as in the palace, so his
// 'Ah! The answer has just come' (action 15 -> 24b0: the Emperor's message posted) comes on a later TALK TO ME.
function callAfterSend() {
  const st = g.st, w = { id: 3, name: PEOPLE[3] }, room = st[0x0b]; st[0x23] = 5; prep(st, 3);
  st[0x0b] = 8; const r = lineFrom(st, g.dlg ? g.dlg.slice() : null, 3, 4)?.line; st[0x0b] = room; if (!r) { persist(); return render(); }   // the send was seen in the comms room: his reaction is the one for Paul there ([0B] = 8: cond 155, 'The spice has been shipped...'), not cond 208's 'we have to go together to the communication room'
  const ev = []; V.conv = newTalk(3); V.conv.slot = 3; V.conv.remote = true; V.talkTo = w; st[0x19] = 0; st[0x1b] = 0;
  speak(st, g.dlg, r, e => ev.push(e), a => tradeAct(w, a, ev)); V.conv.last = r; startVoice(w, r);
  V.msg = `${w.name}: ${fmtText(r.text.replace(/\{FE\}/g, ' '), st, placeNames(), ctx())}`; persist(); render();
  // then at once his answer line (list 1 line 5, cond 155: 'Ah! The answer has just come...', action 15 -> 24b0 posts the Emperor's reply), read on the
  // call (messageAnywhere) - in the palace it comes on the next TALK TO ME; on a call his other lines would come between
  const c = V.conv, readMs = Math.min(4000, 50 * V.msg.length); (async () => { await Promise.all([commVoiceDone(8000), commWait(readMs)]); await commWait(400); if (V.conv !== c) return; c.script = 25; c.ptr = 5; V.talkUntil = 0; talk(w); })();
}
// OURS (sendAnywhere): after 'Ah! The answer has just come. Let's have a look at this message!' on a call, the console's VIEW NEW MESSAGES (283a) in the
// palace's comms room, as Paul would there; when it is closed (29b8 / 29d4) the view goes back to where Paul is.
async function messageAnywhere() {   // the Emperor's reply (posted by 24b0) in the call's window, as his demand: VIEWED ends the call
  const m = g.mail.inbox.filter(m => (m.ax & 0x3f) === 0x0b).pop(); if (!m) { persist(); return render(); }
  callEmperor(m, true, true);
}
// OURS (sendAnywhere): Duncan on a call, in the frame the game uses for its map inset (line action 13, a28e: PALPLAN sprite 7 at (168, 23), DS:22E4;
// the window (176, 32)-(288, 88), DS:22F4), moved to the top right corner (frame at (190, 0), the window 8, 9 inside it as in the game): the palace comms room with its console lit for a call (room 8's third picture, [1248] = 0x28) and his
// talking head over it, scaled to the window. The call opens with the console's call sound (SN 0A) and closes with SN 09.
// OURS (sendAnywhere): the call's frame is PALPLAN sprite 7 (the map inset's) in the control panel's colours, as the palace plan draws the PALPLAN sprites
// (18ee: entries 240-254 are the panel's 15 colours, panel.js drawPlan) - so it matches the panel at any hour and in any room. (The map inset takes the
// screen's own 240-254, black and one purple outdoors.)
let frameBin = null; const frameCache = {};
async function callFrame() {
  frameBin ??= new Uint8Array(await fetch(fresh('assets/panel/PALPLAN_007.bin')).then(r => r.arrayBuffer()).catch(() => new ArrayBuffer(0)));
  if (frameBin.length !== 130 * 74) return null;
  const pal = panelPal(), key = JSON.stringify(pal); if (frameCache[key]) return frameCache[key];
  const c = h('canvas', { width: 130, height: 74 }), x = c.getContext('2d'), im = x.createImageData(130, 74);
  for (let i = 0; i < frameBin.length; i++) { const v = frameBin[i]; if (!v) continue; const col = pal[v - 239] ?? [0, 0, 0]; im.data.set([col[0], col[1], col[2], 255], 4 * i); }
  x.putImageData(im, 0, 0); return frameCache[key] = c.toDataURL();
}
async function callInset(w) {
  const pal = g.sietch(0), r8 = areaOf(pal)?.rooms[7], file = r8 ? salOf(pal).files[(0x28 - 1) & 15] ?? salOf(pal).files[r8.layout] : null;
  const pc = (v, d) => `${v / d * 100}%`, box = h('div', { style: 'position:absolute;inset:0;z-index:5;pointer-events:none' });
  const win = h('div', { style: `position:absolute;left:${pc(198, 320)};top:${pc(9, 152)};width:${pc(112, 320)};height:${pc(56, 152)};overflow:hidden;background:#000` });
  const inner = h('div', { style: `position:absolute;left:0;width:100%;top:${pc((56 - 112 * 152 / 320) / 2, 56)};height:${pc(112 * 152 / 320, 56)}` });   // the room's 320 x 152 at the window's width
  const roomIm = file && callP3() ? await loadImg('assets/rooms/' + file) : null;
  const room = () => { if (!file) return null; if (roomIm?.naturalWidth) { const raw = h('canvas', { width: 320, height: 152 }); raw.getContext('2d').drawImage(roomIm, 0, 0, 320, 152, 0, 0, 320, 152); const cv = callCanvas('callroom'); drawCall(cv, raw); return cv; }   // in Display-P3 the room through crtCanvas like the other pictures
    return h('img', { src: 'assets/rooms/' + file, style: `position:absolute;left:0;top:0;width:100%;height:${200 / 152 * 100}%;object-fit:fill` }); };   // the room file is 320 x 200 (the game's 152 rows, then black): its 152 rows fill the box
  const mail = V.conv.mail;
  if (V.conv.send) {   // the send scene in the window (insetSend)
    const cv = callCanvas('callsend'); if (V.conv.send.last) drawCall(cv, V.conv.send.last);
    inner.append(...[room(), cv].filter(Boolean));
  } else if (mail && mail.stage !== 'show') {   // the Emperor's call as the console plays it (2806, 27a1, 28b5): the static, the glow, his picture on the screen
    const cv = h('canvas', { class: 'pic callcomm', width: 320, height: 152, style: 'position:absolute;inset:0;width:100%;height:100%' }); await commPaint(cv, mail.o);
    inner.append(...[room(), cv].filter(Boolean));
  } else if (mail) {   // 96f1 -> 3af9: the room again without the picture, blown up 4 times at the caller's spot (DS:225D, as in the comms room), his head over it
    const [px] = COMM_PORTRAIT[w.id] ?? [157, 12], dx = Math.min(0xf0, px), by = 9;
    const cv = h('canvas', { class: 'pic', width: 320, height: 152, style: 'position:absolute;inset:0;width:100%;height:100%' }); await commPaint(cv, { ...mail.o, portrait: null, flick: false });   // ('pic': the CRT filter, #scene.crt canvas.pic)
    inner.append(h('div', { style: `position:absolute;inset:0;overflow:hidden;transform:scale(4);transform-origin:${(4 * dx / 3) / 320 * 100}% ${(4 * by / 3) / 152 * 100}%` }, ...[room(), cv].filter(Boolean)), await headCanvas(w));
  } else inner.append(...[room(), await headCanvas(w)].filter(Boolean));
  win.append(inner);
  const fr = await callFrame(); if (fr) box.append(win, h('img', { src: fr, style: `position:absolute;left:${pc(190, 320)};top:${pc(0, 152)};width:${pc(130, 320)};height:${pc(74, 152)};image-rendering:pixelated` })); else box.append(win);
  if (!V.conv.callOpen) { V.conv.callOpen = true; playSfx(10); }
  return box;
}
// The smuggler's offer (Accept / Argue / Refuse) and Duncan's bill (Pay / Refuse / Later): set the answer as the game does, then the walk goes on
// seg000:2ccf (after Stilgar's action 8): [0A] bit 3; if the answer was ACCEPT ([9F] = 1): with charisma under 100 the Water of Life kills Paul (game over,
// event 3); otherwise [0A] bit 1 (Paul's reach without limit from now on), [D5] = FF, the picture fades to black (driver effect 0x38: 26b0), 1000 ticks
// (5 s), it fades in again from black (0x36: 2628), 3 hours pass and [23] = 0x11.
async function waterOfLife(gen) {
  if (V.gen !== gen) return; const st = g.st; st[0x0a] |= 8; if (st[0x9f] !== 1) return;
  if (st[0x29] < 100) { V.conv = null; persist(); return gameOver(3); }
  st[0x0a] |= 2; st[0xd5] = 0xff; V.blocked = true; stopVoice();
  const sc = document.getElementById('scene'), veil = h('div', { style: 'position:absolute;inset:0;background:#000;opacity:0;z-index:9;transition:opacity 1.2s linear' });
  sc?.append(veil); await new Promise(r => requestAnimationFrame(() => { veil.style.opacity = 1; setTimeout(r, 1200); }));
  await new Promise(r => setTimeout(r, 5000));
  g.advanceHours(3); st[0x23] = 0x11; talkEnd(); V.conv = null; V.msg = ''; persist(); await render();
  const sc2 = document.getElementById('scene'), v2 = h('div', { style: 'position:absolute;inset:0;background:#000;opacity:1;z-index:9;transition:opacity 1.2s linear' });
  sc2?.append(v2); await new Promise(r => requestAnimationFrame(() => { v2.style.opacity = 0; setTimeout(() => { v2.remove(); r(); }, 1300); })); V.blocked = false;
  // 2d1e -> 2d23: [23] = 0x11 and on to 35ad -> 36ee: the people where Paul stands react at once (their lines after the Water of Life)
  if (V.gen === gen && reactAtSpot(0x11, here(), V.kind === 'cave' ? V.rec ?? 2 : 1)) { persist(); render(); }
}
function tradeAct(w, a, ev) {
  g.lineAction(a, w.id);
  if (w.id === 5 && a === 8) { const gen = V.gen; setTimeout(() => (voice ? commVoiceDone(120000) : commWait(3000)).then(() => waterOfLife(gen)), 0); }   // a13a: [227E] = 2ccf, run after the line: 2cde-2ceb waits for its voice to end (abd5), or 600 ticks (3 s) without one   // the state parts of the line's action (core lineAction)
  if (w.id === 13 && a === 8) { setPhase(g.st, 0x3c, e => ev.push(e)); if (!T.nextOffer(g)) ev.push('he has nothing in stock'); }   // the first smuggler visit starts chapter 15 (seg000:2388)
  if (w.id === 3 && a === 8) {   // a132 -> 2239: [9F] = 0, [20] = 0, [1A] = 0; [9F] = 3 with spice in stock; 22b1 the four loads ([B4]-[BA], [BF] |= 2/4/6); then the oldest bill (2253)
    const st = g.st; st[0x9f] = 0; g.setw(0x20, 0); st[0x1a] = 0; if (g.w(0xa0)) st[0x9f] = 3;
    const opts = g.offers(); opts.forEach((v, k) => g.setw(0xb4 + 2 * k, v)); V.shipOffer = { opts, i: 0 }; T.loadOldestBill(g); }
  if (a === 4 || a === 5) g.st[0x9f] = 0;   // a24d: the choice menu (a244 / a248) clears [9F] before it is set (d323)
}
const answer = (w, fn) => { fn(g); V.conv.menu = null; talk(w); };   // (the smuggler's offer menu)
// "What?": the person says the last line again (the same voice, the mouth moving again), from its first page
function what(w) {
  const r = V.conv?.last;
  if (!r) { V.msg = ''; return render(); }
  const pages = (r.text || '').split('{FE}'); V.conv.pages = pages.slice(1);
  V.msg = `${w.name}: ${fmtText(pages[0], g.st, placeNames(), ctx())}`;
  V.conv.pageNo = 0; startVoice(w, r); V.talkUntil = Date.now() + 60 * V.msg.length; persist(); render();
}
// 9584 OVERPOWER THE PRISONER: once per person ([EE], a bit by the speaker's picture) the captive troop's motivation and the captain's resistance [ED]
// drop by 41; below zero (signed) he is held: the troop's +3 and his record's +0F get bit 0x10. Then the speaker says the line of list 0x85 (the
// notices' fifth: 'We were enough to handcuff him...' when [ED] > 128, else 'I can't overpower him alone...'), with the notice voice ([47DC])
function overpower(w, captive) {
  const st = g.st, pic = w.troopO ? 0x0f : st[0xfd8 + 16 * w.id + 14], o = captive.troopO;
  g.overpowerTry(pic, o);
  const r = lineFor(st, 16, 5); if (r) { V.msg = `${w.name}: ${fmtText(r.text, st, placeNames())}`; V.talkUntil = Date.now() + 60 * V.msg.length; if (V.conv) V.conv.last = r; playNoticeVoice(noticeVoice(w.troopO ? 15 : w.id, r)); }
  persist(); render();
}
const stopTalk = () => { if (V.conv?.remote) playSfx(9); else talkEnd(); V.conv = null; V.talkTo = null; V.msg = ''; room8Pic(); if (V.pendingLeave) { const p = V.pendingLeave; return finishMove(p.s, p.nb); } render(); };   // (a talk on the way out: Paul goes on when it is closed)
function convCmds(w) {
  if (V.conv?.send) return [];   // OURS (sendAnywhere): no rows while the send scene plays in the call's window
  if (V.conv?.mail) { const c = V.conv; if (c.mail.stage !== 'show') return []; return [[COMMAND1[0xd8], emperorViewed], [COMMAND1[0x94], () => { if (c.mail.line) startVoice(w, c.mail.line); }]]; }   // OURS (sendAnywhere): the Emperor's message on the call - Viewed, WHAT ? (1FF2)
  const comp = g.st[0xfd8 + 16 * w.id + 15] & 0x40, wh = ['What?', () => what(w)];
  // 90bd: the second line by the speaker: the leader of a troop not rallied (0x0E) WORK FOR ME (95c1), RALLY ME once [0A] bit 4 is set; a rallied
  // troop's leader (0x0F) GIVE ORDERS TO TROOP (5a03)
  // 90c4-90d7: with the captain in the room ([12] bit 0x1000) and not yet held ([10A7] bit 0x10), anyone else's second line is OVERPOWER THE PRISONER (9584)
  const captive = V.kind === 'cave' && w.leader !== 'hark' && !(g.st[0x10a7] & 0x10) ? troopLeaders(here(), V.rec).find(q => q.leader === 'hark') : null;
  if (captive) { const stop = ['Stop talking', stopTalk];
    return [[`${w.name}: Talk to me`, () => talk(w)], [COMMAND1[0x9b], () => overpower(w, captive)], wh, stop]; }
  if (w.leader) {
    const stop = ['Stop talking', stopTalk], talkL = [`${w.name}: Talk to me`, () => talk(w)];
    if (w.leader === 'un') return [talkL, [COMMAND1[(g.st[0x0a] & 0x10) ? 0x96 : 0x95], () => talk(w, 5)], wh, stop];
    // 5a03 GIVE ORDERS TO TROOP: the talk ends (8c8a), the troop is the one picked ([1954]), the Dune Map comes in (5a1a: transition 0x34) and its
    // orders open there as for a troop clicked on the map (8685)
    if (w.leader === 'ra') return [talkL, [COMMAND1[0x92], () => { const i = (w.troopO - 0x8aa) / 27; V.conv = null; V.talkTo = null; stopVoice(); (async () => { V.msg = ''; await render(); await new Promise(r => setTimeout(r, 400)); await dissolve(async () => { V.holdRender = true; try { V.mp = { mode: 'idle', intro: false }; go('map'); } finally { V.holdRender = false; } lastPanel = null; await render(); }); await new Promise(r => setTimeout(r, 300)); clickTroop(g.troop(i)); })(); }], wh, stop];   // as your recording shows: the room again, the dither (0x34, the panel too) to the map's main menu, then the panel flips to the troop's orders
    const comp = g.st[0xfd8 + 16 * 12 + 15] & 0x40;   // the captain himself (90f7): the ordinary second line
    const c0 = V.conv?.come ?? comp; return [talkL, [`${w.name}: ${c0 ? 'Stay here' : 'Come with me'}`, () => talk(w, c0 ? 6 : 5)], wh, stop];
  }
  if (V.conv?.menu === 'offer') return [['Accept', () => answer(w, T.accept)], ['Argue', () => answer(w, T.argue)], ['Refuse', () => answer(w, T.refuse)], wh];
  // a244 / a248: ACCEPT (241a: [9F] = 1) / REFUSE (2432: 2) / ARGUE (2453: 3 for anyone but the smuggler) / " WHAT ? "; then [1A] + 1 and the talk goes on (2496 -> 9472)
  if (V.conv?.menu === 'choice') { const pick = v => () => { g.st[0x9f] = v; g.st[0x1a] = g.st[0x1a] + 1 & 255; V.conv.menu = null;
      /* Duncan does not join by himself: Paul has to ask COME WITH ME, else he stays and says 'Paul! don't forget we have to go together to the communication room' when Paul leaves (the user's play of the original) */   // (the load itself is set by the line 'OK Paul, let's go to the communication room' - action 9, 24ee: [C0] = [B4 + 2 x (([1A] - 1) & 3)], [1158] = FFFF)
      talk(w); }; return [[COMMAND1[0xf0], pick(3)], [COMMAND1[0xee], pick(1)], [COMMAND1[0xef], pick(2)], wh]; }   // DS:2000 as the original shows it: ARGUE, ACCEPT, REFUSE, " WHAT ? "
  if (V.conv?.remote) return [[`${w.name}: Talk to me`, () => talk(w)], ['What?', () => what(w)], ['Disconnect', stopTalk]];   // (OURS: a call ends with DISCONNECT)   // OURS (sendAnywhere): Duncan on a call cannot come along
  const c0 = V.conv?.come ?? comp;   // 90bd builds the talk menu once, when the talk starts: COME WITH ME stays COME WITH ME after he joins (the traced talk with Duncan)
  return [[`${w.name}: Talk to me`, () => talk(w)], [`${w.name}: ${c0 ? 'Stay here' : 'Come with me'}`, () => talk(w, c0 ? 6 : 5)],
    ['What?', () => what(w)],
    ['Stop talking', stopTalk]];
}

// ---------- the Emperor's shipments ----------
const placeNames = () => here().name.split('-');
/** The first notice waiting (core.js notice, DS:1190), as the game says it (seg000:2bd2 / 2c16 / 96d8): the line of script 0x84 picked by [EA] = its code,
 * spoken by person AH, or for 0x0F by the leader of the first troop at the place (troop 3 for 0x0E); the place fills {81}-{82}. MODEL: shown at once on the next screen, without the game's delay and call transition. */
// seg000:2b2a, the idle loop (from phase 0x15; on the main view, no battle, cutscene or flight): with a notice waiting and 50 timer ticks (0.25 s) since (1b0d: the same check when no voice plays and [2A] < 0xC8)
// the view was drawn or the player acted ([DC5A]), a notice whose speaker is at Paul's spot ([12]: the people there and his companions, by picture;
// a troop's leader only at its own place) is said at once (2ad8 -> 2afa); otherwise from 450 ticks (2.25 s) (2bd2): its place is brought up to date
// (331e) and the speaker says it in close-up (96d8: script 132 by the code [EA]). NOT PORTED: the two driver transitions in between (0x28 at 50-150
// ticks, 0x26 at 250-350: 2b90, effects of DNVGA not decoded).
function noticeSpeakerHere(n) {
  if (n.who === 0x0f) { const s = here(); return !V.desert && n.place === s.o && (V.kind === 'cave' || V.kind === 'outside'); }
  const here_ = V.kind === 'cave' ? peopleHere(here(), areaOf(here())?.rooms[V.rec - 1], V.rec) : companions().map(id => ({ id }));
  return here_.some(w => w.id < 16 && g.st[0xfd8 + 16 * w.id + 14] === n.who) || companions().some(id => g.st[0xfd8 + 16 * id + 14] === n.who);
}
// The two waits are DNVGA transitions with the same picture (transition c108 with bp 0f66 = no redraw; driver entry 25e7, effect table CS:25A9 by the
// effect number): 0x28 -> 2f9f = four mosaic steps of 2x2 blocks, 0x26 -> 2f87 = 2x2, 4x4, 4x4, 2x2. A step (2fc1 / 2ff9 -> 30c5 / 308c) redraws the
// 152-row picture as blocks, each filled with the pixel at an offset in the block (lists CS:2FB7 / 2FD7, taken in turn, so the blocks shimmer), until
// 36 timer ticks have passed (3087: 180 ms). How many redraws fit in a step depends on the machine: ours, one every 45 ms.
const MOSAIC_OFFS = { 2: [0, 321, 1, 320], 4: [321, 960, 643, 2, 320, 962, 0, 641, 3, 961, 322, 963, 642, 1, 323, 640], 8: [963, 1600, 1285, 644, 960, 1604, 640, 1283, 645, 1603, 964, 1605, 1284, 643, 965, 1282] };   // CS:2FB7, 2FD7, 300F (DNVGA runs 0x100 above its file)
async function mosaicEffect(sizes) { inputLock++; try { return await mosaicEffect_(...arguments); } finally { inputLock--; } }
async function mosaicEffect_(sizes) {
  const sc = document.getElementById('scene'); if (!sc) return;
  // with the CRT look the copy keeps it: in Display-P3 the pictures carry it themselves (p3c), so the copy is made and shown in that colour space;
  // otherwise the CSS filter does it, so the copy is a 'pic' like them
  const p3 = sc.classList.contains('crt') && sc.classList.contains('p3'), cs = p3 ? { colorSpace: 'display-p3' } : undefined;
  const src = h('canvas', { width: 320, height: 152 }), sx = src.getContext('2d', cs);
  // the screen as it is: every picture at its own place and size in the 320x152 view (figures, the head, zoomed backdrops), not stretched to it
  const B = sc.getBoundingClientRect(), R = { left: B.left + sc.clientLeft, top: B.top + sc.clientTop, width: sc.clientWidth, height: sc.clientHeight }, kx = 320 / R.width, ky = 152 / R.height; sx.imageSmoothingEnabled = false;   // the inside of the scene (its border left out)
  for (const n of stackOrder(sc)) { if (n.style.zIndex === '7' || getComputedStyle(n).visibility === 'hidden' || getComputedStyle(n).display === 'none') continue;
    const r = n.getBoundingClientRect(); if (!r.width || !r.height) continue; const flip = /scaleX\(-1\)/.test(n.style.transform || '');
    try { sx.save(); if (flip) { sx.translate((r.right - R.left) * kx, 0); sx.scale(-1, 1); sx.drawImage(n, 0, (r.top - R.top) * ky, r.width * kx, r.height * ky); } else sx.drawImage(n, (r.left - R.left) * kx, (r.top - R.top) * ky, r.width * kx, r.height * ky); sx.restore(); } catch {} }
  const px = sx.getImageData(0, 0, 320, 152), cv = h('canvas', { class: 'pic', width: 320, height: 152, style: 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:7;image-rendering:pixelated;pointer-events:none' }), cx = cv.getContext('2d', cs), out = cx.createImageData(320, 152);
  sc.append(cv); let k = 0;
  for (const b of sizes) { const offs = MOSAIC_OFFS[b], t0 = performance.now();
    while (performance.now() - t0 < 180) { const off = offs[k++ % offs.length], ox = off % 320, oy = Math.floor(off / 320);
      for (let y = 0; y < 152; y += b) for (let x = 0; x < 320; x += b) { const sy0 = Math.min(151, y + oy), sx0 = Math.min(319, x + ox), i = (sy0 * 320 + sx0) * 4;
        for (let yy = y; yy < Math.min(152, y + b); yy++) for (let xx = x; xx < x + b; xx++) { const j = (yy * 320 + xx) * 4; out.data[j] = px.data[i]; out.data[j + 1] = px.data[i + 1]; out.data[j + 2] = px.data[i + 2]; out.data[j + 3] = 255; } }
      cx.putImageData(out, 0, 0); await new Promise(r => setTimeout(r, 45)); } }
  cv.remove();
}
// A vision (a notice said in close-up after the wait, seg000:2bd2 -> 2c9a): the picture VIS (resource 0x23) behind the speaker, and every 6 ticks
// (frame task 2cc7, ~30 ms) the VGA driver's effect 0x0A (DNVGA entry 0x5A -> CS:3500) on the rectangle DS:1478 (x 8-312, rows 0-148): colours
// 0x80-0xBF turn round one place (0bdc: the first goes to the end), then a band of rows starting one row lower each time ([34FC], back to the top
// at row 148) is copied from the clean picture shifted sideways by the bytes of the table CS:3487 (116 rows: +1 up to +5, back through 0 to -5,
// and up again); the row the band has just left is put back from the clean picture ([34FE] - 5, 5 words wider).
const VISDATA = { px: null, pal: null };
const visPalette = async () => { if (!VISDATA.pal) VISDATA.pal = await fetch(fresh('assets/sky/VIS_pal.json')).then(r => r.ok ? r.json() : null); return VISDATA.pal; };
async function visionCanvas(over = null, live = null, top = null) {   // top: drawn over the speaker, also rippling (the subtitle: the user's capture)   // live: the speaker's head canvas, drawn into the clean picture every step (it waves too)   // over: a 320x152 canvas drawn into the clean picture (the map window: a306 copies it to fb2), so it ripples too
  if (!VISDATA.px) { const [b, p] = await Promise.all([fetch(fresh('assets/sky/VIS.bin')).then(r => r.ok ? r.arrayBuffer() : null), fetch(fresh('assets/sky/VIS_pal.json')).then(r => r.ok ? r.json() : null)]); if (!b || !p) return null; VISDATA.px = new Uint8Array(b); VISDATA.pal = p; }
  const W = 320, H = 152, back = Uint32Array.from(VISDATA.px), scr = Uint32Array.from(back), p3 = crt && P3_OK, cv = h('canvas', { class: p3 ? 'p3c pic' : 'pic', width: W, height: H }), cx = cv.getContext('2d', p3 ? { colorSpace: 'display-p3' } : undefined), src = h('canvas', { width: W, height: H }), sx = src.getContext('2d'), im = sx.createImageData(W, H);   /* with the CRT look the picture draws itself through crtCanvas (p3Swap would copy it once and it would freeze, with the speaker and the line) */
  const WAVE = [1,1,1,1,1,1,1,1,1,2,2,2,2,2,2,2,3,3,3,3,3,3,4,4,4,4,4,4,5,5,5,5,5,5,5,5,5,4,4,4,4,4,4,4,3,3,3,3,3,3,2,2,2,2,2,1,1,1,1,0,0,0,-1,-1,-1,-2,-2,-2,-2,-3,-3,-3,-3,-3,-4,-4,-4,-4,-4,-4,-5,-5,-5,-5,-5,-5,-5,-5,-5,-4,-4,-4,-4,-4,-4,-3,-3,-3,-3,-3,-3,-2,-2,-2,-2,-2,-2,-2,-1,-1,-1,-1,-1,-1,-1,-1];
  if (over) { const od = over.getContext('2d').getImageData(0, 0, W, H).data; for (let i = 0; i < W * H; i++) if (od[4 * i + 3] > 128) back[i] = scr[i] = 0x1000000 | od[4 * i] << 16 | od[4 * i + 1] << 8 | od[4 * i + 2]; }   // (values above 0xFFFF are fixed colours)
  const X1 = 8, Y1 = 0, X2 = 312, Y2 = 148, n = X2 - X1; let rot = 0, phase = 0, prev = 5;
  const put = (from, to, len) => { for (let k = 0; k < len; k++) { const a = to + k, b = from + k; if (a >= 0 && a < W * H && b >= 0 && b < W * H) scr[a] = back[b]; } };
  const paint = () => { const P = VISDATA.pal, d = im.data; for (let i = 0; i < W * H; i++) { const v = scr[i], c = v > 0xffff ? [v >> 16 & 255, v >> 8 & 255, v & 255] : P[0x80 + (v - 0x80 + rot & 63)] ?? [0, 0, 0], j = 4 * i; d[j] = c[0]; d[j + 1] = c[1]; d[j + 2] = c[2]; d[j + 3] = 255; } sx.putImageData(im, 0, 0); cx.clearRect(0, 0, W, H); cx.drawImage(p3 ? crtCanvas(src) : src, 0, 0); };
  const td = top ? top.getContext('2d').getImageData(0, 0, W, H).data : null;
  if (td && !live) for (let i = 0; i < W * H; i++) if (td[4 * i + 3] > 128) back[i] = scr[i] = 0x1000000 | td[4 * i] << 16 | td[4 * i + 1] << 8 | td[4 * i + 2];
  const base = Uint32Array.from(back), lx = live?.getContext('2d');
  const step = () => {
    // the speaker one row lower than our close-up frames put him (measured on the user's recording: skin, robe down to row 151, on the panel)
    if (lx) { back.set(base); const ld = lx.getImageData(0, 0, W, H).data; for (let i = 0; i < W * (H - 1); i++) if (ld[4 * i + 3] > 128) back[i + W] = 0x1000000 | ld[4 * i] << 16 | ld[4 * i + 1] << 8 | ld[4 * i + 2];
      if (td) for (let i = 0; i < W * H; i++) if (td[4 * i + 3] > 128) back[i] = 0x1000000 | td[4 * i] << 16 | td[4 * i + 1] << 8 | td[4 * i + 2]; }
    rot = rot + 1 & 63;
    let y = Y1 + phase; phase++; let left = Y2 - y; if (left <= 0) { phase = 0; y = Y1; left = Y2 - Y1; }
    // the rows outside the band show the picture as it is now (the speaker's mouth moves): in the game the head is drawn on the screen every frame
    if (lx) scr.set(back); else { const r0 = prev - 5; put(r0, r0, 2 * (n / 2 + 5)); }
    let di = y * W + X1; prev = di;
    for (const al of WAVE) { put(di, di + al, n); di += W; if (--left === 0) di = Y1 * W + X1; }
    paint(); };
  paint(); let seen = false, born = Date.now(); const t = setInterval(() => { if (cv.isConnected) seen = true; else if (seen || Date.now() - born > 10000) return clearInterval(t); if (seen) step(); }, 30);
  return cv;
}
setInterval(() => {
  if (!g || V.notice || V.fx || g.st[0x2a] <= 0x14 || !g.nextNotice || V.conv || V.script || g.extra.script || V.fly || V.orniFlight || V.blocked || g.extra.over) return;
  if (V.kind !== 'outside' && V.kind !== 'cave') return;
  const idle = Date.now() - (V.drawnAt ?? Date.now()), n = g.nextNotice;
  if (idle < 250) return;
  if (idle < 2250 && !noticeSpeakerHere(n)) {   // 2b77-2b8d: 50-150 ticks effect 0x28, 250-350 effect 0x26, then the close-up from 450
    if (V.fxFor !== V.drawnAt) V.fxFor = V.drawnAt, V.fxDone = {};
    const fx = idle < 750 ? 0x28 : idle >= 1250 && idle < 1750 ? 0x26 : 0;
    if (fx && !V.fxDone[fx]) { V.fxDone[fx] = true; V.fx = true; mosaicEffect(fx === 0x28 ? [2, 2, 2, 2] : [2, 4, 4, 2]).then(() => { V.fx = false; }); }
    return;
  }
  const st = g.st; if (n.place && n.place - 0x100 >>> 0 < 0x7aa) g.place(n.place);   // 2bf1: 331e
  const bg = snapScene(), text = noticeText(); if (!text) { render(); return; }
  const id = n.who < 14 ? [...Array(14).keys()].find(k => st[0xfd8 + 16 * k + 14] === n.who) ?? n.who : 100;
  const L = noticeLast, inset = L && (L.line.flags_a & 15) === 13 && L.place && L.place !== g.w(0x114e) ? L.place : null;   // action 13 (a28e): a place other than Paul's
  // 2c23-2c43: a troop's leader (0x0E / 0x0F) speaks with the face of a troop there: troop 3 for message 0x0E, else the first one listed at the place
  // ([di+9]); his look from the troop number (9123)
  let w = { id, name: PEOPLE[id] ?? 'A Fremen' };
  const look = o => { const num = st[o], kind = num % 3; return { id: 15, name: 'A Fremen', troopO: o, headSheet: 'FRM' + (kind + 1), face: Math.floor(num / 3) % (kind ? 17 : 15) }; };
  if (n.who >= 14 && n.place) { const tid = n.code === 0x0e ? 3 : st[n.place + 9]; if (tid) w = look(0x8aa + 27 * (tid - 1)); }
  // said at once at Paul's place (2afa -> 96d8 -> 9123): 0x0F speaks with the face of the chief at [476C] in his room's list ([4758]), 0x0E with the
  // troop not rallied there ([4756]); (2c23's choice above is the vision's)
  if (n.who >= 14 && noticeSpeakerHere(n) && V.kind === 'cave') { const L = troopLeaders(here(), V.rec), ra = L.filter(q => q.leader === 'ra'), un = L.find(q => q.leader === 'un');
    const q = n.who === 0x0e ? un : ra.find(q => q.slot - 15 === (V.chiefIdx ?? 0)) ?? ra[0]; if (q) w = look(q.troopO); }
  const vision = !noticeSpeakerHere(n);
  if (!vision) { V.notice = { w, text, bg, inset, vision, voice: noticeLast?.voice, then: noticeLast?.then }; persist(); render(); return; }
  // 2c92: transition 6 into the vision (DNVGA CS:2F53): the view in 2x2, 4x4 then 8x8 blocks (36 ticks each), the new picture and palette (0b0c),
  // then the vision coming in through 8x8, 4x4 and 2x2 blocks - the scene 'swelling' just as it starts
  V.fx = true;
  // 96d8 says the line in the transition's redraw (2c9a) but without its voice: a line is voiced only while [EA] <= 0 (a0c9), and [EA] holds the
  // message code; the voice is started once, by 2c4a (9ef1, [47DC] = 1), when the transition is over
  const first = noticeLast?.voice, then = noticeLast?.then;
  mosaicEffect([2, 4, 8]).then(() => { V.notice = { w, text, bg, inset, vision, voice: first, then, voiced: true }; V.bustBefore = V.bust ?? 10; V.bust = 0; persist(); return render(); })   // 2c9a: [E8] = 0 (Paul's bust down)
    .then(() => new Promise(r => setTimeout(r, 60))).then(() => mosaicEffect([8, 4, 2]))
    .then(() => { if (V.notice?.vision) { playNoticeVoice(V.notice.voice, V.notice.then); clearTimeout(V.visionTimer); V.visionTimer = setTimeout(() => V.visionClose?.(), 15000); } })   // 2c63: 3000 ticks of 5 ms (the cloud's colour cycle on the recording gives 4.6-5.1 ms; at 4.8 the place name after a report was cut, which the original does not)
    .finally(() => { V.fx = false; });   // after the wait (2bd2): over VIS
}, 100);
let noticeLast = null;
// Line action 13 (seg000:a28e): when the line is about a place other than Paul's, a window on the Dune Map: PALPLAN sprite 7 at (168, 23) (DS:22E4), the zoomed map
// (DNVGA entry 29, zmap.js) centred on the place ([197C] / [197E] = its x and row, 5b55) in the rectangle (176, 32)-(288, 88) (DS:22F4), and the place's
// marker (62fe). The map inside the window is the driver's own flat blit (b714 -> 23EB, zmap.js flatMap, docs/ENGINE.md section 7).
async function mapInset(place, palette = null) {
  const IK = !palette && R.on('hdSprites') ? 4 : 1;   // (HD sprites, not in a vision: drawn at 4x through a scale, the map smoothed)
  const cv = h('canvas', { class: 'pic', width: 320 * IK, height: 152 * IK, style: 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:5;pointer-events:none' }), x = cv.getContext('2d'); x.setTransform(IK, 0, 0, IK, 0, 0); x.imageSmoothingEnabled = false;
  const s = g.sietchByPtr(place); await groundCanvas();
  const VP = palette;   // the frame and the marker are palette pixels: in a vision VIS's palette (blue); otherwise their own exported pictures
  const sp = async (url, w, hh, X, Y) => { if (!VP) { const im = new Image(); im.src = fresh(url.replace('panel/', 'img/').replace('.bin', '.png')); try { await im.decode(); } catch {} return [im, X, Y]; }
    const b = new Uint8Array(await fetch(fresh(url)).then(r => r.arrayBuffer())), im = x.createImageData(w, hh);
    for (let i = 0; i < w * hh; i++) { const v = b[i]; if (!v) continue; const c = VP[v] ?? [0, 0, 0]; im.data.set([c[0], c[1], c[2], 255], 4 * i); }
    const t = h('canvas', { width: w, height: hh }); t.getContext('2d').putImageData(im, 0, 0); return [t, X, Y]; };
  const [fr, fx, fy] = await sp('assets/panel/PALPLAN_007.bin', 130, 74, 168, 23); x.drawImage(fr, fx, fy);   // DS:22E4: PALPLAN 7 at (168, 23)
  if (!s) return cv;
  // a2dd -> 5b55: the map centred on the place, [46EB] = 1, the window (176,32)-(288,88) (DS:22F4); map_draw_zoomed_globe then takes its other branch
  // (b714): the map at its own scale - for each of the window's 56 rows the map row [197E] - 27 + r, its 2 x width bytes copied from the one at
  // the centre x word less half the window (b7d2: wrapping round; a row narrower than the window centred in it), each byte the palette entry
  // 16 + (byte & 15) as the zoomed map's (the driver's [390D] blit). Then 5dce the places' icons and the troops at the same scale (b647 with
  // [46EB] = 1: no zoom, the window's centre (232, 59)), and 62fe the place's marker, ICONES 0x36 standing on it.
  const W0 = 176, Y0 = 32, WW = 112, WH = 56, CX = W0 + WW / 2, CY = Y0 + ((WH - 1) >> 1), M = MAPTEX.d, T = MAPTEX.t, CENTRE = 0x62fc;
  const view = { xw: g.w(place + 2), row: s.y }, cols = palette ? ZRAW : ZCOL, im = x.createImageData(WW, WH);
  const fm = flatMap(M, T, WW, WH, view.row, view.xw); view.row = fm.row;   // b714 -> 23EB (zmap.js): the rows, the centre row held, the rim near the poles
  for (let i = 0; i < WW * WH; i++) { const c = cols[fm.idx[i]] ?? [0, 0, 0], o = 4 * i; im.data[o] = c[0]; im.data[o + 1] = c[1]; im.data[o + 2] = c[2]; im.data[o + 3] = 255; }
  const win = h('canvas', { width: 320 * IK, height: 152 * IK }), f = win.getContext('2d'); f.setTransform(IK, 0, 0, IK, 0, 0); f.imageSmoothingEnabled = false; if (IK > 1) f.drawImage(hdMapPic(im), W0, Y0, WW, WH); else f.putImageData(im, W0, Y0);
  const wOf = r => T.getUint16(Math.min(98, Math.abs(Math.round(r))) * 8 + 2);
  const SP = (xw, row) => [CX + Math.floor((((xw - view.xw) << 16) >> 16) * 2 * wOf(row) / 65536), CY + (row - view.row)];
  const at = async (k, px, py) => { const im2 = await onmap(k); if (im2?.naturalWidth) f.drawImage(im2, Math.round(px - im2.width / 2), Math.round(py - im2.height / 2)); };
  // 5dce / 5e42: only the known places, with the small icons at this scale (base 0x3A instead of 0x7A, the same kinds; +5 beyond reach)
  // (they are ICONES sprites - a2f4 loads ICONES before 5dce - in the screen's colours: the scene's time-of-day palette, VIS's where a vision defines them)
  const SKYP = SKY.palettes[skyPhase()], scr = i => i > 0 && i < 16 ? PANELDATA.pers[i] : palette && (i === 0 || (i >= 128 && i < 192) || (i >= 240 && i < 255)) ? palette[i] : [SKYP[3 * i], SKYP[3 * i + 1], SKYP[3 * i + 2]];   // entries 1-15 are the character palette (PERS / POR) held from the people drawn, as the density window's icons use them (dIcon): the fort's blues; neither VIS nor the time of day defines them
  const icon = async (k, px, py) => { const [w, hh] = PANELDATA.sizes[k] ?? [0, 0]; if (!w) return; const b = new Uint8Array(await fetch(fresh(`assets/panel/ICONES_${String(k).padStart(3, '0')}.bin`)).then(r => r.arrayBuffer())), t = h('canvas', { width: w, height: hh }), tx = t.getContext('2d'), id = tx.createImageData(w, hh);
    for (let i = 0; i < w * hh; i++) if (b[i]) { const c = scr(b[i]); id.data.set([c[0], c[1], c[2], 255], 4 * i); } tx.putImageData(id, 0, 0); f.drawImage(t, Math.round(px - w / 2), Math.round(py - hh / 2)); };
  for (const q of g.sietches) { if (!q.discovered) continue; const [px, py] = SP(g.w(q.o + 2), q.y); if (px < W0 - 20 || px > W0 + WW + 20 || py < Y0 - 20 || py > Y0 + WH + 20) continue; await icon(mapIcon(q) - 0x40, px, py); }
  // its two colours, 236 (outline) and 239 (fill), are not VIS's: the screen's own, measured on your capture (dark and light blue)
  const mk = h('canvas', { width: 10, height: 16 }); { const b = new Uint8Array(await fetch(fresh('assets/panel/ICONES_054.bin')).then(r => r.arrayBuffer())), mx = mk.getContext('2d'), im3 = mx.createImageData(10, 16);
    for (let i = 0; i < 160; i++) { const c = b[i] === 236 ? [0, 0, 144] : b[i] === 239 ? [80, 96, 240] : null; if (c) im3.data.set([...c, 255], 4 * i); } mx.putImageData(im3, 0, 0); }
  f.drawImage(mk, CX - 5, CY - 16);   // 62fe: standing on the place (y - its height)
  x.drawImage(win, W0 * IK, Y0 * IK, WW * IK, WH * IK, W0, Y0, WW, WH);   // only what falls inside the window
  return cv;
}
// The notice's voice (seg000:2c4a -> 9ef1 -> 9efd, [47DC] = 1 -> a6f8): the speaker's letter ('A' + person, 'O' from 14 on) and number 0x3E7 + the
// line's place in the notices' list (person 16; the table entry DS:D814 is its first phrase less one), the take by its words (voiceVariant);
// [EA] holds the message code meanwhile, so the outdoor recording is taken (a8e3)
function noticeVoice(who, line) { const f = noticeVoiceName(who, line); if (line) logDialogue({ id: who, name: who >= 14 ? 'Fremen' : PEOPLE[who] }, line, f); return f; }
function noticeVoiceName(who, line) {
  if (!line || line.phrase == null) return null; const b = phraseBase(16); if (!isFinite(b)) return null;
  const base = `P${String.fromCharCode(65 + Math.min(who, 14))}${(0x3e8 + line.phrase - b).toString(16).toUpperCase().padStart(3, '0')}`, take = voiceVariant(line), tl = take ? String.fromCharCode(65 + take) : '';
  for (const k of ['O', 'I']) if (base + k + tl in LIPS) return base + k + tl;
  for (const k of ['O', 'I']) if (base + k in LIPS) return base + k;
  return null;
}
function playNoticeVoice(name, next = null) { stopVoice(); if (!name || V.mix?.voice === false) return; const audio = new Audio(fresh(`assets/voice/${name}.wav`)); audio.volume = mixVol(0); const v0 = voice = { audio, lip: LIPS[name]?.l || [], name, segs: null }; audio.play().catch(() => {});
  if (next) audio.addEventListener('ended', () => { if (voice !== v0) return; const a2 = new Audio(fresh(`assets/voice/${next}.wav`)); a2.volume = mixVol(0); voice = { audio: a2, lip: LIPS[next]?.l || [], name: next, segs: null }; a2.play().catch(() => {}); }); }   // a28e / a789: a troop leader's place name after the line
function noticeText() {
  const n = g.nextNotice, st = g.st, p = g.sietchByPtr(n.place); st[0xea] = n.code;
  const line = lineFor(st, 16, 4); const vname = noticeVoice(n.who, line); st[0xea] = 0xff; g.noticeDrop(); persist(); noticeLast = line ? { line, place: n.place, voice: vname, then: n.who >= 14 && (line.flags_a & 15) === 13 ? placeClip(n.place, false) : null } : null;
  if (!line) return null;
  let who = PEOPLE[n.who] ?? '';
  if (n.who >= 0x0e && p) { const t = n.code === 0x0e ? g.troop(2) : g.troops.find(t => t.id === st[p.o + 9]); if (t) who = `Troop ${t.id} leader`; }
  const said = `${who}: "${fmtText(line.text, st, p ? p.name.split('-') : placeNames())}"`; noteLog(said); return said;
}
const ctx = () => V.talkTo?.troopO ? { fields: true, days: g.jobDays } : { item: T.ITEMS[T.itemNow(g.st)] };   // a troop leader's lines read the words 31f6 set ([11F1]..)
const lineByTag = (sc, tag) => fmtText(rawLine(sc, tag), g.st, placeNames());
// Duncan's offers (loc_022b1) and the lines the game gives each one (script 26, by condition tag).
const KG = u => fmt(u * 10) + ' kg';
function offerLine(i) {
  const c = g.st[0xbf] & 6;
  if (!c) return lineByTag(26, [177, 179, 180, 181][i]) + (i === 0 ? ' ' + lineByTag(26, 178) : '');
  return lineByTag(26, i === 0 ? 182 : i === 1 ? (c === 6 ? 184 : 183) : i === 2 ? (c === 6 ? 188 : 185) : { 2: 186, 4: 187, 6: 189 }[c]);
}
function shipTalk() {
  if (!V.ship) { const opts = g.offers(); g.st[0x9f] = g.w(0xa0) ? 3 : 0; g.st[0x1a] = 0; V.ship = { opts, i: 0 }; }
  const { opts, i } = V.ship;
  V.msg = `Duncan Idaho: ${i ? '' : lineByTag(26, 175) + ' '}${offerLine(i)}`;
  persist(); render();
}
function shipChoice(kind) {
  const st = g.st, s = V.ship; if (!s) return;
  if (kind === 'argue') { let j = s.i + 1; while (j < 4 && !s.opts[j]) j++; if (j < 4) { s.i = j; st[0x1a] = j; return shipTalk(); } kind = 'refuse'; }
  if (kind === 'accept' && s.opts[s.i] > 0) {
    g.setw(0xc0, s.opts[s.i]); g.setw(0x1158, 0xffff); st[0x9f] = 1;   /* 2510: [C0] = the load, [1158] = FFFF (35d2 tests both); Duncan is not taken along: COME WITH ME does that */
    V.msg = `Duncan Idaho: ${lineByTag(26, 192)}`;
  } else { st[0x9f] = 2; V.msg = `Duncan Idaho: ${lineByTag(26, 190)}`; }
  V.ship = null; persist(); render();
}
const emperorText = m => fmtText(PHRASE12[m.n].replace(/\{91\}\{CF\}/g, m.cf), g.st, placeNames());
/** A message by its code (26da): 292f sets [24] to the message number and 9702 speaks the first line of script 8 x sender + 4 that holds. */
const SENDER = { 9: 'BARON HARKONNEN', 10: 'FEYD-RAUTHA' };
const mailText = m => { g.st[0x24] = m.ax >> 8; const r = lineFor(g.st, m.ax & 0x3f, 4); g.st[0x24] = 0; return r ? fmtText(r.text, g.st, placeNames()) : m.n != null ? emperorText(m) : ''; };   // 29b8: [24] back to 0 when the message is put away
// ---- the communications room (seg000:274e-2990, 29b8): COMM.HSQ (resource 0x15) over the room's picture ----
// panels: sprite 0x12 at (156,100) and the two side screens 0x13-0x16 at (84,92) and mirrored (221,92) (lists DS:14C8 / 14CE); the glow strip 0x0B + level at (100,86)
// (276d); the static (27c9): four strips 0x17 + a random 0-15 (never twice in a row) at x 163, rows 0x67, 0x6A, 0x6D, 0x70; the caller's picture 0x1E + sender at the
// table DS:225D (Baron (139,18), Feyd (156,16), Emperor (157,12)). An incoming call (2806) runs 20 steps of static 9 ticks (45 ms) apart with the glow at 2, the glow's
// fade-in (27a1) 13 steps, its fade-out (2784) 5. MODEL: transition 8 (the caller's picture) is our dissolve.
const commImg = n => loadImg(`assets/img/COMM_${String(n).padStart(3, '0')}.png`);
const COMM_PORTRAIT = { 9: [139, 18], 10: [156, 16], 11: [157, 12] };
const commWait = ms => new Promise(r => setTimeout(r, ms));
async function commPaint(cv, o) {
  const src = cv._src ??= Object.assign(document.createElement('canvas'), { width: 320, height: 152 }), x = src.getContext('2d'); x.imageSmoothingEnabled = false; x.clearRect(0, 0, 320, 152);
  const put = async (n, px, py, mirror = false) => { const im = await commImg(n); if (!im) return; if (mirror) { x.save(); x.translate(px + im.width, py); x.scale(-1, 1); x.drawImage(im, 0, 0); x.restore(); } else x.drawImage(im, px, py); };
  const star = async (n, px, py) => { const im = await loadImg(`assets/img/STARS_${String(n).padStart(3, '0')}.png`); if (im) x.drawImage(im, px, py); };
  if (o.space != null) {   // 0a44 (cx = the step 0-25): the space scene - STARS (resource 0x2C) drawn after clearing the game area; the carrier (26ac) over it
    cv.style.zIndex = '5'; const k = o.space, dx0 = -((k * k) >> 1) | 0, cen = async (n, cxp, cyp) => { const im = await loadImg(`assets/img/STARS_${String(n).padStart(3, '0')}.png`); if (im) x.drawImage(im, cxp - (im.width >> 1), cyp - (im.height >> 1)); };
    x.fillStyle = '#000'; x.fillRect(0, 0, 320, 152);
    await star(0, dx0, 0); await star(1, dx0 + 0x130, 0); await star(2, dx0 + 0x260, 0);   // the three strips of stars, scrolling left by step squared / 2
    await cen(0x24, 4 * dx0 + 0x45, 0x4e);   // a body that moves four times as fast
    await cen((k >> 2) + 0x25, k <= 0x14 ? k * 4 + 0xf2 : 2 * dx0 + 0x3e2, 0x67);   // a small one, six pictures
    await cen(k + 3, ((-dx0) >> 4) + 0x80, 0x4f);   // Arrakis, one picture per step (3-27), nearer as the step grows
    if (o.ship) await star(o.ship[0], o.ship[1], o.ship[2]);
    const p3s = crt && P3_OK, ds = cv.getContext('2d', p3s ? { colorSpace: 'display-p3' } : undefined); ds.clearRect(0, 0, 320, 152); ds.drawImage(p3s ? crtCanvas(src) : src, 0, 0); return;
  }
  cv.style.zIndex = '3';   // over the room picture, its people and its console (the game draws these after the room)
  await put(0x12, 156, 100);
  if (o.flick) { let last = -1; for (let by = 0x67; by <= 0x70; by += 3) { let r; do r = Math.random() * 16 | 0; while (r === last); last = r; await put(0x17 + r, 163, by); } }
  const k = 0x13 + ((o.tick ?? 0) & 3); await put(k, 84, 92); await put(k, 221, 92, true);
  await put(0x0b + ((o.glow ?? 1) & 7), 100, 86);
  if (o.portrait != null) { const [px, py] = COMM_PORTRAIT[o.portrait] ?? [157, 12]; await put(0x1e + o.portrait, px, py); }
  if (o.planet) await star(0x1b, 140, 39);   // 2555: resource 0x2C (STARS) sprite 0x1B at (140,39) with SN 0A - Arrakis on the screen while the spice is sent
  if (o.ship) await star(o.ship[0], o.ship[1], o.ship[2]);   // 26ac: one picture of the carrier from the table DS:15B2 (sprite, x, y)
  const p3 = crt && P3_OK, d = cv.getContext('2d', p3 ? { colorSpace: 'display-p3' } : undefined); d.clearRect(0, 0, 320, 152); d.drawImage(p3 ? crtCanvas(src) : src, 0, 0);
}
const commState = () => ({ glow: V.comm?.glow ?? 1, tick: 0, flick: false, portrait: V.comm?.portrait ?? null, planet: !!V.comm?.planet, space: V.comm?.space ?? null });
async function commCanvas(o = {}) { const p3 = crt && P3_OK, cv = h('canvas', { class: (p3 ? 'p3c ' : '') + 'pic comm', width: 320, height: 152 }); await commPaint(cv, { ...commState(), ...o }); return cv; }   // (no z-index: the glow is part of the room's picture and the people stand in front of it, as drawn after it)
const commPut = (sc, cv) => { cv.style.zIndex = cv.style.zIndex || '3'; sc.append(cv); };   // 2806 / 276d: the panels, the glow, the caller and Arrakis are drawn after the room picture (people and the console included), so over them; with Duncan at his place behind the console the glow lies on the console, not on him   // the glow belongs to the room's picture: under the people and the room's later items (the table covers Duncan: the overlays after each marker)
const commLive = async o => { const cv = document.querySelector('#scene canvas.comm'); if (cv) await commPaint(cv, o); };
const commFade = i => { let k = i & 7; if (k >= 5) k = 8 - k; return k + 2; };   // 27b6: the glow's level while it fades
const commVoiceDone = ms => new Promise(r => { const t0 = Date.now(), t = setInterval(() => { const a = voice?.audio; if (Date.now() - t0 > 250 && (!a || a.paused || a.ended) || Date.now() - t0 > ms) { clearInterval(t); r(); } }, 40); });   // aba9: until the voice is done, at most 1000 ticks
const senderOf = m => (m.ax ?? 0x0b) & 0x3f;
const commRows = () => {
  const c = V.comm; if (!c) return [];
  if (c.stage === 'call') return (V.shownRows ?? []).map(r => [r[0], () => {}, r[2]]);   // the menu stays as it was while the glow and the portrait play (the user's recording: the panel flips once, when the list or the close-up comes)
  if (c.stage === 'list') { const list = (c.which === 'new' ? g.mail.inbox : g.mail.seen).slice().reverse(); return [...list.map(m => [COMMAND1[0x77 + senderOf(m)], () => commPick(m)]), [COMMAND1[0xa2], () => commEnd(false)]]; }   // 2864-289e: a row per message (the sender's name, 0x78 + sender), then Cancel
  if (c.stage === 'show') return [[COMMAND1[0xd8], () => commEnd(true)], [COMMAND1[0x94], () => { if (c.line) startVoice({ id: c.sender, name: PEOPLE[c.sender] }, c.line); }]];   // 1FF2: Viewed, WHAT ?
  return [];
};
function commView(which) {   // 283a (new) / 283e (already seen)
  const list = which === 'new' ? g.mail.inbox : g.mail.seen; if (!list.length) return;
  V.comm = { stage: 'call', which, portrait: null, roomMenu: true };   // 283a -> 2806: no menu is set while the call plays, so the room's own menu (its Mixer Panel row too) stays until 289e sets the list (d323: the one flip)
  g.st[0xdb] = which === 'new' ? 0 : 0xff; V.msg = '';
  const c = V.comm; playNoticeVoice(which === 'new' ? 'PZ02AI' : 'PZ02BI');   // 2848: the voice 0x2A / 0x2B (system speaker 'Z') starts first (0ab45), before the room is drawn (2806): the page's own drawing does not delay it
  render().then(async () => {
    const t0 = Date.now();
    for (let n = 0; n < 20 && V.comm === c; n++) { await commLive({ glow: 2, tick: n, flick: true }); await commWait(Math.max(0, t0 + (n + 1) * 45 - Date.now())); }   // 2806 -> 281c: 20 pictures, 9 ticks (45 ms) each - counted from the start, so the page's painting does not add to it
    if (V.comm !== c) return; await commVoiceDone(5000); await commLive(commState()); c.stage = 'list'; c.roomMenu = false; render(); });
}
async function commPick(m) {   // 290b: the message picked; 2956-296f: its caller announced, the glow fades in, the picture comes with SN 0A, the caller speaks (96f1)
  const c = V.comm; if (!c || c.stage !== 'list') return; const st = g.st, sender = senderOf(m), isNew = c.which === 'new';
  if (isNew) { g.extra.alert = null; g.noticeRemove(a => (a & 255) === 1); g.mailRead(m); }   // 2a7f; 292f-2951 (nothing here clears [BF] bit 0: the Emperor's answer set it at 24b9 and it stays, so Duncan's 'Paul! Wait for the Emperor's reply.' - cond 207, ([BF] & 0x11) = 0 - is not said again)
  const ax = m.ax ?? ((m.n - 156) << 8 | 0x0b); st[0x24] = ax >> 8; const line = lineFor(st, sender, 4); const text = line ? fmtText(line.text, st, placeNames()) : (m.ax ? mailText(m) : emperorText(m)); st[0x24] = 0;
  if (line) { const ev = []; if (noteOf(line) && g.dlg && !(g.dlg[line.off] & 0x80)) g.noteSaid(line.off, sender);   // the book collects it (a05e-a08d: its log)
    speak(st, g.dlg, line, e => ev.push(e), a => g.lineAction(a, sender)); for (const e of ev) g.say(e); }   // 9f9e -> a055: the line's own action (the Emperor's first: action 11 = the next chapter, so Duncan speaks of the message) and it is marked said
  Object.assign(c, { stage: 'call', m, sender, line, text, roomMenu: false }); st[0xe9] = sender; noteLog(`${PEOPLE[sender]} (message): ${text}`); persist(); await render();
  playNoticeVoice('PZ0' + (0x1a + sender).toString(16).toUpperCase().padStart(2, '0') + 'I');   // 28a1's announcement: 0x1A + the sender
  for (let n = 0; n < 13 && V.comm === c; n++) { await commLive({ glow: commFade(n), tick: n, flick: true }); await commWait(45); }
  c.glow = commFade(12);   // 27a1: the last step leaves the glow at level 6 (bright), where it stays while the caller is on the screen (nothing sets it back before 2773)
  if (V.comm !== c) return; await commVoiceDone(5000);
  await lfsrDissolve(async () => { c.portrait = sender; await render(); }, () => playSfx(10));   // 28b5: sprite 0x1E + sender, SN 0A
  if (V.comm !== c) return; await commWait(600);   // the portrait stays in the middle of the screen, then the picture cuts to the close-up at once (96f1; the user's recording: no transition; the 600 ms is a guess)
  c.stage = 'show'; if (line) startVoice({ id: sender, name: PEOPLE[sender] }, line); await render();
}
const SHIP = [[46, 129, 77], [47, 129, 77], [46, 128, 77], [47, 128, 77], [46, 127, 77], [47, 127, 77], [46, 126, 77], [47, 126, 77], [46, 126, 77], [47, 127, 77], [46, 127, 77], [47, 128, 77], [46, 128, 77], [48, 128, 77], [48, 129, 77], [49, 129, 77], [48, 130, 78], [48, 131, 78], [50, 132, 77], [50, 133, 77], [51, 135, 77], [52, 138, 78], [53, 140, 78], [54, 143, 78], [55, 150, 80], [56, 154, 81], [57, 172, 84], [58, 197, 91], [59, 252, 106], [60, 307, 125]];   // DS:15B2-1665: 30 pictures of the carrier (sprite, x, y), up to the 0xFF word   // DS:15B2, 24 rows of (STARS sprite, x, y)
async function commSend() {   // 25dd-26a3: the spice leaves: the incoming-call picture, the glow in, Arrakis on the screen (SN 0A), voice 0x27, the carrier (SN 01) for 24 steps of 12 ticks, then the glow out
  const c = V.comm; if (!c) return; for (let i = 0; i < 40 && !document.querySelector('#scene canvas.comm'); i++) await commWait(50);
  for (let n = 0; n < 20 && V.comm === c; n++) { await commLive({ glow: 2, tick: n, flick: true }); await commWait(45); }   // 2806
  for (let n = 0; n < 13 && V.comm === c; n++) { await commLive({ glow: commFade(n), tick: n, flick: true }); await commWait(45); }   // 25e0
  if (V.comm !== c) return; c.glow = commFade(12);
  await lfsrDissolve(async () => { c.planet = true; await render(); }, () => playSfx(10)); await commWait(500);   // 25e6-25f7: transition 8, 100 ticks
  const space = async k => { c.space = k; await commLive({ ...commState(), space: k }); };
  if (V.comm !== c) return; await mosaicEffect([2, 4, 8]); c.space = 24; c.planet = false; await render(); await mosaicEffect([8, 4, 2]);   // 25fd-2605: transition 6 with the redraw 0a44 at step 24 (cx = 0x18): the room and Arrakis give way to the space scene
  for (let k = 23; k >= 0 && V.comm === c; k--) { await space(k); await commWait(60); }   // 2608-2617: 24 steps of 12 ticks (the frame is drawn, then the wait: e353)
  if (V.comm !== c) return; playNoticeVoice('PZ027I'); await commWait(1000); await commVoiceDone(5000);   // 2619-2633: voice 0x27 (0ab4f), the background of the carrier's rectangle saved, 200 ticks, then until it is done
  playSfx(1, [18 * 0.06]); for (const e of SHIP) { await commLive({ ...commState(), space: 0, ship: e }); await commWait(60); if (V.comm !== c) return; }   // 2636-265c: SN 01, its loop ended at the 19th picture (161E)
  await commLive({ ...commState(), space: 0 });   // 2661: 26ac with no carrier
  for (let k = 1; k <= 25 && V.comm === c; k++) { await space(k); await commWait(60); }   // 2666-2675: 25 steps of 12 ticks, the step going up (the loop ends when cx = 0x19)
  if (V.comm !== c) return; await mosaicEffect([2, 4, 8]); c.space = null; c.planet = true; c.unseen = null; room8Pic(true); await render();   /* 2677: [47A9] = 1, then the room drawn (2db1 -> 2efb): the bright console (0x28) */ playSfx(10); await mosaicEffect([8, 4, 2]);   // 2677-268d: the room drawn (2db1), transition 6 with Arrakis redrawn (2555, SN 0A)
  await lfsrDissolve(async () => { c.planet = false; await render(); });   // 2690-269e: the room again, transition 8 with its redraw (26a6)
  playSfx(9); for (let n = 4; n >= 0 && V.comm === c; n--) { await commLive({ glow: commFade(n), tick: n, flick: true }); await commWait(45); }   // 26a3 -> 2773
  if (V.comm === c && c.back) { V.comm = null; V.msg = ''; V.conv = null; Object.assign(V, c.back); persist(); await render(); callAfterSend(); return; }   // OURS (sendAnywhere): back where Paul is, the call again
  if (V.comm === c) { V.comm = null; V.msg = ''; V.conv = null; persist(); await render(); reactAtSpot(5, here(), 8); persist(); render(); }   // 35e3 -> 36ee -> 3520: after the scene the people in the room greet ([23] = 5): Duncan - 'The spice has been shipped. Now let's wait for the Emperor's reaction.'
}
async function commEnd(viewed) {   // 29b8 (Viewed): the glow fades out (2773: SN 09, 5 steps), the room again, the people react; Cancel (29d4) leaves at once
  const c = V.comm; if (!c) return; stopVoice(); const had = c.portrait != null || c.stage === 'show';
  if (c.stage === 'show') { c.stage = 'call'; await render(); playSfx(10); await commWait(300); await lfsrDissolve(async () => { c.portrait = null; await render(); }); }   // 29b2: 28b5 draws the portrait on the screen again and starts SN 0A; 29b5 -> 28e1: transition 8 with the room (2dd3) redraw   // the room again with the caller, who goes the way he came (the user's recording)
  if (had) { playSfx(9); for (let n = 4; n >= 0; n--) { await commLive({ glow: commFade(n), tick: n, flick: true }); await commWait(45); } }
  V.comm = null; if (c.back) { Object.assign(V, c.back); if (viewed) g.st[0xeb] = g.st[0xc9]; persist(); render(); return; }   // OURS (sendAnywhere): the message read, back where Paul is (2999 as below)
  room8Pic();
  if (!viewed) { persist(); render(); return; }
  // Viewed (2993: al = 6): 2999 [EB] = [C9] (the new messages left: Stilgar's reminder), 29be [23] = 6, the room drawn again (29c4 / 29c7) and at once
  // 2dd3 -> 35ad -> 36ee -> 3520: the people there react (Thufir on the Baron, Feyd or the Emperor) - no click in between
  g.st[0xeb] = g.st[0xc9]; persist(); await render();
  if (V.kind === 'cave' && !V.comm) { reactAtSpot(6, here(), V.rec ?? 8); persist(); render(); }
}
function commRoom() {   // entering the communications room with Duncan and a load sends it (seg000:35e0), then the Emperor answers
  const load = g.w(0xc0) & g.w(0x1158);   // 35cf-35d6: [C0] and [1158]
  if (!load || !(g.w(0x12) & 8)) return;   // 35d8: Duncan among the people at Paul's spot ([12], 3093: standing in the room or with Paul)
  const wasWith = companions().includes(3); leave(3); g.deliver(load);   // 2566: Duncan leaves Paul's company first (9556-9568, before the stock is touched at 2524), so he stands in the comms room through the scene (traced from the user's save); the answer comes later with his line 'The answer has just come' (a183 -> 24b0)
  V.msg = ''; V.comm = { stage: 'send', portrait: null, unseen: wasWith ? 3 : null }; persist(); commSend();   // (unseen: the room was drawn (2dd3 -> 37b2) with Duncan still a companion, so he is not in it until 2677 draws it again)   // 25dd: the scene (no words of ours: the game's is the picture and the voice)
}

const here = () => g.sietch(V.k);
const troopsAt = (k, pred = () => true) => g.troops.filter(t => t.atreides && !t.moving && t.at?.k === k && pred(t));   // a troop on the way to another sietch is not in either one
const chiefTroop = k => troopsAt(k)[0];
const troopInReach = t => g.reachDist(t.o) <= g.w(0x1176);   // 780a / 7c63: the troop's own place on the map against the reach [1176] (not a made-up charisma radius)
const fmt = n => n.toLocaleString('en');

// Flying: the ornithopter you take stays where you land (the real game shows one parked at the village you flew to), so one moves from the
// stock where you took off to the stock where you land
// the ornithopter ledger: the total over all places only changes by a flight moving one; anything else is reported (and logged) with the last events
const orniTotal = () => g.sietches.reduce((a, q) => a + g.st[q.o + 21], 0) + (V.fly?.orni || V.airborne ? 1 : 0);   // the one in the air counts
function orniCheck() { if (!g) return; const n = orniTotal(); if (V.orniTot != null && n !== V.orniTot) { const msg = `ornithopter count changed ${V.orniTot} -> ${n} outside a flight; last events: ${g.log.slice(-3).join(' / ')}`; g.say(msg); console.warn(msg); } V.orniTot = n; }
// A worm ride (CALL A WORM 42d1 -> 4285: [11C9] = 8, [487E] = 1; GO THERE RIDING A WORM on the Dune Map 50ea). The place picked (4534) starts it: with the
// map closed ([46EB] >= 0, 4795) the story moves to 0x50 (47a8: set_game_phase, only forward), [E8] = 0 and VER.HNM plays with sound SN8 (4913 / 491c);
// then the journey runs on the flight's steps in state 2 (4709: [11C9] |= 8 >> 2): DFL2 all the way, no Harkonnen zone (4182), no ornithopter moved, no
// landing video (4fb6). From the Dune Map (50ea, [46EB] negative) there is neither the video nor the phase change.
function wormRide(s, fromMap = false, desert = null) {   // desert: a point of the open desert picked in the worm's window (450e -> 4534 -> 4944: the worm too)
  const from = here(); V.mode = null; g.say(desert ? 'rode a worm into the desert' : `rode a worm to ${s.name}`);
  if (fromMap && s) return startWorm(from, s);
  const ev = []; g.setPhase(0x50, e => ev.push(e)); g.st[0xe8] = 0; 
  // 491c -> 4922 -> 492a: SN 08 starts as the worm's film (VER) starts, and on its frame 0x0B (4937: [DBE8] = 0x0B) the voice driver's function 5 ends the
  // sound's endless part, so the rest of SN 08 plays out (not a loop over the whole ride)
  V.kind = 'outside'; render().then(() => { const v = playFull('assets/video/VER.mp4', document.getElementById('scene'), { sound: false, onEnd: () => desert ? startDirectional(from, desert, null, false, true) : startWorm(from, s) });
    v.addEventListener('playing', () => playSfx(8, [11 / 12 / (v.playbackRate || 1)]), { once: true }); });
}
const startWorm = (from, s) => startFlight(from, s, null, false, true);
function flyTo(s, desert = null, reacted = false) {   // seg000:4965 (destination: [11C5] = place, [11C8] = heading mode off)
  if (V.mode === 'worm' && s && !desert) return wormRide(s);
  if (V.mode === 'worm' && desert) return wormRide(null, false, desert);   // 4944: a worm can be sent into the open desert like an ornithopter ([11C8] = 1: the heading kept)
  const from = here(), hrs = s ? g.travelHours(from, s) : 0, orni = (desert || from.k !== s.k) && V.mode !== 'worm';
  // 40d5: before the ornithopter leaves, [23] = 7 and the people at Paul's spot react (36d3: 'I'm staying here.'); companions whose +0F bit 2 is set stay
  // behind (40e6 -> 9556 / 9655)
  // 4709-4715: [11C9] |= its upper bits (the flight's state) and the music is set (WARSONG) straight after the pick, before the reaction (474b) and the take-off
  if (orni && (origUI || desert)) { V.orniFlight = true; applyMusic(); }
  if (orni && !reacted) { const spoke = reactAtSpot(7, from, V.kind === 'cave' ? V.rec ?? 2 : 1); for (const n of companions()) if (g.st[0xfd8 + 16 * n + 15] & 2) leave(n);
    if (spoke) { persist(); render(); const t0 = Date.now(), wait = setInterval(() => { const a = voice?.audio; if (Date.now() - t0 > 1500 && (!a || a.ended || a.paused) || Date.now() - t0 > 12000) { clearInterval(wait); V.conv = null; V.talkTo = null; V.msg = ''; flyTo(s, desert, true); } }, 200); return; } }   // the line is said, then the ornithopter goes
  // the command is greyed when the place has none (seg000:2f4a, 87b6: [46FF] = the place's ornithopters), so a flight never makes one; one leaves the
  // stock where you take off (seg000:4789) and joins the stock where it lands (4fdc: [11C5] + 0x15) - they run when [11C9] & 3 = 1: the cockpit sets 4
  // (42fa) and the flight start makes it 5 (4709: [11C9] |= [11C9] >> 2)
  const move = () => { if (orni && g.st[from.o + 21] > 0) { g.st[from.o + 21]--; V.airborne = true; g.say(`ornithopter: ${from.name} ${g.st[from.o + 21] + 1} -> ${g.st[from.o + 21]} (in the air)`); return true; } return false; };
  g.say(desert ? `flew out into the desert` : `${V.mode === 'worm' ? 'rode a worm' : 'flew'} to ${s.name} (${hrs} hours)`);
  // as in the real game the head-and-shoulders figure drops (seg000:47db), then the parked ornithopter takes off (47ce: the others stay parked); this
  // happens on every ornithopter flight, whether the head is up or already down
  if ((origUI || desert) && orni) { V.kind = 'outside'; V.k = from.k; V.view = 0; V.desert = false; V.msg = ''; V.orniFlight = true; render();
    const frames = prepTakeOff(from, Math.max(0, freeOrni(from) - 1));   // built while the head drops
    const gen = V.gen; const fly = async () => { const f = await frames; if (V.gen !== gen) return; const took = move(); takeOff(from, () => { if (V.gen !== gen) return; if (desert) startDirectional(from, desert, null, took); else startFlight(from, s, null, took); V.orniTot = orniTotal(); }, false, f); };
    if ((V.bust ?? 10) > 0) animateBust(0, fly); else fly(); }
  else { if (orni) { playSfx(6); if (move() && g.st[s.o + 21] < 255) g.st[s.o + 21]++; V.airborne = false; } V.orniTot = orniTotal(); gotoSietch(s.k, hrs); render(); }
}
// draw_orni (seg000:3aa9) for frame counter c ([4731]): body 0, joint 1 (+6,+30), legs 2 + min(max(c-15,0),5) (+4,+50), wings 8 + min(c,14)
// (-81,-3); c = 0 is the parked ornithopter (sheet ORNY), c > 0 a take-off or landing frame (sheet ORNYTK, which holds all the legs and wings)
async function drawOrni(octx, x, y, c) {
  const sheet = c ? 'ORNYTK' : 'ORNY', S = c ? ORNYTK : ORNY;
  for (const [i, dx, dy] of [[0, 0, 0], [1, 6, 30], [2 + Math.min(Math.max(c - 15, 0), 5), 4, 50], [8 + Math.min(c, 14), -81, -3]]) { const o = S[i];   // no palette: the scene's time-of-day palette
    octx.drawImage(await spriteCanvas(sheet + '_' + String(i).padStart(3, '0'), o.w, o.h), x + dx, y + dy); }
}
// the parked ornithopters (get_orni_position 3a95: (149,57), (202,73) for areas 0x20+; each next one +70,+10). takeoff = null: all parked;
// a counter c: the one taking off or landing is drawn at the first place with frame c, moved once past frame 14 (seg000:4840: n = c - 14,
// x - 5n, y - n*n/2), and the others ([46FF], those still here) parked after it
async function drawParked(octx, s, takeoff, parked = null, landing = false) {
  octx.clearRect(0, 0, 320, 152);
  let [x, y] = s.area >= 0x20 ? [0xca, 0x49] : [0x95, 0x39];
  if (takeoff != null) { const n = Math.max(0, takeoff - 14); await drawOrni(octx, x + (landing ? 5 : -5) * n, y - ((n * n) >> 1), takeoff); }   // 4846: x - 5n taking off, x + 5n landing (cx negated when the counter runs down)
  // the game draws [46FF] of them (3a24, 4863): the place's FREE ornithopters (7f27: its stock less those its troops use), not its stock, and draws
  // every one of them (no limit: further ones go off the picture)
  const free = freeOrni(s);
  if (takeoff == null && free > 0) await drawOrni(octx, x, y, 0);
  const others = parked ?? (takeoff != null ? free : free - 1);   // ours takes the one leaving out of the stock before the take-off, so the rest are the others
  for (let k = 0; k < others; k++) { x += 70; y += 10; if (x - 81 >= 320) break; await drawOrni(octx, x, y, 0); }
}
// take-off (seg000:47ce): the counter steps 0 -> 0x20 (the loop at 47fb draws, waits 0x14 ticks = 0.1 s at 200 Hz, then adds 1 until 0x21), the sound (audio_start_voc at 47f6) starting just before the first; landing (48e5) runs it back from 0x1F. All the frames
// are built (and colour-converted) before the first is shown, then played on one steady clock, so a slow frame cannot stall the others
const TKCACHE = new Map();
// OURS (HD sprites): the ornithopters' layer at 4x by xBR, made in the page from the 320 x 152 one after the time of day's colours are in (the
// sprites are recoloured by the sky's palette, so they cannot be scaled at build time)
function orniHD(src) { if (!R.on('hdSprites')) return src; const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 608; cv.getContext('2d').putImageData(xbrScaleAlpha(src.getContext('2d').getImageData(0, 0, 320, 152), 4), 0, 0); return cv; }
function prepTakeOff(s, others, landing = false) {
  const key = [s.area >= 0x20, others, skyPhase(), landing, R.on('hdSprites')].join();
  if (!TKCACHE.has(key)) TKCACHE.set(key, (async () => { const out = [], steps = landing ? Array.from({ length: 0x20 }, (_, i) => 0x1f - i) : Array.from({ length: 0x21 }, (_, i) => i);   // 47ef: the counter starts at 0 and each step is drawn at the counter's value before it moves on, so the take-off shows 0..0x20 (the first, the parked ornithopter, for 100 ms after the sound starts) and the landing 0x1F..0 (4902)
    for (const c of steps) { const src = document.createElement('canvas'); src.width = 320; src.height = 152; await drawParked(src.getContext('2d'), s, c, others, landing); const fr = orniHD(src); out.push({ c, raw: fr, p3: P3_OK ? crtCanvas(fr) : null }); } return out; })());
  return TKCACHE.get(key);
}
// Web Audio for the sounds that start from timers (the take-off) as well as from clicks: browsers (Safari above all) refuse HTMLAudio.play() outside a
// click, but a context unlocked by the first click or key plays from anywhere. Buffers are loaded on first use and kept.
let actx = null; const sfxBufs = new Map();
function audioUnlock() { try { actx ??= new (window.AudioContext || window.webkitAudioContext)(); if (actx.state !== 'running') actx.resume(); } catch {} }
for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, () => { audioUnlock(); for (const n of ['SFX6_0', 'SFX6_1', 'PZ2BCI']) sfxBuffer(n); }, { capture: true });
function sfxBuffer(name) { if (!sfxBufs.has(name)) sfxBufs.set(name, (async () => { audioUnlock(); if (!actx) return null; const ab = await (await fetch(fresh(`assets/voice/${name}.wav`))).arrayBuffer(); return await new Promise((ok, no) => actx.decodeAudioData(ab, ok, no)); })().catch(() => null)); return sfxBufs.get(name); }
async function playFile(name) { try { audioUnlock(); const buf = await sfxBuffer(name); if (!buf || !actx) return; const src = actx.createBufferSource(), gn = actx.createGain(); src.buffer = buf; gn.gain.value = mixVol(0); src.connect(gn); gn.connect(actx.destination); stopVoiceFile(); curSrc = src; src.start(); await new Promise(r => { src.onended = r; setTimeout(r, buf.duration * 1000 + 200); }); } catch {} }   // resolves when it has finished
let curSrc = null; function stopVoiceFile() { try { curSrc?.stop(); } catch {} curSrc = null; }   // seg000:ab45 stops the voice playing before it starts the next
// The game plays a sound as its file is written (see tools/voices.py): a script of silences, blocks and loops; the sound driver's function 5
// (call_pcm_audio_vtable_func_5, ac30) ends the loop being played at the end of its current pass. breaks = the times (s after the sound starts) of
// those calls: the take-off (47ce) calls it at counter 0x0D (13 steps = 1.3 s: the wings are fully out) and at 0x1A (2.6 s); the landing (48e5) at 0x0D
// (counter runs down from 0x1F: 1.8 s). For SN6: 0.3 s silences until the first call, so the whirl starts at 1.5 s; one pass of it, then the ending.
const sfxScripts = fetch(fresh('assets/voice/sfx.json')).then(r => r.json()).catch(() => ({}));
async function playScript(n, breaks = []) {
  try { audioUnlock(); stopSfxLoop(); const sc = (await sfxScripts)[n]; if (!sc || !actx) return playFile(`SFX${n}`);
    const fs = []; (function walk(l) { for (const it of l) { if (it.f) fs.push(it.f); if (it.body) walk(it.body); } })(sc);
    const bufs = {}; for (const f of fs) bufs[f] = await sfxBuffer(f);
    const t0 = actx.currentTime + 0.02, gain = mixVol(0), br = breaks.slice(); let T = 0;
    const play = (f, at) => { const src = actx.createBufferSource(), gn = actx.createGain(); src.buffer = bufs[f]; gn.gain.value = gain; src.connect(gn); gn.connect(actx.destination); src.start(t0 + at); };
    const dur = it => it.k === 'sil' ? it.s / it.r : bufs[it.f]?.duration ?? 0;
    for (const it of sc) { if (it.k === 'rep' && it.n >= 1000 && it.body.length === 1 && it.body[0].k === 'data') { const src = actx.createBufferSource(), gn = actx.createGain(); src.buffer = bufs[it.body[0].f]; src.loop = true; gn.gain.value = gain; src.connect(gn); gn.connect(actx.destination); src.start(t0 + T);
        if (br.length) { const d = dur(it.body[0]) || 0.05, end = T + Math.max(1, Math.ceil((br.shift() - T) / d)) * d; src.stop(t0 + end); T = end; continue; }   // the loop is ended by the game (pcm func 5: the carrier's 19th picture), then the rest plays (SN 01: the fly-by)
        sfxLoopSrc = src; break; }
      if (it.k === 'rep') { for (let i = 0; i < it.n; i++) { for (const b of it.body) { if (b.k === 'data') play(b.f, T); T += dur(b); } if (br.length && br[0] <= T) { br.shift(); break; } } } else { if (it.k === 'data') play(it.f, T); T += dur(it); } }
  } catch {}
}
// the night attack at Paul's place (2dd3 -> 0acd: sheet ATTACK = resource 0x2B, the frame task 0b45, SN 03 looped): the same scene as the opening's
// (introNight, the decode above it). 0b21 ends it (pcm func 5, the frame task removed).
let battleFury = 0, battleSrc = null;
async function battleSound(on) { if (!on) { try { battleSrc?.stop(); } catch {} battleSrc = null; return; } if (battleSrc) return; battleSrc = 'starting';
  try { audioUnlock(); const buf = await sfxBuffer('SFX3_0'); if (battleSrc !== 'starting' || !buf || !actx) { if (battleSrc === 'starting') battleSrc = null; return; }
    const src = actx.createBufferSource(), gn = actx.createGain(); src.buffer = buf; src.loop = true; gn.gain.value = mixVol(0); src.connect(gn); gn.connect(actx.destination); src.start(); battleSrc = src; } catch { battleSrc = null; } }
async function battleCanvas() {
  const cv = await introNight({ battle: true, massive: () => battleFury, end: () => { if (!document.querySelector('#scene canvas.battle')) battleSound(false); } });
  battleSound(true); return cv;
}
const battleCmds = () => [['See Dune map', openMap], ['Massive attack', massiveUi], ['Fight for a whole day', fightDayUi], ['Call a worm', () => { V.mode = 'worm'; go('flight'); }, g.st[0x2a] < 0x4f]];   // 2efb: DS:220C, 2218, 2214 (CALL A WORM greyed before phase 0x4F)
async function massiveUi() {   // 7317: [473A] = 1 (every launch a rocket volley, 0c5b), the fight (core), then 7370-738f: 20 steps, each [485D] = 0x0B or 0x11
  // (the flash: rand_masked 0x201, al 0 -> 0x0B) and a wait of 0x28 + ah ticks (5 ms), ended early by a click (wait_interruptable); [473A] = 0, 1b8d
  const r = g.massiveAttack(); persist(); battleFury = 1; V.blocked = true;
  let cut = null; const onIn = () => cut?.(); addEventListener('pointerdown', onIn, true); addEventListener('keydown', onIn, true);
  try { for (const v of r?.steps ?? []) { document.querySelector('#scene canvas.battle')?.setFlash?.(v & 255 ? 0x11 : 0x0b);
      await new Promise(res => { const t = setTimeout(res, (0x28 + (v >> 8)) * 5); cut = () => { clearTimeout(t); res(); }; }); } }
  finally { removeEventListener('pointerdown', onIn, true); removeEventListener('keydown', onIn, true); battleFury = 0; V.blocked = false; }
  V.msg = ''; render();
}
async function fightDayUi() {   // 0fc5: up to 16 hours, each with its updates, while the battle goes on ([2B]); [473A] stays 0 (the scene as it is). MODEL: 250 ms an hour
  V.blocked = true;
  try { for (let i = 0; i < 16 && g.st[0x2b]; i++) { g.advanceHours(1); persist();   /* 0fc5: each hour is followed by the battle check (1bec -> 503c) */ await new Promise(res => setTimeout(res, 250)); } } finally { V.blocked = false; }
  render();
}
let moisSrc = null;   // the harvester's engine (SN5), looped while it is in the desert view
async function moisSound(on) { if (!on) { try { moisSrc?.stop(); } catch {} moisSrc = null; return; } if (moisSrc) return; moisSrc = 'starting';
  try { audioUnlock(); const buf = await sfxBuffer('SFX5_0'); if (moisSrc !== 'starting' || !buf || !actx) { if (moisSrc === 'starting') moisSrc = null; return; }
    const src = actx.createBufferSource(), gn = actx.createGain(); src.buffer = buf; src.loop = true; gn.gain.value = mixVol(0); src.connect(gn); gn.connect(actx.destination); src.start(); moisSrc = src; } catch { moisSrc = null; } }
const playSfx = (n, breaks) => playScript(n, breaks ?? (n === 6 ? [1.3, 2.6] : n === 7 ? [1.8] : []));   // audio_start_voc al=n plays SNn (6 take-off 47f4, 7 landing 4902, 8 flight 4924)
async function takeOff(s, done, landing = false, frames = null) {
  frames ??= await prepTakeOff(s, landing ? Math.max(0, freeOrni(g.sietch(s.k)) - 1) : freeOrni(g.sietch(s.k)), landing); playSfx(landing ? 7 : 6);   // landing: the arriving one is already in the stock
  const t0 = performance.now();
  for (let i = 0; i < frames.length; i++) { const wait = t0 + i * 100 - performance.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait)); V.takeoff = frames[i].c;
    const live = document.querySelector('#scene canvas.orni');   // the one on screen now (the clock may have drawn the scene again; with the CRT look on, p3Swap replaces the scene's canvases)
    if (live) { const out = live.classList.contains('p3c') && frames[i].p3 ? frames[i].p3 : frames[i].raw, lx = live.getContext('2d'); lx.clearRect(0, 0, live.width, live.height); lx.drawImage(out, 0, 0); } }
  await new Promise(r => setTimeout(r, 100)); V.takeoff = null; done();
}
// arriving (seg000:488a): the place's kind (calc_SAL_index with base 6, the video table DS:33A3) picks the landing: a sietch (6) and the palace (7) an
// approach video, SIET.HNM / PALACE.HNM (the game switches to it from the flight footage at frame 0x3C / 0x16 of that, 48b4-48c6: the flight is not
// built, so the video plays from its start); a fort (9) FORT.HNM in full (48dd -> c8fb); a village and the rest the ornithopter landing (48e5: the
// take-off frames run back from 0x1F with sound 7, whose loop ends at counter 0x0D)
// ---- the flight (seg000:4f0c, 4b3b, 5206, 4ec6) ----
// Every 0x300 ticks (3.84 s at 200 Hz) the ornithopter moves one step: one map pixel (a byte of MAP across, a row down) along its heading toward the
// destination (5206, the heading re-aimed each step by 5124); every 16 steps an hour passes (4b3b -> 0fd9 with cx = 1); it arrives when its map cell is
// the destination's (4f4d), then lands (488a). The steps are the game's own (flyHeading / flyParts / flyStep below).
// The footage follows the ground under it (4ec6, cockpit flights [487E] = 2): height below 8 (dunes) plays MNT1, or MNT4 coming out of the rocks; 8 and
// above (rocks) plays MNT2 going in, then MNT3; each clip plays to its end before the next is chosen.
const FLYCLIPS = ['', 'DFL2', 'MNT1', 'MNT2', 'MNT3', 'MNT4'];
const rowWidth = r => 2 * MAPTEX.t.getUint16(Math.min(98, Math.abs(Math.round(r))) * 8 + 2);
const s8b = v => ((v & 255) << 24) >> 24, s16 = v => ((v & 0xffff) << 16) >> 16;
// seg000:5133: the heading from (xw,row) to (txw,trow), 0 north, 0x40 east, 0x80 south, 0xC0 west; both differences halved only when the rows are 128
// or more apart (83 FB 80: cmp bx,-80h, printed 80h in the listing), a row counted as 256 x units; null when already there (carry set)
function flyHeading(xw, row, txw, trow) {
  let dx = s16(txw - xw), dr = s16(trow - row); if (dr < -0x80 || dr >= 0x80) { dx >>= 1; dr >>= 1; }
  const bx = s8b(dr) * 256, ax = Math.abs(bx), cx = Math.abs(dx);
  if (cx >= ax) return cx ? (Math.trunc(32 * bx / dx) + (dx >= 0 ? 0x40 : 0xc0)) & 255 : null;
  return (-(Math.trunc(32 * dx / bx) - (bx >= 0 ? 0x80 : 0))) & 255;
}
// seg000:5198: the heading as (x, row) parts out of 32
function flyParts(h) {
  const bl = (h + 0x20) & 255; let al = h;
  if ((bl & 0x7f) >= 0x40) { let dx = 0x20; al = (al - 0x40) & 255; if (bl & 0x80) { dx = -0x20; al = (0x80 - al) & 255; } return [dx, s8b(al)]; }
  let bx = -0x20; if (bl & 0x80) { al = (0x80 - al) & 255; bx = 0x20; } return [s8b(al), bx];
}
// the table at DS:4880 (seg000:00e7): x units in one map pixel of each row, 65536 / (2 * width) rounded
const flyUnit = r => { const w = MAPTEX.t.getUint16(Math.min(98, Math.abs(r)) * 8 + 2), q = Math.floor(65536 / (2 * w)), rem = 65536 % (2 * w); return q + (rem > w ? 1 : 0); };
// map_func (seg000:b58b): the MAP cell under (xw,row), as kept at +6 of each place
const mapCell = (xw, row) => { const T = MAPTEX.t, e = Math.min(98, Math.abs(row)), off = T.getUint16(e * 8), w = T.getUint16(e * 8 + 2); return 0x62fc + (row < 0 ? -off : off) + ((xw * 2 * w + 0x8000) >>> 16); };
// seg000:51cb + 5206: re-aim at the destination, then one step: one pixel across at full east/west, the rows in 256ths kept in [11CC] (at most one row a
// step, the x part cut to match); past row +-0x60 over the pole
function flyStep(p, t) { return flyStepH(p, flyHeading(p.xw, p.row, t.xw, t.row) ?? p.h); }
function flyStepH(p, h) {   // seg000:5216 (tail of 5198: the heading as parts)
  const bp = flyUnit(p.row), [cx, cr] = flyParts(h);
  let xs = Math.trunc(bp * cx / 32); const rs = Math.trunc(cr * bp / 32); let a = Math.abs(rs) + p.frac;
  if ((a >> 8) > 1) { xs = Math.trunc(xs * 256 / a); a = 0x100; }
  let row = p.row + (rs < 0 ? -(a >> 8) : a >> 8), xw = (p.xw + xs) & 0xffff, h2 = h;
  if (((row + 0x60) & 0xffff) >= 0xc0) { h2 = (h + 0x80) & 255; xw = (xw + 0x8000) & 0xffff; }
  return { xw, row, frac: a & 255, h: h2 };
}
// the whole flight, step by step until the ornithopter's MAP cell is the destination's (4f4d); 8 steps more for the look-ahead of 4e8e
function flyPath(p0, s) {
  const t = { xw: g.w(s.o + 2), row: s.y }, goal = g.w(s.o + 6), path = [{ ...p0, frac: 0x80, h: p0.h ?? 0 }];   // 4944 -> 5119: [11CC] = 0x80 at every start
  while (path.length < 4000) { const p = flyStep(path.at(-1), t); path.push(p); if (mapCell(p.xw, p.row) === goal) break; }
  const steps = path.length - 1; for (let k = 0; k < 8; k++) path.push(flyStep(path.at(-1), t));
  return { path, steps };
}
function flyPos(f, i = f.step) { return f.path[Math.min(i, f.steps)]; }
// seg000:4e8e, after every step: the MAP bytes 6 and 7 steps ahead (b532), added as bytes and halved, then 4ec6 picks the clip to follow
const aheadHeight = f => { const b = i => MAPTEX.d[mapCell(f.path[i].xw, f.path[i].row)] ?? 0; return (((b(f.step + 6) + b(f.step + 7)) & 255) >> 1) & 15; };
function groundHeight(xw, row) { const r = Math.max(-98, Math.min(98, Math.round(row))), n = rowWidth(r), T = MAPTEX.t, base = 25340 + (r >= 0 ? T.getUint16(Math.abs(r) * 8) : -T.getUint16(Math.abs(r) * 8)), col = Math.floor(xw * n / 65536) % n; return MAPTEX.d[base + col] & 15; }
// a flight leg (4944): toward a place (re-aimed every step), or with a heading of its own over the desert ([11CB] = FF, [11C8] = 1: 4950-4963); either way
// [11C5] is the place it lands at when its map cell is reached: the destination, or for a desert flight the place it left ([1150])
async function beginLeg(F) {
  await groundCanvas(); const old = V.fly; clearInterval(old?.timer); if (!old) g.paulLeaves();   // 3fd2: Paul leaves the place ([114E] = 0, [8] = FF)
  V.fly = { ...F, step: 0, trail: old?.trail, view: old?.view, home: F.home ?? old?.home, orni: F.orni ?? old?.orni, worm: F.worm ?? old?.worm }; V.airborne = false;
  // the first clip: 4e12 at the start, the ground where you are; a new destination keeps the clip playing
  const p0 = V.fly.path[0]; if (old?.clip) { V.fly.clip = old.clip; V.fly.next = old.next; } else { V.fly.clip = 0; V.fly.next = nextClip(0, MAPTEX.d[mapCell(p0.xw, p0.row)] & 15); }
  V.fly.timer = setInterval(() => { const f = V.fly; if (!f || document.hidden || V.kind === 'flight' || V.kind === 'zonewarn' || V.kind === 'spotted' || f.arriving) return; f.step++; extendPath(f); (f.trail ??= []).push(flyPos(f, f.step - 1)); if (f.trail.length > 276) f.trail.shift(); if (f.step % 16 === 0) { g.advanceHours(1); persist(); }
    if (f.step >= f.steps || f.dir && mapCell(f.path[f.step].xw, f.path[f.step].row) === g.w(g.sietch(f.to).o + 6)) return arrive();
    f.next = nextClip(f.clip, aheadHeight(f)); spotPlaces(f); if (zoneStep(f)) return; if (V.kind === 'flying') drawFlyMap(); }, 3840);
  V.kind = 'flying'; V.desert = false; V.msg = ''; render();
}
// 40f9 -> 4117: in an ornithopter with someone along ([10] not 0), each step the 9 x 9 map cells round it (b56c) are looked over: a hidden place
// (+0A bit 0x80) the story has reached (+0B <= [2A]) on one of them, within 0x60 of the heading (5124 against [11C7]), is spotted - the side
// ([11F5] 0xCE / 0xD0, [E1]) and its kind ([11F3] = 0x48 + 6231's class) are set, [23] = 3 and the notice says it (person 16's line), and the
// place is known (425b)
function spotPlaces(f) {
  if (f.worm || !g.w(0x10)) return; const st = g.st, p = flyPos(f), row = Math.round(p.row), cells = new Set();
  for (let dr = -4; dr <= 4; dr++) { const c = mapCell(p.xw, row + dr); for (let dc = -4; dc <= 4; dc++) cells.add(c + dc); }
  for (const s of g.sietches) { const o = s.o;
    if (!(st[o + 10] & 0x80) || st[0x2a] < st[o + 11] || !cells.has(g.w(o + 6))) continue;
    const a = flyHeading(p.xw, row, g.w(o + 2), s.y); if (a == null) continue; const d = (a - (p.h ?? 0) + 0x60) & 255; if (d >= 0xc0) continue;
    const right = d >= 0x60; g.setw(0x11f5, right ? 0xd0 : 0xce); st[0xe1] = right ? 1 : 0;
    g.setw(0x11f3, 0x48 + (s.area < 0x20 ? 0 : s.area < 0x21 ? 1 : s.area < 0x28 ? 2 : s.area < 0x30 ? 3 : 1)); st[0x23] = 3;
    g.reveal(o, m => g.say(m));
    // 35e9 -> 3610: the one travelling with Paul ([1152], 366f) is shown in the cabin (368b: ORNYCAB, resource 0x34, the flight paused), says person 16's
    // line in his own voice after 0x4B ticks (96d8), and the menu DS:1F92 waits: GO TOWARDS THIS PLACE (the course already turned to it, 4944) or " WHAT ? "
    const comp = companions()[0], line = lineFor(st, 16, 4);
    if (comp == null || !line || !HEADSHEET[comp]) { persist(); render(); return; }
    V.spot = { k: s.k, comp, text: fmtText(line.text, st, placeNames(), { fields: true }), nv: noticeVoice(comp, line) }; V.kind = 'spotted'; V.msg = '';
    persist(); render().then(() => setTimeout(() => { if (V.kind === 'spotted' && V.spot?.nv) playNoticeVoice(V.spot.nv); }, 375)); return; }
}
async function startFlight(from, s, pos = null, orni, worm) {
  await groundCanvas(); const p0 = pos ?? { xw: g.w(from.o + 2), row: from.y }, { path, steps } = flyPath(p0, s);
  return beginLeg({ to: s.k, p0, path, steps, dir: false, home: from?.k, orni, worm });
}
// a desert flight: the heading from where you are to the point picked (4950: b5f9 turns the click into a map position, 5133 the heading), then kept
function startDirectional(from, target, pos = null, orni, worm) {
  const p0 = pos ?? { xw: g.w(from.o + 2), row: from.y }, h = flyHeading(p0.xw, Math.round(p0.row), target.xw, target.row) ?? 0, home = from?.k ?? V.fly?.home ?? here().k;
  return beginLeg({ to: home, p0, path: [{ xw: p0.xw, row: Math.round(p0.row), frac: 0x80, h }], steps: Infinity, dir: true, home, orni, worm });
}
// 51cb with [11C8] set: the heading is kept, except within 0x4D rows of a pole when it points poleward: then due east or west (51d9-51f3)
function dirStep(p) { let h = p.h; if (p.row < -0x4d || p.row > 0x4d) { const bh = p.row < 0 ? 0xff : 0; if (!(((h - 0x40) ^ bh) & 0x80)) h = (h & 0x80) | 0x40; } return flyStepH(p, h); }
function extendPath(f) { if (f.dir) while (f.path.length <= f.step + 8) f.path.push(dirStep(f.path.at(-1))); }
// the steering arrows (DS:1D72: ICONES 0x2A at (258,172) -> 4ad0, 0x2C at (283,172) -> 4ad7; while the button is held): 4 a time, [11CC] = 0x80 (5119)
function steer(d) { const f = V.fly; if (!f?.dir || f.arriving) return; const p = f.path[f.step]; f.path.length = f.step; f.path.push({ ...p, h: (p.h + d) & 255, frac: 0x80 }); extendPath(f); }
// TOWARDS NEAREST PLACE (50c4 -> 5344): the place (not flagged +0A bit 0x80) with the smallest larger of the x difference's high byte and the row difference
function nearestPlace(p) { let best = null, bd = 0xffff; for (const s of g.sietches) { if (g.st[s.o + 10] & 0x80) continue; const dx = Math.abs(g.w(s.o + 2) - p.xw) >> 8, dr = Math.abs(s.y - Math.round(p.row)), d = Math.max(dx, dr); if (d < bd) { bd = d; best = s; } } return best; }
// seg000:4182, after each step of an ornithopter flight (not one bound for a fort the Atreides have taken, 5d36): over Harkonnen land (the map
// byte's owner bits = 0x30) SKIP TO DESTINATION is greyed (21FD |= 0x40) and a count [4726] goes down by 0x20 a step: the first step over it raises
// the warning ([23] = 4 -> 3637), the eighth shoots the ornithopter down (event 2, [46D9] = 2); off their land the count starts again.
function zoneStep(f) {
  if (f.worm) return false;   // 4182: only for an ornithopter ([11C9] & 3 = 1)
  // 4192-4199: flying to a place, the zone is only checked when that place is a fort the Harkonnens hold (5d36 without carry: area 0x28+ and +0A bit 8 clear)
  const p = f.path[f.step], d = g.sietch(f.to), notHarkFort = !(d.area >= 0x28 && !(g.st[d.o + 10] & 8));
  if ((!f.dir && notHarkFort) || g.mapFlag(mapCell(p.xw, p.row)) !== 0x30) { f.zone = 0; f.overZone = false; return false; }
  const first = !f.zone; f.overZone = true; f.zone = ((f.zone ?? 0) - 0x20) & 255;
  if (!f.zone) { gameOver(2); return true; }
  if (first) { f.paused = true; V.kind = 'zonewarn'; render(); return true; }
  return false;
}
// the game ends (seg000:0d8e): [46D9] the event, its words COMMAND1 0xBA + event (2 shot down over Harkonnen land, 3 the Water of Life, 4 shot
// on arriving where the Harkonnens are, 6 captured in battle, 7 the Sardaukar), said by the person at DS:225D (2: 12, 4: 10, 6: 9, 7: 11);
// then RESTART GAME / LOAD GAME / EXIT GAME (DS:20A2), EXIT asking YES I WANT TO EXIT GAME / NO I WISH TO CONTINUE (DS:20B6).
// 0d8e (the main loop, d841-d848: [46D9] != 0 after each frame): a death event set by the game's rules ([46D9], here extra.gameOverEv: 7 the shipments failed, extra.battleScreen: 6
// captured in battle, set by 7500 / 1c01) is played as soon as it is seen
setInterval(() => { if (!g || V.gameOver || V.fading || V.kind === 'gameover') return; const ev = g.extra.gameOverEv || g.extra.battleScreen; if (ev) { g.extra.gameOverEv = 0; g.extra.battleScreen = 0; gameOver(ev); } }, 250);
function gameOver(ev, faded = false) {
  // 0d45: three flashes of sky palette entry 0x28 (near white), each falling back toward the normal colours, first; the flight footage flashes by its
  // palette as the game's does, any other picture under a white veil (our rooms are not drawn from palettes: an approximation)
  if (!faded) { if (V.fading) return; V.fading = true; const done = () => { V.fading = false; gameOver(ev, true); }, white = SKY.palettes[32];
    if (V.flyBox?.flash && V.kind === 'flying') { clearInterval(V.fly?.timer); return V.flyBox.flash(white, done); }
    const sc = document.getElementById('scene'); if (sc) { const veil = h('div', { style: 'position:absolute;inset:0;z-index:8;background:rgb(231,237,237);opacity:0' }); sc.append(veil);   // the same three flashes over a picture not drawn from a palette
      let a = 0; const plan = []; for (let r = 0; r < 3; r++) { plan.push('flash'); for (let n = 0x20; n > 0x10; n--) plan.push(n); } for (let n = 0x10; n > 0; n--) plan.push(n);
      const t = setInterval(() => { const n = plan.shift(); if (n == null) { clearInterval(t); veil.remove(); return done(); } a = n === 'flash' ? 1 : a - a / n; veil.style.opacity = String(a); }, 15); return; } }
  V.gen = (V.gen ?? 0) + 1; clearInterval(V.fly?.timer); clearInterval(V.flyBox?.timer); V.fly = null; V.airborne = false; V.orniTot = orniTotal(); V.orniFlight = false;   // the flight ends where it is (its picture stays under the video); an ornithopter shot down is gone
  g.setw(2, 0x16c5);   // 0dbc: the time becomes 0x16C5 (the panel shows day 365)
  // 0db0 -> 0e66: with [46D9] set the music is screen 13 (aa96: WORMSUIT), then DEAD.HNM (video 0x0C) plays through (c8fb) before the words
  V.gameOver = ev; V.msg = ''; V.deadPlayed = false; V.deadSaid = false; musicOverride = 'WORMSUIT'; applyMusic();
  // the video plays over the screen as it is (the panel keeps its menu and day until the words come, 0de8): nothing is drawn again before its end
  const host = document.getElementById('scene');
  const toScreen = () => { V.flyBox?.remove(); V.flyBox = null; V.deadPlayed = true; V.kind = 'gameover'; persist(); render(); };
  if (!host) return toScreen();
  const v = h('video', { src: 'assets/video/DEAD.mp4', autoplay: true, muted: true, playsinline: true, style: 'position:absolute;left:0;top:0;width:100%;height:131.58%;object-fit:fill;background:#000;z-index:9' });
  v.addEventListener('loadedmetadata', () => { v.playbackRate = hnmRate('DEAD.mp4'); });   // 66 ticks a picture (HNM table), 3 a second: as the user's recording shows
  v.onended = () => { const c = document.createElement('canvas'); c.width = v.videoWidth || 320; c.height = v.videoHeight || 200; c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); V.deadFrame = c; toScreen(); };
  host.append(v); v.play().catch(() => toScreen()); }
// seg000:003a (YES I WANT TO EXIT GAME): the program ends at the DOS prompt (text mode 3, drivers off). A page cannot close itself, so the game is saved and the
// screen goes to the prompt; a reload starts the game again. (The death screen's EXIT keeps its restart.)
function exitToDos() { persist(); stopVoice(); try { musicAudio?.pause(); } catch {} V.holdRender = true; clearInterval(globeTimer);
  document.body.replaceChildren(h('div', { style: 'position:fixed;inset:0;background:#000;color:#aaa;font:16px/1.2 monospace;padding:12px' }, 'C:\\DUNE>', h('span', { style: 'animation:blink 1s steps(1) infinite' }, '_'), h('style', {}, '@keyframes blink{50%{opacity:0}}'))); }
// RESTART GAME after a death (0e47): DEAD2.HNM (video 0x0D) first, then the new game
function restartAfterDeath() { const sc = document.getElementById('scene'); const go = () => { musicOverride = null; V.gameOver = null; start('DUNE37S0.SAV'); };
  if (sc) playFull('assets/video/DEAD2.mp4', sc, { onEnd: go }); else go(); }   // at its own speed: 10 ticks a picture, 20 a second
// SKIP TO DESTINATION (seg000:4ffb): the footage stops, the steps run at once (at most 200, each with its hour count, 4b3b) until the destination's cell,
// then you are there (5039 -> 4fc3 -> 4002): the ornithopter joins its stock, no approach video and no landing ([4732] bit 0 clear)
function endFlight(skip = false) { const f = V.fly; if (!f || f.arriving) return;
  if (skip) { const n = Math.min(f.steps - f.step, 200), h = Math.floor((f.step + n) / 16) - Math.floor(f.step / 16); if (h > 0) g.advanceHours(h); return endPlayer(g.sietch(f.to), true); }
  arrive(); }
// seg000:488a: at a sietch (SAL index 6) or the palace (7) the flight footage runs on over open ground (4ec6 with height 0) until MNT1 reaches frame 0x3C
// (sietch) or 0x16 (palace), whose picture is the approach video's first (48b4-48c6), which then plays to its end; a fort plays FORT (c8fb), the rest land
function arrive() { const f = V.fly; if (!f || f.arriving) return; clearInterval(f.timer); const s = g.sietch(f.to), kind = s.area < 0x20 ? 6 : s.area < 0x21 ? 7 : 8;
  if (f.worm || kind > 7 || !V.flyBox || V.kind !== 'flying') return endPlayer(s);
  f.arriving = { name: kind === 6 ? 'SIET' : 'PALACE', frame: kind === 6 ? 0x3c : 0x16 }; f.next = nextClip(f.clip, 0); preloadClip(f.arriving.name); }
// seg000:503c, on arriving: unless the place is under attack (+0A bit 2) or a fort the Atreides took (5d36), Harkonnen troops there (5098) and
// no Fremen attacking them means Paul is shot (event 4)
// 402e -> 503c runs as Paul enters the place, after the landing: its picture is shown first, then the game ends (the user's recording)
function shotAfterLanding() { if (!V.pendingShot) return; V.pendingShot = false; gameOver(4); }
// 503c: [2B] (a battle where Paul is) = 0; under attack (+0A bit 2) or Atreides troops attacking there (5098 -> 5082: job 6, still fighting) raise it; a fort
// the Atreides took (5d36) leaves it; Harkonnens there and no attackers: Paul is shot (event 4)
function shotOnArrival(s) { g.st[0x2b] = 0; if (g.st[s.o + 10] & 2) { g.st[0x2b] = 1; return false; } if (s.area >= 0x28 && (g.st[s.o + 10] & 8)) return false; const [h, f] = g.fighters(s.o); if (f > 0) { g.st[0x2b] = 1; return false; } return h > 0; }
function endPlayer(s, approached = false) { g.st[0xc5] = Math.random() * 256 & 255;   // 4fc3: every flight's end (4fb0, the skip 502f / 503a) draws [C5] at random; lines read its low bits (Duncan's message hint, Gurney at dusk, a Fremen's four answers)
  g.paulArrives(s.o); if (shotOnArrival(s)) V.pendingShot = true;   // 401f: Paul's place, the people move, his companions with him
  const f = V.fly; clearInterval(f?.timer); if (f?.orni && g.st[s.o + 21] < 255) { g.st[s.o + 21]++; g.say(`ornithopter: lands at ${s.name}, ${g.st[s.o + 21] - 1} -> ${g.st[s.o + 21]}`); } V.fly = null; V.orniTot = orniTotal(); clearInterval(V.flyBox?.timer); V.flyBox?.remove(); V.flyBox = null;
  V.orniFlight = false; if (approached || f?.worm) { gotoSietch(s.k, 0); render().then(shotAfterLanding); } else land(s, 0); }   // a worm: no landing video (2dfb: [4732] & 1)
function nextClip(cur, hgt) {   // seg000:4ec6 ([487E] = 2)
  if (V.fly?.worm) return 1;   // a worm ride ([487E] = 1, 4285): DFL2 all the way (4ece: below 2 the clip is [487E])
  if (hgt < 8) return cur <= 2 ? 2 : cur <= 4 ? 5 : 2; return cur <= 2 || cur === 5 ? 3 : 4; }
// The footage, drawn as the game draws it: the clips hold palette indices and take their colours from the sky palette of the hour (seg000:380c sets
// [22E3] = 1, so set_sky_palette 388d loads SKYDN entry TABLE[hour] + 4 * day; SKY.palettes are those); when the hour's palette changes the game fades
// to the new one in 0x40 steps of 0x10 ticks (38e1 -> 3916, 80 ms a step). 12.5 pictures a second (16 ticks, the HNM table). The clip drawn is V.fly.clip ([DC00]); at its end the
// next is V.fly.next ([DC02], cb7c), which then becomes the clip as hnm_read_header copies DC00 to DC02 (c93c).
const FLIGHTCLIP = {};
const flightClip = name => FLIGHTCLIP[name] ??= (async () => {
  const r = await fetch(`assets/flight/${name}.idx`); const b = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  return { px: b, n: b.length / (320 * 152) }; })();
// The worm over DFL2 (tools/flightclips.py worm.json, from VER.BIN / VER.HSQ): DFL2's HNM entry has flag 0x20, so each picture decoded gets the next
// frame of the worm's list drawn on it (ccae -> 4aeb -> 4d6c: sprites of VER.HSQ at (x + dx, y + dy), clipped to the window at DS:AA66), in the picture's
// own palette (VER.HSQ has none). The list runs on across the clip's loops and starts again after its last frame (FF, 4d70).
const WORM = (async () => { const w = await fetch('assets/flight/worm.json').then(r => r.ok ? r.json() : null).catch(() => null); if (!w) return null;
  const hex = t => Uint8Array.from(t.match(/../g), v => parseInt(v, 16));
  w.spr = await Promise.all(w.sprites.map(async sp => ({ w: sp.w, h: sp.h, px: new Uint8Array(await new Response(new Blob([hex(sp.px)]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()) })));
  return w; })();
let wormData = null; WORM.then(w => { wormData = w; });
function drawWorm(buf, k) {
  const w = wormData; if (!w) return; const fr = w.frames[k % w.frames.length];
  for (const [n, dx, dy] of fr) { const sp = w.spr[n - 1]; if (!sp) continue; const X = w.x + dx, Y = w.y + dy;
    for (let y = 0; y < sp.h; y++) { const yy = Y + y; if (yy < 0 || yy >= Math.min(152, w.h)) continue;
      for (let x = 0; x < sp.w; x++) { const xx = X + x, v = sp.px[y * sp.w + x]; if (v && xx >= 0 && xx < Math.min(320, w.w)) buf[yy * 320 + xx] = v; } } }
}
function flyPalette(P) {   // the palette now, stepped toward the hour's (3916)
  if (P.fixed && P.cur) { if (!P.lut) { P.lut = new Uint32Array(256); for (let i = 0; i < 256; i++) P.lut[i] = 0xff000000 | Math.round(P.cur[3 * i + 2]) << 16 | Math.round(P.cur[3 * i + 1]) << 8 | Math.round(P.cur[3 * i]); } return P.lut; }
  const phase = skyPhase(), want = SKY.palettes[phase];
  if (!P.cur) { P.cur = Float32Array.from(want); P.phase = phase; P.steps = 0; }
  else if (phase !== P.phase) { P.phase = phase; P.steps = 0x40; P.at = performance.now(); }
  if (P.steps) { const now = performance.now(); while (P.steps && now - P.at >= 80) { P.at += 80; for (let i = 0; i < 768; i++) P.cur[i] += (want[i] - P.cur[i]) / P.steps; P.steps--; } P.lut = null; }
  if (!P.lut) { P.lut = new Uint32Array(256); for (let i = 0; i < 256; i++) P.lut[i] = 0xff000000 | Math.round(P.cur[3 * i + 2]) << 16 | Math.round(P.cur[3 * i + 1]) << 8 | Math.round(P.cur[3 * i]); }
  return P.lut;
}
function flyPlayer() {
  if (V.flyBox) return V.flyBox;
  const cv = h('canvas', { width: 320, height: 152, style: 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:1;background:#000' });
  const x = cv.getContext('2d'), img = x.createImageData(320, 152), out = new Uint32Array(img.data.buffer), P = {};
  let clip = null, name = '', k = 0, busy = false, wk = 0;
  cv.show = async nm => { busy = true; clip = await flightClip(nm); name = nm; k = 0; busy = false; };
  // seg000:0d45-0d87: the hour's palette is the target (0d48 -> 39b9); three times the flash palette (sky entry 0x28) is put on at once (0d58 -> 398c)
  // and stepped back toward the target (3916, [46D7] = 0x20) until [46D7] drops under 0x10; then the last 16 steps bring it home: 3 ticks a step
  cv.flash = (flashPal, done) => { flyPalette(P); const home = Float32Array.from(P.cur); P.fixed = true; const plan = [];
    for (let r = 0; r < 3; r++) { plan.push('flash'); for (let n = 0x20; n > 0x10; n--) plan.push(n); } for (let n = 0x10; n > 0; n--) plan.push(n);
    const t = setInterval(() => { const n = plan.shift(); if (n == null) { clearInterval(t); return done?.(); }
      if (n === 'flash') { for (let i = 73 * 3; i < 224 * 3; i++) P.cur[i] = flashPal[i]; } else for (let i = 73 * 3; i < 224 * 3; i++) P.cur[i] += (home[i] - P.cur[i]) / n; P.lut = null; }, 15); };
  const tick = () => { const f = V.fly; if (!f || !clip || busy || V.kind !== 'flying') return;
    if (k >= clip.n) { clipEnded(name); return; }
    // while arriving, cut to the approach at MNT1's frame 0x3C / 0x16 (48b4-48c6): that frame's picture is the approach video's first
    if (f.arriving && !f.approach && name === 'MNT1' && k === f.arriving.frame) { f.approach = f.arriving.name; cv.show(f.approach); return; }
    const lut = flyPalette(P), o = k * 320 * 152; let px = clip.px, base = o;
    if (name === 'DFL2') { const fb = clip.px.slice(o, o + 320 * 152); drawWorm(fb, wk++); px = fb; base = 0; }   // flag 0x20: the worm drawn on each picture
    for (let i = 0; i < 320 * 152; i++) out[i] = lut[px[base + i]];
    x.putImageData(img, 0, 0); k++; };
  // each clip at its own speed from the HNM table ([DBFF], 5 ms ticks): MNT1-4, SIET, PALACE 16 (80 ms), DFL2 18 (90 ms)
  const loop = () => { if (!cv.isConnected && V.flyBox !== cv) return; tick(); cv.timer = setTimeout(loop, (HNM_TICKS[name] ?? 16) * 5); };
  cv.timer = setTimeout(loop, 80);
  return V.flyBox = cv;
}
const preloadClip = name => flightClip(name);
const showClip = name => flyPlayer().show(name);
function clipEnded(name) {
  const f = V.fly; if (!f) return;
  if (f.approach) return endPlayer(g.sietch(f.to), true);   // the approach has played: on the ground
  f.clip = f.next; f.next = f.clip; if (f.arriving) f.next = nextClip(f.clip, 0);
  showClip(FLYCLIPS[f.clip]);
}
// The flight's small map (seg000:4988 -> b714, the window DS:148A: (204,4)-(316,60)): drawn like the cockpit map, one MAP byte a pixel ([46EB] = 1), in the
// palette of the moment (the map's own colours 20-31), with the small place icons (5e42); it stays where it is and is drawn again around the ornithopter
// only when it leaves x 214-305 / y 10-53 (4f78). Each step's position is kept (4a00, a ring of 276) and marked with ICONES 0x2F (4a1a, the grey line),
// the ornithopter with 0x30 (4fa1) and the destination with 0x2E (49c6).
// the window's land in colour 16 + height of the cockpit's palette (ORNYPAN: the user's raw capture of the real one has exactly those colours)
let OPAL = null; fetch(fresh('assets/sky/ORNYPAN_pal.json')).then(r => r.ok ? r.json() : null).then(p => { OPAL = p; }).catch(() => {});
async function drawFlyMap() {
  const cv = document.querySelector('#scene canvas.flymap'); if (!cv || !V.fly) return; await groundCanvas(); const f = V.fly, p = flyPos(f), T = MAPTEX.t;
  const tabW = r => T.getUint16(Math.min(98, Math.abs(r)) * 8 + 2), tabO = r => T.getUint16(Math.min(98, Math.abs(r)) * 8), iw = 112, ih = 56, ix = 204, iy = 4, cxs = ix + 56, cys = iy + 27;
  const at = v => (xw, row) => [cxs + ((((xw - v.xw) << 16) >> 16) * 2 * tabW(row) >> 16), cys + (row - v.row)];   // b647 without the zoom
  f.view ??= { xw: p.xw, row: Math.round(p.row) }; let [px, py] = at(f.view)(p.xw, Math.round(p.row));
  if (px < 0xd6 || py < 0x0a || px >= 0x132 || py >= 0x36) { f.view = { xw: p.xw, row: Math.round(p.row) }; [px, py] = at(f.view)(p.xw, Math.round(p.row)); }
  const toWin = at(f.view), x = cv.getContext('2d'), img = x.createImageData(iw, ih), M = MAPTEX.d, cxw = f.view.xw, FK = cv.width / 320; x.setTransform(FK, 0, 0, FK, 0, 0); x.imageSmoothingEnabled = false;   // (FK 4: HD sprites, the window smoothed)
  const fm = flatMap(M, T, iw, ih, f.view.row, cxw);   // b714 -> 23EB (zmap.js): one map row a screen row, the rim near the poles (the centre row is held within +-59, beyond any flight)
  for (let i = 0; i < iw * ih; i++) { const v = fm.idx[i], c = v ? (OPAL ? OPAL[v] : ZCOL[v]) ?? [0, 0, 0] : [0, 0, 0], o = i * 4; img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255; }
  x.clearRect(0, 0, 320, 152); if (FK > 1) x.drawImage(hdMapPic(img), ix, iy, iw, ih); else { const tmp = document.createElement('canvas'); tmp.width = iw; tmp.height = ih; tmp.getContext('2d').putImageData(img, 0, 0); x.drawImage(tmp, ix, iy); }
  x.save(); x.beginPath(); x.rect(ix, iy, iw, ih); x.clip();
  for (const s of g.sietches) { if (!s.discovered) continue; const [sx, sy] = toWin(g.w(s.o + 2), s.y); if (sx < ix - 8 || sx > ix + iw + 8 || sy < iy - 8 || sy > iy + ih + 8) continue; await dIcon(x, sietchIcon(s), sx, sy); }
  const dest = g.sietch(f.to); { const [dx, dy] = toWin(g.w(dest.o + 2), dest.y); await dIcon(x, 46, dx, dy); }
  for (const q of f.trail ?? []) { const [tx, ty] = toWin(q.xw, Math.round(q.row)); await dIcon(x, 47, tx, ty); }
  await dIcon(x, 48, px, py); x.restore();
  let [x0, y0, x1, y1] = [ix, iy, ix + iw, iy + ih]; for (const k of [0xfc, 0xfa, 0xf8, 0xf6]) { x0--; y0--; const c = PANELDATA.sheets.ONMAP[k - 239].map(v => Math.round(v * .87)); x.strokeStyle = `rgb(${c.join(',')})`; x.strokeRect(x0 + .5, y0 + .5, x1 - x0, y1 - y0); x1++; y1++; }   // 5b69's outlines
}
async function renderFlying(sc) {
  sc.className = 'room'; const f = V.fly;
  const first = !V.flyBox; sc.append(flyPlayer(), h('canvas', { class: 'pic flymap', width: R.on('hdSprites') ? 1280 : 320, height: R.on('hdSprites') ? 608 : 152, style: 'z-index:3' }));
  if (first) { f.clip = f.next; for (const c of [2, 3, 4, 5]) preloadClip(FLYCLIPS[c]); showClip(FLYCLIPS[f.clip]); }
  setTimeout(drawFlyMap, 0);
  // the menu (2fd7): toward a place SKIP TO DESTINATION (DS:21FC -> 4ffb); over the desert BACK TO STARTING POINT (2200 -> 50a5), from game phase 0x32
  // TOWARDS NEAREST PLACE too (2204 -> 50c4); then CHANGE DESTINATION (21F8 -> 497a)
  const change = [COMMAND1[87], () => { V.kind = 'flight'; V.mp = null; render(); }];
  const cmds = !f.dir ? [[COMMAND1[168], () => endFlight(true), !!f.overZone], change]
    : [[COMMAND1[171], () => startFlight(null, g.sietch(f.home), flyPos(f))], ...(g.phase >= 0x32 ? [[COMMAND1[169], () => startFlight(null, nearestPlace(flyPos(f)), flyPos(f))]] : []), change];
  // a companion's line (a place spotted, 4171-4177): in the caption bar while it is said
  if (V.msg && Date.now() < (V.talkUntil ?? 0)) { const cap = h('div', { class: 'cap' }, V.msg); sc.append(cap); setTimeout(() => cap.remove(), V.talkUntil - Date.now()); }
  show(sc, cmds, h('div', { class: 'dim' }, f.dir ? `Flying over the desert, heading ${flyPos(f).h} of 256 (seg000:4950).` : `${f.worm ? 'Riding a worm' : 'Flying'} to ${g.sietch(f.to).name}: ${f.steps} steps of 3.84 s, an hour every 16 (seg000:4b3b).`));
}
function land(s, hrs) {
  const gen = V.gen;
  const kind = s.area < 0x20 ? 6 : s.area < 0x21 ? 7 : s.area < 0x28 ? 8 : s.area < 0x30 ? 9 : 10;
  // the place is drawn first and the video plays over it (2e02 -> 488a runs inside the place's drawing: the user's recording shows the fort's menu
  // during FORT.HNM); shot on arrival, the flash comes straight over the video's last picture (the recording), no other view between
  if (kind === 6 || kind === 7 || kind === 9) { gotoSietch(s.k, hrs); render().then(() => { if (V.gen !== gen) return; const shot = V.pendingShot; V.pendingShot = false;
    playFull(`assets/video/${kind === 6 ? 'SIET' : kind === 7 ? 'PALACE' : 'FORT'}.mp4`, document.getElementById('scene'), { sound: false, keep: shot, onEnd: () => { if (V.gen !== gen) return; if (shot) gameOver(4); } }); }); return; }
  gotoSietch(s.k, hrs); V.landing = true; V.takeoff = 0x1f;
  render().then(() => takeOff(g.sietch(s.k), () => { V.landing = false; render().then(shotAfterLanding); }, true));
}
function gotoSietch(k, hours) { V.orniFlight = false; V.desert = false; V.mode = null; V.bust = 0; setTimeout(() => animateBust(10), 400); V.view = 0; V.k = k; V.kind = 'outside'; V.chamber = 0; V.sel = null; V.order = null; g.advanceHours(hours); persist(); }

// ---------- rendering ----------
// seg000:2b2a (the idle loop): in phase 0x14, Paul out in the open ([8] = FF) on the main view, nobody with him ([10] = 0), not flying ([11C9] = 0)
// and no cutscene: once 1000 ticks of [CE7A] have passed since the view was drawn ([DC5A], 2e58) chapter 0x15 begins (1071: his vision of the Emperor's demand).
// The tick is taken as the 5 ms timer tick: 5 s.
setInterval(() => {
  if (!g || g.st[0x2a] !== 0x14 || g.st[8] !== 0xff || g.w(0x10) || V.fly || V.orniFlight || V.script || g.extra.script || V.kind !== 'outside' || V.conv) return;
  if (Date.now() - (V.drawnAt ?? Date.now()) < 5000) return;
  const ev = []; g.chapter15(e => ev.push(e)); persist(); render();
}, 250);
let renderGen = 0, mapDoneGen = 0;   // each drawing's number; an older map drawing gives way only to a newer one already shown
if (!document.getElementById('nocursorCss')) document.head.append(Object.assign(document.createElement('style'), { id: 'nocursorCss', textContent: '.nocursor #scene, .nocursor #scene * { cursor: none !important; }' }));
async function render() {
  if (!g || V.holdRender) return; document.body.classList.toggle('nocursor', !!V.pendingLeave);   // no pointer at all while a remark on the way out is said
  renderGen++; orniCheck();   // (these two had been swallowed by the comment above since 2026-12-07: no drawing was ever overtaken, and a drawing's old timers could stop the new one's)
  g.st[0xfb] = V.kind === 'map' ? 0xff : 0;   // 5a3d: the Dune map sets [FB] = FF, leaving it clears it (5a10): a troop leader's list (person 0x0F) gives the map's figures box when > 127, his spoken lines when < 128
  if ((V.kind === 'cave' || V.kind === 'outside') && !V.desert) try { peopleHere(here(), null, V.kind === 'cave' ? V.rec ?? 2 : 1); } catch {}   // 3093: [12] for the place Paul is at, inside or out
  V.drawnAt = Date.now(); V.figPos = [];
  g.contact = (V.kind === 'map' || V.kind === 'flight') && V.mp?.troop != null ? g.st[0x8aa + 27 * V.mp.troop] : 0;   // [1954]: the troop whose contact box is up on the Dune Map; the hour's walk skips it (6cef), the map closing clears it (5adf)
  if (g.extra.script && !V.script) {   // 1771 only sets the script up: the line that started it stays until the click that runs it (171a)
    if (!SCRIPTS) g.extra.script = null; else { V.script = true; if (V.kind === 'map') {} else if (!((V.kind === 'cave' || V.kind === 'outside') && V.conv)) return scriptStep(); } }   // on the map, and in a room or outside after a talk, the line that started it stays too, with Continue... (1771 only sets the script up; 171a runs it on the click)   // (the talk's own record is left as it is: its script word is the list it walks)
  bookOverlay?.remove(); bookOverlay = null;
  const sc = h('div', { id: 'scene', class: 'room' }); let cmds = [], info = null;
  if (!V.conv && !V.notice && !((V.kind === 'map' || V.kind === 'flight') && V.mp?.troop != null) && !(V.kind === 'flying' && Date.now() < (V.talkUntil ?? 0)) && V.kind !== 'spotted' && V.kind !== 'zonewarn' && V.kind !== 'gameover' && !V.comm) stopVoice();   // (a notice's voice goes on through its redraws; closing it stops it; so does a troop leader's on the map while he is contacted)
  const s = here();
  if (V.notice) {   // a notice said in close-up (2afa / 2bd2): the view behind, zoomed, the speaker's head, the line; a click goes on
    sc.className = 'room'; const w = V.notice.w, hasHead = HEADS && (w.headSheet || HEADSHEET[w.id]);
    let head = null; if (V.notice.vision && hasHead) { V.cuOn = true; head = await headCanvas(w, true, true); head.style.visibility = 'hidden'; }   // the vision's speaker does not lip-sync (the user's play of the original)   // drawn into the picture the wave copies (your recording: the speaker waves too)
    // with the Mixer on Balloons the map window is not drawn (a2a0: [28E7] = 1) and the balloon goes into the rippling picture under the speaker
    const balloons = (V.mix?.sub ?? 0) === 1, over = !V.notice.vision ? null : balloons ? await balloonCanvas(spokenText(V.notice.text, w), { pal: await visPalette(), x: balloonX(w) }) : V.notice.inset ? await mapInset(V.notice.inset, (await visPalette())) : null;
    const subs = V.notice.vision && (V.mix?.sub ?? 0) === 0 ? subtitleCanvas(spokenText(V.notice.text, w)) : null;
    const vis = V.notice.vision ? await visionCanvas(over, head, subs) : null;
    if (vis) { sc.append(vis); if (head) sc.append(head); }   // 2c9a: VIS, the map window, the speaker, all under the driver's effect 0x0A
    else { for (const n of V.notice.bg) if (!n.classList.contains('pers') && !(n.tagName === 'IMG' && /\/img\/(hd\/)?PERS_/.test(n.src))) sc.append(n);   // (the people are tagged 'pers', which their CRT-look canvas copies keep)   // the room behind, without its people (as the game's close-ups)
      if (HEADS && (w.headSheet || HEADSHEET[w.id])) { V.cuOn = false; zoomBack(sc, w); sc.append(await headCanvas(w)); V.cuOn = true; } }
    if (V.notice.inset && !vis && (V.mix?.sub ?? 0) !== 1) sc.append(await mapInset(V.notice.inset));
    if (vis && (V.mix?.sub ?? 0) !== 2) {}   // (the balloon or the subtitle is in the vision's picture, rippling)
    else if (HEADS && (w.headSheet || HEADSHEET[w.id])) closeUpWords(sc, V.notice.text, w); else sc.append(h('div', { class: 'cap' }, V.notice.text));
    if (!V.notice.voiced) { V.notice.voiced = true; playNoticeVoice(V.notice.voice, V.notice.then); }
    const done = () => { V.notice = null; V.cuOn = false; if (!V.conv) V.msg = ''; stopVoice(); render(); };   // (a talk's last words do not come back as a caption once the notice is gone)
    // 2c5a-2c8c: after the line the vision waits 3000 ticks (wait_interruptable 0xBB8: 15 s) or a click, then closes
    // through transition 6 back to the view (189a)
    // (2c7f: [E8] = 0x0A, Paul's bust up again when the vision closes)
    const close = () => { if (!V.notice || V.notice.closing) return; V.notice.closing = true; clearTimeout(V.visionTimer); V.fx = true;
      mosaicEffect([2, 4, 8]).then(() => { V.notice = null; V.cuOn = false; if (!V.conv) V.msg = ''; stopVoice(); V.bust = 10; return render(); }).then(() => mosaicEffect([8, 4, 2])).finally(() => { V.fx = false; }); };
    if (V.notice.vision) { sc.onclick = close; V.visionClose = close; return show(sc, [], null); }   // (the 3000-tick wait starts with the voice: below)   // a vision leaves the command list empty (the real recording)
    return show(sc, [[COMMAND1[160], done]], null);
  }
  // 917a: Paul's face sequence ([47D0] - 1) = 2 * min(8, [0002] >> 6) + ([00F4] >= 0x10). The eye strip behind the face (PAUL sprites 1-9) turns
  // bluer every 64 time units (4 days), and the odd sequences add the weathered cheeks (sprite 26) once Paul has walked the desert ([00F4], 3f49).
  // ([478C] = 1 at 096a is only the lip-sync length.)
  const paulSeq = () => 2 * Math.min(8, g.time >> 6) + (g.st[0xf4] >= 0x10 ? 1 : 0);
  if (V.mirror && V.kind === 'cave') {   // 0ea6 -> 0ed0: MIRROR (resource 0x3B) sprites 0 and 1, the face (0f08), sprite 2; the menu DS:20C2
    sc.className = 'room';
    const cv = h('canvas', { class: 'pic', width: 320, height: 152 }), x = cv.getContext('2d'); x.imageSmoothingEnabled = false;
    for (const k of [0, 1]) { const im = await loadImg(`assets/img/MIRROR_00${k}.png`); if (im) x.drawImage(im, 0, 0); }
    sc.append(cv);
    // 0f08: with Chani along (person 7: [10] & 0x80, later in the story) her face talks in the mirror and Paul's is 0x2D to the right (0f13-0f42);
    // else Paul's alone (0960: PAUL, person 0x2D)
    const chani = !!(g.w(0x10) & 0x80), dxp = chani ? 0x2d : 0;
    V.cuOn = !!V.mirrorHead;   // the heads slide in once (a later redraw of the mirror, the clock or the panel, must not start the slide again)
    if (chani && HEADS?.CHAN) { const hj = await headCanvas({ id: 7, name: PEOPLE[7] }); sc.append(hj); }
    if (HEADS?.PAUL) { const hp = await headCanvas({ id: 0x2d, headSheet: 'PAUL', name: 'Paul', seq: paulSeq() }); if (dxp) hp.style.transform = `translateX(${dxp / 320 * 100}%)`; sc.append(hp); }
    V.mirrorHead = true; V.cuOn = true;
    { const im = await loadImg('assets/img/MIRROR_002.png'); if (im) { const c2 = h('canvas', { class: 'pic', width: 320, height: 152, style: 'z-index:4' }); c2.getContext('2d').drawImage(im, 0, 0); sc.append(c2); } }
    const away = () => dissolve(async () => { V.mirror = false; V.mirrorHead = false; V.cuOn = false; V.globeMenu = null; lastPanel = null; await render(); }, 4);   // 0eb9: transition 4 back to the room
    let menu = [[COMMAND1[0xb9], () => { V.mirror = false; start('DUNE37S0.SAV'); }], [COMMAND1[179], () => { V.globeMenu = 'load'; render(); }], [COMMAND1[178], () => { V.globeMenu = 'save'; render(); }], [COMMAND1[186], () => { V.msg = 'This previewer has no DOS to go back to.'; render(); }], [COMMAND1[0x9c], away]];
    if (V.globeMenu) menu = await slotMenu(V.globeMenu, () => { V.globeMenu = null; render(); });
    return show(sc, menu, null);
  }
  if (g.extra.over === 'THE END') {   // 16f1: the game stays on the last credit scene, waiting; after a reload ours shows the final picture (14c9)
    if (V.endScene) { sc.className = V.endScene.className; sc.append(...V.endScene.children); V.endScene = sc; }   // (the scene's own canvases move across, so the picture is kept)
    else { const cv = h('canvas', { class: 'pic', width: 320, height: 152, style: 'background:#000' }), x = cv.getContext('2d'); for (const k of [0, 1, 2]) x.drawImage(await finalSprite(k), 0, 0); x.drawImage(await finalSprite(3), 52, 0); x.drawImage(await finalSprite(4), 90, 64); sc.append(cv); }
    return show(sc, M.saves.map(n => [`Load ${n}`, () => start(n)]), null);
  }
  if (g.extra.over) { sc.className = ''; sc.append(h('div', { class: 'cap' }, g.extra.over)); return show(sc, M.saves.map(n => [`Load ${n}`, () => start(n)]), null); }
  if (V.picture && !V.notice) {   // 1422 / 1442: a picture of the event script (the evening, Paul and Chani): the outdoor view with CHANKISS's sprite over it; a click goes on
    sc.className = 'room'; const op = outdoorPic(), pic = op.pic;
    if (pic.startsWith('VG')) sc.append(await skyCanvas('DN' + (20 + (op.hash ?? 0) % 19)), await pngCanvas(pic)); else sc.append(await skyCanvas(pic));
    const im = await loadImg(`assets/img/CHANKISS_00${V.picture.n}.png`); const pc = h('canvas', { class: 'pic', width: 320, height: 152 }); if (im) pc.getContext('2d').drawImage(im, V.picture.x, V.picture.y); sc.append(pc);
    return show(sc, [[COMMAND1[0xa1], scriptStep]], null);
  }
  if (V.kind === 'outside') {
    const desert = !!V.desert, op = V.sun ? { pic: 'SUN' } : outdoorPic(), pic = op.pic, at = !desert;   // seg000:380c: the picture from Paul's position
    const battle = !desert && g.st[0x2b] && g.w(0x114e) === s.o;   // 2dd3: with [2B] up every picture of Paul's place is the night attack (intro_28_night_attack_start), the close-ups' too
    if (battle) sc.append(await battleCanvas());
    else if (pic.startsWith('VG')) { sc.append(await skyCanvas('DN' + (20 + (op.hash ?? 0) % 19)), await pngCanvas(pic)); } else sc.append(await skyCanvas(pic));   // plants over a desert
    // a close-up replaces the view while the smuggler or a companion talks
    // 36ee at a place's entrance (room 1, view 0): the people standing there who are not with Paul (someone told STAY HERE outside); 30a1 gives each
    // a row of the command list like in any room, and 3a21 draws them at room 1's markers
    const entry = at && V.view === 0 && s.k !== 0 && (held(s) || s.area < 0x20) && areaOf(s)?.rooms[0] ? peopleHere(s, areaOf(s).rooms[0], 1).filter(w => w.id < 16 && !w.troopO && !(g.st[0xfd8 + 16 * w.id + 15] & 0x40)) : [];
    const SMUGW = { id: 13, name: 'Smuggler' }, partner = V.conv && (V.conv.n === 13 ? (at && village(s) ? SMUGW : null) : (V.conv.remote || V.conv.come || companions().includes(V.conv.n) || entry.some(w => w.id === V.conv.n)) ? { id: V.conv.n, name: PEOPLE[V.conv.n] } : null), cuW = partner && headWho() ? partner : null;   // (a companion told STAY HERE is still the one talking until the talk ends)
    if (at && !battle && held(s) && !village(s)) sc.append(h('img', { src: 'assets/rooms/' + hark.files[areaOf(s).rooms[0].layout] }));   // a fort is drawn over the landscape by HARK.SAL (record 1's room number)
    // parked ornithopters (seg000:3a24 draw_orni): one per ornithopter here, at (202,73) for areas 0x20+ else (149,57), each next one +70,+10;
    // drawn as body 0, joint 1 (+6,+30), legs 2 (+4,+50), wings 8 (-81,-3)
    const zoomed = cuW && (cuW.id === 13 || !desert && V.conv?.come === false && V.conv.n === cuW.id);   // 3af9: only a speaker standing at a marker is zoomed on (the smuggler at the village's, someone left at the entrance at room 1's); a companion has no position, so the view is not zoomed and keeps its ornithopters and harvester
    if (zoomed) zoomBack(sc, cuW);
    // 4d06 -> 4d57 -> 4c92: by the last sietch ([F6], core.harvesterInView) its harvester (MOIS, resource 0x31) at x 5 + 4 * [7], y 0x29: sequence 1's first
    // list once (4d34, 4bdf), then - when no more steps out than its troops mining with a harvester (job 0, +19 bit 0x80: 4e04) - sound SN5 and
    // sequence 0, one list every 0x10 ticks (4d43-4d53: frame task 4bb9, 80 ms)
    if (desert && !zoomed && g.st[0xf6] && HEADS?.MOIS) {
      const H = HEADS.MOIS, d = g.w(0x1150), step = g.st[7], ox = 5 + 4 * step, oy = 0x29;
      const working = g.listed(d).filter(o => g.st[o + 3] === 0 && (g.st[o + 0x19] & 0x80)).length, live = step <= working;
      const ids = new Set(H.frames.flat().map(e => e[0] - 1)); await Promise.all([...ids].map(i => headPic('MOIS', i)));
      const src = document.createElement('canvas'); src.width = 320; src.height = 152; const mx = src.getContext('2d'); mx.imageSmoothingEnabled = false;
      const p3 = crt && P3_OK, mc = h('canvas', { class: (p3 ? 'p3c ' : '') + 'pic mois', width: 320, height: 152 }), md = mc.getContext('2d', p3 ? { colorSpace: 'display-p3' } : undefined);   // drawn like a head (headCanvas): the CRT look applied here, so the page does not swap the canvas
      const draw = list => { for (const id of list) for (const [sp, x, y] of H.frames[id - 2] || []) { const im = headPics['MOIS' + (sp - 1)]; if (im?.naturalWidth) mx.drawImage(im, ox + x, oy + y); } };
      const drawList = list => { mx.clearRect(0, 0, 320, 152); draw(H.seqs[1][0]); draw(list); md.clearRect(0, 0, 320, 152); md.drawImage(p3 ? crtCanvas(src) : src, 0, 0); };   // 4bb9: the view with the first picture (kept in fb2 at 4d3a) back, then the next list over it
      drawList([]); sc.append(mc);
      if (live) { const L = H.seqs[0]; let i = 0; moisSound(true);   // SN5 is one block repeated without end (its script: rep 65536): the engine runs while the harvester is in view
        const t = setInterval(() => { if (!mc.isConnected) { if (!document.querySelector('#scene canvas.mois')) moisSound(false); return clearInterval(t); } drawList(L[i]); i = (i + 1) % L.length; }, 80); }
    } else moisSound(false);
    if (at && !zoomed && !battle) {
      // 39ec -> 3a13 / 3a20: at a place's entrance (Paul at room 1: view 0) the landscape is drawn, then room 1's own picture by draw_SAL (3a21: a sietch's
      // SIET sheet, layout 0 - markers only; a fort's HARK picture) with the people standing there at its markers (3d12), and only then the parked
      // ornithopters (3a6d): someone told STAY HERE outside a sietch or a fort stays in view
      if (entry.length) placePeople(sc, salOf(s), areaOf(s).rooms[0].layout, entry);
      // all parts of all parked ornithopters go into ONE 320x152 canvas (transparent where nothing is drawn): one scaling step for the
      // picture, so no hairline of sky can open between neighbouring parts when the page is scaled to a fractional size
      let orn = h('canvas', { class: 'pic orni', width: 320, height: 152 });
      await drawParked(orn.getContext('2d'), s, V.takeoff ?? null, V.takeoff != null && V.landing ? Math.max(0, freeOrni(s) - 1) : null, !!V.landing);
      if (R.on('hdSprites')) { const hd = orniHD(orn); hd.className = 'pic orni'; orn = hd; }
      V.orniCanvas = orn; sc.append(orn);
      // the scene itself (seg000:9215, 9285, d50f): over the first parked ornithopter (x + 13 .. x + 90, y + 8 .. y + 67 from where it is drawn, 92ab with
      // [472D] = x + 12, [472F] = y + 8) the pointer lights TAKE AN ORNITHOPTER (command 0xA7) and a click opens the cockpit (9282 -> 42e9); anywhere (42d9: TAKE AN ORNITHOPTER is 4057 with dl = 1, then 186b)
      // else in the picture a click goes in (ui_click_room_up), outside only and not at a village (9263), lighting nothing
      if (!V.conv) { const [ox, oy] = s.area >= 0x20 ? [0xca, 0x49] : [0x95, 0x39], hasOrni = freeOrni(s) > 0;
        const onOrni = (gx, gy) => hasOrni && gx >= ox + 13 && gx <= ox + 90 && gy >= oy + 8 && gy < oy + 68;
        const zone = h('div', { style: 'position:absolute;inset:0;z-index:1' }), gxy = ev => { const r = zone.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width * 320, (ev.clientY - r.top) / r.height * 152]; };
        zone.addEventListener('mousemove', ev => { const [gx, gy] = gxy(ev); panelHighlight(onOrni(gx, gy) ? COMMAND1[166] : null); });
        zone.addEventListener('mouseleave', () => panelHighlight(null));
        zone.addEventListener('click', ev => { const [gx, gy] = gxy(ev); if (onOrni(gx, gy)) { if (freeOrni(here()) > 0) go('flight'); return; } if (!village(s) && canEnter(s)) enter(s); });
        sc.append(zone); }
    }
    if (cuW) sc.append(V.conv?.remote ? await callInset(cuW) : await headCanvas(cuW));   // OURS (sendAnywhere): Duncan's call in the window
    V.cuOn = !!cuW; if (!cuW) V.cardUp = false;   // (the entrance animation plays once per conversation)
    // 9fec -> 1803: with the Mixer on Subtitles ([28E7] = 0) a line said in close-up brings Paul's bust down step by step ([E8] to 0, 181e);
    // it comes up again when the talk is over (ui_head_animate_up)
    if (cuW && (V.mix?.sub ?? 0) === 0 && (V.bust ?? 10) > 0 && !V.bustDownTalk) { V.bustDownTalk = true; animateBust(0); }
    else if (!cuW && V.bustDownTalk) { V.bustDownTalk = false; animateBust(10); }
    if (s.k === 0 && !cuW && !desert) placePeople(sc, palaceRooms, areaOf(s).rooms[0].layout, peopleHere(s, areaOf(s).rooms[0], 1));
    if (at && village(s) && !cuW) placePeople(sc, vilg, 0, [{ id: 13, name: 'Smuggler', sprite: PERS[26] }]);   // the village's smuggler stands at one of the village layout's markers
    sc.append(...(V.msg && !cuW ? [h('div', { class: 'cap' }, V.msg)] : []));   // the bar shows only messages and spoken lines (the scene descriptions are gone, user request)
    if (cuW) closeUpWords(sc, V.msg, cuW);
    if (desert) cmds = [['See Dune map', openMap], ['Call a worm', () => { V.mode = 'worm'; go('flight'); }, g.st[0x2a] < 0x4f]   /* 2fb6: greyed before phase 0x4F */, ['Wait one hour', () => { g.advanceHours(1); persist(); render(); }]];
    else cmds = [['See Dune map', openMap], ['Take an ornithopter', () => { if (freeOrni(here()) > 0) go('flight'); }, freeOrni(here()) < 1]   /* seg000:2f4a: greyed when [46FF] < 1 */, ...(canEnter(s) ? [[s.k === 0 ? 'Enter the palace' : held(s) ? 'Enter the fortress' : 'Enter the sietch', () => enter(s)]] : []), ['Wait one hour', () => { g.advanceHours(1); persist(); render(); }]];
    if (!desert) for (const w of entry) cmds.push([`Talk to ${w.name}`, () => talk(w)]);   // 30a1: a row for each person standing at the entrance
    if (village(s) && !desert) {   // the village's smuggler: click him to talk (the real menu: See Dune map / Take an ornithopter / Mixer Panel / Smuggler / Others...)
      const SMUG = { id: 13, name: 'Smuggler' };
      if (V.conv?.n === 13) cmds = convCmds(SMUG).filter(c => !/Come with me|Stay here/.test(c[0]));
      else cmds.splice(2, 0, ['Smuggler', () => talk(SMUG)]);
    }
    if (!desert && g.st[0x2b] && g.w(0x114e) === s.o && !V.conv && !V.notice) { sc.replaceChildren(await battleCanvas(), ); cmds = battleCmds(); }   // 2dd3: [2B] != 0 - the night attack instead of the view
    if (partner && partner.id !== 13) cmds = convCmds(partner);   // talking to a companion outside
    // 1392 / 1399: while an event script runs the menu is CONTINUE (DS:1FBA), or with " WHAT ? " (DS:1FAE) - outside too: 1313 (Paul and Chani) has no
    // room op and plays wherever Paul is, the desert included; its speaker is not a companion to talk to
    if (V.script) cmds = [[COMMAND1[0xa1], scriptStep], ...(V.scriptWhat ? [[COMMAND1[0x94], scriptReplay]] : [])];
    info = infoSietch(s);
  } else if (V.kind === 'cave') {
    const area = areaOf(s), rec = area?.rooms[V.rec - 1];
    if (!rec) { V.kind = 'outside'; return render(); }
    if (s.k === 0 && V.rec === 8 && !V.script) commRoom();
    const p8 = g.st[0x1248], palace = s.k === 0, layout = palace && V.rec === 8 && p8 >= 0x26 && p8 <= 0x28 ? (p8 - 1) & 15 : rec.layout, file = salOf(s).files[layout];   // 37d4 / 3b59: room 8's picture is the room table's byte ([1248], set by 2efb)
    if (!palace && s.area === 0x10 && V.rec === 5) sc.append(await skyBands());   // 39ec -> 3a18: [4] = 0x1005 (Sihaya's greenhouse, room 222): draw_sky first, the room over it
    sc.append(h('img', { src: 'assets/rooms/' + file }), await lightLayer(file));
    const cast = V.script && g.extra.script?.cast ? castSlots() : null, who = cast ? cast.filter(Boolean) : peopleHere(s, rec, V.rec);
    // the room is not drawn again while a talk is open (3af9; 97cf draws it at the end): someone a line of his own sends elsewhere (Kynes' 'Come in
    // the next room with me', action 12 -> 11b3 moves him to room 5) stays the one talking, in close-up, until the talk ends
    { const key = V.conv ? (V.conv.slot ?? V.conv.n) : null, roomKey = `${V.k}:${V.rec}`;
      if (V.conv && !V.script && key != null) { if (who.some(w => (w.slot ?? w.id) === key)) V.conv.where = roomKey; else if (V.conv.where === roomKey && V.conv.n < 14) who.push({ id: V.conv.n, name: PEOPLE[V.conv.n], sprite: PERS[2 * V.conv.n] }); } }
    const callW = V.conv?.remote ? { id: V.conv.n, name: PEOPLE[V.conv.n] } : null;   // OURS (sendAnywhere): Duncan on a call, not standing in the room
    const cuW = headWho() && (callW ?? who.find(w => (w.slot ?? w.id) === (V.conv.slot ?? V.conv.n)) ?? (V.script ? { id: V.conv.n, name: PEOPLE[V.conv.n] } : null));
    const cuKey = cuW ? (cuW.slot ?? cuW.id) : null, prevSpot = cuKey != null ? V.roomSpots?.[cuKey] : null;   // (a speaker who has just joined Paul is not drawn: his place for the zoom stays)
    const cuCompanion = cuW && (V.conv?.remote || cuW.id < 16 && !cuW.troopO && (V.conv?.come ?? companions().includes(cuW.id)));   // (OURS, a call: the room's people stay, no zoom)   // 3af9 zooms only on a speaker placed at the last room drawing ([47F8] set): a companion is never placed, and the room is not drawn again until the talk ends (97cf), so this holds for the whole talk - STAY HERE does not start the zoom, COME WITH ME does not stop it
    if ((!cuW || cuCompanion) && V.comm?.stage !== 'show') { if (cast) drawSlots(sc, salOf(s), layout, cast, cuW); else placePeople(sc, salOf(s), layout, (cuCompanion ? who.filter(w => w !== cuW) : who).filter(w => w.troopO || w.id !== V.comm?.unseen), cuW); }   // (a companion told STAY HERE takes no spot until the talk ends and the room is drawn again)   // the room's people are in the zoomed picture only when the speaker is Paul's companion (he is not in the room; the user's recording); with a person of the room the close-up has no figures: the zoom magnifies the room as it stands (the others stay in the background; the speaker's own figure is under his head)   // (the caller's close-up, 96f1 -> 3af9: the room is drawn again with [47A4] | 0x80, no one at the markers, then zoomed at the portrait (28d6))
    if (cuW && prevSpot && !V.roomSpots?.[cuKey]) (V.roomSpots ??= [])[cuKey] = prevSpot;
    if (cuW) { if (!cuCompanion) zoomBack(sc, cuW); sc.append(V.conv?.remote ? await callInset(cuW) : await headCanvas(cuW)); }   // 3af9: no position for one who was a companion when the talk opened, so no zoom (also after STAY HERE: the room is not drawn again until 97cf)
    V.cuOn = !!cuW; if (!cuW) V.cardUp = false;
    { const inRoom = who.filter(w => !(w.id < 16 && g.st[0xfd8 + 16 * w.id + 15] & 0x40)), withYou = companions().map(n => PEOPLE[n]);
      if (V.msg) { if (cuW) closeUpWords(sc, V.msg, cuW, !!V.conv?.last?.always); else sc.append(h('div', { class: 'cap' }, V.msg)); } }
    cmds = [['See Dune map', openMap]];
    if (V.finalUp) sc.append(...V.finalUp);   // the final picture stays over the room until the credits
    if (V.comm && !(palace && V.rec === 8)) V.comm = null;   // walked out of the room
    if (V.comm && palace && V.rec === 8) { const showing = V.comm.stage === 'show', cw = showing ? { id: V.comm.sender, name: PEOPLE[V.comm.sender] } : null;
      commPut(sc, await commCanvas(showing ? { portrait: null } : {}));   // (the portrait on the screen is the picture before the cut; the close-up replaces it)
      if (showing && HEADS && HEADSHEET[cw.id]) { const [px, py] = COMM_PORTRAIT[cw.id] ?? [157, 12]; (V.roomSpots ??= [])[cw.id] = [px, 9]; V.cuOn = false; const tags = [...sc.querySelectorAll(':scope > .tag, :scope > .cap')]; zoomBack(sc, cw); sc.append(...tags); }   // MODEL: the background close-up is the 80x38 window (zoomBack: dx, by) fitted to the user's capture: the red screens at the bottom right, so it starts at the portrait's place (the game's own spot for a caller is not found)
      if (V.comm.stage === 'show') { const w = cw; if (HEADS && HEADSHEET[w.id]) { V.cuOn = true; sc.append(await headCanvas(w)); closeUpWords(sc, V.comm.text, w); } else closeUpWords(sc, V.comm.text); }   // 296f -> 96f1: the caller speaks the line as in a conversation, his head close up (the user's capture: the Emperor with the canister showing the amount); MODEL: the backdrop is the room's picture, not the game's zoom
      return show(sc, commRows(), null); }   // the incoming call, the message list, the caller (seg000:2806-2990)
    // (a message waiting: the room's own picture shows it, layout 6 - [1248] = 0x27 by 2efb; nothing is drawn over the room on entering)
    if (V.script) return show(sc, [[COMMAND1[0xa1], scriptStep], ...(V.scriptWhat ? [[COMMAND1[0x94], scriptReplay]] : [])], null);   // a cutscene: a click goes on (1fba / 1fae)
    if (V.ship) cmds.unshift(['Accept', () => shipChoice('accept')], ['Argue', () => shipChoice('argue'), !V.ship.opts.slice(V.ship.i + 1).some(x => x > 0)], ['Refuse', () => shipChoice('refuse')]);
    if (s.k === 0 && V.rec === 9 && !V.conv && !V.script) cmds.push([COMMAND1[0x98], () => dissolve(async () => { V.mirror = true; V.mirrorHead = false; V.globeMenu = null; lastPanel = null; await render(); }, 4)]);   // 2f99: room 9 (Jessica's) - LOOK AT MIRROR (DS:21F0 -> 0ea6): transition 4 (DNVGA 3130)
    // 2f5d-2f98: room 8's rows only when there are messages at all ([00C8] != 0); VIEW NEW MESSAGES greyed with none new ([00C9] = 0), Messages already seen
    // greyed when all are new ([00C9] >= [00C8])
    if (s.k === 0 && V.rec === 8 && g.st[0xc8]) cmds.push(['View new messages', () => commView('new'), !g.st[0xc9]], ['Messages already seen', () => commView('old'), g.st[0xc9] >= g.st[0xc8]]);   // 2f62-2f97
    const partner = V.conv && (callW ?? who.find(w => (w.slot ?? w.id) === (V.conv.slot ?? V.conv.n)));
    if (V.conv && !partner) { talkEnd(); V.conv = null; }                              // walked away: the conversation is over (97cf)
    if (partner && V.pendingLeave) { cmds = convCmds(partner).map(c => [c[0], () => {}]); sc.style.cursor = 'none'; }   // the remark as Paul leaves: the talk's rows are shown but nothing answers a click (the user's play of the original); when it has been said Paul is in the next room   // a remark as Paul leaves is not a conversation: no menu; Paul goes on when it has been said
    else if (partner) { const moves = cmds.filter(c => MOVES.some(([re]) => re.test(c[0]))).map(c => [c[0], () => { stopVoice(); V.talkTo = null; c[1](); }, c[2]]);   // (roomMove ends the talk: 97cf, with a companion left behind speaking first)   // DS:1C84-1CAE stay active in a talk: an arrow ends it and moves (3f27, the voice stopped at 3f2e)
      cmds = [...(V.ship ? cmds.filter(c => ['Accept', 'Argue', 'Refuse'].includes(c[0])) : []), ...convCmds(partner), ...moves]; info = infoSietch(s); }
    else for (const w of who) cmds.push([w.troopO ? w.name : `Talk to ${w.name}`, () => talk(w)]);   // a troop leader's row is the game's own name (0x78 + picture, 30e7)
    if (!V.pendingLeave) for (const [d, label] of [['up', 'Forward'], ['right', 'Right'], ['down', 'Back'], ['left', 'Left']]) { const raw = rec.neighbours[d], nb = raw & 0x7f; if (!(raw & 0x80) && nb && nb < 100) cmds.push([nb === 1 ? (s.k === 0 ? 'Go outside' : held(s) ? 'Leave the fortress' : 'Leave the sietch') : label, () => { if (partner) { stopVoice(); V.talkTo = null; } roomMove(s, d, nb); }]); }   // in a talk too (DS:1C84-1CAE stay active: an arrow ends it and moves, 3f27 / 3f2e)
    if (!partner && V.rec === 1) cmds.push(['Leave', () => { V.kind = 'outside'; V.msg = ''; render(); }]);
    if (V.plan && s.k === 0 && V.rec > 1) {   // the palace plan (only the palace has one)
      const counts = {}; for (let r = 2; r <= 12; r++) { const rr = areaOf(s).rooms[r - 1]; if (!rr) continue; const ws = peopleHere(s, rr, r).filter(w => w.id < 16), comp = ws.filter(w => companions().includes(w.id)).length; counts[r] = { people: r === V.rec ? ws.length - comp : ws.length - ws.filter(w => companions().includes(w.id)).length, companions: r === V.rec ? comp : 0 }; }
      sc.append(drawPlan(panelPal(), counts, V.rec, crt)); cmds = [['Done', () => { V.plan = false; render(); }]];
    } else V.plan = false;
    info = infoSietch(s);
  } else if (V.kind === 'notes') {   // OURS: Paul's notebook (notesPages), drawn as the book's pages
    sc.className = 'room'; await loadBookArt(); const pages = notesPages(), n = pages.length, k = Math.max(0, Math.min(V.notesPage ?? 0, n - 1)); V.notesPage = k;
    const p = pages[k]; sc.append(drawBookPage(p.text, -1, k + 1, crt, p.title));
    cmds = [['Next page', () => { V.notesPage = k + 1; render(); }, k >= n - 1], ['Previous page', () => { V.notesPage = k - 1; render(); }, k <= 0], ['Done', () => { V.kind = V.notesFrom ?? 'outside'; V.notesFrom = null; render(); }]];
  } else if (V.kind === 'book') {   // the book: the cover, then the pages (story pages and lines heard), turned with the book or the arrows
    sc.className = 'room'; V.topic ??= 0; V.pos ??= -1;
    await loadBookArt();
    const log = []; if (g.extra.savCs) { const cs = g.extra.savCs, end = Math.min(g.w(0x11bd), 0x14c); for (let a = 0xaa; a + 1 < end; a += 2) { const i = 2 * (a - 0xaa), v = parseInt(cs.substr(i, 2), 16) | parseInt(cs.substr(i + 2, 2), 16) << 8; if (v) log.push((v & 0x7ff) * 4 + 2); } }   // the book's log (CS:00AA to [11BD], a083): record | speaker << 11
    const all = bookLines(g.dlg, [...log, ...(g.extra.bookOrder ?? [])], g.st, !!g.extra.bookLegacy), list = all.filter(l => !V.topic || l.topic === V.topic), n = list.length, pos = Math.min(V.pos, n);   // pos -1 = the cover, n = the credits after the last page
    const cover = async () => { const im = new Image(); im.src = fresh('assets/img/BOOK_000.png'); await im.decode(); const c = h('canvas', { class: 'pic', width: 320, height: 152 }); c.getContext('2d').drawImage(im, 0, 0); c.dataset.cover = '1'; return c; };
    const pageOf = async q => { if (q < 0) return cover(); if (q >= n) { const k = h('canvas', { class: 'pic', width: 320, height: 152 }); const kx = k.getContext('2d'); kx.fillStyle = '#000'; kx.fillRect(0, 0, 320, 152); return k; } const l = list[q], intro = l.who < 16 ? COMMAND1[242 + l.who] : '', body = (intro.trim() ? intro : '') + l.text.replace(/\{FE\}/g, ' ').split('\n').map(t => fmtText(t, g.st, placeNames(), ctx())).join('\n');
      return drawBookPage(body, clipOf(l), all.indexOf(l) + 1, crt, all.indexOf(l) ? COMMAND1[258 + l.topic].trim() : ''); };
    sc.append(await pageOf(pos));
    if (pos >= n && n) {   // after the last page the game plays CREDITS.HNM with the WORMSUIT music (seg000:b011 -> 09f5)
      requestAnimationFrame(() => playFull('assets/video/CREDITS.mp4', document.getElementById('scene'), { sound: false }));
      musicOverride = 'WORMSUIT'; applyMusic();
    } else if (musicOverride) { musicOverride = null; applyMusic(); }
    const clip = pos >= 0 && pos < n ? clipOf(list[pos]) : -1;
    if (clip >= 0) sc.append(h('div', { title: 'Play the clip', style: 'position:absolute;left:1.6%;top:2.6%;width:8.75%;height:23.7%;z-index:4', onclick: () => {   // the film strip plays its clip
      playFull(`assets/video/${CLIP_NAMES[clip]}.mp4`, sc); } }));
    const topics = [226, 228, 229, 230];
    const turn = async d => {
      if (V.turning || !n) return; V.turning = true;
      if (d > 0 && pos >= n) { V.turning = false; return; }   // past the last page the credits play; nothing further on (seg000:b00a)
      const to = d > 0 ? pos + 1 : (pos < 0 ? n - 1 : pos - 1);
      if (to >= n || pos >= n) { V.turning = false; V.pos = to; render(); return; }   // to and from the credits: no peel, the picture changes at once
      const _ = 0, A = sc.querySelector('canvas.pic'), B = await pageOf(to);
      const curls = d > 0 ? [10, 11] : [11, 10];   // the little page flip on the book in the panel comes first, then the sound and the peel (seg000:b1af, b02c)
      let j = 0; const peel = () => { try { const a = new Audio(fresh('assets/voice/SFX2.wav')); a.volume = mixVol(0); a.play().catch(() => {}); } catch {}   // the original changes the picture every frame for about 0.7 s (measured on the recordings: 60 fps, ~35 distinct frames)
        const T = 700, t0 = performance.now(); const tick = now => { const t = Math.min(1, (now - t0) / T), c = 500 * (d > 0 ? 1 - t : t);
          sc.querySelector('canvas.pic')?.replaceWith(d > 0 ? peelFrame(A, B, c) : peelFrame(B, A, c));
          if (t < 1) requestAnimationFrame(tick); else { V.turning = false; V.pos = to; render(); } }; requestAnimationFrame(tick); };
      const flip = () => { if (j < 2) { V.curl = curls[j++]; panelRepaint?.(); setTimeout(flip, 180); } else { V.curl = 0; panelRepaint?.(); peel(); } }; flip();
    };
    cmds = [...topics.map((t, i) => [COMMAND1[t], () => { V.topic = i; V.pos = 0; render(); }]), [COMMAND1[227].trim(), () => { musicOverride = null; applyMusic(); V.kind = V.back || 'outside'; V.topic = 0; V.pos = -1; render(); }]];
    if (n) { cmds.push(['Left', () => turn(-1)]); cmds.push(['Right', () => turn(1)]); }
    info = h('div', { class: 'dim' }, 'The book: click its left or right half (or the arrows) to turn the page.');
  } else if (V.kind === 'mixer') {   // the Mixer Panel: the scene behind, the panel over it, sliders / languages / subtitles to click, the music menu below
    sc.className = 'room'; const mix = V.mix ??= { voice: true, subs: true }; mix.vol ??= MIXDEF.slice(); mix.lang ??= 0; mix.sub ??= mix.subs === false ? 2 : 0; mix.music ??= 1;
    for (const n of mixBg ?? []) sc.append(n);
    const draw = () => { const c = drawMixer(panelPal(), mix); c.classList.add('mixer'); return c; }; let cur = draw(); sc.append(cur);
    const pt = e => { const r = sc.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 320 - MIXER.x, (e.clientY - r.top) / r.height * 152 - MIXER.y]; };
    const refresh = () => { const n = draw(), live = sc.querySelector('canvas.mixer') ?? cur; live.replaceWith(n); cur = n; if (crt && P3_OK) p3Swap(n); };   // (with the CRT look the shown canvas is p3Swap's copy: the first one drawn is no longer in the page, so the sliders did not move)
    let drag = -1; const setVol = (i, y) => { mix.vol[i] = Math.max(0, Math.min(1, 1 - (y - 2.5 - MIXER.top) / MIXER.span)); if (i === 0) { mix.voice = mix.vol[0] > 0.02; if (!mix.voice) stopVoice(); } if (musicAudio) musicAudio.volume = musicVol(); refresh(); };
    const hot = h('div', { style: 'position:absolute;inset:0;z-index:4;cursor:default' });
    hot.addEventListener('mousedown', e => { const [x, y] = pt(e);
      { const ax = Math.floor(x + MIXER.x), ay = Math.floor(y + MIXER.y), inBox = ax >= 0 && ay >= 0 && ax < 320 && ay < 152 && cur.getContext('2d').getImageData(ax, ay, 1, 1).data[3] > 0;
        if (!inBox) { V.globeMenu = null; leave(); return; } }   // OURS (both Classic and Remastered, the user's request): a click outside the Mixer's box (on the scene behind it) closes it, as Done does
      MIXER.tracks.forEach((tx, i) => { if (x >= tx - 4 && x < tx + 26 && y >= 22 && y < 100) { drag = i; setVol(i, y); } });
      if (x >= MIXER.labelX && x < MIXER.labelX + 65) { MIXER.langs.forEach(([, , ly], i) => { if (y >= ly && y < ly + 7) { mix.lang = i; mixSave(); setLanguage(i).then(() => render()); } }); MIXER.subs.forEach(([, , sy], i) => { if (y >= sy && y < sy + 7) { mix.sub = i; mix.subs = i !== 2; mixSave(); refresh(); } }); }
      const [tx0, ty0, tw, th] = MIXER.test; if (x >= tx0 && x < tx0 + tw && y >= ty0 && y < ty0 + th) { if (testAudio && !testAudio.paused && !testAudio.ended) return;   // one test at a time
        const nm = voiceName(4, { phrase: 293 }, true); if (nm) { try { testAudio = new Audio(fresh(`assets/voice/${nm}.wav`)); testAudio.volume = mixVol(0); testAudio.play().catch(() => {}); } catch {} } } });
    window.onmousemove = e => { if (drag >= 0) setVol(drag, pt(e)[1]); }; window.onmouseup = () => { if (drag >= 0) { drag = -1; mixSave(); } };
    sc.append(hot);
    const leave = () => { try { testAudio?.pause(); } catch {} window.onmousemove = window.onmouseup = null; mix.menu = null; V.kind = V.back || 'outside'; render(); animateBust(10); };
    // choosing a music mode acts at once and returns to the game (seg000:aeaf, ac6e, ac90, ac97); CD-STYLE first asks SHUFFLE or STANDARD ORDER (ac7e)
    if (mix.menu === 'cd') cmds = [[COMMAND1[267], () => { mix.music = 2; mix.shuffle = true; mixSave(); cdList(); musicName = null; applyMusic(); leave(); }], [COMMAND1[268], () => { mix.music = 2; mix.shuffle = false; mixSave(); cdList(); musicName = null; applyMusic(); leave(); }], [COMMAND1[160], () => { mix.menu = null; render(); }]];
    else if (mix.menu === 'exit') cmds = [[COMMAND1[183], () => { mixSave(); persist(); V.msg = 'Saved. Close this tab to leave the game.'; leave(); }], [COMMAND1[160], () => { mix.menu = null; render(); }]];
    else cmds = [[COMMAND1[269], () => { mix.music = 0; mixSave(); applyMusic(); leave(); }], [COMMAND1[266], () => { mix.music = 1; mixSave(); musicName = null; applyMusic(); leave(); }], [COMMAND1[265], () => { mix.menu = 'cd'; render(); }], [COMMAND1[186], () => { mix.menu = 'exit'; render(); }], [COMMAND1[160], leave], ['Remaster options...', toLauncher]];   // OURS: the remaster's switches are chosen in the launcher (web/launcher.html): the game is kept, and comes back when Play is pressed there
    // OURS (with the Remastered preset): SAVE GAME / LOAD GAME here too, the lists the mirror and the globe open (b28c / b29e, slotMenu) - so a game can be
    // saved from any room; on the first page with EXIT GAME and CANCEL, the music rows after them
    if (!mix.menu && R.aids()) { const [off, onM, cd, exit, cancel, rem] = cmds; cmds = [[COMMAND1[178], () => { V.globeMenu = 'save'; render(); }], [COMMAND1[179], () => { V.globeMenu = 'load'; render(); }], ['Notes', () => { V.notesFrom = V.back; V.notesPage = 0; V.kind = 'notes'; V.menuPage = 0; render(); }], exit, cancel, off, onM, cd, rem]; }
    if (V.globeMenu) cmds = await slotMenu(V.globeMenu, () => { V.globeMenu = null; render(); });
    info = h('div', { class: 'dim' }, 'Mixer Panel: drag the sliders, click a language (all text changes; the voices stay American) or a subtitle option. Settings are kept in this browser.');
  } else if (V.kind === 'map') { return await renderMap(sc); }
  else if (V.kind === 'flight') { return await renderMap(sc, true); }
  else if (V.kind === 'flying') { if (!V.fly) { V.kind = 'outside'; return render(); } return await renderFlying(sc); }
  else if (V.kind === 'spotted') {   // a place spotted from the ornithopter (35e9 -> 3551, [23] = 3): the cabin, the companion, the menu DS:1F92
    if (!V.fly || !V.spot) { V.kind = V.fly ? 'flying' : 'outside'; return render(); }
    sc.className = 'room'; const sp = V.spot;
    if (V.flyBox) sc.append(V.flyBox);
    sc.append(await cabCanvas());
    const hc = await headCanvas({ id: sp.comp, name: PEOPLE[sp.comp] }); hc.style.zIndex = '3'; sc.append(hc);
    closeUpWords(sc, sp.text);
    const go = () => { const f = V.fly, to = g.sietch(sp.k); V.spot = null; stopVoice(); V.kind = 'flying'; startFlight(null, to, flyPos(f), f.orni); };   // GO TOWARDS THIS PLACE (d2e2 back to the flight)
    show(sc, [[COMMAND1[0xac], go], [COMMAND1[0x94], () => { if (sp.nv) playNoticeVoice(sp.nv); }]], null);   // " WHAT ? " (9ed5): said again
    return;
  }
  else if (V.kind === 'zonewarn') {   // seg000:3637: the cockpit's background (439f) and the warning at (102,78); CHANGE DESTINATION or IGNORE WARNING (DS:1F9E)
    if (!V.fly) { V.kind = 'outside'; return render(); }
    sc.className = 'room';
    // with someone travelling with Paul ([1152], 366f) the game shows the cabin (ORNYCAB, resource 0x34: 36ae) with that person, who says the line of
    // the notices' list for [23] = 4 (96d8: "Watch out! We are entering the Harkonnen zone...!"), and the menu keeps " WHAT ? " (3572)
    const comp = companions()[0];
    if (comp != null && HEADSHEET[comp]) {
      if (V.flyBox) sc.append(V.flyBox);   // the flight's picture, paused, seen through the cabin's windows (c2f2 draws ORNYCAB over the screen)
      sc.append(await cabCanvas());
      const st = g.st, keep = st[0x23]; st[0x23] = 4; const line = lineFor(st, 16, 4); st[0x23] = keep;
      const nv = line ? noticeVoice(comp, line) : null;   // 96d8: said in the person's voice
      const say = () => { V.msg = `${PEOPLE[comp]}: "${fmtText(line?.text ?? '', st)}"`; V.talkUntil = Date.now() + 2500; if (nv) setTimeout(() => { if (V.kind === 'zonewarn') playNoticeVoice(nv); }, 0); };
      if (!V.zoneSaid) { V.zoneSaid = true; say(); }
      const hc = await headCanvas({ id: comp, name: PEOPLE[comp] }); hc.style.zIndex = '3'; sc.append(hc);
      // the words as the Mixer's text setting has them ([28E7] = mix.sub): subtitles at the bottom of the picture (subtitleCanvas), none, or a bubble (not ported)
      if (line) closeUpWords(sc, fmtText(line.text, st));
      show(sc, [[COMMAND1[87], () => { V.zoneSaid = false; V.msg = ''; V.kind = 'flight'; V.mp = null; render(); }], [COMMAND1[173], () => { V.zoneSaid = false; V.msg = ''; V.kind = 'flying'; render(); }], [COMMAND1[148], () => { say(); render(); }]], null);
      return;
    }
    const cv = h('canvas', { class: 'pic', width: 320, height: 152 }), c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
    const SKYH = [20, 20, 20, 18]; for (let k = 0; k < 4; k++) { const band = await spriteCanvas('SKY_' + String(k).padStart(3, '0'), 40, SKYH[k]); for (let px = 0; px < 320; px += 40) c.drawImage(band, px, 20 * k); }
    for (const [k, px, py] of [[0, 0, 19], [1, 10, 43]]) { const im = await loadImg(`assets/img/ORNYPAN_00${k}.png`); if (im) c.drawImage(im, px, py); }
    COMMAND1[190].split('\n').forEach((ln, i) => smallText(c, ln, 102, 78 + i * 8, 'rgb(255,255,255)')); sc.append(cv);
    show(sc, [[COMMAND1[87], () => { V.fly.paused = false; V.kind = 'flight'; V.mp = null; render(); }], [COMMAND1[173], () => { V.fly.paused = false; V.kind = 'flying'; render(); }]], h('div', { class: 'dim' }, 'Over Harkonnen land: eight steps over it and the ornithopter is shot down (seg000:4182).'));
    return;
  }
  else if (V.kind === 'gameover') {
    // 0de8-0e1f: on the video's last picture, the box (20,3)-(81,64) (DS:2254) with the speaker's portrait: the head sheet's sprites n - 3 and n - 2
    // (a 59x59 face) at (21,4); the words beside it (where the game prints them, 88af, is not read yet: placed to the right of the box)
    const ev = V.gameOver ?? 2, head = [242, 255, 12, 5, 10, 255, 9, 11][ev], sheet = { 5: 'STIL', 9: 'BARO', 10: 'FEYD', 11: 'EMPR', 12: 'HARK' }[head], words = COMMAND1[0xba + ev - 1] ?? '';
    sc.className = 'room';
    if (V.deadFrame) { const bg = h('canvas', { class: 'pic', width: V.deadFrame.width, height: V.deadFrame.height, style: 'height:131.58%' }); bg.getContext('2d').drawImage(V.deadFrame, 0, 0); sc.append(bg); }
    const cv = h('canvas', { class: 'pic', width: 320, height: 152, style: 'z-index:3' }), c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
    // the words (88af -> 8ccd -> 8b11): with no speaker ([47C4] = FFFF, 8cfb) the box is DS:224C (16,0) 288x66 less margins 72 left, 16 right, 8 top
    // and bottom: x 88-288 from y 8, rows 10 apart, centred in its 50 rows ([4799] = 9: 8b66); full rows spread to the width; the light outline and
    // justification as the user's recording shows them
    c.fillStyle = 'rgb(200,212,240)'; c.fillRect(20, 3, 62, 62); c.fillStyle = 'rgb(20,16,48)'; c.fillRect(21, 4, 60, 60);
    if (sheet) { const n = HEADS[sheet]?.nspr ?? 0; for (const k of [n - 3, n - 2]) { const im = await headPic(sheet, k); if (im?.naturalWidth) c.drawImage(im, 21, 4); } }
    const paras = words.split('\n').map(p => wrapText(p.trim(), 200)), total = paras.reduce((a, l) => a + l.length, 0), y0 = 8 + ((50 - total * 10) >> 1);
    let row = 0; for (const ls of paras) {
      ls.forEach((ln, i) => { const y = y0 + 10 * row++, ws = ln.split(' ');
        if (i === ls.length - 1 || ws.length < 2) return tallText(c, ln, 88, y, 'rgb(16,16,48)');
        const gap = (200 - ws.reduce((a, w) => a + tallWidth(w), 0)) / (ws.length - 1); let x = 88; for (const w of ws) { tallText(c, w, Math.round(x), y, 'rgb(16,16,48)'); x += tallWidth(w) + gap; } }); }
    sc.append(cv);
    // 0e1f -> 9efd: the speaker says the words; the voice is the speaker's 'FFF' file (load_voc_and_lipsync_data, a6d1: ax = 0xFFF): PMFFFI the Harkonnen,
    // PFFFFI Stilgar, PKFFFO Feyd, PJFFFI the Baron, PLFFFI the Emperor. Once, when the words come (WHAT ? says it again)
    const deadVoice = () => { if (head > 14) return; const L = String.fromCharCode(65 + head), nm = ['I', 'O'].map(k => `P${L}FFF${k}`).find(n => n in LIPS); if (nm) playNoticeVoice(nm); };
    if (!V.deadSaid) { V.deadSaid = true; deadVoice(); }
    const menu = V.overLoad ? await slotMenu('load', () => { V.overLoad = false; render(); }) : V.exitAsk ? [[COMMAND1[183], () => { V.exitAsk = false; restartAfterDeath(); }], [COMMAND1[184], () => { V.exitAsk = false; render(); }]]
      : [[COMMAND1[185], restartAfterDeath], [COMMAND1[179], () => { V.overLoad = true; render(); }], [COMMAND1[186], () => { V.exitAsk = true; render(); }], [COMMAND1[148], () => { render().then(deadVoice); }]];   // " WHAT ? " (9ed5) says it again
    show(sc, menu, h('div', { class: 'dim' }, 'The game is over (seg000:0d8e).')); return;
  }
  else if (V.kind === 'globe') { return await renderGlobe(sc); }
  return show(sc, cmds, info);
}
// ---------- the Globe screen (the planet turning between the Harkonnen and Atreides panels) ----------
// FRESK sheet: 000 and 001 the two side panels (106 wide, at x 0 and 214), 002 the globe's frame. The planet is drawn exactly as the game does (DNVGA driver entry 23, file 0x1bb6):
// GLOBDATA (loaded at DS:4C60) holds, for each screen line outward from the middle row, one code per pixel pair outward from the middle column, and a table of 64 x 200 bytes giving,
// for each pixel step and each (tilted) code, the latitude row of MAP and a longitude offset. The tilt table (seg000:ba2d) turns a code into a signed row and a side of the pole;
// each row's start comes from the rotation (0-397, one step per frame; seg000:b9f6). The colour is the map byte's height + 16 (the 12 terrain colours), as on the map screen.
// The globe starts on the player's position (rotation = 398 x the x word / 65536, tilt = the row, kept at least 32 rows from the equator); the arrows tilt 8 rows and turn 32 steps.
let GLOBDATA = null, globeArrow = null; const globePick = new Int32Array(320 * 152 * 2).fill(-999);   // per pixel of the planet: the map row and x word it shows
const GLOBE_TERR = [[250, 230, 109], [255, 255, 153], [255, 246, 85], [255, 218, 109], [255, 182, 0], [218, 145, 40], [226, 97, 40], [182, 64, 0], [145, 72, 0], [109, 72, 60], [109, 56, 32], [72, 0, 60]];
// FRESK palette entries used by the results screen: 36-47 the Atreides reds, 52-63 the Harkonnen blues, 240-254 the blue-greys of the texts and the background
const FRESK_PAL = (() => { const P = []; [[36, [222, 12, 0], [242, 52, 8], [230, 8, 0], [218, 12, 0], [182, 12, 0], [157, 8, 0], [113, 4, 0], [52, 0, 0], [85, 0, 0], [80, 0, 0], [60, 0, 0], [28, 0, 0]],
  [52, [0, 52, 129], [0, 68, 141], [0, 40, 117], [0, 28, 105], [0, 24, 97], [0, 16, 89], [0, 12, 80], [0, 4, 72], [0, 4, 64], [0, 0, 56], [0, 0, 52], [0, 85, 157]],
  [240, [20, 36, 64], [32, 52, 72], [40, 64, 85], [52, 76, 97], [60, 89, 113], [72, 101, 125], [85, 117, 141], [101, 129, 153], [113, 145, 165], [129, 161, 178], [145, 174, 194], [161, 190, 210], [182, 206, 222], [198, 222, 238], [222, 242, 255]]]
  .forEach(([at, ...cs]) => cs.forEach((c, k) => { P[at + k] = c; })); return P; })();
// the Globe screen's tone: fitted per channel on the real capture (cell averages, the planet left out) against our background and side panels
const GLOBE_TONE = [[1, 0], [1, 0], [1, 0]], globeTone = c => c.map((v, k) => Math.max(0, Math.min(255, Math.round(v * GLOBE_TONE[k][0] + GLOBE_TONE[k][1]))));
function toneCanvas(x) { const im = x.getImageData(0, 0, 320, 152), d = im.data; for (let i = 0; i < d.length; i += 4) { const c = globeTone([d[i], d[i + 1], d[i + 2]]); d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; } x.putImageData(im, 0, 0); }
// the planet's tone: per channel, fitted on the quantiles of the real Globe screen's planet (five captured frames) against ours (ours was too gold: too little green and blue)
const PLANET_TONE = [[1, 0], [1, 0], [1, 0]];
const freskImgs = {}; async function fresk(k) { if (!freskImgs[k]) { const im = new Image(); im.src = fresh(`assets/img/FRESK_${String(k).padStart(3, '0')}.png`); try { await im.decode(); } catch {} freskImgs[k] = im; } return freskImgs[k]; }
let globeTimer = null, globePix = null, globePixTilt = null;
const s8 = b => b > 127 ? b - 256 : b;
function globeTiltTable(t) {   // seg000:ba2d, 196 words: low byte a signed row code, high byte 0 or 0xff (which side)
  const out = []; let bx = 0x62, cx = 0xc4, ax = (t + bx) & 0xffff; const al = () => ax & 0xff, setal = v => { ax = (ax & 0xff00) | (v & 0xff); };
  if (!((ax > 32767 ? ax - 65536 : ax) <= bx)) { bx = (-bx) & 0xffff; setal(al() + (bx & 0xff)); setal(al() + (bx & 0xff));
    for (;;) { setal(al() - 1); out.push(ax); if (s8(al()) <= s8(bx & 0xff)) break; if (--cx === 0) break; }
    bx = (-bx) & 0xffff; ax = bx; cx--; }
  for (;;) { out.push(ax); setal(al() - 1); if (al() & 0x80) break; if (--cx === 0) return out; }
  if (--cx <= 0) return out; ax = (-ax) & 0xffff;
  for (;;) { out.push(ax); setal(al() + 1); if (s8(al()) > s8(bx & 0xff)) break; if (--cx === 0) return out; }
  if (--cx <= 0) return out; setal(-s8(al()));
  for (;;) { setal(al() + 1); out.push(ax); if (--cx === 0) return out; }
}
function globePixels(tilt) {   // per pixel: screen x, y, the MAP row entry, whether north, whether past the pole, the longitude offset
  const Gd = GLOBDATA, tt = globeTiltTable(tilt), out = [];
  const half = (start, neg, y0, dy) => { let i = start, li = 0;
    for (;;) { let g = Gd[i++]; if (g >= 0x80) return; let k = 0; const y = y0 + dy * li;
      for (;;) { const gg = neg ? -g : g, w = tt[98 + gg], north = (w >> 8) & 0x80, al = s8(w & 0xff), j = Math.abs(al), base = 0xcda + 200 * k;
        out.push(159 - k, y, Gd[base + j] >> 1, north ? 1 : 0, al < 0 ? 1 : 0, Gd[base + j + 100], 160 + k);
        k++; g = Gd[i++]; if (g >= 0x80) break; }
      li++; } };
  half(1, false, 79, -1); half(1 - s8(Gd[0]), true, 80, 1);
  return out;
}
function drawSphere(x, gl) {
  const M = MAPTEX.d, T = MAPTEX.t, rot = ((Math.round(gl.rot) % 398) + 398) % 398, F = Math.floor(((rot << 16) + 0x8000) / 0x18e);
  if (globePixTilt !== gl.tilt) { globePix = globePixels(gl.tilt); globePixTilt = gl.tilt; }
  // put back the clean background first, so the arrow drawn last frame leaves no trail around the planet's edge
  if (!x._globeBg) x._globeBg = x.getImageData(86, 12, 156, 126); else x.putImageData(x._globeBg, 86, 12);
  // in the results screen ([dd02] set) the land is coloured by who holds it: flags 0 the terrain (16 + height), 0x10/0x20 the Atreides reds (32 + height), 0x30 the Harkonnen blues (48 + height)
  const im = x.getImageData(96, 25, 128, 109), d = im.data, P = globePix, put = (px, py, b, mi) => { const v = b & 15, o = ((py - 25) * 128 + (px - 96)) * 4;
    let c = GLOBE_TERR[Math.max(0, Math.min(11, v - 4))];
    let held = false; if (gl.results) { const f = g.mapFlag(mi) ?? (M[mi] & 0x30); if (f) { c = FRESK_PAL[(f === 0x30 ? 48 : 32) + Math.max(4, v)]; held = true; } }
    const r = c[0], gg = c[1], bb = c[2], T = PLANET_TONE;
    if (held) { d[o] = r; d[o + 1] = gg; d[o + 2] = bb; } else { d[o] = T[0][0] * r + T[0][1]; d[o + 1] = T[1][0] * gg + T[1][1]; d[o + 2] = T[2][0] * bb + T[2][1]; } d[o + 3] = 255; };
  // the player's place (map row and column, as map_func reads them) for the blue arrow
  const s = here(), py = s.y, pw = T.getUint16(Math.min(98, Math.abs(py)) * 8 + 2), pcol = Math.round(2 * pw * ((g.st[s.o + 2] | g.st[s.o + 3] << 8) / 65536)) % (2 * pw);
  let best = null;
  for (let i = 0; i < P.length; i += 7) { const e = P[i + 2], off = T.getUint16(e * 8), wid = T.getUint16(e * 8 + 2), st = e === 0 ? rot : Math.floor(2 * wid * F / 65536) & 0xffff;
    const bx = P[i + 3] ? -off : off, ax = P[i + 4] ? wid - P[i + 5] : P[i + 5], n = 2 * wid; let L = st - ax; if (L < 0) L += n; let R = st + ax; if (R - n >= 0) R -= n;
    put(P[i], P[i + 1], M[25340 + bx + L], 25340 + bx + L); put(P[i + 6], P[i + 1], M[25340 + bx + R], 25340 + bx + R);
    const pk = (P[i + 1] * 320 + P[i]) * 2, pk2 = (P[i + 1] * 320 + P[i + 6]) * 2, sr = P[i + 3] ? -e : e; globePick[pk] = sr; globePick[pk + 1] = Math.round(L / n * 65536) & 0xffff; globePick[pk2] = sr; globePick[pk2 + 1] = Math.round(R / n * 65536) & 0xffff;
    const srow = P[i + 3] ? -e : e; if (Math.abs(srow - py) <= 1) for (const [px, c] of [[P[i], L], [P[i + 6], R]]) { const dc = Math.min(Math.abs(c - pcol), n - Math.abs(c - pcol)), dd = dc + 2 * Math.abs(srow - py); if (dd <= 3 && (!best || dd < best[2])) best = [px, P[i + 1], dd]; } }
  x.putImageData(im, 96, 25);
  if (best && !gl.results && globeArrow?.naturalWidth) x.drawImage(globeArrow, best[0], best[1] - globeArrow.height);   // draw_globe_cursor_at_dx_bx: ICONES sprite 0x36, its bottom-left corner on the place, drawn only on the side facing you
}
// The Globe to the Dune Map (bc81 the yellow rectangle: the globe turned home (ba9e), the view on Paul (5b5d), from the planet's centre (0xA0, 0x4F); bc64 a click on
// the planet: the view on the point clicked, from there). bc99: a box of 2 x 1 at the point grows 8 times, 4 pixels across and 2 down on each side, kept in
// (96, 15)-(234, 134) (DS:2440); each time its outline in colour 7 (draw_rect_outline; FRESK's palette leaves 0-15 at the VGA defaults: light grey) and, inside it,
// DNVGA's 2x2 block copy (entry 0x5A -> mode 0, file 0x3481): every 2 x 2 cell filled with one of its own pixels, the four in turn (offsets 0, 321, 1, 320
// at CS:2FB7) for 10 ticks of 5 ms. Then the map screen (5a3d)
async function globeZoom(px, py, view) {
  clearInterval(globeTimer); V.panelHover = null; const cv = V.globeCv;
  if (cv?.isConnected) { const x = cv.getContext('2d'), src = x.getImageData(0, 0, 320, 152).data, r = [px, py, px + 2, py + 1], OFF = [[0, 0], [1, 1], [1, 0], [0, 1]];
    for (let step = 0; step < 8; step++) {
      r[0] = Math.max(96, r[0] - 4); r[1] = Math.max(15, r[1] - 2); r[2] = Math.min(234, r[2] + 4); r[3] = Math.min(134, r[3] + 2);
      x.fillStyle = 'rgb(170,170,170)'; const [x0, y0, x1, y1] = [r[0], r[1], r[2] - 1, r[3] - 1];
      x.fillRect(x0, y0, x1 - x0 + 1, 1); x.fillRect(x0, y1, x1 - x0 + 1, 1); x.fillRect(x0, y0, 1, y1 - y0 + 1); x.fillRect(x1, y0, 1, y1 - y0 + 1);
      const ix = x0 + 1, iy = y0 + 1, bw = (x1 - ix) >> 1, bh = (y1 - iy) >> 1;
      if (bw > 0 && bh > 0) { const t0 = performance.now(); let n = 0;
        do { const [ox, oy] = OFF[n++ & 3], im = x.getImageData(ix, iy, bw * 2, bh * 2), d = im.data;
          for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { const so = ((iy + 2 * j + oy) * 320 + ix + 2 * i + ox) * 4;
            for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const o = ((2 * j + b) * bw * 2 + 2 * i + a) * 4; d[o] = src[so]; d[o + 1] = src[so + 1]; d[o + 2] = src[so + 2]; d[o + 3] = 255; } }
          x.putImageData(im, ix, iy); await new Promise(res => setTimeout(res, 12)); } while (performance.now() - t0 < 50); } } }
  if (V.kind !== 'globe') return;
  if (!view) { Object.assign(V.gl, globeHome()); view = paulMapPos(); }
  V.kind = 'map'; V.msg = ''; V.mp = { mode: 'idle', intro: false, view }; persist(); render();
}
/** seg000:407e get_map_position (5b5d sets the map window from it): at a place ([6] low byte 0x80) the place's x and y ([114E] +2, +4), else Paul's own x [4] and y [6] (its low byte, signed): the Dune Map opens centred where Paul is, in the desert too. */
function paulMapPos() { const st = g.st; if (st[6] === 0x80) { const d = g.w(0x114e); return { xw: g.w(d + 2), row: (g.w(d + 4) << 16) >> 16 }; } return { xw: g.w(4), row: st[6] << 24 >> 24 }; }
function globeHome() {   // set_globe_tilt_and_rotation: from the player's map position
  const { xw, row } = paulMapPos(); let t = row & 0xffff; if (t < 0x20) t = 0x20; if (t >= 0xffe0) t = 0xffe0;
  return { rot: (0x18e * xw) >>> 16, tilt: t > 32767 ? t - 65536 : t };
}
async function renderGlobe(sc) {
  sc.className = 'room'; V.bust = 9;   // in the real Globe screen the head-and-shoulders figure sits a little lower: its top is about 3 rows below the map screen's
  if (!globeArrow) { globeArrow = new Image(); globeArrow.src = fresh('assets/img/ICONES_054.png'); try { await globeArrow.decode(); } catch {} }
  await groundCanvas(); if (!GLOBDATA) GLOBDATA = new Uint8Array(await (await fetch(fresh('assets/map/GLOBDATA.bin'))).arrayBuffer());
  const gl = V.gl && V.gl.rot != null ? V.gl : (V.gl = { ...globeHome(), results: false, last: performance.now() });
  const [a, b] = await Promise.all([fresk(0), fresk(1)]);
  const cv = h('canvas', { class: 'pic', width: 320, height: 152 }), x = cv.getContext('2d'); x.imageSmoothingEnabled = false;
  x.fillStyle = 'rgb(14,20,46)'; x.fillRect(0, 0, 320, 152);
  if (gl.results) { x.drawImage(a, -98, 0); x.drawImage(b, 312, 0); await drawResults(x); }   // the side panels slid out to the edges (seg000:b8f3), then the texts and the legend
  else { x.drawImage(a, 0, 0); x.drawImage(b, 214, 0); }
  toneCanvas(x);   // the background, panels and texts in the real screen's tone (the planet is drawn after, in its own fitted colours)
  drawSphere(x, gl);
  if (gl.results) growBars(x, cv);
  clearInterval(globeTimer); globeTimer = setInterval(() => { if (!cv.isConnected) return clearInterval(globeTimer); const n = performance.now(); gl.rot = (gl.rot + (n - gl.last) / 1000 * 1.85) % 398; gl.last = n; drawSphere(x, gl); }, 120);   // one rotation step a frame: about 1.85 steps a second in your captures (a turn in 3.6 minutes)
  sc.append(cv); V.globeCv = cv;
  cv.style.cursor = gameCursor('arrow');   // (during a remark on the way out the pointer stays over the panel, which answers nothing)   // the arrow over the panels, the pointing hand over the planet
  // over the planet the pointing hand; in a band just outside its edge an arrow pointing that way, and a click there tilts or turns the globe like the panel's arrows
  const zone = ev => { const r = cv.getBoundingClientRect(), dx = ((ev.clientX - r.left) / r.width * 320 - 160) / 64, dy = ((ev.clientY - r.top) / r.height * 152 - 79.5) / 54.5, d = Math.hypot(dx, dy);
    return d <= 1 ? 'hand' : d > 1.45 ? 'arrow' : Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down'); };
  const setHover = on => { const v = on ? [COMMAND1[0xb5]] : null; if (!!V.panelHover !== !!v) { V.panelHover = v; panelRepaint?.(); } };
  V.panelHover = null;
  cv.addEventListener('mousemove', ev => { const z = zone(ev); cv.style.cursor = gameCursor(z); setHover(z === 'hand'); });
  cv.addEventListener('mouseleave', () => setHover(false));
  cv.addEventListener('click', ev => { const z = zone(ev); if (z === 'hand' || z === 'arrow') return; ev.stopImmediatePropagation();
    if (z === 'up') gl.tilt = Math.max(-98, gl.tilt - 8); else if (z === 'down') gl.tilt = Math.min(98, gl.tilt + 8); else if (z === 'left') gl.rot = (gl.rot + 398 - 32) % 398; else gl.rot = (gl.rot + 32) % 398;
    drawSphere(x, gl); });
  cv.addEventListener('click', ev => {   // clicking a place on the planet opens the Dune Map there
    const r = cv.getBoundingClientRect(), gx = Math.floor((ev.clientX - r.left) / r.width * 320), gy = Math.floor((ev.clientY - r.top) / r.height * 152), k = (gy * 320 + gx) * 2;
    if (gx < 0 || gx >= 320 || gy < 0 || gy >= 152 || globePick[k] === -999) return;
    globeZoom(gx, gy, { xw: globePick[k + 1] & 0xffff, row: globePick[k] }); });   // bc64: [197C]/[197E] = the point clicked (bd25), the zoom from there
  if (gl.results) cv.addEventListener('click', ev => { const r = cv.getBoundingClientRect(), gx = (ev.clientX - r.left) / r.width * 320, gy = (ev.clientY - r.top) / r.height * 152;
    if (((gx - 160) / 64) ** 2 + ((gy - 79.5) / 54.5) ** 2 > 1.45 ** 2) { gl.results = false; render(); } });
  const back = () => { V.globeExit = false; V.kind = V.globeBack && V.globeBack !== 'globe' ? V.globeBack : 'outside'; V.msg = ''; clearInterval(globeTimer); persist(); render(); };
  // DS:2048 (b941): EXIT GLOBE (bc81: the zoom to the Dune Map on Paul), SEE RESULTS / STANDARD VISION ([DD02] set: b961), LOAD GAME, SAVE GAME, EXIT GAME
  let cmds = [[COMMAND1[182], () => { if ((V.globeBack ?? 'map') === 'map') globeZoom(0xa0, 0x4f, null); else back(); }], [COMMAND1[gl.results ? 0xb1 : 0xb0], () => { gl.results = !gl.results; render(); }], [COMMAND1[179], () => { V.globeMenu = 'load'; render(); }],
    [COMMAND1[178], () => { V.globeMenu = 'save'; render(); }], [COMMAND1[186], () => { V.globeExit = true; render(); }]];   // b975 / 0e3e: EXIT GAME sets the menu DS:20B6 (with the flip)
  if (V.globeExit) cmds = [[COMMAND1[183], exitToDos], [COMMAND1[184], () => { V.globeExit = false; render(); }]];   // 20B6: YES I WANT TO EXIT GAME (003a) / NO I WISH TO CONTINUE (d2e2: back, with the flip)
  if (V.globeMenu) cmds = await slotMenu(V.globeMenu, () => { V.globeMenu = null; render(); });   // b28c / b29e: SAVE GAME / LOAD GAME's lists
  show(sc, cmds, h('div', {}, h('h4', {}, 'Globe'), h('div', {}, V.msg || 'The arrows tilt and turn the planet; the eagle turns it back to where you are; the yellow rectangle opens the map there.')));
}
// ---------- the results screen (SEE RESULTS on the Globe screen: seg000:be1d results_draw_text_and_icones, bed7 the figures, be57 the bars) ----------
const fpal = (i, k = 1) => { const c = FRESK_PAL[i]; return `rgb(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)})`; };
const tfpal = i => { const c = FRESK_PAL[i]; return `rgb(${globeTone(c).join(',')})`; };   // drawn after the tone pass
const lastDigit = t => { for (let j = t.length - 1; j >= 0; j--) if (t[j] >= '0' && t[j] <= '9') return j; return -1; };
function put3(t, v) {   // string_replace_number_ending_at_es_si: three places ending at the template's last digit, leading zeros blank
  const j = lastDigit(t); v = Math.min(999, v); const H = Math.floor(v / 100), T = Math.floor(v / 10) % 10, U = v % 10;
  const s3 = (H ? String(H) : ' ') + (H || T ? String(T) : ' ') + U; return t.slice(0, j - 2) + s3 + t.slice(j + 1);
}
function put5(t, v) {   // seg000:bf61: the last digit stays a 0 (the figure is in tens) and five places before it take the number
  const j = lastDigit(t); const s5 = String(Math.min(99999, v)).padStart(5, ' '); return t.slice(0, j - 5) + s5 + t.slice(j);
}
const ordinal = (t, n) => { const j = lastDigit(t), u = n % 10, tens = Math.floor(n / 10) % 10; return t.slice(0, j + 1) + (tens === 1 || u >= 4 ? 'th' : ['th', 'st', 'nd', 'rd'][u]) + t.slice(j + 3); };
function resultsFigures() {   // seg000:bed7 -> c02e (map_func + men) and bf26 (the trend marks)
  const st = g.st, M = MAPTEX.d, si = 0xc5f9 - 0x188 + 1; let all = 0, atr = 0;
  for (let i = 0; i < 0xc5f9; i++) { const f = g.mapFlag(i) ?? (M[i] & 0x30); if (f) { all++; if (f !== 0x30) atr++; } }
  const pct = n => { const f = Math.floor(n * 65536 / si) & 0xffff, p = f * 100; return Math.floor(p / 65536) + ((p & 0xffff) >= 0x8000 ? 1 : 0); };
  g.setw(0xa4, pct(all - atr)); g.setw(0xa2, pct(atr) + 1);
  const pr = Math.max(0, g.w(0xa0) + g.w(0x1172) - g.w(0x1170)); if (pr >= g.w(0xa6)) g.setw(0xa6, pr);
  let ac = 0, aa = 0; for (let o = 0x8aa; ; o += 27) { const n = st[o + 0x1a]; if (!(st[o + 3] & 0x20)) { if (st[o + 0x10] & 0x80) ac += n; else if (!(st[o + 3] & 0x80)) aa += n; } if (!st[o + 27]) break; }
  g.setw(0xac, ac & 0xffff); g.setw(0xaa, aa & 0xffff);
  const vals = [0xa4, 0xa2, 0xa8, 0xa6, 0xac, 0xaa].map(a => g.w(a)), day = g.w(2) & 0xfff0;
  vals.forEach((v, k) => { const old = g.w(0x115e + 2 * k); g.setw(0x115e + 2 * k, v); if (v !== old) st[0x116a + k] = v < old ? 2 : 1; else if (g.w(0x115c) !== day) st[0x116a + k] = 3; });
  g.setw(0x115c, day);
  return { vals, bars: [g.w(0xa4) / 2 + 1, g.w(0xa2) / 2 + 1, (g.w(0xa8) >> 4) + 1, (g.w(0xa6) >> 4) + 1, (g.w(0xac) >> 8) + 1, (g.w(0xaa) >> 8) + 1].map(v => Math.floor(v) & 255) };
}
let resultsBars = null; const barBins = {};
async function drawResults(x) {
  await Promise.all([55, 56, 57].map(async k => { if (!barBins[k]) barBins[k] = new Uint8Array(await (await fetch(fresh(`assets/panel/ICONES_0${k}.bin`))).arrayBuffer()); }));
  const [e, r] = await Promise.all([fresk(3), fresk(4)]); x.drawImage(e, 11, 124); x.drawImage(r, 11, 136);   // the legend (DS:2506): the eagle and the ram
  const F = resultsFigures(), [a4, a2, a8, a6, ac, aa] = F.vals; resultsBars = F.bars;
  // the tall font (DS:2482): the day and the charisma
  tallText(x, ordinal(put3(COMMAND1[193], shownDay()), shownDay()), 16, 6, fpal(253)); tallText(x, put3(COMMAND1[194], g.charisma >> 1), 216, 6, fpal(253));
  // the compact font (DS:2494): figure, x, y, colour (0x3f the Harkonnen blue, 0x25 the Atreides red, 0xfb the captions)
  [[put3(COMMAND1[195], a4), 20, 69, 63], [put3(COMMAND1[196], a2), 48, 69, 37], [COMMAND1[197], 8, 80, 251],
   [put5(COMMAND1[198], a8), 240, 60, 63], [put5(COMMAND1[199], a6), 272, 60, 37], [COMMAND1[200], 236, 71, 251],
   [put5(COMMAND1[201], ac), 240, 131, 63], [put5(COMMAND1[202], aa), 272, 131, 37], [COMMAND1[203], 236, 142, 251],
   [COMMAND1[174], 35, 125, 37], [COMMAND1[175], 35, 139, 63]].forEach(([t, px, py, c]) => smallText(x, t, px, py, fpal(c)));
}
function barSprite(x, k, px, py) {   // ICONES 0x37 / 0x38 (the blue and red slabs, 12x4) and 0x39 (12x12 of background colour, wiping above the bar)
  const b = barBins[k], w = 12; for (let i = 0; i < b.length; i++) { const v = b[i]; if (!v) continue; x.fillStyle = v === 240 ? `rgb(${globeTone([14, 20, 46]).join(',')})` : tfpal(v); x.fillRect(px + i % w, py + Math.floor(i / w), 1, 1); }
}
function growBars(x, cv) {   // one step a frame for each bar toward its figure (capped at 30), then the trend mark above it (seg000:be57)
  const at = [[26, 62], [54, 62], [252, 54], [280, 54], [252, 125], [280, 125]], cur = [0, 0, 0, 0, 0, 0], want = resultsBars.slice();
  const tm = setInterval(() => { if (!cv.isConnected) return clearInterval(tm); let busy = false;
    for (let k = 0; k < 6; k++) { if (cur[k] === want[k]) continue; busy = true; cur[k] += cur[k] < want[k] ? 1 : -1;
      const hgt = Math.min(30, cur[k]), [dx, by] = at[k], y = by - hgt; barSprite(x, 55 + (k & 1), dx, y); barSprite(x, 57, dx, y - 10);
      if (cur[k] === want[k]) { const m = g.st[0x116a + k]; if (m) smallText(x, String.fromCharCode(m), dx + 4, y - 10, tfpal(k & 1 ? 37 : 63)); } }
    if (!busy) clearInterval(tm); }, 50);
}
let globeCur = null;
async function globeCursor() {   // the blue arrow the pointer becomes over the globe (ICONES sprite 54)
  if (!globeCur) { const im = new Image(); im.src = fresh('assets/img/ICONES_054.png'); try { await im.decode(); } catch {} const c = document.createElement('canvas'); c.width = im.width * 3; c.height = Math.round(im.height * 3.6); const t = c.getContext('2d'); t.imageSmoothingEnabled = false; t.drawImage(im, 0, 0, c.width, c.height); globeCur = `url(${c.toDataURL()}) 0 0, default`; }
  return globeCur;
}
// the arrow keys scroll the Dune Map like the compass
if (!window.__mapKeys) { window.__mapKeys = true; addEventListener('keydown', e => { if ((V.kind !== 'map' && V.kind !== 'flight') || !V.mp || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '')) return;
  const d = { ArrowUp: [0, -48], ArrowDown: [0, 48], ArrowLeft: [-64, 0], ArrowRight: [64, 0] }[e.key]; if (!d) return; e.preventDefault(); if (V.kind === 'flight' && V.mp.cc) { const c = V.mp.cc; if (d[0]) c.xw = (c.xw + Math.sign(d[0]) * 4098) & 0xffff; if (d[1]) c.row = Math.max(-42, Math.min(42, c.row + Math.sign(d[1]) * 12)); } else if (V.mp.view) { const v = V.mp.view, m = V.mp.far ? 4 : 1; if (d[0]) v.xw = (v.xw + Math.sign(d[0]) * 4098 * m) & 0xffff; if (d[1]) v.row = Math.max(-75, Math.min(75, v.row + Math.sign(d[1]) * 12 * m)); } render(); }); }   // (zoomed out, steps 4 times as far)
// seg000:4340 -> ab4f: opening the cockpit plays voice 0x2BC of system speaker 0x19, the file PZ2BC (name by a8bc: 'P' + letter + 3 hex digits + 'I'
// on the map screen with [4] != 1, else 'O'; only the 'I' take exists); its text is phrase 0x57, the title typed on screen
function cockpitVoice() { playFile('PZ2BCI'); }
// SEE DUNE MAP (DS:220C -> 186b -> 5a1a -> 5a3d): the map and its panel drawn behind, the screen changed by transition 2 - no panel flip.
// transition 2 (DNVGA 2A68) is ported in lfsrDissolve (spiral): the scene area only; the panel changes at once
const openMap = () => lfsrDissolve(async () => { V.holdRender = true; try { go('map'); } finally { V.holdRender = false; } lastPanel = null; await render(); }, null, true);   // 5a3d: transition 2 (DNVGA 2A68)
function go(kind) { V.plan = false; if (kind === 'flight') cockpitVoice(); if (kind === 'map' && V.kind !== 'map') V.mapFrom = { kind: V.kind, desert: !!V.desert, view: V.view ?? 0, room: V.kind === 'cave' ? V.rec ?? 2 : 1 };
  if (kind === 'map' && (V.kind === 'cave' || V.kind === 'outside')) V.mp = null;   /* 5a3d / 5b5d: the map window is set from Paul's place each time it opens (a window kept from an earlier map or flight showed the old place after a landing) */ if (kind === 'flight' && V.mp) V.mp.cc = null; if (kind === 'outside') V.mode = null; V.kind = kind; V.sel = null; V.order = null; V.msg = ''; persist(); render(); if ((kind === 'outside' || kind === 'cave') && (V.bust ?? 10) < 10) setTimeout(() => animateBust(10), 300); }
// The head-and-shoulders figure at the top of the panel (seg000:17e6 / 181e): up most of the time, and it drops as the ornithopter takes off
let bustTimer = null, panelRepaint = null, panelHighlight = () => {};
function animateBust(to, done, ms = 110) {
  clearInterval(bustTimer); const step = to > (V.bust ?? 10) ? 1 : -1;
  if ((V.bust ?? 10) === to) return done?.();
  bustTimer = setInterval(() => { V.bust = (V.bust ?? 10) + step; panelRepaint?.(); if (V.bust === to) { clearInterval(bustTimer); done?.(); } }, ms);
}

function infoSietch(s) {
  const trs = troopsAt(s.k);
  return h('div', {}, h('h4', {}, s.name), h('div', { class: 'dim' }, `field: ${s.prospected ? 'spice density ' + s.density : 'unprospected'}` + (s.windtrap ? ' · water: wind-trap' : '')),   // (water and equipment only when there is some, as in the game)
    h('div', {}, companions().length ? 'Companions: ' + companions().map(n => PEOPLE[n]).join(', ') : 'Alone'),
    ...(Object.values(s.inv).some(n => n) ? [h('div', {}, 'Equipment here: ' + Object.entries(s.inv).filter(([, n]) => n).map(([a, n]) => `${n} ${a}`).join(', '))] : []),
    trs.length ? h('div', {}, 'Troops: ' + trs.map(t => `${t.id} (${t.rallied ? JOBS[t.nib] ?? 'job ' + t.nib : 'waiting'})`).join(', ')) : h('div', { class: 'dim' }, 'No troop here.'));
}

// ---------- the original control panel ----------
// the game's clock: 16 units of an hour and a half per day, unit 0 = 4.30 a.m. ... unit 9 = 6 p.m., unit 13 = midnight (COMMAND 278)
const isNight = () => g.hour >= 10 || g.hour === 0;
// The panel's 15 colours (240-254) come from the room's own sprite sheet (checked against 27 real captures: error 5-11 of 255): the palace room's
// sheet (POR, PROUGE, COMM, EQUI, CORR, SERRE), SIET1 in the caves, BUNK in fortress rooms; outdoors (and in the balcony) they are entries 224-238
// of the time-of-day palette.
const PALACE_SHEET = { 0: 'POR', 1: 'POR', 2: 'POR', 3: 'POR', 4: 'PROUGE', 5: 'COMM', 6: 'COMM', 7: 'COMM', 8: 'EQUI', 9: 'EQUI', 10: 'BALCON', 11: 'BALCON', 12: 'CORR', 13: 'CORR', 14: 'POR' };   // (14, the greenhouse, has no capture: brown-gold like the rest of the palace)
function panelPal() {
  let sheet = null; const K = V.kind === 'mixer' ? V.back : V.kind;
  if (K === 'cave') { const s = here(), area = areaOf(s), rec = area?.rooms[V.rec - 1]; sheet = s.k === 0 ? PALACE_SHEET[rec?.layout] : held(s) ? 'BUNK' : 'SIET1'; }
  // a vision: VIS defines colours 240-254 (and 0, 128-191), so the panel turns light blue; the colours it leaves (239, 255: the compass window)
  // keep the scene's
  if (V.notice?.vision) { const vis = PANELDATA.sheets.VIS, n = V.notice; V.notice = null; const base = panelPal(); V.notice = n; return base.map((c, i) => i >= 1 && i <= 15 ? vis[i] : c); }
  if (V.kind === 'book' || V.kind === 'notes') sheet = 'BOOK'; if (V.kind === 'map' || V.kind === 'globe') sheet = 'ONMAP';   // the map's blue panel   // the book keeps its own golden-brown panel at any hour
  const own = sheet && PANELDATA.sheets[sheet];
  if (own) return own;
  const p = SKY.palettes[skyPhase()]; return [[0, 0, 0], ...Array.from({ length: 15 }, (_, k) => [p[3 * (224 + k)], p[3 * (224 + k) + 1], p[3 * (224 + k) + 2]])];
}
const MOVES = [[/^(Forward|Enter the (palace|sietch|fortress))$/i, 'up'], [/^(Right|Turn right)$/i, 'right'], [/^(Back|Go outside|Leave)/i, 'down'], [/^(Left|Turn left)$/i, 'left']];
// The command list flips when it changes (seg000:d316 -> d280: 17 steps of the VGA driver's transition 0x18, 6 ticks = 30 ms apart; not while a
// video is open, [35A6]). The driver's step (DNVGA 32c1, effect table at 30F0) redraws the command area x 92-227, rows 159-199, as a squashed copy:
// the first nine steps (17..9) from the old menu, the last eight from the new, the rest filled with the panel colours 0xFE, 0xF2 and 0x08.
// FLIP[step][row - 159] = the source row drawn there, or minus the fill colour, or 0 (left alone): obtained by running the driver's own code in the
// emulator (unicorn) for each step.
const FLIP = [[-254,-254,-254,161,162,164,165,166,167,168,169,170,171,172,173,174,175,176,177,178,179,180,181,182,183,184,185,186,187,188,189,190,191,192,193,194,196,197,-8,-254,-254],[-254,-254,-254,-254,161,162,163,164,166,167,168,169,170,171,172,174,175,176,177,178,179,180,181,182,183,184,186,187,188,189,190,191,192,194,195,196,197,-8,-242,-254,-254],[-254,-254,-254,-254,-254,-254,162,163,164,165,167,168,169,170,172,173,174,175,177,178,179,180,181,183,184,185,186,188,189,190,191,193,194,195,196,-8,-242,-8,-254,-254,-254],[-254,-254,-254,-254,-254,-254,-254,-254,161,162,164,165,167,168,170,171,173,174,176,177,179,181,182,184,185,187,188,190,191,193,194,196,197,-8,-242,-8,-242,-254,-254,-254,-254],[-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,163,164,165,168,169,170,173,174,175,178,179,180,183,184,185,188,189,190,193,194,195,-8,-242,-8,-242,-8,-254,-254,-254,-254,-254],[-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,161,162,168,169,170,171,177,178,179,180,181,187,188,189,190,196,197,-8,-242,-8,-242,-8,-242,-254,-254,-254,-254,-254,-254],[-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,162,165,168,171,174,181,184,187,190,193,196,-8,-242,-8,-242,-8,-242,-8,-254,-254,-254,-254,-254,-254,-254,-254],[-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,162,168,184,190,196,-8,-242,-8,-242,-8,-242,-8,-242,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254],[-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-8,-242,-8,-242,-8,-242,-8,-242,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,0],[-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-242,-8,-242,-8,-242,-8,-242,-8,162,168,184,190,196,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254],[-254,-254,-254,-254,-254,-254,-254,-254,-8,-242,-8,-242,-8,-242,-8,162,165,168,171,174,181,184,187,190,193,196,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254],[-254,-254,-254,-254,-254,-254,-242,-8,-242,-8,-242,-8,161,162,168,169,170,171,177,178,179,180,181,187,188,189,190,196,197,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254],[-254,-254,-254,-254,-254,-8,-242,-8,-242,-8,163,164,165,168,169,170,173,174,175,178,179,180,183,184,185,188,189,190,193,194,195,-254,-254,-254,-254,-254,-254,-254,-254,-254,-254],[-254,-254,-254,-254,-242,-8,-242,-8,161,162,164,165,167,168,170,171,173,174,176,177,179,181,182,184,185,187,188,190,191,193,194,196,197,-254,-254,-254,-254,-254,-254,-254,-254],[-254,-254,-254,-8,-242,-8,162,163,164,165,167,168,169,170,172,173,174,175,177,178,179,180,181,183,184,185,186,188,189,190,191,193,194,195,196,-254,-254,-254,-254,-254,-254],[-254,-254,-242,-8,161,162,163,164,166,167,168,169,170,171,172,174,175,176,177,178,179,180,181,182,183,184,186,187,188,189,190,191,192,194,195,196,197,-254,-254,-254,-254],[-254,-254,-8,161,162,164,165,166,167,168,169,170,171,172,173,174,175,176,177,178,179,180,181,182,183,184,185,186,187,188,189,190,191,192,193,194,196,197,-254,-254,-254]];
let lastPanel = null, mapMainSnap = null, blinkT0 = null;
// The game's menu tables (DS) behind each of our panel states, for the flip rule (seg000:d316 / d280, docs/ENGINE.md section 1).
const FLIPMENU = new Set(['20a2', '20b6', '2012', '1f92', '1f9e', '212e', '20e6', '210a', '215a', '1ffe', '206a', '208a', '1fc2', '1ff2', '1f7e', '21f4m', 'book']);   // 'book': opened with d33a (af26-af40: no flip), closed with d2e2 (aeaf -> aeb4: flip back), so it flips only when it is left
function menuId(prev) {
  if (V.kind === 'gameover') return '20a2';   // 0e38
  if (V.script) return '2220';
  if (V.mirror) return '20c2';
  if (V.kind === 'globe') return V.globeExit ? '20b6' : 'globe';   // 0e3e: the exit question is a flip menu
  if (V.kind === 'book') return 'book';
  if (V.kind === 'mixer') return V.mix?.menu === 'cd' ? '206a' : '21f4m';   // a429 (d32f) / ac8d (206A)
  if (V.kind === 'zonewarn') return '1f9e';   // 3669
  if (V.kind === 'spotted') return '1f92';   // 3562
  if (V.plan) return '2012';   // 1944
  if (V.comm && !V.comm.roomMenu) return V.comm.stage === 'list' ? '1fc2' : V.comm.stage === 'show' ? '1ff2' : prev ?? '1fc2';   // 289e / 298b; while the caller comes and goes no menu is set
  if (V.conv) return V.conv.menu ? '1ffe' : '1f7e';   // a258 / 911a + 94da
  if (V.kind === 'map') { const m = V.mp?.mode; return m === 'troop' ? '210a' : m === 'occ' ? '215a' : m === 'equip' ? '2012' : m === 'move' || m === 'contact' ? '212e' : m === 'siet' || m === 'worm' ? '20e6' : '8819'; }   // 7841 / 6a28 / 7cc6 / 807f, 430e / 600b
  if (V.kind === 'flying' || V.kind === 'flight') return 'flight';
  return '1f0e';
}   // the Dune Map's main menu as last drawn: a place picked puts it back at once, then flips from it (seg000:7b36, 5fb0 -> 6003 -> d323)
function flipPanel(cv, oldC, newC, pal, done) {
  const S = 3, R = y => Math.round((y - 152 + PANEL.top) * 3.6), p3 = crt && P3_OK, fills = {};
  const fillC = k => fills[k] ??= (() => { const c = document.createElement('canvas'); c.width = c.height = 1; const fx = c.getContext('2d'), col = k === 8 ? PANELDATA.pers[8] : (pal[k - 239] ?? [0, 0, 0]); fx.fillStyle = `rgb(${col.join(',')})`; fx.fillRect(0, 0, 1, 1); return p3 ? crtCanvas(c) : c; })();
  const x = cv.getContext('2d'); let step = 0;
  const frame = () => { if (!cv.isConnected) return done(); const src = 17 - step >= 9 ? oldC : newC; x.drawImage(newC, 0, 0);
    FLIP[step].forEach((v, i) => { const y = 159 + i, d0 = R(y), d1 = R(y + 1); if (!v) return;
      if (v > 0) x.drawImage(src, 92 * S, R(v), 136 * S, R(v + 1) - R(v), 92 * S, d0, 136 * S, d1 - d0); else x.drawImage(fillC(-v), 0, 0, 1, 1, 92 * S, d0, 136 * S, d1 - d0); });
    if (++step < 17) setTimeout(frame, 30); else done(); };
  // only the command area flips (x 92-227, rows 159-199): the rest of the panel (the compass's arrows, the book, the date) is the new one from the start
  x.drawImage(newC, 0, 0); x.drawImage(oldC, 92 * S, R(159), 136 * S, R(200) - R(159), 92 * S, R(159), 136 * S, R(200) - R(159)); setTimeout(frame, 0);   // the panel is put on the page after this returns: start on the next tick
}
// The VGA driver's transition 0x34 (DNCDPRG seg000:aef5 opening the book, b1fa / b228 around the book's clips -> transition c108 -> [3921] = DNVGA
// entry 0x51 (24e7) -> effect table CS:25A9 -> 2DC0): the whole screen (200 rows, panel included) goes black one pixel of every 4x4 cell at a time in
// the order of the table at CS:2FD7, 16 steps, then the new palette is set (0b0c) and the same 16 steps copy the new picture in; each step waits a
// VGA retrace, or 3 ticks without one (2572): 15 ms.
const DITHER = [[1, 1], [3, 0], [2, 3], [0, 2], [1, 0], [3, 2], [0, 0], [2, 1], [0, 3], [3, 1], [1, 2], [3, 3], [2, 2], [0, 1], [1, 3], [2, 0]];   // (row, column) in the cell
// DNVGA transition 0x2A (CS:2EEA): one pixel of every 8x8 cell at a time, in the spiral of the table CS:2E66 (65 entries, row/column in the cell),
// read backwards to black (from the centre out), the new palette, then forwards for the new picture; 3 ticks (15 ms) a step
const SPIRAL8 = [[7,0],[7,1],[7,2],[7,3],[7,4],[7,5],[7,6],[7,7],[6,7],[5,7],[4,7],[3,7],[2,7],[1,7],[0,7],[0,6],[0,5],[0,4],[0,3],[0,2],[0,1],[0,0],[1,0],[1,0],[2,0],[3,0],[4,0],[5,0],[6,0],[6,1],[6,2],[6,3],[6,4],[6,5],[6,6],[5,6],[4,6],[3,6],[2,6],[1,6],[1,5],[1,4],[1,3],[1,2],[1,1],[2,1],[3,1],[4,1],[5,1],[5,2],[5,3],[5,4],[5,5],[4,5],[3,5],[2,5],[2,4],[2,3],[2,2],[3,2],[4,2],[4,3],[4,4],[3,4],[3,3]];
// DNVGA transition 4 (CS:3130; the mirror in and out, 0EA6 / 0EB9: AL = 4, DX = 0): the picture on the screen is squashed towards the middle line - each half's 76
// rows are taken from the source in groups, `al` rows copied, `ah` skipped (the table CS:30F0 by step) - and the bands left over are cleared; step 9 is black and
// swaps the source for the new picture, which then opens the same way: steps 17 down to 1, one every 6 ticks (30 ms). MODEL: the squash is the browser's scaleY on the
// scene (the game drops rows).
const TV4 = [null, [17, 1], [7, 1], [4, 1], [2, 1], [3, 2], [4, 5], [1, 2], [1, 5], null, [1, 5], [1, 2], [4, 5], [3, 2], [2, 1], [4, 1], [7, 1], [17, 1]];
const tvRows = (al, ah) => { let dx = 76, n = 0, a = al; for (;;) { if (--dx < 0) break; n++; if (--a) continue; dx -= ah; if (dx <= 0) break; a = al; } return n; };   // 3193-31b9
async function tvCollapse(change) { inputLock++; try { return await tvCollapse_(...arguments); } finally { inputLock--; } }
async function tvCollapse_(change) {
  const sleep = ms => new Promise(r => setTimeout(r, ms)), el = () => document.getElementById('scene');
  const set = f => { const e = el(); if (!e) return; e.style.transformOrigin = '50% 50%'; e.style.transform = f >= 1 ? '' : `scaleY(${Math.max(f, 0.001)})`; e.style.visibility = f > 0 ? '' : 'hidden'; };
  for (let cl = 17; cl >= 1; cl--) {
    if (cl === 9) { set(0); await change(); set(0); await sleep(30); continue; }   // 311A: black, then the new picture is the source
    const [al, ah] = TV4[cl]; set(2 * tvRows(al, ah) / 152); await sleep(30);   // 253D: 6 ticks a step
  }
  const e = el(); if (e) { e.style.transform = ''; e.style.visibility = ''; e.style.transformOrigin = ''; }
}

// DNVGA transition 8 (CS:2A15, table CS:25A9 entry al/2): the new picture is copied onto the old one pixel by pixel in the order of a 15-bit shift register
// (cx >>= 1, a carry xors 0x4400; period 32767), 150 states per timer tick of 5 ms (about 1.1 s), each state copying the offset cx and cx + 0x7FFF (the second
// only inside the picture, 320 x 152). Where the pictures are the same nothing seems to change: the caller on the comms screen materialises and goes the same way.
// the scene's pictures in the order the screen stacks them (z-index, then page order): a copy painted in page order put the room's figures over the
// comm screen (z 5) or a head (z 2) - Duncan's whole figure over the shipment's space scene for the length of each transition
function stackOrder(sc) { const z = n => { for (let e = n; e && e !== sc; e = e.parentElement) { const v = parseInt(getComputedStyle(e).zIndex, 10); if (!isNaN(v)) return v; } return 0; };
  return [...sc.querySelectorAll('img, canvas')].map((n, i) => [z(n), i, n]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(e => e[2]); }
const SHOT_CS = P3_OK ? { colorSpace: 'display-p3' } : undefined;   // the transitions' copies of the screen
function sceneShot() {
  const sc = document.getElementById('scene'); if (!sc) return null;
  // the picture as it is seen, the CRT look included: with Display-P3 the pictures carry it (p3c) and the copy is kept in that colour space (so a
  // view without the look, the map's, converts into it too); otherwise the CSS filter is baked into the copy
  const filt = sc.classList.contains('crt') && !sc.classList.contains('p3');
  const src = h('canvas', { width: 320, height: 152 }), sx = src.getContext('2d', SHOT_CS); sx.imageSmoothingEnabled = false; if (filt) sx.filter = 'url(#crt)';
  const B = sc.getBoundingClientRect(), R = { left: B.left + sc.clientLeft, top: B.top + sc.clientTop, width: sc.clientWidth, height: sc.clientHeight }, kx = 320 / R.width, ky = 152 / R.height;
  for (const n of stackOrder(sc)) { if (n.style.zIndex === '7' || getComputedStyle(n).visibility === 'hidden' || getComputedStyle(n).display === 'none') continue;
    const r = n.getBoundingClientRect(); if (!r.width || !r.height) continue;
    sx.filter = filt && (n.tagName === 'IMG' || n.classList.contains('pic')) ? 'url(#crt)' : 'none';   // (the look is on the pictures, as the CSS has it)
    // a figure at a mirrored marker (flag 0x20, drawSlots) is turned by CSS: drawImage knows nothing of it, so the copy has to turn it too, or a mirrored person
    // shows the other way round for the length of every transition (Thufir as the shipment's scene starts and ends)
    const x = (r.left - R.left) * kx, y = (r.top - R.top) * ky, w = r.width * kx, hh = r.height * ky, mir = n.style.transform === 'scaleX(-1)';
    try { if (mir) { sx.save(); sx.translate(x + w, y); sx.scale(-1, 1); sx.drawImage(n, 0, 0, w, hh); sx.restore(); } else sx.drawImage(n, x, y, w, hh); } catch { if (mir) sx.restore(); } }
  return sx.getImageData(0, 0, 320, 152);
}
async function lfsrDissolve(change, sound, spiral = false) { inputLock++; try { return await lfsrDissolve_(...arguments); } finally { inputLock--; } }
async function lfsrDissolve_(change, sound, spiral = false) {
  const old = sceneShot(); if (!old || !document.getElementById('scene')) return change();
  const cv = h('canvas', { width: 320, height: 152, style: 'position:fixed;z-index:9000;image-rendering:pixelated;pointer-events:none' }), cx = cv.getContext('2d', SHOT_CS);
  const place = () => { const e = document.getElementById('scene'); if (!e) return; const b = e.getBoundingClientRect(); Object.assign(cv.style, { left: b.left + e.clientLeft + 'px', top: b.top + e.clientTop + 'px', width: e.clientWidth + 'px', height: e.clientHeight + 'px' }); };
  cx.putImageData(old, 0, 0); place(); document.body.append(cv);   // the old picture stays over the screen while the new one is drawn under it (a fixed layer: renders replace the scene)
  const T0 = performance.now(); await change(); if (!document.getElementById('scene')) { cv.remove(); return; }
  cv.style.visibility = 'hidden'; const now = sceneShot(); cv.style.visibility = ''; place(); if (!now) { cv.remove(); return; }
  if (window.__dbg) (window.__dbg.t ??= []).push(['change', Math.round(performance.now() - T0)]); sound?.();
  const out = old, N = 320 * 152; let reg = 1, done = 0; const t0 = performance.now(), total = 32767;
  // transition 2 (DNVGA 2A68, the map screen): 8 x 4 blocks from the block at (156, 74) in runs that turn round it (right 1, down 2, then left, up n; right, down n + 1 ...
  // up to 37), one run at least every timer tick: the copy at 2AB0 steps di by 1280 + ax (ax = -1272 right, 0 down, -1288 left, -2560 up)
  const runs = []; if (spiral) { let di = 74 * 320 + 156; const run = (len, ax) => { const bl = []; for (let k = 0; k < len; k++) { bl.push(di); di += 1280 + ax; } runs.push(bl); };
    run(1, -1272); run(2, 0); let dx = 2; for (;;) { di += -1288; run(dx, -1288); di -= 1272; run(dx, -2560); di += 0x508; dx++; run(dx, -1272); di += 0x4f8; run(dx, 0); dx++; if (dx >= 0x26) break; } }
  const block = di => { if (di < 0 || di >= N) return; const x0 = di % 320, y0 = (di / 320) | 0; for (let yy = y0; yy < Math.min(152, y0 + 4); yy++) for (let xx = x0; xx < Math.min(320, x0 + 8); xx++) { const q = (yy * 320 + xx) * 4; for (let k = 0; k < 4; k++) out.data[q + k] = now.data[q + k]; } };
  if (spiral) { await new Promise(res => { const tick = () => { const to = Math.floor((performance.now() - t0) / 5) + 1; while (done < to && done < runs.length) runs[done++].forEach(block); cx.putImageData(out, 0, 0); if (done >= runs.length) res(); else requestAnimationFrame(tick); }; tick(); }); cv.remove(); return; }
  const step = to => { while (done < to && done < total) { for (const p of [reg, reg + 0x7fff]) if (p < N) for (let k = 0; k < 4; k++) out.data[p * 4 + k] = now.data[p * 4 + k]; const c = reg & 1; reg >>= 1; if (c) reg ^= 0x4400; done++; } cx.putImageData(out, 0, 0); };
  await new Promise(res => { const tick = () => { step(Math.floor((performance.now() - t0) / 5) * 150); if (done >= total) res(); else requestAnimationFrame(tick); }; tick(); });
  if (window.__dbg) window.__dbg.t.push(['effect', Math.round(performance.now() - t0)]);
  cv.remove();
}
async function dissolve(change, spiral = false) { inputLock++; try { return await dissolve_(...arguments); } finally { inputLock--; } }
async function dissolve_(change, spiral = false) {
  if (spiral === 4) return tvCollapse(change);
  const area = () => { const a = document.getElementById('scene')?.getBoundingClientRect(), b = document.querySelector('canvas.origpanel')?.getBoundingClientRect();
    return a ? { left: a.left, top: a.top, width: a.width, height: (b ? b.bottom : a.bottom) - a.top } : null; };
  const r0 = area(); if (!r0) return change();
  const cv = h('canvas', { width: 320, height: 200, style: `position:fixed;z-index:9000;pointer-events:none;image-rendering:pixelated;left:${r0.left}px;top:${r0.top}px;width:${r0.width}px;height:${r0.height}px` });
  const x = cv.getContext('2d'), img = x.createImageData(320, 200), px = new Uint32Array(img.data.buffer), sleep = () => new Promise(r => setTimeout(r, 15));
  const T = spiral ? SPIRAL8 : DITHER, n = spiral ? 8 : 4;
  const set = (k, v) => { const [dy, dx] = T[k]; for (let y = dy; y < 200; y += n) for (let xx = dx; xx < 320; xx += n) px[y * 320 + xx] = v; x.putImageData(img, 0, 0); };
  document.body.append(cv);
  for (let i = 0; i < T.length; i++) { set(spiral ? T.length - 1 - i : i, 0xff000000); await sleep(); }   // to black
  await change(); const r1 = area(); if (r1) Object.assign(cv.style, { left: r1.left + 'px', top: r1.top + 'px', width: r1.width + 'px', height: r1.height + 'px' });
  for (let k = 0; k < T.length; k++) { set(k, 0); await sleep(); }            // the new picture in
  cv.remove();
}
function origPanel(cmds0) {
  const pal = panelPal(), night = isNight();
  const dirs = {}, plain = [];
  for (const c of cmds0) { const m = V.kind === 'flying' ? null : MOVES.find(([re]) => re.test(c[0])); if (m && !c[2] && !dirs[m[1]]) dirs[m[1]] = c; else plain.push(c); }
  // a message up (a vision, or said at once): the compass keeps the view's arrows (the user's capture); a click on one is just a click, which ends
  // the vision's wait (wait_interruptable)
  if (V.notice) { for (const k of Object.keys(dirs)) delete dirs[k]; for (const k of V.lastDirKeys ?? []) dirs[k] = ['', () => V.visionClose?.()]; }
  if (V.kind === 'outside' && !V.conv && !V.notice) {   // seg000:3f27: the arrows follow the place's first room record (exit 0x80+: out into the desert that way), and in the open each is a step
    const s0 = here(), rec1 = areaOf(s0)?.rooms[0];
    for (const [d, bp] of [['up', 1], ['right', 2], ['down', 3], ['left', 4]]) {
      if (V.desert) { dirs[d] = ['Walk', () => outsideArrow(bp)]; continue; }
      const ex = rec1?.neighbours[d] ?? 0;
      if (ex & 0x80) dirs[d] = ['Out into the desert', () => outsideArrow(bp)];
      else if (!ex) delete dirs[d];
    }
  }
  if (V.plan) { for (const k of Object.keys(dirs)) delete dirs[k]; }   // the plan shows only Done
  // a conversation keeps the room's compass (DS:1C84-1CAE stay active): a click ends the talk and moves (3f27: the voice stopped at 3f2e)
  if (V.conv && !V.notice && (V.kind === 'outside' || V.kind === 'cave') && V.lastDirs?.room === `${V.kind}|${V.k}|${V.rec}|${V.desert}`) for (const [k, c] of Object.entries(V.lastDirs.dirs)) if (!dirs[k]) dirs[k] = [c[0], () => { stopVoice(); V.conv = null; c[1](); }];
  if (!V.notice && !V.conv && (V.kind === 'outside' || V.kind === 'cave')) V.lastDirs = { room: `${V.kind}|${V.k}|${V.rec}|${V.desert}`, dirs: { ...dirs } };
  if (!V.notice && (V.kind === 'outside' || V.kind === 'cave')) V.lastDirKeys = Object.keys(dirs);
  let items = plain.map(c => ({ label: c[0], fn: c[1], dis: !!c[2], raw: c[0] }));
  if (!V.conv) {
    // the original's command list: the game's own strings, in its order: SEE DUNE MAP, TAKE AN ORNITHOPTER, Mixer Panel, then the people, then the rest
    const nameN = t => PEOPLE.findIndex(p => p === t);
    items = items.map(it => {
      let m;
      if (it.raw === 'See Dune map') return { ...it, label: COMMAND1[151], key: 0 };
      // 2efb: the room's own lines straight after SEE DUNE MAP (2f69: room 8's messages, DS:21E8; 2f9e: room 9's LOOK AT MIRROR, DS:21F0)
      if (it.raw === COMMAND1[0x98]) return { ...it, key: 0.5 };
      if (it.raw === 'View new messages') return { ...it, label: COMMAND1[0xd6], key: 0.5 };   // DS:21E8: the game's own strings (COMMAND1 0xD6 / 0xD7)
      if (it.raw === 'Messages already seen') return { ...it, label: COMMAND1[0xd7], key: 0.5 };
      if (it.raw === 'Massive attack') return { ...it, label: COMMAND1[0x99], key: 0.6 };   // DS:2218: MASSIVE ATTACK, FIGHT FOR A WHOLE DAY
      if (it.raw === 'Fight for a whole day') return { ...it, label: COMMAND1[0x9a], key: 0.7 };
      if (it.raw === 'Call a worm') return { ...it, label: COMMAND1[167], key: 1 };
      if (it.raw === 'Take an ornithopter') return { ...it, label: COMMAND1[166], dis: it.dis, key: 1 };   // available at night too: the real game flies at night (ref_c06, PLAYBOOK A1: lit outside Carthag-Tuek in the purple night)
      // 2fc6: WAIT FOR EVENING while the hour ([2] & 15) is below 0x0B, else WAIT FOR MORNING. 0f48 / 0f67: evening runs to hour 0x0C, morning to hour 0 of
      // the next day; close to it (evening from below 2, morning below 0x0D) the sky first fades to the hour two on (0fb2: the hour's palette); the hours
      // pass with their updates (0fd9), then the view comes back through transition 0x2A (0fa7 -> 189a)
      if (it.raw === 'Wait one hour') { const morning = g.hour >= 0x0b; return { raw: 'Wait one hour', label: COMMAND1[morning ? 165 : 164], dis: false, key: V.desert ? 1.5 : 9, fn: async () => {
        const h0 = g.hour; if (!morning && h0 >= 0x0c) return; let n = morning ? 16 - h0 : 0x0c - h0;
        V.blocked = true; try {
          if (morning ? h0 < 0x0d : h0 < 2) { g.advanceHours(2); n -= 2; persist(); await render(); }   /* 0fb2: [46d7] is 0, so the palette of the hour two on is set at once (398c), no fade, no pause */
          await dissolve(async () => { g.advanceHours(n); persist(); await render(); }, true);
        } finally { V.blocked = false; } } }; }
      if ((m = /^Talk to (.+)$/.exec(it.raw)) && nameN(m[1]) >= 0) return { ...it, label: COMMAND1[119 + nameN(m[1])], key: 3 };
      const ci = COMMAND1.indexOf(it.raw);   // a troop leader's row (0x83-0x8F: captain, Fremen, chiefs, prospector chief) is one of the people too
      return { ...it, key: it.raw === 'Smuggler' || ci >= 0x83 && ci <= 0x8e ? 3 : 5 };
    });
    if (V.kind === 'outside' && !V.desert) items = items.filter(it => it.raw !== 'Wait one hour');   // waiting is offered out in the desert, not at the entrance
    if (V.kind === 'outside' && !V.notice && !V.script && !V.picture) for (const n of companions()) if (!items.some(it => it.label === COMMAND1[119 + n])) items.push({ label: COMMAND1[119 + n], fn: () => talk({ id: n, name: PEOPLE[n] }), dis: false, key: 4 });
    // 2efb -> 2fa3: Mixer Panel (DS:21F4) ends the room's own menu only - not a talk's, a scene's, a notice's or the messages' (comms room)
    if (!V.plan && !V.notice && !V.conv && !V.script && !V.mirror && (!V.comm || V.comm.roomMenu) && V.kind !== 'book' && V.kind !== 'notes' && V.kind !== 'mixer' && V.kind !== 'map' && V.kind !== 'flight' && V.kind !== 'flying' && V.kind !== 'globe' && V.kind !== 'zonewarn' && V.kind !== 'spotted' && V.kind !== 'gameover') items.push({ label: R.aids() ? 'Options' : COMMAND1[157], fn: () => { mixBg = snapScene(); V.back = V.kind; V.kind = 'mixer'; V.msg = ''; render(); animateBust(0, null, 40); }, dis: false, key: 2 });
    if ((V.kind === 'outside' || V.kind === 'cave') && !V.plan && !V.notice && !V.script && !V.mirror && !V.comm && canCallDuncan()) items.push({ label: 'Answer the Emperor', fn: sendSpiceCall, dis: false, key: 1.5 });   // OURS (sendAnywhere)
    items = items.map((it, i) => ({ ...it, i })).sort((a, b) => (a.key - b.key) || (a.i - b.i));
  }
  const rest2 = items, lab = t => { const m = /^.+: (Talk to me|Come with me|Stay here)$/i.exec(t); return m ? COMMAND1[{ 'talk to me': 0x9e, 'come with me': 0x90, 'stay here': 0x91 }[m[1].toLowerCase()]] : /^What\?$/i.test(t) ? COMMAND1[0x94] : /^Stop talking$/i.test(t) ? COMMAND1[0x93] : t; };   // the game's own strings (" TALK TO ME ", " WHAT ? ", STOP TALKING...)
  const per = rest2.length > 5 ? 4 : 5, pages = Math.ceil(rest2.length / per), pg = (V.menuPage ?? 0) % Math.max(1, pages);
  const shown = rest2.slice(pg * per, pg * per + per).map(it => [it.label, it.fn, it.dis]), rows = shown.map(c => lab(c[0]));
  if (rest2.length > 5) rows.push(COMMAND1[159]);   // '  Others...' keeps its two leading spaces, as in the game
  const rest = rest2;
  const pics = boxes().map(p => p === 0xff ? null : p), cv = h('canvas', { class: 'origpanel' + (V.kind === 'book' ? ' bookpanel' : V.kind === 'globe' ? ' globepanel' : V.kind === 'map' ? ' mappanel' : ''), width: PANEL.w, height: PANEL.h });
  cv.style.cursor = gameCursor('arrow');   // the game's large white arrow over the panel on every screen   // the game's own arrow over its panel on the map screen
  let sel = null, rects = [];
  // while a line is being spoken the first row reads '   >>>>  TALK TO ME  <<<<' (COMMAND1 0x8F) and goes back to " TALK TO ME " when it ends
  const talkRow = shown.findIndex(c => /: Talk to me$/i.test(c[0])), speaking = () => !!voice && !voice.audio.paused && !voice.audio.ended || Date.now() < (V.talkUntil || 0);
  const hover = () => V.kind === 'globe' && V.panelHover ? V.panelHover : null;   // bc1f: over the planet the menu is DS:2062 (SEE MAP OF THIS AREA, highlighted, no action)
  const liveRows = () => hover() ?? (talkRow >= 0 && speaking() ? rows.map((r, k) => k === talkRow ? COMMAND1[0x8f] : r) : rows);
  if (talkRow >= 0 && speaking()) { const t = setInterval(() => { if (!cv.isConnected) return clearInterval(t); if (!speaking()) { clearInterval(t); paint(); } }, 150); }
  V.panelRunName = name => { const i = name == null ? -1 : rows.findIndex(r => r === name), c = i < 0 ? null : shown[i]; if (c && !c[2]) { V.menuPage = 0; c[1](); return true; } return false; };   // the row the pointer lights from the picture, run by a click
  V.panelSelName = name => { const i = name == null ? -1 : rows.findIndex(r => r === name); const ns = i < 0 ? null : i; if (ns !== sel) { sel = ns; paint(); } };   // d5dd: the row highlighted from outside the panel
  // 1771 -> 178e: a scene adds the frame task 'blink' (176b) every 0x64 ticks (500 ms at 200 Hz), which flips [4775] between 0 and 0xFF; while the scene
  // runs ([4774]) d515 highlights row [4775] - Continue... lit and unlit by turns - and nothing else (no hover). (Its phase at the scene's start: ours begins lit.)
  if (V.script) blinkT0 ??= Date.now(); else blinkT0 = null;
  const blinkRow = () => Math.floor((Date.now() - blinkT0) / 500) % 2 ? null : 0;
  if (V.script) { let was = blinkRow(); const t = setInterval(() => { if (!cv.isConnected || !V.script) return clearInterval(t); const b = blinkRow(); if (b !== was) { was = b; paint(); } }, 50); }
  const paint = () => { if (cv._flipping) return; rects = drawPanel(cv, { pal, rows: liveRows(), off: hover() ? [] : shown.map(c => !!c[2]), sel: hover() ? 0 : V.script ? blinkRow() : sel, day: panelDay(), night: isNight(), hour: g.hour, icons: pics, bust: V.bust ?? 10, scale: 3, crt, curl: V.kind === 'book' ? V.curl : 0, mark: V.kind === 'mixer' ? (V.mix?.menu === 'cd' ? (V.mix.shuffle ? 0 : 1) : V.mix?.menu === 'exit' ? null : V.mix?.music) : null, dot: (V.kind === 'mixer' ? V.back : V.kind) === 'cave' || V.kind === 'book', noRed: V.kind === 'book' || here()?.o !== 0x100,   // 3039-3056: the red dot (DS:1BDC) only in the palace's rooms ([114E] = 0x100)
    open: V.desert || (V.kind === 'outside' && here()?.area === 0x21), left: V.kind === 'book' ? 9 : V.kind === 'map' || V.kind === 'globe' ? 6 : 0, orniCompass: V.kind === 'flight', fly: V.kind === 'flying' ? (V.fly?.dir ? 'steer' : 'none') : null, globe: V.kind === 'globe', exits: V.kind === 'mixer' ? {} : Object.fromEntries(Object.keys(dirs).map(d => [d, true])) }); };
  // when the options change the new list appears at once, as in the game (no row-by-row redraw)
  const paint0 = paint;
  paint(); if (V.panelPtr && !hover() && !V.pendingLeave) { const [px, py] = V.panelPtr, i = rects.findIndex(([rx, ry, rw, rh], k) => rows[k] != null && px >= rx && px < rx + rw && py >= ry && py < ry + rh); if (i >= 0) { sel = i; paint(); } }   // the row under the pointer stays lit when the menu changes or flips (the user's recording: the original keeps the highlight until the pointer moves away)
  panelRepaint = () => { if (cv.isConnected) paint0(); };
  { const key = V.kind + '|' + rows.join('|'), copy = c => { const k = document.createElement('canvas'); k.width = c.width; k.height = c.height; k.getContext('2d').drawImage(c, 0, 0); return k; };
    // The game animates a menu change only through d280 (17 steps of transition 0x18, 6 ticks each), armed by d316 ([DCE6] |= 1, not while an HNM plays: [35A6]).
    // d316 is called by d323 / d32f / d2e2 and directly: talk start/end (911a, 29c1, 29e5), argue (a258), flight warnings (3562/3583/3669), the map's place,
    // troop and order menus and their returns (600b, 7841, 7cc6, 430e, 807f, 80a9, 5cda, 5cac, 5f8d), palace plan (1944, 18f7), mixer (a429, ac8d, ac78, acb4, aeb4),
    // load/save (b2b0, b385), game over / exit (0e38, 0e44). Menus set by d338 / d33a alone never flip: a room drawn anew (2dc4 clears [DCE6]; 2ec6/2ef8),
    // a scene or notice (1392/1399), the map's main menu (8819), the globe (af40, b95e, bc4a), the mirror (0f05).
    // The menu shown, by the game's own table, and whether the routine that sets it (or leaves it) goes through the flip:
    // FLIP: set by d323 / d32f, or left by its own handler through d2e2 (Done, Cancel, STOP TALKING, IGNORE WARNING ...; the DS tables at 2012-212E, 1F7E, 1FFE).
    // Not: 1F0E the room's menu (2ef8: d338), 2220 a scene's (2ec6), 20C2 the mirror's (0f05), 8819 the map's main menu, the globe's, the flight's (2fd7) -
    // a change between two of these, or within one (a person leaving the room, a row greyed), is drawn at once.
    const base = V.kind === 'mixer' || V.kind === 'book' ? V.back : V.kind === 'zonewarn' || V.kind === 'spotted' ? 'flying' : V.kind, place = [base, V.rec, here()?.o, V.view, !!V.desert].join('|'), notice = !!V.notice;
    const id = menuId(lastPanel?.id);
    // d280 plays only when armed (d316) and no HNM plays ([35A6]); a room drawn anew clears the flag (2dc4: [DCE6] = 0), so no flip across a change of place.
    // The menu changing to or from a FLIP menu is the routine's d316 + d280; V.forceFlip is the same menu set again by d323 (another troop: 7841; the talk menu
    // rebuilt after a rally: 961b -> 90bd -> 9652).
    const armed = lastPanel && lastPanel.place === place && notice === lastPanel.notice && !V.script && !lastPanel.script
      && ((id !== lastPanel.id && id !== 'book' && (FLIPMENU.has(id) || FLIPMENU.has(lastPanel.id))) || (V.forceFlip && lastPanel.key !== key));
    let old = armed ? copy(lastPanel.cv) : null; lastPanel = { key, id, cv, place, notice, kind: V.kind, script: !!V.script, mirror: !!V.mirror }; V.forceFlip = false;
    if (V.kind === 'map' && V.mp?.mode === 'idle' && !V.mp?.troop) mapMainSnap = copy(cv);
    if (V.flipFromMain) { V.flipFromMain = false; if (mapMainSnap) old = copy(mapMainSnap); }   // every place picked: the main menu back at once (7b36: [DCE6] = 0x80, no flip), then the flip to the place's menu
    if (old && !document.querySelector('#scene video')) { cv._flipping = true; flipPanel(cv, old, copy(cv), pal, () => { cv._flipping = false; if (cv.isConnected) paint(); }); } }
  panelHighlight = label => { if (!cv.isConnected) return; const i = shown.findIndex(c => c[0] === label), ns = i < 0 ? null : i; if (ns !== sel) { sel = ns; paint(); } };   // the scene lights a row as the game does (d50f)
  const at = e => { const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * PANEL.w, y = (e.clientY - r.top) / r.height * PANEL.h - PANEL.top; return [x, y]; };
  cv.addEventListener('mousemove', e => { const [x, y] = at(e); V.panelPtr = [x, y]; if (V.pendingLeave) return; const i = rects.findIndex(([rx, ry, rw, rh], k) => rows[k] != null && x >= rx && x < rx + rw && y >= ry && y < ry + rh); if (i !== sel) { sel = i < 0 ? null : i; paint(); } });
  cv.addEventListener('mouseleave', () => { V.panelPtr = null; sel = null; paint(); });
  if (V.kind === 'flying' && V.fly?.dir) {   // the steering arrows, repeated while held (flag 0x4000 of DS:1D80 / 1D9C; the repeat rate is not decoded: 0x14 ticks)
    let rep = 0; const stop = () => { clearInterval(rep); rep = 0; };
    cv.addEventListener('pointerdown', e => { const [x, y] = at(e); const d = y >= 20 && y < 30 ? (x >= 258 && x < 266 ? -4 : x >= 283 && x < 291 ? 4 : 0) : 0; if (!d) return; steer(d); stop(); rep = setInterval(() => steer(d), 100); });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) cv.addEventListener(ev, stop); }
  cv.addEventListener('click', e => {
    if (V.pendingReact) { const c = V.pendingReact; V.pendingReact = 0; V.msg = ''; if (c === 6) g.st[0xeb] = g.st[0xc9]; /* 2997 / 2993 -> 299d: the message put away, [EB] = the new ones left (Stilgar's reminder) */ if (reactAtSpot(c, here(), V.kind === 'cave' ? V.rec ?? 2 : 1)) { persist(); render(); return; } }
    const [x, y] = at(e);
    const i = rects.findIndex(([rx, ry, rw, rh], k) => rows[k] != null && x >= rx && x < rx + rw && y >= ry && y < ry + rh);
    if (i >= 0 && hover()) return;
    if (i >= 0) { if (rest.length > 5 && i === rows.length - 1) { V.menuPage = (pg + 1) % pages; return render(); } const c = shown[i]; if (c && !c[2]) { V.menuPage = 0; c[1](); } return; }
    if (V.kind === 'map' && x >= 18 && x < 70 && y >= 5 && y < 44) { V.globeBack = V.kind; V.menuPage = 0; go('globe'); return; }   // the planet in the map's left piece opens the big Globe screen
    if (V.kind === 'globe') { const gl = V.gl, r = (x0, y0, x1, y1) => x >= x0 && x < x1 && y >= y0 - 152 && y < y1 - 152;   // the Globe panel's elements (DS:1dc6, screen rows; panel row = screen row - 152)
      if (r(0x26, 0x9f, 0x36, 0xac)) gl.tilt = Math.max(-98, gl.tilt - 8);   // up (b9b9): tilt 8 rows north
      else if (r(0x26, 0xb7, 0x36, 0xc7)) gl.tilt = Math.min(98, gl.tilt + 8);   // down (b9c0)
      else if (r(0x14, 0xa8, 0x25, 0xb9)) gl.rot = (gl.rot + 398 - 32) % 398;   // left (b9d3): turn 32 steps
      else if (r(0x36, 0xa8, 0x48, 0xb9)) gl.rot = (gl.rot + 32) % 398;   // right (b9cc)
      else if (r(0x24, 0xac, 0x39, 0xb6)) Object.assign(gl, globeHome());   // the eagle (ba9e): turn the globe back to the player's position
      else if (r(0x10a, 0xab, 0x11d, 0xb8)) { if (!gl.results) globeZoom(0xa0, 0x4f, null); }   // the yellow rectangle (bc81): the Dune Map at the player's position
      return; }
    if (V.kind === 'map' || V.kind === 'flight') {   // the map's compass: the four orange triangles (their places as drawn in panel.js)
      for (const [d, [rx, ry, rw, rh]] of Object.entries({ up: [266, 9, 19, 10], down: [266, 31, 19, 10], left: [255, 18, 11, 15], right: [284, 18, 11, 15] })) if (dirs[d] && x >= rx && x < rx + rw && y >= ry && y < ry + rh) { V.menuPage = 0; dirs[d][1](); return; }
    }
    // (in a conversation the compass still works: ui_click_move_room, 3f27, stops the voice (3f2e) and moves - the talk ends)
    for (const [d, [ax, ay]] of Object.entries(compassArrows(V.kind === 'cave'))) if (dirs[d] && x >= ax && x < ax + 11 && y >= ay && y < ay + 11) { V.menuPage = 0; dirs[d][1](); return; }
    if (V.kind === 'book' && x >= 4 && x < 90 && y >= 6 && y < 46) { const b = dirs[x < 38 ? 'left' : 'right']; if (b) b[1](); return; }   // turn the page by clicking the book: left half back, right half on
    if (V.kind !== 'book' && !V.conv && x >= 0 && x < 90 && y >= 4 && y < 29) { V.back = V.kind; V.topic = 0; V.pos = -1; V.msg = ''; animateBust(0, () => dissolve(() => { V.kind = 'book'; return render(); }), 40); return; }   // the head goes down first (aee1), then the dissolve (aef5);   // the head goes fully down and stays down while the book is open   // the head dips while the book opens   // the book icon
    if (V.kind === 'cave' && here().k === 0 && V.rec > 1 && x >= 266 && x < 283 && y >= 21 && y < 30) { V.plan = !V.plan; render(); return; }   // the red dot opens the palace plan
    const bx = [35, 58]; pics.forEach((p, k) => { if (p != null && x >= bx[k] && x < bx[k] + 20 && y >= 30 && y < 45) { const n = [...Array(14).keys()].find(q => g.st[0xfd8 + 16 * q + 14] === p); if (n != null) talk({ id: n, name: PEOPLE[n] }); } });
  });
  return cv;
}
function show(sc, cmds, info) {
  V.shownRows = cmds;
  const m = g.menTotals();
  const hud = h('div', { class: 'hud' }, h('span', {}, h('b', {}, `Day ${g.day}`), ` · hour ${g.hour} (${HOURNAME(g.hour)})`), h('span', {}, 'spice ', h('b', {}, fmt(g.spice)), ' kg'), h('span', {}, 'production ', h('b', {}, g.production())),
    g.st[0xbf] & 0x80 ? h('span', {}, 'Emperor ', h('b', {}, g.st[0xbf] & 0x10 ? `wants ${fmt(g.w(0xbc) * 10)} kg` + (g.day - 1 > g.w(0x118d) ? ` (${g.day - 1 - g.w(0x118d)}d late)` : ' today') : `next in ${g.st[0xcf]}d`)) : '',
    h('span', {}, 'men ', h('b', { class: 'r' }, fmt(m.atreides)), ' vs ', h('b', { class: 'bl' }, fmt(m.harkonnen))), h('span', {}, 'charisma ', h('b', {}, g.charisma >> 1)), h('span', {}, 'phase ', h('b', {}, g.phase)),
    h('button', { onclick: () => { origUI = !origUI; try { localStorage.setItem('dune.origui', origUI ? '1' : '0'); } catch {} render(); }, title: 'The original control panel or plain buttons' }, origUI ? 'Original panel: on' : 'Original panel: off'),
    h('button', { onclick: () => { clockOn = !clockOn; clockLast = performance.now(); try { localStorage.setItem('dune.clock', clockOn ? '1' : '0'); } catch {} render(); }, title: 'The game clock runs in real time, as in the original (a day is 16 minutes)' }, clockOn ? 'Clock: running' : 'Clock: stopped'),
    h('button', { onclick: () => { muted = !muted; try { localStorage.setItem('dune.mute', muted ? '1' : '0'); } catch {} if (musicAudio) musicAudio.volume = musicVol(); if (muted) stopVoice(); render(); }, title: 'Mute all sound (the page\'s own switch; the Mixer Panel keeps its settings)' }, muted ? 'Sound: off' : 'Sound: on'),
    h('button', { onclick: () => { crt = !crt; try { localStorage.setItem('dune.crt', crt ? '1' : '0'); } catch {} render(); }, title: 'Colours and scanlines like DOSBox\'s CRT shader' }, crt ? 'CRT look: on' : 'CRT look: off'),
    h('button', { onclick: () => { if (V.newArmed) { clearTimeout(V.newArmed); V.newArmed = 0; newGame(); } else { V.newArmed = setTimeout(() => { V.newArmed = 0; render(); }, 5000); render(); } }, title: 'Start again from day 1 (click twice)' }, V.newArmed ? 'Click again: new game' : 'New game'), h('button', { onclick: () => openingIntro(), title: 'The game\'s opening (a click or key ends it)' }, 'Intro'), h('button', { onclick: () => { if (V.kind !== 'globe') V.globeBack = V.kind; go('globe'); } }, 'Globe'), h('button', { onclick: () => { persist(); const n = saveSlot(); V.msg = n ? `Saved: ${n}` : 'Saved in this browser.'; render(); } }, 'Save'),
    h('select', { onchange: e => { const v = e.target.value; if (v.startsWith('web:')) loadSlot(+v.slice(4)); else if (v) start(v); } }, h('option', { value: '' }, 'Load…'),
      slots().length ? h('optgroup', { label: 'Your saves' }, slots().map(q => h('option', { value: 'web:' + q.id }, q.label))) : null,
      h('optgroup', { label: 'Game files' }, M.saves.map(n => h('option', { value: n }, n)))));
  if (V.mix?.subs === false && V.conv) sc.classList.add('nosubs');   // the Mixer Panel's subtitles switch
  const orig = origUI && sc.classList.contains('room') ? origPanel(cmds) : null;
  if (orig) sc.classList.add('origscene');   // the panel starts right under the picture, as in the game
  const panel = orig ? h('div', { class: 'panel orig' }, h('div', { class: 'origwrap' }, orig), h('div', { class: 'info' }, info ?? '')) : h('div', { class: 'panel' }, h('div', { class: 'cmds' }, partyBoxes(), cmds.map(([label, fn, dis]) => h('button', { onclick: fn, disabled: !!dis }, label))), h('div', { class: 'info' }, info ?? ''));
  const news = h('div', { class: 'news' }, g.log.slice(-8).reverse().map(l => h('div', {}, l)));
  if (V.kind === 'map' || V.kind === 'flight' || V.kind === 'globe') sc.classList.add('mapscene');   // drawn in the capture's own colours: no CRT filter
  else if (V.kind === 'book') sc.classList.add('bookscene');   // the book pages are shown as drawn, exactly as drawn (the CRT filter made them far darker than the real recording)
  else if (crt && sc.classList.contains('room')) { sc.classList.add('crt'); if (P3_OK) sc.classList.add('p3'); }
  // the game draws a picture whole into its back buffer and then shows it; ours is built of separate images, each loading on its own - a
  // figure could show for a few frames before the piece of the room drawn over it (the comm table over Thufir and Duncan as the shipment's
  // room is drawn again, a picture never loaded before). So the old picture stays up until every image of the new one has loaded (300 ms at
  // most), and a picture overtaken by a newer one is dropped
  const seq = V.showSeq = (V.showSeq ?? 0) + 1, p3 = crt && P3_OK && sc.classList.contains('room') && V.kind !== 'book' && V.kind !== 'map' && V.kind !== 'flight' && V.kind !== 'globe';
  const attach = () => { if (V.showSeq !== seq) return;
    root.replaceChildren(hud, sc, panel, news, dlogPanel());
    applyMusic();
    if (p3) for (const el of sc.querySelectorAll('img, canvas.pic:not(.p3c)')) p3Swap(el); };   // a talking head draws its own CRT picture (p3c) and animates: copying it froze it unseen
  const pending = [...sc.querySelectorAll('img')].filter(i => !i.complete);
  if (!pending.length) return attach();
  return Promise.race([Promise.all(pending.map(i => i.decode().catch(() => {}))), new Promise(r => setTimeout(r, 300))]).then(attach);
}

// ---------- the Fremen chief ----------
function chief(tr) {
  V.msg = tr.rallied ? `"My troop is settled in ${tr.at.name}. We've been doing ${JOBS[tr.nib]} for ${g.day - tr.startDay} days."` : `"We saw you coming from the other sietch."`;
  V.kind = 'chief'; V.sel = tr.i; render2chief(tr);
}
function render2chief(tr) {
  const s = tr.at, sc = h('div', { id: 'scene', class: 'room' }, h('img', { src: 'assets/rooms/' + roomImg(tr?.at ?? g.troop(V.sel).at) }), h('div', { class: 'cap' }, V.msg));
  let cmds;
  if (!tr.rallied) cmds = [['Rally me', () => { g.rally(tr.i); V.msg = '"Yes Muad\'Dib, I want to be part of your followers."'; render2chief(g.troop(tr.i)); }], ['Stop talking', () => { g.endTalk(tr.i); V.kind = 'cave'; V.msg = ''; render(); }]];
  else cmds = [['Give orders to troop', () => troopMenu(tr.i)], ['Stop talking', () => { g.endTalk(tr.i); V.kind = 'cave'; V.msg = ''; render(); }]];
  show(sc, cmds, infoTroop(tr));
}

// ---------- troops ----------
function infoTroop(t) {
  const stars = (v) => h('div', { class: 'bar' }, h('i', { style: `width:${Math.min(100, v)}%` }));
  return h('div', {}, h('h4', {}, `Troop ${t.id} · ${t.at?.name ?? '?'}`), h('div', {}, `${fmt(t.men)} men · motivation ${t.motivation}%`), stars(t.motivation),
    h('div', {}, `${skillName(t.abil[0])} in spice · ${skillName(t.abil[1])} in army · ${skillName(t.abil[2])} in other`),
    h('div', {}, t.moving ? `going to ${t.dest?.name}` : t.rallied ? `${JOBS[t.nib] ?? 'job ' + t.nib}, for ${g.day - t.startDay} days` : 'waiting to be rallied'),
    t.nib === 0 && t.rallied && !t.moving ? h('div', { class: 'dim' }, !t.at.prospected ? 'The area has to be prospected for spice before we start mining it.' : t.at.density <= 0 ? 'We\'ve extracted all of the spice that has been prospected.' : `Yield ${g.yieldOf(t)} per day (field density ${t.at.density}).`) : null);
}
function troopMenu(i) {
  const t = g.troop(i), s = t.at;
  V.sel = i;
  const sc = h('div', { id: 'scene', class: 'room' }, h('img', { src: 'assets/rooms/' + roomImg(s) }), h('div', { class: 'cap' }, V.msg || 'Awaiting your orders.'));
  const occ = (nib, label) => [label, () => { g.setJob(i, nib); V.msg = ({ 0: 'Ahh, spice.', 4: 'Ahh! There\'s nothing like military training.', 8: s.inv.bulbs ? 'We will start vegetation.' : 'We need bulbs to start vegetation.' }[nib]) ?? 'It shall be done.'; persist(); troopMenu(i); }, t.nib === nib];
  const cmds = [occ(0, 'Specialize in spice'), occ(4, 'Specialize in army'), occ(8, 'Specialize in ecology'),
    ['Modify equipment', () => equipment(i)], ['Move troop', () => { V.kind = 'map'; V.order = newOrder(t); V.msg = ''; V.overlay = true; render(); }], ['Back', () => { V.kind = 'cave'; V.msg = ''; render(); }]];
  show(sc, cmds, infoTroop(t));
}
// seg000:7bb9: a troop leader's remark: [23] = the topic, the line of person 0x0F (96f1: script entry 0x0F x 8 + 4) whose condition holds.
// 0x0C after its equipment changed (7d81: [3D] what it got, [3E] what it gave back, [3F] 0x40 for an ornithopter taken at Paul's place [1150]),
// 0x0E nothing found nearby ({8C} = the kind, [1203]), 0x0F it has everything.
function troopRemark(t, code, was, noSummary = false) {   // 7bb9 (noSummary: 7bbe, the summary already set by the caller)
  const st = g.st, o = t.o;
  if (code === 0x0c) { const now = st[o + 0x19], ch = now ^ was; st[0x3d] = now & ch; st[0x3e] = was & ch; st[0x3f] = (st[0x3d] & 0x40) && g.w(o + 4) === g.w(0x1150) ? 0x40 : 0; }
  if (!noSummary) g.troopSummary(o);   // 7bb9 -> 31f6: the troop's summary and its place's ([2F] the job, [3B] its kit, [53] the place's free kit) before the line is chosen
  st[0x23] = code; prep(st, 15);
  const line = lineFrom(st, g.dlg ? g.dlg.slice() : null, 15, 4)?.line; if (!line) return null;   // 7bd1 -> 96f1 -> 9f8b: mask 0x20, lines said once passed over
  const text = fmtText(line.text, st, t.at ? t.at.name.split('-') : ['', '']);
  V.lastRemark = { o, line };
  { const ev = []; speak(st, g.dlg, line, e => ev.push(e), a => g.lineAction(a, 15)); for (const e of ev) g.say(e); }   // 9f9e -> a05a: the line's whole action (1 / 2 / 7 the answer; 3 the prospectors' 'something you may find interesting' starts its event script, a1f7) and the said mark
  if (V.kind === 'map' && V.mp?.troop === t.i) { V.mp.infoText = text; V.msg = V.tip = ''; startVoice({ id: 15, troopO: t.o }, line); }   // 7bb9: said in the troop's box, with his voice
  else V.msg = V.tip = `Troop ${t.id} leader: "${text}"`;
  return line;
}
function equipment(i) {   // the plain-panel version of MODIFY EQUIPMENT (seg000:7cbb, 7e97, 7eb8): the troop's +19 bits against its place's free kit (7f27)
  const t = g.troop(i), s = t.at, o = t.o, has = b => !!(g.st[o + 0x19] & (0x80 >> b)), free = g.freeKit(s.o);
  const sc = h('div', { id: 'scene' }, h('div', { style: 'padding:24px;font-size:15px' }, h('h3', {}, `Equipment · troop ${t.id} · ${s.name}`),
    h('div', {}, 'Troop has: ' + (KIT.filter((k, b) => has(b)).join(', ') || 'none')),
    h('div', {}, 'Sietch (unused): ' + (free.map((n, b) => n ? `${n} ${KIT[b]}` : '').filter(Boolean).join(', ') || 'none'))));
  const cmds = [...KIT.flatMap((k, b) => has(b) ? [[`Give back ${k}`, () => { g.st[o + 0x19] &= ~(0x80 >> b); persist(); equipment(i); }]] : free[b] ? [[`Take ${k}`, () => { g.st[o + 0x19] |= 0x80 >> b; persist(); equipment(i); }]] : []),
    ['Done', () => { if ((g.st[o + 3] & 15) === 8) g.ecologyCheck(o); persist(); troopMenu(i); }]];
  show(sc, cmds, infoTroop(t));
}

// ---------- the Dune Map / flight map ----------
const BOUNDS = () => { const S = g.sietches; return { x0: Math.min(...S.map(s => s.x)) - 12, x1: Math.max(...S.map(s => s.x)) + 12, y0: Math.min(...S.map(s => s.y)) - 10, y1: Math.max(...S.map(s => s.y)) + 10 }; };
// Stage A of the map from the user's captures: the ground is the globe texture (MAP + TABLAT) in a stand-in palette (the real one is not found yet), sietches are the ONMAP "eyes" (122 grey, 127 brown),
// Harkonnen fortresses 123, troops the little soldiers; the boxes, menus and texts are the game's own (COMMAND1 76-111, 162, 225).
// The game's six mouse cursors (16x16, hot spot, '#' black, 'o' white, '.' clear), decoded from its data at DS:2584-26D8 (seg000:dc6a picks one: the arrow over the panel, the hand over the map, a direction arrow along the map's boundary)
const CURSORS = {"arrow":{"hot":[0,0],"rows":["##..............","#o#.............","#oo#............","#ooo#...........","#oooo#..........","#ooooo#.........","#oooooo#........","#ooooooo#.......","#oooooooo#......","#ooooo####......","#oo#oo#.........","#o#.#oo#........","##..#oo#........",".....#oo#.......",".....#oo#.......","......###......."]},"hand":{"hot":[1,0],"rows":["..##............",".#oo##..........",".##ooo#.........","...##oo##.......","....##ooo#......","..##oo#o#####...","..#o#oo#ooooo#..",".##oo##ooo#oo#..","#oo#oo####oooo#.","##oo####o#o#oo#.",".#####ooo#oooo##","..#ooooooo#oooo#","...#ooooooooooo#","....##ooo#ooooo#","......###oooooo#","........#oooooo#"]},"up":{"hot":[4,0],"rows":[".....#..........","....#o#.........","...#ooo#........","..#ooooo#.......",".#ooooooo#......","#ooooooooo#.....","####ooo####.....","...#ooo#........","...#####........","................","................","................","................","................","................","................"]},"right":{"hot":[4,2],"rows":["..##............","..#o#...........","..#oo#..........","###ooo#.........","#oooooo#........","#ooooooo#.......","#oooooo#........","###ooo#.........","..#oo#..........","..#o#...........","..##............","................","................","................","................","................"]},"down":{"hot":[4,0],"rows":["...#####........","...#ooo#........","####ooo####.....","#ooooooooo#.....",".#ooooooo#......","..#ooooo#.......","...#ooo#........","....#o#.........",".....#..........","................","................","................","................","................","................","................"]},"left":{"hot":[5,2],"rows":[".....##.........","....#o#.........","...#oo#.........","..#ooo###.......",".#oooooo#.......","#ooooooo#.......",".#oooooo#.......","..#ooo###.......","...#oo#.........","....#o#.........",".....##.........","................","................","................","................","................"]}};
const cursorCache = {};
function gameCursor(name, fallback = 'default') {
  if (!cursorCache[name]) { const C = CURSORS[name], cv = document.createElement('canvas'); cv.width = 48; cv.height = 58; const x = cv.getContext('2d');   // drawn 3 across and 3.6 down like the picture
    C.rows.forEach((row, j) => { for (let i = 0; i < 16; i++) { const c = row[i]; if (c === '.') continue; x.fillStyle = c === '#' ? '#000' : 'rgb(252,236,255)'; x.fillRect(i * 3, Math.round(j * 3.6), 3, Math.round((j + 1) * 3.6) - Math.round(j * 3.6)); } });
    cursorCache[name] = `url(${cv.toDataURL()}) ${C.hot[0] * 3} ${Math.round(C.hot[1] * 3.6)}, ${fallback}`; }
  return cursorCache[name];
}
const onmapImgs = {};
// OURS (switch hdSprites): the hqx 4x version of an ONMAP sprite (tools/build_hd.py -> assets/img/hd), or null when it has not been built
const onmapHDImgs = {};
async function onmapHD(k) { if (!(k in onmapHDImgs)) { const im = new Image(); im.src = fresh(`assets/img/hd/ONMAP_${String(k).padStart(3, '0')}.png`); try { await im.decode(); onmapHDImgs[k] = im; } catch { onmapHDImgs[k] = null; } } return onmapHDImgs[k]; }
async function onmap(k) { if (!onmapImgs[k]) { const im = new Image(); im.src = fresh(`assets/img/ONMAP_${String(k).padStart(3, '0')}.png`); try { await im.decode(); } catch {} onmapImgs[k] = im; } return onmapImgs[k]; }
let MAPTEX = null, groundCv = null; const portraits = {};
const MAP_POFF = 0, MAP_ROFF = 0;   // the texture needs no offset: fitted jointly on five of your captured frames (the unit x / 255 is the fraction round the planet, the signed unit y the latitude row, north half for negative), 0.43 correlation against 0.25 for the next best
const MAPX = 6.8, MAPY = 4.1;   // pixels per map unit across and down, measured on your map captures (palace, fort and Carthag-Tuek at known unit distances: 6.7-6.8 across, 4.0-4.3 down)
const WORLD = { w: 1734, h: 688 };   // the map is wider than the screen: no zoom, the compass scrolls it sideways and up and down; one map unit of a sietch record is 5.08 px across and 4.07 px down (fitted to the recorded map: the checked 6.25 : 5.01 ratio of the cockpit map)
// The Dune Map's ground, drawn the way the game's VGA driver draws it (DNVGA entry 29, loop at 1f25): each screen row of the window takes
// consecutive bytes of one latitude row of MAP.HSQ (the low four bits are a height, 4-15; the row is 2 x its table width long and the window starts at the
// scroll position's fraction of it), and both across and down the heights are blended linearly, four pixels to a sample, so the ground is smooth.
// the density window's icons: ICONES 58-62 (8x5 .. 13x13), colours by sprite index from the capture (arch) with the palace theme as fallback
const ICON_BINS = {};
// colours per sprite index, fitted on your capture of the real window (each game sprite aligned to the icon on screen, the brightest scanline of each pixel): the palace's reds, the fort's blues,
// the sietch arch in two tints (pink-white when no troop is rallied there yet, brown once Fremen are); indices nobody showed (village 60, Harkonnen palace 62) use the nearest family
async function dIcon(x, k, cx, cy, recruited, over = null) {
  if (!ICON_BINS[k]) ICON_BINS[k] = new Uint8Array(await (await fetch(fresh(`assets/panel/ICONES_${String(k).padStart(3, '0')}.bin`))).arrayBuffer());
  const [w, h] = { 58: [8, 5], 59: [13, 13], 60: [7, 5], 61: [10, 10], 62: [12, 12], 63: [8, 5], 53: [17, 11], 76: [22, 10], 46: [3, 3], 47: [3, 3], 48: [3, 3] }[k], b = ICON_BINS[k];
  // the colours are the game's own: ICONES 53, 58-62 and 76 use palette entries 0-15, which hold the character palette (PERS / POR, loaded with the
  // people and left in place); 63 uses 224-234 (ONMAP / ORNYPAN); all at 0.87, as the DOSBox screen shows the map (the factor fitted on the cockpit map)
  const pal = k === 63 ? FAR_SIETCH : PERS_LOW, ox = cx - (w >> 1), oy = cy - (h >> 1);
  for (let i = 0; i < b.length; i++) { const v = b[i]; if (!v) continue; const c = pal[v] || [150, 150, 150]; x.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; x.fillRect(ox + i % w, oy + (i / w | 0), 1, 1); }
}
// seg000:5e12-5e2b: a sietch further from Paul than his reach [1176] is drawn with ICONES 63 instead of 58 (the same arch in palette entries
// 224-234: dark reds and browns, the same in ONMAP and ORNYPAN); [1176] starts at 1 (a1aa), so at the start of the game every sietch is brown
// (the near arch, 58, is always the pale grey-lilac: measured at the centre of the recording at 0:42, white 238,250,251 down to 34,25,31; the brown
// once fitted for 'a troop rallied there' was the far icon 63)
const FAR_SIETCH = Object.fromEntries([[224, [0, 0, 0]], [225, [0, 0, 0]], [226, [68, 0, 0]], [227, [85, 0, 0]], [228, [101, 0, 0]], [229, [117, 32, 4]], [230, [137, 36, 0]], [231, [157, 56, 0]], [232, [178, 68, 0]], [233, [194, 89, 20]], [234, [202, 105, 32]]].map(([k, c]) => [k, c.map(v => Math.round(v * .87))]));
// 7c8f: the distance from where Paul is (get_map_position) to a place: the larger of the column difference in map pixels at Paul's row
// (the x-word difference divided by the row's step, DS:4880) and the row difference
function placeDist(s) { const me = here(), T = MAPTEX?.t; if (!T) return 0; const r = Math.min(98, Math.abs(me.y)), wdt = T.getUint16(r * 8 + 2), step = Math.floor(65536 / (2 * wdt)) + (wdt < 65536 % (2 * wdt) ? 1 : 0);
  const dx = Math.abs(((g.w(s.o + 2) - g.w(me.o + 2)) << 16) >> 16); return Math.max(Math.floor(dx / step), Math.abs(me.y - s.y)); }
// seg000:5e42 on the Dune Map ([46EB] bit 0x80): ONMAP 0x7A + the place's kind (sietch, palace 0x20, village 0x21-0x27, fort 0x28-0x2F, 0x30 up), and a
// sietch out of Paul's reach + 5 (5e2b): the brown dome 127
const mapIcon = s => s.area < 0x20 ? (placeDist(s) > g.w(0x1176) ? 127 : 122) : s.area < 0x21 ? 123 : s.area < 0x28 ? 124 : s.area < 0x30 ? 125 : 126;
const sietchIcon = s => s.area < 0x20 ? (placeDist(s) > g.w(0x1176) ? 63 : 58) : s.area < 0x21 ? 59 : s.area < 0x28 ? 60 : s.area < 0x30 ? 61 : 62;
let MAP2TEX = null, densGid = null, introTimer = 0, mapAnimTimer = 0, densIcons = [];
fetch(fresh('assets/map/TABLAT.bin')).then(r => r.arrayBuffer()).then(b => { const v = new DataView(b); setRowWidths(Array.from({ length: 99 }, (_, i) => v.getUint16(8 * i + 2)), Array.from({ length: 99 }, (_, i) => v.getUint16(8 * i))); }).catch(() => {});   // the troops' step sizes (seg000:00e7) and the rows' places in MAP (b58b)
fetch(fresh('assets/map/MAP.bin')).then(r => r.arrayBuffer()).then(b => setMapBytes(new Uint8Array(b))).catch(() => {});   // the land's heights, for where plants grow (6515)
async function map2Tex() { if (!MAP2TEX) { MAP2TEX = new Uint8Array(await (await fetch(fresh('assets/map/MAP2.bin'))).arrayBuffer()); setFieldBytes(MAP2TEX); } return MAP2TEX; }
async function groundCanvas() {
  if (MAPTEX) return null;
  const [a, b] = await Promise.all(['assets/map/MAP.bin', 'assets/map/TABLAT.bin'].map(u => fetch(fresh(u)).then(r => r.arrayBuffer()))); MAPTEX = { d: new Uint8Array(a), t: new DataView(b) };
  return null;
}
// The ground's colours: the map screen's twelve (yellow to dark purple, ONMAP entries 20-31) blended between height levels, but cut into quarter-level steps so the bands have crisp edges
const TERR_RAMP = (() => { const T = [[250, 230, 109], [255, 255, 153], [255, 246, 85], [255, 218, 109], [255, 182, 0], [218, 145, 40], [226, 97, 40], [182, 64, 0], [145, 72, 0], [109, 72, 60], [109, 56, 32], [72, 0, 60]], L = new Uint8Array(256 * 3);
  for (let k = 0; k < 256; k++) { const f = k / 255 * 11, a = Math.min(10, Math.floor(f)), q = f - a; for (let c = 0; c < 3; c++) L[k * 3 + c] = (T[a][c] + (T[a + 1][c] - T[a][c]) * q) ; } return L; })();   // (as it looks on the DOSBox screen: the scanlines and the shader take the palette down by about this much, measured on the planet and the compass box)
// The Dune Map's ground from the driver's own routine (zmap.js): palette entries 16-31, of which 20-31 are ONMAP's twelve map colours, taken down as the
// DOSBox screen shows them (the same factors the earlier stand-in used)
const ZCOL = (() => { const T = [[250, 230, 109], [255, 255, 153], [255, 246, 85], [255, 218, 109], [255, 182, 0], [218, 145, 40], [226, 97, 40], [182, 64, 0], [145, 72, 0], [109, 72, 60], [109, 56, 32], [72, 0, 60]];
  return Array.from({ length: 256 }, (_, i) => i >= 20 && i < 32 ? T[i - 20] : [0, 0, 0]); })();
// the map window of a vision keeps the map's own yellows (your capture): the palette entries 20-31 as the map screen sets them, without our tone fit
const ZRAW = (() => { const T = [[250, 230, 109], [255, 255, 153], [255, 246, 85], [255, 218, 109], [255, 182, 0], [218, 145, 40], [226, 97, 40], [182, 64, 0], [145, 72, 0], [109, 72, 60], [109, 56, 32], [72, 0, 60]]; return Array.from({ length: 256 }, (_, i) => i >= 20 && i < 32 ? T[i - 20] : [0, 0, 0]); })();
function drawZoomed(x, row, xw, sx = 0, sy = 0, w = 320, hgt = 152, dx = 0, dy = 0, cols = ZCOL) {
  const idx = zoomedMap(MAPTEX.d, MAPTEX.t, Math.max(-75, Math.min(75, Math.round(row))), xw & 0xffff), im = x.createImageData(w, hgt), d = im.data;
  for (let yy = 0; yy < hgt; yy++) for (let xx = 0; xx < w; xx++) { const c = cols[idx[(sy + yy) * 320 + sx + xx]], o = (yy * w + xx) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; }
  x.putImageData(im, dx, dy);
}
function drawGround(x, sx, sy, B) {
  const im = x.createImageData(320, 152), dd = im.data, M = MAPTEX.d, T = MAPTEX.t;
  const pc = ((((sx + 160 - 20) / MAPX + B.x0) / 255 + MAP_POFF) % 1 + 1) % 1;   // the window's start: the fraction of each row at the middle of the screen
  const rowCache = new Map();
  const rowAt = r => { let c = rowCache.get(r); if (c) return c; const a = r < 0 ? -r - 1 : r, rr = Math.min(98, a), n = 2 * T.getUint16(rr * 8 + 2), off = r < 0 ? 25340 - T.getUint16(rr * 8) - n : T.getUint16(rr * 8), half = r < 0 ? 0 : 25340;   // (the south rows follow the table's offsets from the middle of the file; the north rows run backwards from it)
    const arr = new Float32Array(320 + 8); for (let X = 0; X < arr.length; X++) { const s = pc * n + (X - 4 - 160) / 4, i0 = Math.floor(s), q = s - i0, at = k => { const kk = ((k % n) + n) % n; let b = M[off + half + kk] & 15; if (!b) b = M[off + half + ((kk + n - 1) % n)] & 15; return b < 4 ? 5 : b; }; arr[X] = at(i0) * (1 - q) + at(i0 + 1) * q; }
    rowCache.set(r, arr); return arr; };
  for (let Y = 0; Y < 152; Y++) { const yu = (sy + Y - 16) / MAPY + B.y0 + MAP_ROFF, r0 = Math.floor(yu), fy = yu - r0, A = rowAt(r0), Bb = rowAt(r0 + 1);
    for (let X = 0; X < 320; X++) { const v = Math.round((A[X + 4] * (1 - fy) + Bb[X + 4] * fy) * 4) / 4, k = Math.max(0, Math.min(255, Math.round((v - 4) / 11 * 255))) * 3, o = (Y * 320 + X) * 4; dd[o] = TERR_RAMP[k]; dd[o + 1] = TERR_RAMP[k + 1]; dd[o + 2] = TERR_RAMP[k + 2]; dd[o + 3] = 255; } }
  x.putImageData(im, 0, 0);
}
const BLUEBOX = 'rgb(123,153,222)', BLUEEDGE = 'rgb(48,66,140)', GOLD = 'rgb(214,176,60)';
let BOXES = [];   // the boxes drawn on the map this time: the emblem's layer leaves them clear, so a box is always in front
function boxAt(x, X, Y, W, H, fill, edge) { const tf = x.getTransform?.(); BOXES.push([X + (tf?.e ?? 0), Y + (tf?.f ?? 0), W, H]);   // where it is really drawn (the troop's box may be moved down)
  x.fillStyle = edge; x.fillRect(X, Y, W, H); x.fillStyle = fill; x.fillRect(X + 1, Y + 1, W - 2, H - 2); }
// The spoken line as the game sets it with the Mixer's text on Subtitles ([28E7] = 0; 8d62, 8e16, 8b11, 9046, 9025): the box DS:223C (320 wide) less 16
// each side = 288; each word costs its width plus a gap of 6 (8e52); a word that does not fit with its gap, nor without it, starts a new line; a full
// line spreads what is left over its gaps (8e9e: 6 + rest / (words - 1), the remainder one pixel more on the first gaps); the last line and one ended by
// a line break keep gaps of 6. Rows 10 apart, colour 0x0F, then every empty pixel beside a letter (left, right, above, below) gets 0xF0 (9046); the
// block is copied so it ends at row 146 (9025: y = 0x92 - its height).
function gameLines(s, width = 288) {
  const out = [];
  for (const para of s.split('\n')) { let words = [], rest = width;
    for (const wd of para.split(' ').filter(Boolean)) { const c = tallWidth(wd) + 6;
      if (rest - c >= 0 || rest - c + 6 >= 0 || !words.length) { words.push(wd); rest -= c; if (rest < 0) { out.push({ words, rest: 0 }); words = []; rest = width; } }
      else { out.push({ words, rest: rest + 6 }); words = [wd]; rest = width - c; } }
    if (words.length) out.push({ words, rest: null }); }
  return out;
}
function subtitleCanvas(text) {
  const ls = gameLines(text), cv = h('canvas', { class: 'pic subtitle', width: 320, height: 152, style: 'z-index:4;pointer-events:none' }), x = cv.getContext('2d');
  const y0 = 0x92 - (1 + 10 * ls.length) + 1;
  ls.forEach((l, i) => { const n = l.words.length, base = l.rest == null || n < 2 ? 6 : 6 + Math.floor(l.rest / (n - 1)), extra = l.rest == null || n < 2 ? 0 : l.rest % (n - 1); let px = 16;
    l.words.forEach((wd, k) => { tallText(x, wd, px, y0 + 10 * i, 'rgb(255,255,255)'); px += tallWidth(wd) + base + (k < extra ? 1 : 0); }); });
  const im = x.getImageData(0, 0, 320, 152), d = im.data, on = i => d[i * 4 + 3] > 128 && d[i * 4] > 128, edge = [];
  for (let i = 0; i < 320 * 152; i++) if (on(i)) for (const j of [i - 1, i + 1, i - 320, i + 320]) if (j >= 0 && j < 320 * 152 && !d[j * 4 + 3]) edge.push(j);
  for (const j of edge) { d[j * 4] = d[j * 4 + 1] = d[j * 4 + 2] = 0; d[j * 4 + 3] = 255; }
  x.putImageData(im, 0, 0); return cv;
}
// a close-up's words: the game shows only the line (no speaker's name, no quotes) - with the Mixer on Balloons (not ported: draw_speech_bubble 8f28) as
// subtitles too; with no subtitles, nothing
// our story notes ('  [...]' after a line) stay out of the game's subtitle
function spokenText(msg, w) { let t = String(msg ?? '').replace(/\s+\[[^\]]*\]\s*$/, ''); if (w?.name && t.startsWith(w.name + ': ')) t = t.slice(w.name.length + 2); else t = t.replace(/^[^:"\n]{1,40}: (?=")/, ''); return t.replace(/^"(.*)"$/s, '$1'); }
// The Mixer on Balloons ([28E7] = 1, 8d8a / draw_speech_bubble 8f28): the first of the boxes DS:2224 (80,14) 192x72, DS:222C (80,16) 200x86,
// DS:2234 (80,8) 208x97 the lines fit in (10 rows each), with an even chance of the next one (8dcd); the box tiled with ICONES 0x1C (the sand
// paper, colours 250 / 251 of the room's palette); the lines justified to the box less the side margins ([4784] / [4786]: left by earlier screens -
// 40 and 22, fitting both of the user's captures once the box's x is known), centred up and down (8b66), in colour 0xF0. MODEL: the edge the driver draws round it ([3919]).
const BALLOON_BOXES = [[80, 14, 192, 72], [80, 16, 200, 86], [80, 8, 208, 97]], BALLOON_ML = 40, BALLOON_MR = 22;
// 91ce-91da: loading a speaker's head sets the three boxes' x from the byte table DS:22A8 by the head's sheet (0-12 the characters, 0x0D the
// smuggler, 0x0E-0x10 FRM1-3): the balloon stands beside that speaker's head (FRM3 90 and FRM1 114 match the user's two captures)
const BALLOON_X = [96, 90, 116, 96, 100, 104, 126, 104, 106, 112, 124, 96, 80, 80, 114, 116, 90, 72];
const balloonX = w => { const k = w?.headSheet ? 0x0e + (+w.headSheet.slice(3) - 1) : w?.id; return BALLOON_X[k] ?? 80; };
let balloonTile = null;
// in a vision (the user's capture): VIS's colours (250 / 251 blue, 0xF0 light), no edge, and drawn into the
// rippling picture under the speaker (visionCanvas)
async function balloonCanvas(text, o = {}) {
  if (!balloonTile) balloonTile = new Uint8Array(await fetch(fresh('assets/panel/ICONES_028.bin')).then(r => r.arrayBuffer()));
  const P256 = o.pal, pal = panelPal(), c250 = P256?.[250] ?? pal[250 - 239] ?? [200, 120, 60], c251 = P256?.[251] ?? pal[251 - 239] ?? [180, 100, 50];
  const ml = o.ml ?? BALLOON_ML, mr = o.mr ?? BALLOON_MR, X = o.x ?? 80;
  const lay = w => gameLines(text, w - ml - mr); let k = BALLOON_BOXES.findIndex(b => lay(b[2]).length * 10 < b[3]); if (k < 0) k = 2; else if (k < 2 && Math.random() < 0.5) k++;
  const [, by, bw, bh] = BALLOON_BOXES[k], bx = X, ls = lay(bw), cv = h('canvas', { class: 'pic balloon', width: 320, height: 152, style: 'z-index:1;pointer-events:none' }), x = cv.getContext('2d'), im = x.createImageData(bw, bh);
  for (let yy = 0; yy < bh; yy++) for (let xx = 0; xx < Math.min(bw, 320 - bx); xx++) { const v = balloonTile[(yy % 29) * 33 + (xx % 33)], c = v === 250 ? c250 : c251, j = 4 * (yy * bw + xx); im.data[j] = c[0]; im.data[j + 1] = c[1]; im.data[j + 2] = c[2]; im.data[j + 3] = 255; }
  x.putImageData(im, bx, by); if (!P256) { x.strokeStyle = 'rgba(40,20,10,.7)'; x.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1); }
  const inkC = P256?.[0xf0] ?? pal[0xf0 - 239], y0 = by + Math.floor((bh - 10 * ls.length) / 2) + 1, ink = inkC ? `rgb(${inkC.join(',')})` : 'rgb(16,8,4)';
  ls.forEach((l, i) => { const n = l.words.length, base = l.rest == null || n < 2 ? 6 : 6 + Math.floor(l.rest / (n - 1)), extra = l.rest == null || n < 2 ? 0 : l.rest % (n - 1); let px = bx + ml;
    l.words.forEach((wd, j) => { tallText(x, wd, px, y0 + 10 * i, ink); px += tallWidth(wd) + base + (j < extra ? 1 : 0); }); });
  return cv;
}
// a0f1: with the Mixer on No Subtitles a line whose record has b2 bit 0x10 (a troop's figures: men, motivation, production) is still shown, in a balloon
// OURS (part of the remaster, with 'sendAnywhere'): the amount on the card a speaker holds up (cardFor: line action 10, a25b, and the menus' 4 / 5; the number or text
// the card prints, 9ae7 / 9b09) is added to the subtitle or balloon, and shown alone when subtitles are off - it is small on a small screen
function cardCaption(w) { if (!R.on('sendAnywhere')) return ''; const c = cardFor(w); if (!c) return ''; return c.text ? c.text.replace(/\s*\n\s*/g, ' ').trim() : `${fmt(c.n * 10)} kg`; }
function closeUpWords(sc, msg, w, always = false) { let sub = V.mix?.sub ?? 0; if (sub === 2 && always) sub = 1; const amt = msg ? cardCaption(w) : '';
  if (!msg) return; if (sub === 2) { if (amt) sc.append(subtitleCanvas(amt)); return; }
  const t = spokenText(msg, w) + (amt ? `  (${amt})` : '');
  if (sub === 1) { const hold = h('div'); sc.append(hold); balloonCanvas(t, { x: balloonX(w) }).then(cv => hold.replaceWith(cv)); return; } sc.append(subtitleCanvas(t)); }
function wrapText(s, maxW) { const out = []; for (const para of s.split('\n')) { let line = ''; for (const wd of para.split(' ')) { const t = line ? line + ' ' + wd : wd; if (tallWidth(t) > maxW && line) { out.push(line); line = wd; } else line = t; } out.push(line); } return out; }
const EQSPR = { harvesters: 99, ornithopters: 104, knives: 113, guns: 114, weirding: 115, atomics: 116, bulbs: 119 };
const KITSPR = [99, 104, 113, 114, 115, 116, 119];   // DS:192F: the ONMAP sprite of each slot (harvester, ornithopter, krys knives, laser guns, weirding module, atomics, bulbs)
const EQIDX = { knives: 22, guns: 23, weirding: 24, harvesters: 20, bulbs: 26, atomics: 25 };
// A troop's figure shows what it is doing (seg000:6770-68ae): each loop is a list of (sprite, dx, dy) frames from the game's own tables (DS:16a2-181f), played one frame a quarter second.
// Walking (job bit 0x40) uses the walk table: row = job nibble >> 2, column = direction (north, east, south, west by the larger map difference), four frames each.
const WALK = [[3, 7, 11, 15], [27, 31, 35, 39], [55, 59, 63, 67], [27, 31, 35, 39]];
// (c5cf: a list's first entry is always drawn, even sprite 0 - the small standing Fremen; a 0 sprite only ends the list after it: DS:16A2 and DS:16F0
// are that single frame, e.g. a troop searching for equipment)
const FIG = {"16a2":[[0,0,0]],"16a6":[[26,0,0]],"16aa":[[1,0,0]],"16ae":[[2,0,0]],"16b2":[[79,0,0]],"16d6":[[19,0,0],[20,0,0],[21,0,0],[22,0,0]],"16e3":[[23,0,0],[24,0,0],[25,0,0],[26,0,0]],"16f0":[[0,0,0]],"16f4":[[43,0,0],[44,0,0],[45,0,0],[46,0,0],[47,0,0],[48,0,0],[49,0,0],[50,0,0],[51,0,0],[52,0,0],[53,0,0],[54,0,0]],"1719":[[49,0,0],[49,0,0],[48,0,0],[49,0,0],[49,0,0],[49,0,0],[48,0,0],[48,0,0]],"175a":[[71,0,0],[72,0,0],[73,0,0],[74,0,0]],"1767":[[75,0,0],[76,0,0],[77,0,0],[78,0,0]],"17bc":[[100,0,0],[101,0,0],[102,0,0],[103,0,0]],"17c9":[[105,0,0],[104,0,0],[105,0,0],[106,0,0],[105,0,0],[104,0,0],[105,0,0],[106,0,0],[105,0,1],[104,0,1],[105,0,0],[106,0,0],[105,0,0],[104,-1,-1],[105,0,0],[106,0,0],[105,0,0],[104,1,0],[105,0,0],[106,0,-1]],"1806":[[108,0,0],[109,0,0],[110,0,0],[111,0,0]],"1813":[[99,0,0]],"1817":[[104,0,0]],"181b":[[107,0,0]],"181f":[[96,0,0]],"1732":[[27,0,0],[27,0,-1],[27,0,1]],"173c":[[39,0,0],[39,-1,-1],[39,1,1]],"1746":[[31,0,0],[31,-1,-1],[31,1,1]],"1750":[[35,0,0],[35,0,-1],[35,0,1]],"1774":[[80,0,0],[80,0,-1],[80,0,1]],"177e":[[92,0,0],[92,-1,-1],[92,1,1]],"1788":[[84,0,0],[84,-1,-1],[84,1,1]],"1792":[[88,0,0],[88,0,-1],[88,0,1]]};
const T16B6 = ['16a2', '16a6', '16a2', '16a2', '16aa', '16aa', '16aa', '16aa', '16ae', '16ae', '16ae', '16ae', '16b2', '16b2', '16b2', '16b2'];
const T179C = ['16d6', '16e3', '16f0', '16d6', '16f4', '1719', '1732', '1719', '175a', '1767', '1767', '1767', '16b2', '1774', '16b2', '16b2'];
function troopFrames(t, dir) {   // returns [[sprite, dx, dy], ...]
  const o = 0x8aa + 27 * t.i, st = g.st, job = st[o + 3], f10 = st[o + 0x10], eq = st[o + 0x19] & 0xc0, sie = t.at;
  if (f10 & 0x10) return [];
  if (!(f10 & 0x80) && (job & 0x80)) return sie && (st[sie.o + 10] & 0x10) ? FIG['181f'] : [];   // not yet rallied: a still figure at a visited sietch
  if (job & 0x40) return [0, 1, 2, 3].map(k => [WALK[(job & 15) >> 2 & 3][dir ?? 0] + k, 0, 0]);
  const n = job & 15;
  if (job & 0x30) return FIG[n === 0 && eq ? (eq === 0x80 ? '1813' : eq === 0x40 ? '1817' : '181b') : T16B6[n]];
  if (n === 0 && eq) return FIG[eq === 0x80 ? '17bc' : eq === 0x40 ? '17c9' : '1806'];
  let key = T179C[n];
  if (key === '1732' && sie && (st[sie.o + 10] & 2)) return FIG['16aa'];   // fighting at a sietch in battle
  if (key === '1732' || key === '1774') { const v = ((st[o + 2] - 1) & 7) < 3 ? 0 : ((st[o + 2] - 1) & 7) === 3 ? 1 : ((st[o + 2] - 1) & 7) === 4 ? 2 : 3; key = (parseInt(key, 16) + 10 * v).toString(16); }   // one facing per troop (by its id), with a small jab
  return FIG[key] ?? [];
}
const troopSprite = (t, dir) => { const f = troopFrames(t, dir); return f.length ? f[Math.floor(Date.now() / 250) % f.length][0] : 79; };
const jobText = t => { const days = g.day - t.startDay; return `${JOBS[t.nib] ?? 'job ' + t.nib} ${days < 1 ? COMMAND1[111] : days === 1 ? COMMAND1[113] : 'for ' + days + ' days'}`; };
// ---- the ornithopter's cockpit (seg000:42e9): the Dune Map's own code with [473E] = 1. Over the sky (draw_sky 38b4: SKY sprites 0-3 tiled
// 8 across at y 0, 20, 40, 60) the ORNYPAN list DS:14B4 (sprite 0 at (0,19), sprite 1 at (10,43)); the map shows only through the
// rectangle DS:149C (81,45)-(241,134), and ORNYPAN sprite 2 (the green grid) is drawn over it at (79,45) (list DS:14C0)
const COCKPIT_WIN = [81, 45, 241, 134], inWin = (px, py) => px >= COCKPIT_WIN[0] && px < COCKPIT_WIN[2] && py >= COCKPIT_WIN[1] && py < COCKPIT_WIN[3];
const imgCache = {};
const loadImg = src => imgCache[src] ??= new Promise(r => { const im = new Image(); im.onload = () => r(im); im.onerror = () => r(null); im.src = src; });
// The cockpit's map is drawn like the spice density window (seg000:b714 -> b7d2): one byte of MAP per pixel and one row per row, here into the
// 160x89 window at (81,45), centred on the view's centre; its colours are ORNYPAN's own map entries 20-31 (orange to near black; ONMAP has the
// light yellows there), and its places are the small ICONES 58-62 by area (seg000:5e42; the red one is the palace)
// the Dune Map's frame (seg000:5b69 from 43b9): four outlines round the map rectangle (4,4)-(316,148) (DS:148A), each a pixel further out, in the
// map panel's colours 0xFC, 0xFA, 0xF8, 0xF6 (ONMAP's palette)
async function mapFrame(x) { let [x0, y0, x1, y1] = [4, 4, 316, 148]; for (const k of [0xfc, 0xfa, 0xf8, 0xf6]) { x0--; y0--; const c = PANELDATA.sheets.ONMAP[k - 239].map(v => Math.round(v * .87)); x.strokeStyle = `rgb(${c.join(',')})`; x.lineWidth = 1; x.strokeRect(x0 + .5, y0 + .5, x1 - x0, y1 - y0); x1++; y1++; } }
// the emblem (seg000:445d, added by the cockpit only): ICONES 0x4C, top-left at the place less 13 across and less its height (10) down, redrawn by a
// frame task every 0x12C ticks (the timer runs at 1193182 / 0x1745 = 200 Hz: 1.5 s) and drawn on every other run: 1.5 s on, 1.5 s off
// seg000:7f27: a place's free equipment ([46FE..]) = its stock (+14..+1A) less what its troops use: the troops housed there (the sietch's +9, then each
// troop's +1) each take one of every item whose bit is set in their +19 (0x80 harvester, 0x40 ornithopter, ...); [46FF] = the free ornithopters
function freeOrni(s) { let n = g.st[s.o + 0x15], id = g.st[s.o + 9], guard = 0; while (id && guard++ < 70) { const o = 0x8aa + 27 * (id - 1); if (g.st[o + 0x19] & 0x40) n = Math.max(0, n - 1); id = g.st[o + 1]; } return n; }
// seg000:878c (the Dune Map's TAKE AN ORNITHOPTER) and 5fb0 (GO THERE FLYING AN ORNI): greyed out in the open desert ([8] = 0xFF); at a palace, village or
// fort ([8] >= 0x20) only in rooms 1-2 (outside and the first room); at a sietch in any room; and only with a free ornithopter ([46FF] > 0)
function canFlyFromMap() { const f = V.mapFrom ?? { kind: 'outside', desert: !!V.desert, room: 1 }, s = here(); if (f.desert || f.kind === 'flight') return false; if (s.area >= 0x20 && (f.room ?? 1) >= 3) return false; return freeOrni(s) > 0; }
function blinkLayer(ev) { const set = () => { ev.style.visibility = performance.now() % 3000 < 1500 ? 'visible' : 'hidden'; }; set(); const iv = setInterval(() => { if (!ev.isConnected) return clearInterval(iv); set(); }, 50); }   // one clock for all: the map is redrawn often, and a fresh start each time kept it lit
const PERS_LOW = Object.fromEntries(PANELDATA.pers.slice(0, 16).map((c, i) => [i, c.map(v => Math.round(v * .87))]));
const ORNY_MAPCOL = [[210, 141, 0], [198, 125, 0], [186, 113, 0], [165, 93, 0], [145, 72, 0], [125, 48, 24], [105, 40, 0], [89, 36, 0], [72, 36, 0], [56, 28, 0], [44, 24, 0], [24, 12, 0]].map(c => c.map(v => Math.round(v * .87)));   // as on the DOSBox screen: the window's mean colour in your recording is 0.87 of the palette's
// Calling a worm (2fb6 -> 42d1 -> 4285 -> 42aa) is the same screen with [473E] = 0 and [11C9] = 8: 439f leaves the view on the screen (no sky, no ORNYPAN),
// draws the frame round the map window (5b69: outlines in 0xFC, 0xFA, 0xF8, 0xF6, each a pixel further out, round DS:149C (81,45)-(241,134)) and fills
// the title bar DS:14A4 (77,33)-(245,41) in 0xF5; the map has no grid (4358). Its colours are the cockpit's: this path too opens ORNYPAN (43a9:
// resource 0x24) and sets its palette (43b5: [3935]) - VER (0x39, 42c6) has none of its own; the title line sits at y 0x22 (45f4)
// OURS (HD sprites): the cabin (ORNYCAB) from its 4x xBR version, and the cockpit's panel and grid (ORNYPAN 0-2) from their 4x hqx versions on a
// layer over the cockpit, cut open at the map's window so the map shows through; the original pictures if a 4x one is missing
async function cabCanvas() {
  const hd = R.on('hdSprites') ? await loadImg('assets/img/hd/ORNYCAB.png') : null, bg = hd ?? await loadImg('assets/img/ORNYCAB.png'), k = hd ? 4 : 1;
  const cab = h('canvas', { class: 'pic', width: 320 * k, height: 152 * k, style: 'z-index:2' }); if (bg) cab.getContext('2d').drawImage(bg, 0, 0); return cab;
}
async function hdPanel(worm) {
  if (worm || !R.on('hdSprites')) return null;
  const ims = await Promise.all([0, 1, 2].map(k => loadImg(`assets/img/hd/ORNYPAN_00${k}.png`))); if (ims.some(im => !im)) return null;
  const cv = h('canvas', { class: 'pic', width: 1280, height: 608, style: 'z-index:1;pointer-events:none' }), x = cv.getContext('2d');
  x.drawImage(ims[0], 0, 19 * 4); x.drawImage(ims[1], 10 * 4, 43 * 4);
  x.clearRect(81 * 4, 45 * 4, 160 * 4, 89 * 4);   // the map's window (DS:149C (81,45)-(241,134)): the game draws the map over the panel there, so the layer is cut open
  x.drawImage(ims[2], 79 * 4, 45 * 4); return cv;
}
async function cockpit(S, cu, crow, worm = false) {
  // (HD sprites: the cockpit drawn at 4x through a scale, so its map can be the smoothed one; everything else is drawn as before)
  const CK = R.on('hdSprites') ? 4 : 1, ck = h('canvas', { class: 'pic', width: 320 * CK, height: 152 * CK }), c = ck.getContext('2d'); c.imageSmoothingEnabled = false; c.setTransform(CK, 0, 0, CK, 0, 0);
  const SKYH = [20, 20, 20, 18];
  if (worm) { const op = outdoorPic(); if (op.pic.startsWith('VG')) { c.drawImage(await skyCanvas('DN' + (20 + (op.hash ?? 0) % 19)), 0, 0); c.drawImage(await pngCanvas(op.pic), 0, 0); } else c.drawImage(await skyCanvas(op.pic), 0, 0);
    const P = PANELDATA.sheets.ONMAP, pc = k => `rgb(${P[k - 239].map(v => Math.round(v * .87)).join(',')})`;
    let [x0, y0, x1, y1] = [81, 45, 241, 134]; for (const k of [0xfc, 0xfa, 0xf8, 0xf6]) { x0--; y0--; c.strokeStyle = pc(k); c.lineWidth = 1; c.strokeRect(x0 + .5, y0 + .5, x1 - x0, y1 - y0); x1++; y1++; }
    c.fillStyle = pc(0xf5); c.fillRect(77, 33, 245 - 77, 41 - 33); }
  else {
  for (let k = 0; k < 4; k++) { const band = await spriteCanvas('SKY_' + String(k).padStart(3, '0'), 40, SKYH[k]); for (let px = 0; px < 320; px += 40) c.drawImage(band, px, 20 * k); }
  for (const [k, px, py] of [[0, 0, 19], [1, 10, 43]]) { const im = await loadImg(`assets/img/ORNYPAN_00${k}.png`); if (im) c.drawImage(im, px, py); } }

  const [ix, iy] = COCKPIT_WIN, iw = 160, ih = 89, img = c.createImageData(iw, ih), T = MAPTEX.t, cxw = Math.round(cu * 256) & 0xffff;
  const tabW = r => T.getUint16(Math.min(98, Math.abs(r)) * 8 + 2);
  // b714 -> 23EB (zmap.js flatMap): the window (81,45)-(241,134), one map row a screen row, the rim rounded near the poles; the centre row held to +-42
  const fm = flatMap(MAPTEX.d, T, iw, ih, crow, cxw); crow = fm.row;
  for (let i = 0; i < iw * ih; i++) { const v = fm.idx[i], q = v >= 20 && v < 32 ? ORNY_MAPCOL[v - 20] : [0, 0, 0], o = i * 4; img.data[o] = q[0]; img.data[o + 1] = q[1]; img.data[o + 2] = q[2]; img.data[o + 3] = 255; }   // ORNYPAN's 16-19 are black
  if (CK > 1) c.drawImage(hdMapPic(img), ix, iy, iw, ih); else { const tmp = document.createElement('canvas'); tmp.width = iw; tmp.height = ih; tmp.getContext('2d').putImageData(img, 0, 0); c.drawImage(tmp, ix, iy); }
  const toWin = (xw, row) => [ix + 80 + ((((xw - cxw + 32768) & 0xffff) - 32768) * 2 * tabW(row) >> 16), iy + 44 + (row - crow)];   // loc_0b647: the world to the window
  const icons = [];
  c.save(); c.beginPath(); c.rect(ix, iy, iw, ih); c.clip();
  for (const s of S) { if (!s.discovered) continue; const [px, py] = toWin(g.st[s.o + 2] | g.st[s.o + 3] << 8, s.y); if (px < ix - 6 || px >= ix + iw + 6 || py < iy - 6 || py >= iy + ih + 6) continue;
    icons.push({ s, px, py }); await dIcon(c, sietchIcon(s), Math.round(px), Math.round(py), g.troops.some(t => t.atreides && t.rallied && t.at?.k === s.k)); }
  c.restore();
  // the Atreides emblem over the place you are (seg000:445d): drawn on its own layer so the blink leaves the map alone
  const me = here(), [ex, ey] = toWin(g.st[me.o + 2] | g.st[me.o + 3] << 8, me.y), em = document.createElement('canvas'); em.width = 320; em.height = 152;
  { const ec = em.getContext('2d'); ec.save(); ec.beginPath(); ec.rect(ix, iy, iw, ih); ec.clip(); await dIcon(ec, 76, Math.round(ex) - 13 + 11, Math.round(ey) - 10 + 5); ec.restore(); }
  if (!worm) { const grid = await loadImg('assets/img/ORNYPAN_002.png'); if (grid) c.drawImage(grid, 79, 45); }   // 4358: the grid with [473E] only
  // b5f9: a click in the window as a map position (the row from the centre row, the column through the row's width)
  ck.fromWin = (gx, gy) => { const row = Math.max(-98, Math.min(98, crow + Math.round(gy - iy - 44))); return { row, xw: (cxw + Math.round((gx - ix - 80) * 65536 / (2 * tabW(row)))) & 0xffff }; };
  const panel = await hdPanel(worm); if (CK > 1) ck.dataset.hd = '1';   // (the title line then goes straight over the picture: its copy of the strip under it would be at the wrong scale)
  return { ck, icons, em, me: [ex, ey], panel };
}
// the title line (seg000:45de, 4586, 4658; small font at (85, 38) in the cockpit): with the pointer off the map "SELECT DESTINATION ON MAP" (phrase
// 0x57) typed one letter each 0x18 ticks (120 ms) in colour 0x61 of the time-of-day palette; over the map the place within 9 of the pointer
// (5e6d) as "Sietch: <name>", else "DESERT", followed by a direction (COMMAND1 217-224) when the pointer lies within 3 of one of the 8 compass
// directions from where you are (514e: an angle of 256 to the turn, (a + 3) & 31 < 6, direction = (a + 3) >> 5). The name's colour 0xFE is not
// set by any palette ours has; the recording shows it white
// ---- OURS (with the Remastered preset): Paul's notebook (Options -> Notes), pages drawn like the book's (drawBookPage, b039). Read-only notes on the
// game's rules and what has happened. KEEP IN STEP WITH THE RULES: each page's text describes routines named beside it; when the remaster changes one
// of them (a fix, a difficulty level), change its page too. The Emperor: 20d2 (the next demand), 2566 (the days a load buys). Battles: 33be
// (a troop's strength) and 751d (the Harkonnens' blow shared over the troops). Messages: the notices (2c4a) and the messages read (290b).
// OURS (with the Remastered preset): a Fremen's 'There is a sietch not far from here {89}' is remembered: the hidden sietch 5274 found ([D8], the nearest
// one the story has reached, [D6] its distance) and the direction said ([11FD] - 0xDA, the word {89}). Shown in the notebook and as a faint area on the
// Dune Map until the sietch is found (+0A bit 0x80 cleared, 425b).
function noteRumour() { if (!g) return; const s = g.w(0xd8), dir = (g.w(0x11fd) - 0xda) & 7; if (s < 0x100 || !(g.st[s + 10] & 0x80)) return;
  const list = g.extra.rumours ??= []; if (list.some(r => r.s === s)) return; list.push({ s, from: here()?.o, dir, t: g.w(2) }); }
const liveRumours = () => (g?.extra.rumours ?? []).filter(r => g.st[r.s + 10] & 0x80);
function noteLog(text) { if (!g || !text) return; const log = g.extra.notesLog ??= []; const t = g.w(2); if (log.at(-1)?.text === text) return; log.push({ t, text }); if (log.length > 80) log.shift(); }
const dayHour = t => `Day ${(t >> 4) + 1}, ${HOURNAME(t & 15)}`;
function notesPages() {
  // hints, not formulas: what tends to happen and what helps, in the game's own terms; no ranges or percentages (the user's rule). The days to the next
  // demand are said because the game itself says them (the Emperor's reply, Duncan's 'The next demand from the Emperor will be in N days').
  const st = g.st, pages = [];
  { let t;
    if (!(st[0xbf] & 0x80)) t = 'The Emperor has not asked for spice yet.';
    else if (st[0xbf] & 0x10) t = 'The Emperor is waiting for his spice, and grows angrier each day it is late.';
    else t = `The Emperor will call again in ${st[0xcf]} day${st[0xcf] === 1 ? '' : 's'}.`;
    t += '\nThe Emperor\'s demands grow with each shipment. A shipment smaller than his demand makes the next one larger. A larger shipment does not lower the next demand. It does make it come later. Two short shipments in a row turn him against the Atreides.';
    pages.push({ title: 'The Emperor', text: t }); }
  { const rs = liveRumours(); if (rs.length) pages.push({ title: 'Rumours', text: rs.map(r => `At ${g.sietchByPtr(r.from)?.name ?? 'a sietch'}, a Fremen spoke of a sietch not far ${COMMAND1[0xd9 + r.dir].trim()}. The area is marked on the Dune Map.`).join('\n') }); }
  pages.push({ title: 'Battles', text: 'A troop\'s strength comes from its numbers, its training, its motivation and its weapons. Troops attacking together share the enemy\'s blows between them.' });
  { const log = (g.extra.notesLog ?? []).slice().reverse(); if (!log.length) pages.push({ title: 'Messages', text: 'Nothing yet.' });
    let cur = []; for (const e of log.slice(0, 12)) { const line = `${dayHour(e.t)}. ${e.text}`; if (cur.length && cur.join('\n').length + line.length > 230) { pages.push({ title: 'Messages', text: cur.join('\n') }); cur = []; } cur.push(line); }   // as many as fit the page's nine lines
    if (cur.length) pages.push({ title: 'Messages', text: cur.join('\n') }); }
  return pages;
}
// OURS (with the Remastered preset): the hours a flight to s takes, from the path it would fly (flyPath, 4944 -> 5119) from where Paul is or the ornithopter
// now is, one hour every 16 steps (4b3b); null for a worm ride or Paul's own place
const hoursCache = new Map();
function flightHours(s) { if (V.mode === 'worm') return null; const p0 = V.fly ? flyPos(V.fly) : (here().k === s.k ? null : { xw: g.w(here().o + 2), row: here().y }); if (!p0) return null;
  const key = `${s.k}:${p0.xw}:${Math.round(p0.row)}`; if (!hoursCache.has(key)) { if (hoursCache.size > 200) hoursCache.clear(); hoursCache.set(key, Math.floor(flyPath(p0, s).steps / 16)); } return hoursCache.get(key); }
function cockpitTitle(sc, hot, ck, icons, pick, me, pickDesert, worm = false) {
  const TY = worm ? 0x22 : 0x26;   // 45eb-45fe: y 0x22, 4 lower in the cockpit
  const tc = h('canvas', { class: 'pic', width: 320, height: 152, style: 'z-index:3;pointer-events:none' }), c = tc.getContext('2d'), bg = ck.getContext('2d').getImageData(82, TY - 1, 158, 8);
  const sky = SKY.palettes[skyPhase()], typeCol = `rgb(${[0, 1, 2].map(k => Math.round(sky[0x61 * 3 + k] * .87)).join(',')})`;
  let typing = 0, shown = '';
  const say = (s, col, typed = false) => { clearInterval(typing); const put = n => { c.clearRect(0, 0, 320, 152); if (!ck.dataset.hd) c.putImageData(bg, 82, TY - 1); smallText(c, s.slice(0, n), 85, TY, col); };   // (with the HD panel over the cockpit the text goes straight over it)
    if (!typed) { shown = s; return put(s.length); } if (shown === s) return; shown = s; let n = 0; put(0); typing = setInterval(() => { put(++n); if (n >= s.length || !tc.isConnected) clearInterval(typing); }, 120); };
  const angle = (dx, dy) => { let a; if (Math.abs(dx) >= Math.abs(dy)) { if (Math.abs(dx) < 1) return null; a = Math.trunc(32 * dy / dx) + (dx >= 0 ? 0x40 : 0xc0); } else { if (Math.abs(dy) < 1) return null; a = Math.trunc(32 * dx / dy); if (dy >= 0) a -= 0x80; a = -a; } return a & 255; };
  const at = ev => { const r = hot.getBoundingClientRect(), gx = (ev.clientX - r.left) / r.width * 320, gy = (ev.clientY - r.top) / r.height * 152; let best = null, bd = 9; for (const i of icons) { const d = Math.abs(i.px - gx) + Math.abs(i.py - gy); if (d < bd) { bd = d; best = i; } } return [gx, gy, inWin(gx, gy) && best]; };
  say(COMMAND1[86], typeCol, true); hot.style.cursor = gameCursor('arrow');   // the game's large white arrow until the pointer is over the map
  hot.addEventListener('mousemove', ev => { const [gx, gy, ic] = at(ev); if (!inWin(gx, gy)) { hot.style.cursor = gameCursor('arrow'); return say(COMMAND1[86], typeCol, true); }
    hot.style.cursor = gameCursor('hand');   // the pointing finger over the whole map window: a place or the open desert can be picked
    if (ic) { const hrs = R.aids() ? flightHours(ic.s) : null; say(COMMAND1[67] + ic.s.name + (hrs != null ? `  ${hrs < 1 ? '< 1' : hrs} h` : ''), 'rgb(255,255,255)'); return; }   // (OURS, with the Remastered preset: the flight's hours after the name)
    const a = me ? angle(gx - me[0] + 2, gy - me[1]) : null, d = a == null ? -1 : (((a + 3) & 31) < 6 ? ((a + 3) >> 5) & 7 : -1);
    say(COMMAND1[163] + (d >= 0 ? ' ' + COMMAND1[217 + d] : ''), 'rgb(255,255,255)'); });
  hot.addEventListener('mouseleave', () => say(COMMAND1[86], typeCol, true));
  // a click on a place (seg000:450e-4569): its voice starts (456c: 0x2BC + ((first name - 1) << 4 | last name), file PZ<hex>I), the title blinks nine times
  // (100 ms shown, 50 ms blank) while it speaks, the game waits for the voice to end, then the flight begins; your own place does nothing (452d)
  let busy = false; V.cockpitIcons = icons;
  // a click on open desert (4586 -> 4944 with di = FFF0 + direction): its voice 0x2AC + direction (0x2BB without one), the title blinks as for a place,
  // then a desert flight heads for the point clicked
  hot.addEventListener('click', async ev => { const [gx, gy, ic] = at(ev); if (busy || ic || !pickDesert || !inWin(gx, gy)) return; busy = true;
    const a = me ? angle(gx - me[0] + 2, gy - me[1]) : null, d = a == null ? -1 : (((a + 3) & 31) < 6 ? ((a + 3) >> 5) & 7 : -1), t = COMMAND1[163] + (d >= 0 ? ' ' + COMMAND1[217 + d] : '');
    const voice = playFile('PZ' + (d >= 0 ? 0x2ac + d : 0x2bb).toString(16).toUpperCase() + 'I'), sleep = ms => new Promise(r => setTimeout(r, ms)); clearInterval(typing);
    for (let i = 0; i < 9; i++) { c.clearRect(0, 0, 320, 152); c.putImageData(bg, 82, TY - 1); smallText(c, t, 85, TY, 'rgb(255,255,255)'); await sleep(100); c.clearRect(0, 0, 320, 152); c.putImageData(bg, 82, TY - 1); await sleep(50); }
    c.clearRect(0, 0, 320, 152); c.putImageData(bg, 82, TY - 1); smallText(c, t, 85, TY, 'rgb(255,255,255)'); await voice; try { await pickDesert(ck.fromWin(gx, gy)); } catch (e) { busy = false; throw e; } });
  hot.addEventListener('click', async ev => { const [, , ic] = at(ev); if (!ic || busy || (!V.fly && ic.s.k === here().k)) return; busy = true; const s = ic.s;   // your own place is refused only on the ground (4526: [11C9] & 3 set in flight skips 452d)
    const id = 0x2bc + ((((g.st[s.o] - 1) << 4) | g.st[s.o + 1]) & 255), voice = playFile('PZ' + id.toString(16).toUpperCase().padStart(3, '0') + 'I'), sleep = ms => new Promise(r => setTimeout(r, ms)); clearInterval(typing);
    for (let i = 0; i < 9; i++) { c.clearRect(0, 0, 320, 152); c.putImageData(bg, 82, TY - 1); smallText(c, COMMAND1[67] + s.name, 85, TY, 'rgb(255,255,255)'); await sleep(100); c.clearRect(0, 0, 320, 152); c.putImageData(bg, 82, TY - 1); await sleep(50); }
    c.clearRect(0, 0, 320, 152); c.putImageData(bg, 82, TY - 1); smallText(c, COMMAND1[67] + s.name, 85, TY, 'rgb(255,255,255)'); await voice; try { await pick(s); } catch (e) { busy = false; throw e; } });
  sc.append(tc);
}
// OURS (with the Remastered preset): the Dune Map's legend (the map menu's Legend row), a box like the map's own windows with the game's ONMAP icons
// (mapIcon: 122 sietch, 127 one beyond your reach, 123 the Atreides palace, 124 a village, 125 a Harkonnen fortress, 126 the Harkonnen palace; the troop
// figures 0 / 1 / 2 for spice / army / ecology work, 120 plants) and the remaster's rumour ring
// OURS: the remaster's map buttons (zoom and Legend) are filled with the control panel's own metal - a patch of
// panel sprite 0 (ICONES) in the map's colours, repeated - under a light wash so the dark letters stay readable
let metalTile = null;
function metalFill(x, X, Y, W, H) {
  if (!metalTile) { const sp = panelSprite(0, 'map'), t = document.createElement('canvas'); t.width = 20; t.height = 14; t.getContext('2d').drawImage(sp, 4, 3, 20, 14, 0, 0, 20, 14); metalTile = t; }
  x.save(); x.fillStyle = x.createPattern(metalTile, 'repeat'); x.fillRect(X, Y, W, H); x.fillStyle = 'rgba(200,214,255,0.45)'; x.fillRect(X, Y, W, H); x.restore(); }
// the legend's hover hints (OURS): hints, not figures - keep them in step with the rules they describe (as the notebook's, notesPages)
const LEGEND_HINT = {   // descriptions, not instructions (the user's rule): what a thing is and how it behaves
  'Atreides palace': 'Residence of House Atreides on Dune.', 'Harkonnen palace': 'Residence of House Harkonnen on Dune.',
  'Sietch': 'A Fremen community living in the rock.', 'Sietch out of reach': 'A sietch too far away for Paul to command from where he is.',
  'Harkonnen fortress': 'A Harkonnen stronghold with its own troops.', 'Village (smugglers)': 'A village where smugglers sell equipment for spice.',
  'Troop: spice': 'Fremen mining or prospecting spice, or searching for equipment.', 'Troop: army': 'Fremen training, spying or attacking.',
  'Troop: ecology': 'Fremen looking after water, trees and bulbs.', 'Plants': 'Land where plants have taken hold.',
  'Rumoured sietch': 'The area where a Fremen said a sietch lies.',
  'Harvester': 'A machine that mines spice much faster. Worms are attracted to it.', 'Ornithopter': 'A flying craft. A troop that has one travels faster and sees worms coming.',   // 714c: a harvester troop with an ornithopter (+19 bit 0x40) escapes the worms; 6ced: it walks 8 steps an hour, not 4
  'Krys knives': 'The Fremen\'s traditional blades.', 'Laser guns': 'Energy weapons, more powerful than knives.', 'Weirding modules': 'Sound weapons, more powerful than laser guns.',
  'Atomics': 'The most powerful weapons on Dune.', 'Bulbs': 'Plant bulbs for growing vegetation.' };
async function mapLegend() {
  const cv = h('canvas', { class: 'pic crisp', width: 320, height: 152, style: 'z-index:3;pointer-events:none' }), x = cv.getContext('2d'); x.imageSmoothingEnabled = false;
  // an entry shows once the player has come across it (kept in extra.legendSeen, so it stays): a place of that kind discovered, a troop at that kind of
  // work, plants on the map (land flag 0x10), a rumour heard; the Atreides palace from the start
  const seen = new Set(g.extra.legendSeen ?? []), S = g.sietches.filter(q => q.discovered);
  if (S.some(q => q.area >= 0x30)) seen.add(126); if (S.some(q => q.area < 0x20)) seen.add(122); if (g.w(0x1176) >= 2 && S.some(q => q.area < 0x20 && placeDist(q) > g.w(0x1176))) seen.add(127);   // only once Paul's reach has grown (CONTACT FREMEN TROOPS, [1176] >= 2): before that it only means far away
  if (S.some(q => q.area >= 0x28 && q.area < 0x30)) seen.add(125); if (S.some(q => q.area > 0x20 && q.area < 0x28)) seen.add(124);
  for (let i = 0; i < 67; i++) { const j = g.st[0x8aa + 27 * i + 3]; if (j >= 0x80 || (j & 0x20)) continue; const n = j & 15; if (n <= 2) seen.add(0); else if (n >= 4 && n <= 6) seen.add(1); else if (n === 8 || n === 9) seen.add(2); }
  if (!seen.has(120) && g.plane) for (let i = 0; i < 0xc5f9; i++) if (g.mapFlag(i) === 0x10) { seen.add(120); break; }
  if (liveRumours().length) seen.add('ring'); g.extra.legendSeen = [...seen];
  const far = g.w(0x1176) >= 2;   // before Paul's reach grows nearly every sietch is drawn with the brown icon (127: beyond the reach of 1), so that is 'Sietch'
  const rows = [[123, 'Atreides palace'], [126, 'Harkonnen palace'], [far ? 122 : 127, 'Sietch', 122], [127, 'Sietch out of reach'], [125, 'Harkonnen fortress'], [124, 'Village (smugglers)'], [0, 'Troop: spice'], [1, 'Troop: army'], [2, 'Troop: ecology'], [120, 'Plants'], ['ring', 'Rumoured sietch']]   // the troop figures by job group (T16B6: 16a2 / 16aa / 16ae)
    .filter(([k, , key]) => k === 123 || seen.has(key ?? k));
  // page 2 (OURS): the equipment, by the troop and place windows' icons (KITSPR, DS:192F: slot k is bit 0x80 >> k of a troop's +19, and a place's
  // +14 + k its stock); an item shows once one of your troops carries it or a place Paul has been to (not a Harkonnen one) stocks it
  const kit = new Set(g.extra.legendKit ?? []);
  for (let i = 0; i < 67; i++) { const o = 0x8aa + 27 * i; if (g.st[o + 3] >= 0x80 || g.st[o + 0x10] & 0x80) continue; for (let k = 0; k < 7; k++) if (g.st[o + 0x19] & (0x80 >> k)) kit.add(k); }
  for (const q of S) { if (!q.visited || q.area >= 0x30 || (q.area >= 0x28 && !(g.st[q.o + 10] & 8))) continue; for (let k = 0; k < 7; k++) if (g.st[q.o + 0x14 + k]) kit.add(k); }   // only places Paul has been to (+0A bit 0x10) and the Harkonnens do not hold: their stock is not seen
  g.extra.legendKit = [...kit];
  const KITNAME = ['Harvester', 'Ornithopter', 'Krys knives', 'Laser guns', 'Weirding modules', 'Atomics', 'Bulbs'];
  const page = V.mp?.legend === 2 ? [...kit].sort().map(k => [KITSPR[k], KITNAME[k]]) : null;
  if (page) { rows.length = 0; rows.push(...(page.length ? page : [[null, 'No equipment yet']])); }
  const X = 8, Y = 6, W = 132, RH = 12, H = 20 + RH * rows.length;   // (+10: the line saying what a click shows)
  x.fillStyle = 'rgb(140,156,222)'; x.fillRect(X, Y, W, H); x.strokeStyle = 'rgb(28,28,92)'; x.lineWidth = 1; x.strokeRect(X + 0.5, Y + 0.5, W - 1, H - 1);
  for (const [i, [k, label]] of rows.entries()) { const cy = Y + 8 + RH * i + RH / 2;
    if (k === 'ring') { x.save(); x.beginPath(); x.ellipse(X + 14, cy, 8, 5, 0, 0, Math.PI * 2); x.setLineDash([2, 2]); x.strokeStyle = 'rgba(70,20,10,0.85)'; x.stroke(); x.restore(); }
    else if (k != null) { const im = await onmap(k); if (im?.naturalWidth) { const sc = Math.min(1, 12 / im.height, 22 / im.width); x.drawImage(im, Math.round(X + 14 - im.width * sc / 2), Math.round(cy - im.height * sc / 2), im.width * sc, im.height * sc); } }
    smallText(x, label, X + 30, cy - 3, 'rgb(20,20,70)'); }
  smallText(x, V.mp?.legend === 2 ? '> Click: places' : '> Click: equipment', X + 30, Y + H - 11, 'rgb(60,60,130)');
  // a click on the box turns its page (places <-> equipment); the map's own clicks elsewhere are untouched
  const pc = (v, d) => `${v / d * 100}%`, hot = h('div', { 'data-legend': '1', style: `position:absolute;z-index:6;cursor:${gameCursor('hand')};left:${pc(X, 320)};top:${pc(Y, 152)};width:${pc(W, 320)};height:${pc(H, 152)}` });
  hot.addEventListener('click', ev => { ev.stopPropagation(); V.mp.legend = V.mp.legend === 2 ? 1 : 2; render(); });
  // pointing at a line shows its hint in a small box beside the legend (drawn like it, in the map's small font)
  let tip = null; const hide = () => { tip?.remove(); tip = null; };
  hot.addEventListener('mousemove', ev => { const r = hot.getBoundingClientRect(), gy = Y + (ev.clientY - r.top) / r.height * H, i = Math.floor((gy - Y - 8) / RH), row = rows[i], text = row && LEGEND_HINT[row[1]];
    if (!text) return hide(); if (tip?.dataset.i === String(i)) return; hide();
    const tw = 160, words = text.split(' '), lines = []; let ln = ''; for (const w of words) { const t = ln ? ln + ' ' + w : w; if (smallWidth(t) > tw - 9 && ln) { lines.push(ln); ln = w; } else ln = t; } lines.push(ln);   // wrapped by the font's own widths
    const th = 6 + 7 * lines.length, ty = Math.min(150 - th, Math.max(2, Y + 8 + RH * i - 2)), c = h('canvas', { class: 'pic crisp', width: 320, height: 152, style: 'z-index:5;pointer-events:none' }), cx = c.getContext('2d');
    cx.fillStyle = 'rgb(140,156,222)'; cx.fillRect(X + W + 3, ty, tw, th); cx.strokeStyle = 'rgb(28,28,92)'; cx.strokeRect(X + W + 3.5, ty + 0.5, tw - 1, th - 1);
    lines.forEach((l, k) => smallText(cx, l, X + W + 7, ty + 3 + 7 * k, 'rgb(20,20,70)')); c.dataset.i = String(i); tip = c; hot.parentNode?.append(c); });
  hot.addEventListener('mouseleave', hide);
  return [cv, hot];
}
// OURS (HD sprites): the Dune Map's ground at 4x by xBR. The canvas keeps everything drawn over the ground; where a pixel is still the ground's
// own it is made clear, and the smoothed ground shows through from the layer under it
// OURS (HD sprites): a map window's ground (one map byte a pixel) at 4x by xBR, as a canvas to draw over its window in a 4x canvas
// OURS (HD sprites): the Dune Map's close-up ground at 4x from the zoom routine's own levels (zmap.js, DNVGA entry 29): each pixel's level (0-255,
// the driver's quarter steps between map cells and its blended rows) interpolated in straight lines to 4x, then cut to a colour as 2343 does
// (palette 16 + level / 16) - the bands where the map's heights put them, with smooth edges
function hdLevelsGround(row, xw) {
  const lev = new Uint8Array(320 * 200); zoomedMap(MAPTEX.d, MAPTEX.t, Math.max(-75, Math.min(75, Math.round(row))), xw & 0xffff, lev);
  const S = 4, W = 320, H = 152, OW = W * S, OH = H * S, cv = document.createElement('canvas'); cv.width = OW; cv.height = OH;
  const cx = cv.getContext('2d'), im = cx.createImageData(OW, OH), d = im.data, L = (x, y) => lev[(y < 0 ? 0 : y >= H ? H - 1 : y) * 320 + (x < 0 ? 0 : x >= W ? W - 1 : x)];
  for (let Y = 0; Y < OH; Y++) { const fy = (Y + 0.5) / S - 0.5, y0 = Math.floor(fy), ty = fy - y0;
    for (let X = 0; X < OW; X++) { const fx = (X + 0.5) / S - 0.5, x0 = Math.floor(fx), tx = fx - x0;
      const v = (L(x0, y0) * (1 - tx) + L(x0 + 1, y0) * tx) * (1 - ty) + (L(x0, y0 + 1) * (1 - tx) + L(x0 + 1, y0 + 1) * tx) * ty;
      const c = ZCOL[16 + ((Math.round(v) >> 4) & 15)], o = 4 * (Y * OW + X); d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; } }
  cx.putImageData(im, 0, 0); return cv;
}
function hdMapPic(img) { const c = document.createElement('canvas'); c.width = img.width * 4; c.height = img.height * 4; c.getContext('2d').putImageData(xbrScale(img, 4), 0, 0); return c; }
async function hdMapGround(cv, snap, icons = [], ground = null) {
  const x = cv.getContext('2d'), cur = x.getImageData(0, 0, 320, 152), a = cur.data, b = snap.data;
  for (let i = 0; i < a.length; i += 4) if (a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2]) a[i + 3] = 0;
  x.putImageData(cur, 0, 0);
  const g = h('canvas', { class: 'pic', width: 1280, height: 608 }), gx = g.getContext('2d'); if (ground) gx.drawImage(ground, 0, 0); else gx.putImageData(xbrScale(snap, 4), 0, 0); cv.before(g);   // (ground: the close-up's, from the levels; else the picture by xBR)
  // the places and plants, in the order drawn, at 4x inside the map's window (4,4)-(316,148): their hqx versions, the original pixels if one is missing
  gx.save(); gx.beginPath(); gx.rect(16, 16, 1248, 576); gx.clip(); gx.imageSmoothingEnabled = true;
  for (const [k, X, Y, w, hh] of icons) { const hd = await onmapHD(k), im = hd ?? await onmap(k); gx.imageSmoothingEnabled = !!hd; gx.drawImage(im, X * 4, Y * 4, w * 4, hh * 4); }
  gx.restore();
}
async function renderMap(sc, flight = false) {   // seg000:5d95 (middle of 5d6d: ground, places, plants 633b, troops)
  const gen = renderGen; BOXES = [];
  if (!flight) { await map2Tex(); g.regionLand(); }   // 5584: opening the Dune Map hands the land of a region whose forts have all fallen to the Atreides (55c0)
  // the density window's place ([11C1] / [11C3], 75 / 15 at first; the player drags it by its title bar: 5978-59fb, x 5-145, y 5-29)
  let ODX = (g.w(0x11c1) || 75) - 75, ODY = (g.w(0x11c3) || 15) - 15;
  sc.className = 'room'; const mp = V.mp ??= { mode: 'idle', intro: true }; let cc = null; if (flight) { const me0 = here(), fp = V.fly ? flyPos(V.fly) : null; mp.cc ??= fp ? { xw: fp.xw, row: Math.round(fp.row) } : { xw: g.st[me0.o + 2] | g.st[me0.o + 3] << 8, row: me0.y }; cc = mp.cc; } if (flight) { mp.mode = mp.mode === 'siet' ? 'siet' : 'idle'; }   // the cockpit's view starts where you are (seg000:4320 -> 5b5d get_map_position)
  // the view as the game keeps it: the centre x word [197C] and row [197E] (from where Paul is, 5b5d; rows within +-75, b6c3)
  if (!mp.view) mp.view = paulMapPos(); mp.view.row = Math.max(-75, Math.min(75, mp.view.row));
  // OURS (with the Remastered preset): the zoomed-out view, mp.far - the map at its own scale (the driver's flat blit b714, as the map inset draws it)
  // instead of 4 times blown up; only while nothing else is open on the map (no troop's box, no density window, not in the cockpit)
  if (mp.far && (flight || mp.mode !== 'idle' || V.overlay || !R.aids())) mp.far = false;
  const far = !!mp.far, K = far ? 1 : 4, FS = far ? 0.5 : 1;
  if (far) mp.view.row = Math.max(-26, Math.min(26, mp.view.row));   // the window's 144 rows stay within the map's -98..98: no black beyond the poles   // K: screen pixels per map row (b647's zoom shift 2 -> 4); FS: the icons and figures half size when far
  const wOf = r => MAPTEX.t.getUint16(Math.min(98, Math.abs(Math.round(r))) * 8 + 2);
  // b647 with the zoom shift 2: x = 160 + (signed (x word - [197C]) * 2 * the row's width) * 4 / 65536, y = 76 + (row - [197E]) * 4
  // (far: every row stretched to the full width - the same longitude in the same column on every row, the equator's cells 1 pixel wide - so the planet
  // fills the window instead of the flat blit's oval)
  const SP = (xw, row) => [160 + Math.floor((((xw - mp.view.xw) << 16) >> 16) * 2 * wOf(far ? 0 : row) * K / 65536), 76 + (row - mp.view.row) * K];
  // 79ee-7a1b: with a troop's box up the box goes at the top (5,5) when the troop is in the lower half of the map (its y >= 0x4C), else at the
  // bottom (y 0x50), and the density window right under or over it at (0x5C, 0x1E) or (0x5C, 0x0E) - not where it was dragged
  let TBY = 0; { const tr = mp.troop != null && (mp.mode === 'troop' || mp.mode === 'move') ? g.troop(mp.troop) : null; if (tr?.at && !flight) { const [, ty] = SP(g.w(tr.at.o + 2), tr.at.y); const top = ty >= 0x4c; TBY = top ? 0 : 0x50 - 5; ODX = 0x5c - 75; ODY = (top ? 0x1e : 0x0e) - 15; } }
  const S = g.sietches, T = g.troops, me = here(); await groundCanvas();
  const cv = h('canvas', { class: 'pic', width: 320, height: 152 }), x = cv.getContext('2d'); x.imageSmoothingEnabled = false;
  if (!far) drawZoomed(x, mp.view.row, mp.view.xw);
  else { x.fillStyle = '#000'; x.fillRect(0, 0, 320, 152); const M = MAPTEX.d, T = MAPTEX.t, im = x.createImageData(312, 144), e0 = 2 * T.getUint16(2);
    // the flat blit's colours (b714 -> 23EB: palette 16 + the cell's low nibble), each row's cells (2 x its width, from TABLAT at 25340 +- its offset)
    // spread over the whole width
    for (let wy = 0; wy < 144; wy++) { const R = mp.view.row + (wy + 4 - 76), e = Math.abs(R); if (e > 98) continue; const bx = 2 * T.getUint16(e * 8 + 2), si = 25340 + (R < 0 ? -T.getUint16(e * 8) : T.getUint16(e * 8));
      for (let wx = 0; wx < 312; wx++) { const xw = (mp.view.xw + Math.round((wx + 4 - 160) * 65536 / e0)) & 0xffff, col = Math.floor(xw * bx / 65536) % bx, c = ZCOL[0x10 + ((M[si + col] ?? 0) & 15)] ?? [0, 0, 0], o = 4 * (wy * 312 + wx);
        im.data[o] = c[0]; im.data[o + 1] = c[1]; im.data[o + 2] = c[2]; im.data[o + 3] = 255; } }
    x.putImageData(im, 4, 4); }
  // OURS (HD sprites): the ground smoothed at 4x by xBR (xbr.js) on a layer of its own under this canvas; what is drawn here over the ground
  // (places, frame, boxes) stays, and the ground's own pixels are cleared once the canvas is up (hdMapGround)
  const groundSnap = !flight && R.on('hdSprites') ? x.getImageData(0, 0, 320, 152) : null;
  // (HD sprites: the places and plants go on the smoothed ground's 4x layer, drawn from their 4x versions, instead of on this canvas)
  const hdIcons = groundSnap ? [] : null;
  const sprite = async (k, px, py) => { const im = await onmap(k), w = im.width * FS, hh = im.height * FS; if (hdIcons) { hdIcons.push([k, Math.round(px - w / 2), Math.round(py - hh / 2), w, hh]); return; } x.save(); if (!flight) { x.beginPath(); x.rect(4, 4, 312, 144); x.clip(); } x.drawImage(im, Math.round(px - w / 2), Math.round(py - hh / 2), w, hh); x.restore(); };   // inside the map's window (4,4)-(316,148)
  // troop figures play their loop (walking, mining, training, ecology, attacking...): each figure remembers the ground under it and a timer redraws the next frame there (seg000:6770 frame loops, one step a quarter second)
  // Troop figures (seg000:6715 -> 6757): every troop in the list of each place on the screen, then every walking troop. A settled one stands at
  // its place's screen position plus the offset of its slot (+2) from the table at DS:1672 (the two rows swapped while the place is under
  // attack, +0A bit 2: 686e); a walking one at its own map position (+6/+8 through b647, shown from -16 to 0x148 across, -16 to 0xA0 down).
  // Each is an animation (c5cf -> c60b): centred once on its first sprite, its next frame picked at random (c5f7), and every step (6b4b)
  // shows the next frame's sprite and moves the figure by that frame's (dx, dy) (c661); a single frame stays still.
  const SLOTOFF = [[0, 13], [22, 13], [-22, 13], [22, 0], [-22, 0], [22, -14], [-22, -14], [0, -14], [-6, -8], [0, -8], [-12, -8], [6, -8], [-18, -8], [-9, -10], [3, -10], [-15, -10]];
  const figs = [];
  const addFig = async (frames, px, py, troop) => { if (!frames.length) return; const ims = await Promise.all(frames.map(f => onmap(f[0]))), hds = R.on('hdSprites') ? await Promise.all(frames.map(f => onmapHD(f[0]))) : null;
    figs.push({ frames, ims, x: Math.round(px - (ims[0].width * FS) / 2), y: Math.round(py - (ims[0].height * FS) / 2), s: FS, cur: 0, next: frames.length > 1 ? Math.floor(Math.random() * frames.length) : -1, troop, hds }); };
  const hot = h('div', { style: 'position:absolute;inset:0;z-index:4' });
  // 5c76: a click on the map goes first to the window it falls in - the front one ([DBE0]: the density window 4710, a troop's box 18E9, a place's
  // box 1668), then the second ([DBE2]) - and only that window acts; nothing under it on the map is reached. Outside them: MODIFY EQUIPMENT ends
  // (46F5 -> d2e2), else a troop's figure (6946 -> 872c), else the place within 0x14 (5fb0), else every box and window closes (5cca). Ours: the boxes
  // drawn this time (BOXES) are the windows; a click inside one reaches only the window's own controls
  const myWins = BOXES, inWindow = (gx, gy) => myWins.some(([x, y, w, hh]) => gx >= x && gx < x + w && gy >= y && gy < y + hh);
  hot.addEventListener('click', ev => { const r = hot.getBoundingClientRect(), gx = (ev.clientX - r.left) / r.width * 320, gy = (ev.clientY - r.top) / r.height * 152;
    ev.inWindow = inWindow(gx, gy); if (ev.inWindow && (ev.target === hot || ev.target.dataset?.layer === 'map')) { ev.stopImmediatePropagation(); ev.preventDefault(); } }, true);
  // OURS (with the Remastered preset): the wheel zooms the map out and in; zoomed out, a click on the open map zooms in on that point (a place's own spot
  // zooms in on the place)
  if (!flight && R.aids()) {
    hot.addEventListener('wheel', ev => { ev.preventDefault(); const want = ev.deltaY > 0; if (want === far || mp.mode !== 'idle' || V.overlay) return; mp.far = want; render(); }, { passive: false });
    if (far) hot.addEventListener('click', ev => { if (ev.target !== hot || ev.inWindow) return; const r = hot.getBoundingClientRect(), gx = (ev.clientX - r.left) / r.width * 320, gy = (ev.clientY - r.top) / r.height * 152;
      const row = Math.max(-75, Math.min(75, Math.round(mp.view.row + (gy - 76)))); mp.view = { xw: (mp.view.xw + Math.round((gx - 160) * 65536 / (2 * wOf(0)))) & 0xffff, row }; mp.far = false; ev.stopImmediatePropagation(); render(); }, true); }
  const hs = (px, py, w, hh, title, fn, layer = 'map') => layer === 'map' && (flight || mp.mode === 'move' || (mp.troop != null && px >= 3 && px < 229 && py >= 2 + TBY && py < 72 + TBY)) || hot.append(h('div', { 'data-layer': layer, 'data-gx': px, 'data-gy': py, title, style: `position:absolute;left:${(px - w / 2) / 3.2}%;top:${(py - hh / 2) / 1.52}%;width:${w / 3.2}%;height:${hh / 1.52}%`, onclick: ev => { ev.stopPropagation(); fn(); } }));
  const choose = s => { if (mp.mode === 'move') { const o = V.order; if (!o) return;
    if (o.pros) {   // 8256-8298: a sietch or one of our forts only; a full list starts again; the third sends them off after 0x32 ticks
      if (s.area >= 0x20 && !(g.st[s.o + 10] & 8)) return; if (o.picked.length >= 3) o.picked = []; o.picked.push(s.k); V.tip = s.name; render(); if (o.picked.length >= 3) setTimeout(() => { if (V.order === o) doneOrder(); }, 250); return; }
    if (!o.picked.includes(s.k)) o.picked.push(s.k); if (o.picked.length >= o.max) return doneOrder(); V.tip = s.name; return render(); } mp.mode = flight ? 'siet' : (mp.mode === 'contact' ? 'contact' : 'siet'); mp.sk = s.k; mp.intro = false; if (!flight) V.flipFromMain = true; render(); };
  // 5dd6 -> 633b -> 634d -> 636a / 639a -> 63c7: the plants. At the start of the places' drawing, for each of the window's 36 map rows (from the view's row - 18; y = 76 + 4 x (row - view row), inside
  // (4,4)-(316,148)), the cells from the one at the view's x word to the right (+4 pixels a cell, up to x 316) and to the left (up to x 4), the row wrapping round: a cell whose flags (bits 4-5)
  // are 0x10 is a plant, drawn as ONMAP 0x78 (120), or 0x79 (121) when the next cell is a plant too, at the cell's place + (map index & 3) down and ((row length + index) >> 2 & 3) across
  // (63d6-63e6), the sprite centred as c343 does. They come under the places' icons and the troops.
  if (MAPTEX.d && MAPTEX.t && !far) { const M = MAPTEX.d, cellFlag = i => (g.mapFlag(i) ?? (M[i] & 0x30)) & 0x30;
    for (let r = mp.view.row - 18; r < mp.view.row + 18; r++) { const py = 76 + (r - mp.view.row) * 4; if (py < 4 || py >= 148 || Math.abs(r) > 98) continue;
      const [i0, n] = mapIndex(mp.view.xw & 0xffff, r), base = mapIndex(0, r)[0], col0 = i0 - base; if (!(n > 0) || col0 < 0 || col0 >= n) continue;
      const plant = async (px, col) => { const i = base + col; if (cellFlag(i) !== 0x10) return; const next = cellFlag(base + (col + 1) % n) === 0x10;   // (the word at the cell: the next byte in memory)
        await sprite(next ? 121 : 120, px + (((n + i) >> 2) & 3), py + (i & 3)); };
      for (let k = 0, px = 160; px < 316; k++, px += 4) await plant(px, (col0 + k) % n);          // 636a: to the right
      for (let k = 0, px = 160; px >= 4; k++, px -= 4) await plant(px, ((col0 - k) % n + n) % n);  // 639a: to the left (the first cell again)
    } }
  for (const s of S) { if (!s.discovered && !flight) continue;
    const [px, py] = SP(g.w(s.o + 2), s.y); if (px < -20 || px > 340 || py < -20 || py > 172) continue; const trs = T.filter(t => t.atreides && t.rallied && !t.moving && t.at?.k === s.k), hk = T.filter(t => t.harkonnen && t.at?.k === s.k);
    // the game's icons (seen in your captures): the Carthag palace is the big pink fortress, Arrakeen's palace the big blue one, a village the small pink figure, a sietch the Harkonnens
    // hold (a fort: its rooms are the fortress set, area above 0x21) the small blue tower with their red troops beside it, any other discovered sietch the grey dome
    const icon = mapIcon(s);
    await sprite(icon, px, py);
    for (let id = g.st[s.o + 9], guard = 0; id && guard++ < 70; ) { const q = T[id - 1], o = 0x8aa + 27 * (id - 1); id = g.st[o + 1]; if (!q || (g.st[o + 3] & 0x40)) continue;
      const [ox, oy] = SLOTOFF[((g.st[o + 2] - 1) ^ (g.st[s.o + 10] & 2 ? 8 : 0)) & 15]; await addFig(troopFrames(q), px + ox * FS, py + oy * FS, q); }
    hs(px, py, far ? 12 : 24, far ? 8 : 14, `${s.name}${s.prospected ? ' · density ' + s.density : ''}`, far ? () => { mp.far = false; mp.view = { xw: g.w(s.o + 2), row: s.y }; render(); } : () => choose(s));   // (far: a click on a place zooms in on it)
  }   // (the troops are clicked on their figures as drawn: 6946, below)
  // OURS (with the Remastered preset): each rumoured sietch (noteRumour) as a faint ring over a rough area: centred near it, not on it (an offset of up to
  // 3 map units fixed per sietch), 6 units across - a place to look, not the place
  if (R.aids()) for (const r of liveRumours()) { const sx = g.w(r.s + 2), sy = g.sietchByPtr(r.s)?.y ?? 0, ox = ((r.s * 37) % 7) - 3, oy = ((r.s * 53) % 7) - 3;
    const [px, py] = SP((sx + ox * 256) & 0xffff, sy + oy); if (px < -40 || px > 360 || py < -40 || py > 192) continue;
    x.save(); if (!flight) { x.beginPath(); x.rect(4, 4, 312, 144); x.clip(); } x.beginPath(); x.ellipse(px, py, 26 * K / 4, 22 * K / 4, 0, 0, Math.PI * 2); x.setLineDash([3, 3]); x.lineWidth = 1; x.strokeStyle = 'rgba(70,20,10,0.85)'; x.stroke(); x.fillStyle = 'rgba(70,20,10,0.12)'; x.fill(); x.restore(); }
  if (!flight && mp.legend && R.aids()) sc.append(...await mapLegend());
  // OURS (with the Remastered preset): two small buttons in the map window's bottom-right corner, drawn like the legend's box: Legend (show / hide)
  // and the zoom (- close-up -> far, + far -> close-up); not while a troop's box, the density window or a move is up
  if (!flight && R.aids() && mp.mode === 'idle' && !V.overlay) {
    const bc = h('canvas', { class: 'pic crisp', width: 320, height: 152, style: 'z-index:3;pointer-events:none' }), bx = bc.getContext('2d'), btn = (X, Y, W, H, label) => {
      metalFill(bx, X, Y, W, H);
      // a bevel, lit from the top-left, in the map frame's own four blues (mapFrame: ONMAP 0xF6-0xFC), lightest to darkest: the top and left edges light,
      // the bottom and right dark, two pixels each; a thin dark outline round it parts it from the sand
      const [L1, L2, D2, D1] = [0xfc, 0xfa, 0xf8, 0xf6].map(k => PANELDATA.sheets.ONMAP[k - 239]).sort((a, b) => (b[0] + b[1] + b[2]) - (a[0] + a[1] + a[2])).map(c => `rgb(${c.join(',')})`);
      const px = (c, x0, y0, w, h) => { bx.fillStyle = c; bx.fillRect(x0, y0, w, h); };
      px(L1, X, Y, W, 1); px(L1, X, Y, 1, H); px(L2, X + 1, Y + 1, W - 2, 1); px(L2, X + 1, Y + 1, 1, H - 2);
      px(D1, X, Y + H - 1, W, 1); px(D1, X + W - 1, Y, 1, H); px(D2, X + 1, Y + H - 2, W - 2, 1); px(D2, X + W - 2, Y + 1, 1, H - 2);
      bx.strokeStyle = 'rgb(20,20,60)'; bx.lineWidth = 1; bx.strokeRect(X - 0.5, Y - 0.5, W + 1, H + 1);
      smallText(bx, label, X + Math.round((W - smallWidth(label)) / 2), Y + Math.round((H - 7) / 2), 'rgb(20,20,70)'); };
    const pc = (v, d) => `${v / d * 100}%`, zone = (X, Y, W, H, fn) => { const z = h('div', { style: `position:absolute;z-index:6;cursor:${gameCursor('hand')};left:${pc(X, 320)};top:${pc(Y, 152)};width:${pc(W, 320)};height:${pc(H, 152)}` }); z.addEventListener('click', ev => { ev.stopPropagation(); fn(); }); return z; };
    const lab = mp.legend ? 'Hide legend' : 'Legend', lw = smallWidth(lab) + 5, lx = 290 - lw;   // the Legend button sized to its word, right-aligned to the zoom button
    btn(lx, 135, lw, 10, lab);
    btn(297, 135, 12, 10, ''); bx.fillStyle = 'rgb(20,20,70)'; bx.fillRect(300, 139, 6, 2); if (far) bx.fillRect(302, 137, 2, 6);   // the zoom button, the Legend button's height: a bold - (zoom out) or + (zoom in), drawn as bars
    sc.append(bc, zone(lx, 135, lw, 10, () => { mp.legend = mp.legend ? 0 : 1; render(); }), zone(297, 135, 12, 10, () => { mp.far = !far; render(); })); }
  // troops on the move (the only Fremen seen walking): the figure stands at the troop's own map position (+6/+8), which seg000:8604 steps toward its sietch every hour
  for (const q of T.filter(q => q.atreides && q.rallied && q.moving && q.dest)) {
    const [px, py] = SP(q.pos.x, q.pos.y); if (px <= -16 || px >= 0x148 || py <= -16 || py >= 0xa0) continue;
    const [qx, qy] = SP(g.w(q.dest.o + 2), q.dest.y), ddx = qx - px, ddy = qy - py, dir = Math.abs(ddx) >= Math.abs(ddy) ? (ddx < 0 ? 3 : 1) : (ddy < 0 ? 0 : 2);   // seg000:6827: larger difference decides; columns north 0, east 1, south 2, west 3
    await addFig(troopFrames(q, dir), px, py, q);
  }
  const animFigs = !flight;
  // (with the density window up the troops and places outside it can still be picked: 5c76 tests the window first, then 6946 and 5e6d)
  // ---- the spice density window (170x108 frame, ONMAP 141): drawn before the boxes, so a sietch or troop picked on the map shows its box above it ----
  if ((V.overlay && !flight) || mp.mode === 'move' || (flight && V.overlay)) {
    // the window as the game draws it (seg000:5406-5575, b6c3 -> b714, b7d2): MAP2 (a field id per byte) copied one pixel per byte and one row per row into the 160x88 interior at (80,22),
    // centred on the map view's centre (xword [197c], row [197e], clamped to +-43); a row shorter than 160 is centred; the colour of each field comes from seg000:57e5:
    // not prospected 0x75 (lighter grey), prospected 0x50 + density/16 (the legend ramp), fields of undiscovered places 0x70 (dark grey)
    densIcons = [];
    x.save(); x.translate(ODX, ODY);   // drawn at the default place (75,15) and moved where the window was dragged ([11C1] / [11C3])
    const WX = 75, WY = 15, ix = 80, iy = 22, iw = 160, ih = 89, img = x.createImageData(iw, ih), M2 = await map2Tex(), gid = new Uint8Array(iw * ih); densGid = gid;
    const GREY70 = [50, 54, 60], GREY75 = [79, 77, 81], RAMP0 = [[21, 10, 4], [45, 32, 13], [58, 40, 16], [74, 53, 21], [87, 62, 25], [103, 76, 32], [117, 90, 37], [131, 104, 42], [147, 118, 48], [163, 137, 56], [179, 154, 63], [198, 173, 72], [211, 193, 79], [224, 210, 86], [235, 228, 95], [244, 239, 101]];
    const PAL50 = [[32, 12, 0], [60, 36, 0], [72, 44, 0], [89, 56, 0], [101, 64, 0], [117, 76, 0], [129, 89, 0], [141, 101, 0], [157, 113, 0], [170, 129, 0], [182, 145, 0], [198, 161, 0], [210, 178, 0], [226, 194, 0], [238, 214, 0], [255, 234, 0]];   // the game's own palette entries 0x50-0x5f
    // the shader lifts the blue and washes the yellows; on a real screen the eye sees them richer, so each step keeps its measured brightness but moves halfway to the game's own hue (green) and loses about half the blue lift
    const RAMP = RAMP0.map((c, k) => [c[0], Math.round((c[1] + PAL50[k][1] * c[0] / Math.max(1, PAL50[k][0])) / 2), Math.round(c[2] * .5)]);
    // the colours are the lit scanlines of each screen pixel in your captures (the mean of the brighter 60% of the pixel's rows, the way the screen looks to the eye), per step over ten captures
    const lut = Array.from({ length: 256 }, () => GREY70);
    if (!mp.occ) { for (const s of S) if (s.discovered) lut[g.st[s.o + 16]] = s.prospected ? RAMP[Math.min(15, s.density >> 4)] : GREY75; }
    else {   // the troop occupation view (seg000:583f, callback 5728): per field the troops there by what they do - spice (jobs 0,1,3), army (4-7), ecology (8 up); the game colours by which kinds are present and which has more
      const cnt = new Map(), CL = [[212, 168, 70], [196, 70, 38], [60, 215, 60]];   // spice gold and army red-orange as in your capture; ecology is the bright green
      for (let i = 0; i < 68; i++) { const o = 0x8aa + 27 * i, b = g.st[o + 3]; if (!(b & 0x40) || g.st[o] === 0) continue; const nib = b & 15; if (nib === 2) continue;
        const ptr = (b & 3) === 3 ? g.st[o + 12] | g.st[o + 13] << 8 : g.st[o + 4] | g.st[o + 5] << 8, q = g.sietchByPtr(ptr); if (!q) continue; const a = cnt.get(q.k) ?? [0, 0, 0]; a[nib >> 2 === 0 ? 0 : nib >> 2 === 1 ? 1 : 2]++; cnt.set(q.k, a); }
      for (const s of S) if (s.discovered) { const a = cnt.get(s.k), id = g.st[s.o + 16]; if (!a) { lut[id] = [46, 45, 52]; continue; } const t = a[0] + a[1] + a[2]; lut[id] = [0, 1, 2].map(k => Math.round((a[0] * CL[0][k] + a[1] * CL[1][k] + a[2] * CL[2][k]) / t)); } }
    if (!mp.dens) mp.dens = { u: mp.view.xw / 256, row: mp.view.row };   // the window's own centre (the arrows move this, not the Dune Map); it starts on the map's view
    const cu = ((mp.dens.u % 256) + 256) % 256, crow = Math.max(-44, Math.min(44, Math.round(mp.dens.row))), cxw = Math.round(cu * 256) & 0xffff;
    const tabW = r => MAPTEX.t.getUint16(Math.min(98, Math.abs(r)) * 8 + 2), tabO = r => MAPTEX.t.getUint16(Math.min(98, Math.abs(r)) * 8);
    // near a pole the real window's edge is narrower than the row table says. The same arc (half widths below, index = rows from the pole = 98 - |row|) fits both of your captures, the north pole's and the south pole's
    // (the window then shows rows down to 88 each way); further out the table is used
    const POLE_HALF = [0, 3, 5, 7, 9, 11, 13, 15, 16, 17, 18, 29, 36, 42, 47, 51, 55, 58, 61, 64, 67, 69, 72, 75, 77, 79, 80];
    const rowN = r => { const d = 98 - Math.min(98, Math.abs(r)); return d < POLE_HALF.length ? Math.min(2 * tabW(r), 2 * POLE_HALF[d]) : 2 * tabW(r); };
    for (let wy = 0; wy < ih; wy++) { const r = crow - 44 + wy; if (Math.abs(r) > 98) continue; const n = Math.max(1, rowN(r)), base = 25340 + (r >= 0 ? tabO(r) : -tabO(r));
      const c0 = Math.floor(cxw * n / 65536) - 80;
      for (let wx = 0; wx < iw; wx++) { let col, X = wx; if (n < iw) { const a = (iw - n) >> 1; if (wx < a || wx >= a + n) continue; col = ((((Math.floor(cxw * n / 65536) - (n >> 1)) + (wx - a)) % n) + n) % n; } else col = (((c0 + wx) % n) + n) % n;   // a short row (near a pole) is the whole row turned so the centre byte is in the middle (seg000:b7d2), shown centred
        if (n < iw) { const a2 = (iw - n) >> 1; if (wx < a2 + 2 || wx >= a2 + n - 2) { const o = (wy * iw + X) * 4; img.data[o] = 232; img.data[o + 1] = 196; img.data[o + 2] = 86; img.data[o + 3] = 255; continue; } }   // the planet's edge: two orange pixels at each end of a short row (the dashed arc of your captures)
        const id = M2[base + col]; gid[wy * iw + X] = id; const c = lut[id],   // (byte 0 of MAP2 is no field: the colour table starts as 0x70 everywhere, so it is the dark grey, not black)
           o = (wy * iw + X) * 4; img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255; } }
    // the gaps between fields, fitted pixel for pixel on three of your captures: the game paints the last row and the last column of every discovered field (the pixels whose lower or right neighbour is another
    // field) in the dark grey of the undiscovered land, 0x70 = (55,60,66), whatever the field's own colour; undiscovered fields are that grey already, so they show no lines
    for (let wy = 0; wy < ih; wy++) for (let wx = 0; wx < iw; wx++) { const i = wy * iw + wx, id = gid[i]; if (!id || lut[id] === GREY70) continue; const edge = (wy + 1 < ih && gid[i + iw] && gid[i + iw] !== id) || (wx + 1 < iw && gid[i + 1] && gid[i + 1] !== id); if (!edge) continue;
      const o = i * 4; img.data[o] = GREY70[0]; img.data[o + 1] = GREY70[1]; img.data[o + 2] = GREY70[2]; }
    x.fillStyle = '#000'; x.fillRect(ix, iy, iw, ih); const tmp = document.createElement('canvas'); tmp.width = iw; tmp.height = ih; tmp.getContext('2d').putImageData(img, 0, 0); x.drawImage(tmp, ix, iy);
    const fr = await onmap(141); x.drawImage(fr, WX, WY); BOXES.push([WX + ODX, WY + ODY, fr.width, fr.height]);
    const toWin = (xw, row) => [ix + 80 + ((((xw - cxw + 32768) & 0xffff) - 32768) * 2 * tabW(row) >> 16), iy + 44 + (row - crow)];   // loc_0b647: the world to the window
    for (const s of S) { if (!s.discovered) continue; const [px, py] = toWin(g.st[s.o + 2] | g.st[s.o + 3] << 8, s.y); if (px < ix || px >= ix + iw || py < iy || py >= iy + ih) continue; x.save(); x.beginPath(); x.rect(ix, iy, iw, ih); x.clip();
      densIcons.push({ s, px, py }); await dIcon(x, sietchIcon(s), Math.round(px), Math.round(py), g.troops.some(t => t.atreides && t.rallied && t.at?.k === s.k));   // seg000:5e42: the icon by area, from the game's own ICONES sheet (58 sietch, 59 palace, 60 village, 61 fort, 62 Harkonnen palace)
      x.restore(); if (mp.mode === 'move') hs(px + ODX, py + ODY, 8, 8, s.name, () => choose(s)); }
    if (mp.occ) smallText(x, COMMAND1[103].trim(), 89, 113, 'rgb(232,243,253)'); else { smallText(x, COMMAND1[100].trim(), 89, 113, 'rgb(232,243,253)'); smallText(x, '-', 164, 113, 'rgb(232,243,253)'); x.drawImage(await onmap(128), 170, 114); RAMP.forEach((c, k) => { x.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; x.fillRect(170 + 4 * k, 114, 3, 5); }); smallText(x, '+', 233, 113, 'rgb(232,243,253)'); }
    {   // clicking the label switches the window (seg000:5970); pointing at it lights the label (the bar turns white with the text in the bar's blue; the real box is the text plus 8 columns on the left and 10 on the right: x 81-160 for SPICE DENSITY)
      const lab = (mp.occ ? COMMAND1[103] : COMMAND1[100]).trim(), probe = document.createElement('canvas'); probe.width = 200; probe.height = 8; const px0 = probe.getContext('2d'); smallText(px0, lab, 0, 0, '#fff');
      const pd = px0.getImageData(0, 0, 200, 8).data; let tw = 0; for (let i = 3; i < pd.length; i += 4) if (pd[i]) tw = Math.max(tw, ((i - 3) / 4) % 200 + 1);
      const bw = tw + 18, hl = document.createElement('canvas'); hl.width = bw; hl.height = 8; const hx = hl.getContext('2d'); hx.fillStyle = 'rgb(232,243,253)'; hx.fillRect(0, 0, bw, 7); hx.fillStyle = 'rgb(164,185,219)'; hx.fillRect(0, 7, bw, 1);
      smallText(hx, lab, 8, 0, 'rgb(85,109,165)'); const hi = h('img', { src: hl.toDataURL(), style: 'position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated;display:none;pointer-events:none' });
      hot.append(h('div', { title: mp.occ ? 'See spice density' : 'See troop occupation', style: `position:absolute;left:${(81 + ODX) / 3.2}%;top:${(113 + ODY) / 1.52}%;width:${bw / 3.2}%;height:${8 / 1.52}%`, onmouseenter: () => { hi.style.display = 'block'; }, onmouseleave: () => { hi.style.display = 'none'; }, onclick: ev => { ev.stopPropagation(); mp.occ = !mp.occ; render(); } }, hi)); }   // positions read off the real capture
    { const kx = 65536 / (8 * wOf(mp.view.row)), u0 = (mp.view.xw - 156 * kx) / 256, u1 = (mp.view.xw + 156 * kx) / 256, r0 = mp.view.row - 18, r1 = mp.view.row + 18, [ax, ay] = toWin(Math.round(u0 * 256) & 0xffff, Math.round(crow)), [bx2] = toWin(Math.round(u1 * 256) & 0xffff, Math.round(crow));   // the dotted rectangle: the main map's view
      x.strokeStyle = 'rgba(190,200,255,.95)'; x.setLineDash([1, 1]); x.strokeRect(ax + .5, iy + 43 + (r0 - crow) + .5, bx2 - ax, Math.min(ih, r1 - r0)); x.setLineDash([]); }
    // 8140-81d1: the destinations picked, as a line from the troop to each in turn: colour 0x0C (ONMAP: 227,0,0), dotted (pattern 0x5555), in the window
    // 813e: the line starts at the troop's own map position (+6 / +8: where a walking troop is now, not the place it left), then goes through the
    // prospectors' picks (troop 0x8E0: the list 4718) or, for any other troop, to its destination (+4)
    if (mp.mode === 'move' && V.order) { const tq = g.troop(V.order.troop), dests = tq.o === 0x8e0 ? V.order.picked.map(k => g.sietch(k)) : [g.sietchByPtr(g.w(tq.o + 4))],
      pts = [toWin(tq.pos.x, tq.pos.y), ...dests.filter(Boolean).map(q => toWin(g.w(q.o + 2), q.y))];
      x.save(); x.beginPath(); x.rect(ix, iy, iw, ih); x.clip(); x.fillStyle = 'rgb(227,0,0)';
      for (let k = 1; k < pts.length; k++) { const [x0, y0] = pts[k - 1], [x1, y1] = pts[k], n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) | 0; for (let j = 0; j <= n; j += 2) x.fillRect(Math.round(x0 + (x1 - x0) * j / Math.max(1, n)), Math.round(y0 + (y1 - y0) * j / Math.max(1, n)), 1, 1); }
      x.restore(); }
    x.restore();
  }
  const t = mp.troop != null ? g.troop(mp.troop) : null, ch = 6;
  // ---- the boxes ----
  if (mp.mode === 'idle' && mp.intro && !flight) { clearTimeout(introTimer); introTimer = setTimeout(() => { if (V.kind === 'map' && V.mp === mp && mp.intro) { mp.intro = false; render(); } }, 5000);   // the blue Dune Map box is up for about five seconds, then it goes
    boxAt(x, 10, 6, 181, 55, BLUEBOX, BLUEEDGE); const n = T.filter(q => q.atreides && q.rallied).length; const lines = COMMAND1[225].replace(/  0$/, '  ' + n).split('\n');
    lines.forEach((ln, i) => tallText(x, ln, 10 + (181 - tallWidth(ln.trim())) / 2 - 0, 9 + i * 10 + (i > 2 ? 0 : 0), 'rgb(8,8,40)')); }
  // the troop leader's portrait: the same Fremen as the one standing in his sietch (seg000:9123: kind = troop id mod 3: blue FRM1, brown FRM2, green FRM3; head = id div 3 mod 15 or 17, so the face stays with the troop wherever it moves), drawn from the sheet's own frame lists and scaled into the box
  // The troop box shows the leader's conversation picture at its own size through a 60x60 window (seg000:79ee -> 7aab-7b09): the head is number
  // 0x0E + (troop id mod 3) = FRM1-3 (9123; variant (id / 3) mod 15 or 17), and the table at DS:22B9 gives each head's corner in its picture:
  // FRM1 (72,61), FRM2 (84,29), FRM3 (56,26); our pictures start at (1,1), hence -1 (checked: FRM3 matches the user's capture at (55,25), 0.94).
  const FACECROP = { FRM1: [71, 60], FRM2: [83, 28], FRM3: [55, 25] };
  const face = async (X0, Y0, w, hh) => { const sh = 'FRM' + (1 + (t ? t.id : 0) % 3), H = HEADS?.[sh], q = H ? Math.floor((t ? t.id : 0) / 3) % ((t ? t.id : 0) % 3 === 0 ? 15 : 17) : 0; const key = sh + '.' + q;
    if (!portraits[key] && H) { const c = document.createElement('canvas'); c.width = H.rect[2]; c.height = H.rect[3]; const cx = c.getContext('2d');
      for (const id of H.seqs[q][0]) for (const [sp, X, Y] of H.frames[id - 2] || []) { const im = await headPic(sh, sp - 1); if (im?.naturalWidth) cx.drawImage(im, X, Y); } portraits[key] = c; }
    x.fillStyle = 'rgb(64,16,12)'; x.fillRect(X0, Y0, w, hh); const p = portraits[key]; if (p) { x.imageSmoothingEnabled = false; const [cx0, cy0] = FACECROP[sh]; x.drawImage(p, cx0, cy0, w, hh, X0, Y0, w, hh); }   // the conversation picture at 1:1, cut to the face (FACECROP)
    x.strokeStyle = BLUEEDGE; x.strokeRect(X0 - .5, Y0 - .5, w + 1, hh + 1); };
  // 7e3d -> 61d3: with a bottom limit (the window of MODIFY EQUIPMENT: [1946]) one column per kind - the copies one under another, a sprite's height + 2 apart, closer together
  // (down to 2) when they would pass the limit - and the next kind at the sprite's width + 1 (622d). Without one (the troop's own strip) the copies stand in a row as before.
  const eqIcons = async (list, X0, Y0, onClick, bottom = null, ty = TBY) => { let px = X0;
    const hot1 = (im, qx, qy, b) => { if (onClick) hs(qx + im.width / 2, qy + im.height / 2 + ty, im.width, im.height, KIT[b], () => onClick(b), 'win'); };   /* the window's own (7cbb -> 7e97 / 7eb8): not the map's, which 5c76 keeps from a click inside a window */
    for (const [b, n] of list) { const im = await onmap(KITSPR[b]); if (!im) continue;
      if (bottom == null) { for (let k = 0; k < Math.min(n, 4); k++) { x.drawImage(im, px, Y0); hot1(im, px, Y0, b); px += im.width + (onClick ? 3 : 1); } continue; }
      let step = im.height + 2, cnt = n; const room = bottom - Y0;
      if (Math.floor(room / cnt) < step) { const di = room - step; step = Math.floor(di / cnt); if (step < 2) { step = 2; cnt = di >> 1; } }   // 61f5-620d
      for (let k = 0, yy = Y0; k < cnt; k++, yy += step) { x.drawImage(im, px, yy); hot1(im, px, yy, b); }
      px += im.width + 1; } };
  const carried = o => [0, 1, 2, 3, 4, 5, 6].filter(b => g.st[o + 0x19] & (0x80 >> b)).map(b => [b, 1]);   // the troop's kit: +19 bits 0x80..0x02
  // seg000:79ee: the box [18E9] = (5, 5)-(232, 72) (y 0x50 when the troop is high: TBY), filled and outlined to (x2 - 1, y2 - 1) (7b1b -> c551); the
  // portrait's frame [18F3] = box + (4, 3), 0x3D square (7a53-7a64), the face inside it from + (1, 1), 0x3B square (7adc-7af8); the words from
  // box + (0x49, 3) (7a32-7a3d: [2244] / [2246]), rows 10 apart - "Equipment:" and its dashes are the line's own text; the kit at box + (0x80, 0x2D) (7e24-7e30)
  const troopTop = async (lines, withEq) => { x.save(); x.translate(0, TBY); boxAt(x, 5, 5, 227, 67, BLUEBOX, BLUEEDGE); await face(10, 9, 59, 59); lines.forEach((ln, i) => tallText(x, ln, 5 + 0x49, 8 + i * 10, 'rgb(8,8,40)'));
    if (withEq) { tallText(x, COMMAND1[109], 5 + 0x49, 8 + 4 * 10, 'rgb(8,8,40)'); tallText(x, '------------', 5 + 0x49, 8 + 5 * 10, 'rgb(8,8,40)');
      if (withEq === 'edit') boxAt(x, 130, 48, 102, 24, BLUEBOX, BLUEEDGE);   /* 7c4f -> 7e1e draws the kit straight into the box; MODIFY EQUIPMENT (7d0c) frames a strip: 7dd9 gives [1936] = (the window's x + 0x30 + 0x4D = 130, its y + 0x2B = 48) to (its right edge 232, its bottom 72) */
      if (!carried(t.o).length && withEq !== 'edit') tallText(x, COMMAND1[0x68], 5 + 0x80 + 0x0c, 5 + 0x2d + 5, 'rgb(8,8,40)');   /* 7e54-7e64: no kit at all: 'none' at the kit's place + (0x0C, 5) */
      await eqIcons(carried(t.o), withEq === 'edit' ? 133 : 5 + 0x80, withEq === 'edit' ? 50 : 5 + 0x2d, withEq === 'edit' ? b => { g.st[t.o + 0x19] &= ~(0x80 >> b); persist(); render(); } : null); } x.restore(); };
  const cmds = []; let info;
  const inRange = q => troopInReach(q);
  const densBox = (V.overlay && !flight) || mp.mode === 'move' ? BOXES.find(b => b[0] === 75 + ODX && b[1] === 15 + ODY) : null, densOver = densBox ? x.getImageData(...densBox) : null;   // 5ac8 -> 5406: the density window is drawn after the boxes, over them
  // 7d68 -> 7d81: MODIFY EQUIPMENT ends however it ends (Done, or a click elsewhere: 46F5 -> d2e2): the kit given or taken is looked at again (7d81) and a troop on irrigation and tree care
  // checks whether it can start now (7db1-7dba: 6c15 -> 6bd7), so bulbs given to an idle one start its work. (7dbd: the screen's tail says the troop's remark whichever way it ends, here Done or any other leave of the mode.)
  if (mp.kitWas != null && mp.mode !== 'equip' && mp.kitTroop != null) { const q = g.troop(mp.kitTroop); if ((g.st[q.o + 3] & 15) === 8) g.ecologyCheck(q.o); troopRemark(q, 0x0c, mp.kitWas); persist(); mp.kitWas = null; mp.kitTroop = null; }
  if (mp.mode === 'troop' && t) {
    if (mp.infoText == null) troopInfo(t, mp);
    { const tx = mp.infoText ?? '', eq = tx.indexOf(COMMAND1[109].trim()); await troopTop(wrapText(eq >= 0 ? tx.slice(0, eq).trim() : tx, 150), eq >= 0); }   // a line ending in "Equipment:" shows the troop's kit there (the dashes are its strip)
    // out of reach (780a: the distance above [1176]) the menu is only NEXT TROOP / NO MORE ORDERS (DS:2122 -> 86fa, 8770)
    const endContact = () => { if (mp.troop != null) g.endTalk(mp.troop); V.sel = null; mp.mode = 'idle'; mp.troop = null; mp.more = false; g.st[0x4c] = 0; persist(); render(); };   // 8751 -> 7b58: the contact's troop is updated (7b6a)
    // a click on the open map (no place or troop there, outside the box) ends the contact, as NO MORE ORDERS
    const gxy0 = ev => { const r = hot.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width * 320, (ev.clientY - r.top) / r.height * 152]; };
    hot.addEventListener('click', ev => { if (ev.target !== hot || mp.mode !== 'troop') return; const [cx, cy] = gxy0(ev); if (cx >= 5 && cx < 232 && cy >= 5 + TBY && cy < 72 + TBY) return; V.overlay = false; mp.dens = null; endContact(); });   // 5c76: a click on the box does nothing (7e97 only acts in MODIFY EQUIPMENT); on the open map 5cca closes the boxes and the density window (58fa) and ends the contact (8763)
    if (!troopInReach(t)) { const mine = T.filter(q => q.atreides && q.rallied), k = mine.findIndex(q => q.i === t.i), nx = mine[(k + 1) % mine.length];
      cmds.push([COMMAND1[80], () => { if (g.w(0x1176) < 2 && g.w(nx.o + 4) !== g.w(0x114e)) return; clickTroop(nx); }], [COMMAND1[81], endContact]); }   // 8731-873f: with a reach below 2 NEXT TROOP only goes to a troop at Paul's place (else nothing); 'TOO FAR TO BE CONTACTED (Paul's powers too low)' needs a reach of 2 or more
    else { const tm = g.troopMenu(t.o);   // 7847: the lines greyed by the troop's job, the phase, its kit and its place
      cmds.push([COMMAND1[76], () => { troopInfo(t, mp); render(); }], [COMMAND1[(tm.occId ?? 0x4f) - 1], () => { mp.mode = 'occ'; render(); }, tm.occ], [COMMAND1[77], () => { mp.mode = 'equip'; render(); }, tm.equip], [COMMAND1[79], () => { V.order = newOrder(t); mp.mode = 'move'; render(); }, tm.move], [COMMAND1[82], () => { V.sel = null; mp.mode = 'idle'; mp.troop = null; mp.more = false; render(); }]) }
  } else if (mp.mode === 'occ' && t) {
    // CHANGE TROOP OCCUPATION (seg000:69b3) picks its menu by the troop's work: a new troop (job 2) the three specialities (DS:215A); a spy only
    // ATTACK (219A); otherwise by the job's group (693b): spice (216E), army (2182), ecology (21A6), each GO & SEARCH FOR EQUIPMENT first (greyed
    // before phase 0x10) and the other two specialities; army adds ESPIONAGE (greyed when the nearest fort is 0x1E or more away, [E2] from 331e),
    // ecology ASSEMBLY WIND-TRAP. SPECIALIZE IN ECOLOGY is greyed until [000A] bit 0x20.
    await troopTop([COMMAND1[85]], false);
    const o = t.o, nib = g.st[o + 3] & 15, grp = nib >> 2, done = () => { persist(); mp.mode = 'troop'; render(); };
    // 6a89: the same job: nothing; else the new job, the leader answers (a1c4, 7bb9 with code 0x0A); a 'no' (a1e2) puts the old job and +12 back,
    // a yes away from spice (6ab8 / 693b: the job's group) takes the harvester bit 0x80 of +19 off
    const job = cl => { if ((g.st[o + 3] & 15) === (cl & 15)) return done(); const old3 = g.st[o + 3], old12 = g.w(o + 0x12);
      g.setJobCode(o, cl); g.askStart(); troopRemark(t, 0x0a);
      if (!g.answeredYes) { g.setw(o + 0x12, old12); g.setJobCode(o, old3, true); g.say(`troop ${t.id} refuses the new work`); }
      else { if ((g.st[o + 3] & 15) >> 2) g.st[o + 0x19] &= 0x7f; g.say(`troop ${t.id} at ${t.at?.name} now: ${JOBS[cl] ?? cl}`); }
      done(); };
    const spice = [COMMAND1[116], () => job(o === 0x8e0 ? 1 : 0)], army = [COMMAND1[117], () => job(4)], eco = [COMMAND1[118], () => job(8), !(g.st[0xa] & 0x20)];   // 6a71, 6a83, 6a87
    const search = [COMMAND1[92], () => { const was = g.st[o + 0x19], b = g.kitWanted(o); if (b != null) g.setw(0x1203, 0xe8 + b); const r = g.searchKit(t.i, () => { g.askStart(); troopRemark(t, 0x0a); return g.answeredYes; }); if (r === 'took') { if ((g.st[o + 3] & 15) === 8) g.ecologyCheck(o); troopRemark(t, 0x0c, was); }   // 778f -> 7d81: the work check (7db1-7dba), then the remark (7dbd)
    else if (r === 'refused') g.say(`troop ${t.id} refuses the search`); else if (r !== 'trip') troopRemark(t, r === 'none' ? 0x0e : 0x0f); done(); }, g.phase < 0x10];   // 776d / 7734 / 775c
    if (nib === 2) cmds.push(spice, army, eco);
    else if (nib === 5) cmds.push([COMMAND1[95], () => job(6)]);                                                    // 6a2f
    else if (grp === 0) cmds.push(search, army, eco);
    else if (grp === 1) { g.place(t.at.o); cmds.push(search, [COMMAND1[94], () => { g.place(t.at.o); const d = g.w(0xe4); job(5);   /* 6a56-6a5c: 331e on the troop's place right before [E4] (the nearest HIDDEN fort, 5274) is read - not a summary another screen may have overwritten */   /* 6a47 -> 6a35 -> 6a89: the job change with the leader's answer (a1c4, 7bb9 code 0x0A: his voiced line), a refusal puts the old job back */ if ((g.st[o + 3] & 15) !== 5) return; g.st[o + 0x10] &= 0xbf;
      // 6a5c-6a68 -> 82da: the move answer. To the place it stands: code 0x10; else the target's summary (31f6 with +4 = the target for a moment, 2e98 its
      // name: [85] = spies already walking there) and code 0x0B, said through 7bbe - 'OK!' (0x1098) or 'There is a troop already on the way...' (0x1090)
      let code = 0x10; if (d !== t.at.o) { const save = g.w(o + 4); g.setw(o + 4, d); g.troopSummary(o); g.talkPlace(d); g.setw(o + 4, save); code = 0x0b; }
      g.askStart(); troopRemark(t, code, undefined, true);
      if (!g.answeredYes || !d || d === t.at.o) { if (!g.answeredYes) g.setJobCode(o, g.st[o + 3] & 0xfc); persist(); render(); return; }   // 6ac5: refused - the troop trains instead (job & 0xFC)
      g.depart(t.i, { k: (d - 0x100) / 28, o: d }); persist(); render(); }, g.w(0xe2) >= 0x1e], spice, eco); }   // 6a45: spies set off for the nearest fort ([E4])
    else cmds.push(search, [COMMAND1[96], () => job(9)], spice, army);                                             // 6a2b: wind-trap (8 | 1)
    cmds.push([COMMAND1[162], () => { mp.mode = 'troop'; render(); }]);
  } else if (mp.mode === 'move' && t) {
    await troopTop(wrapText(V.order?.max === 3 ? COMMAND1[84] : COMMAND1[83], 150), false);
    // 8110-811b: the prompt is said in the leader's voice: the command's number + 0x10A (person 15's files: PO15E, PO15F), once as the screen opens
    if (V.order && !V.order.said) { V.order.said = true; const nm = V.order.max === 3 ? 'PO15FI' : 'PO15EI'; if (nm in LIPS) setTimeout(() => playNoticeVoice(nm), 0); }
    // the prospectors' three (80ac: DS:2136): ADD A DESTINATION (80c7: nothing), GIVE NEW DESTINATIONS (80d9: the picks cleared), Done (8214: the route
    // is what was picked), Cancel
    if (V.order?.max === 3) cmds.push([COMMAND1[0x5a], () => {}, !(V.order.picked.length === 1 || V.order.picked.length === 2)] /* 80ac: available with one or two places on the list */, [COMMAND1[0x5b], () => { V.order.picked = []; V.order.said = false; V.tip = ''; render(); }], [COMMAND1[0xa0], () => { if (V.order.picked.length) doneOrder(); else { V.order = null; mp.mode = 'troop'; render(); } }]);
    cmds.push([COMMAND1[162], () => { V.order = null; mp.mode = 'troop'; render(); }]);
  } else if (mp.mode === 'equip' && t) {
    // MODIFY EQUIPMENT (seg000:7cbb): the troop's kit (+19 -> [4705..]) over the free kit of its place (7f27 -> [46FE..], COMMAND1 110 "Sietch:
    // (unused eqp.)", or "none"); a click on the place's kit gives the troop one if it has none of that kind (7eb8), on the troop's gives it back
    // (7e97). Only the troop's bits change (7f11): the place's stock counts what its troops carry too. Leaving (7d68): an ecology troop checks
    // whether it can work (6c15).
    const s = t.at, free = g.freeKit(s.o).map((n, b) => [b, n]).filter(([, n]) => n); mp.kitWas ??= g.st[t.o + 0x19]; mp.kitTroop = t.i;   // [3D] = +19 when the screen opens (7cf7) seg000:7efb (the troop's kit bits <-> [4705..470B]); 7be0 (the contact ends when its troop is the one left)
    await troopTop([`${t.men} men. Motivation ${t.motivation}%.`, `${skillName(t.abil[t.nib === 4 ? 1 : t.nib === 8 ? 2 : 0])} in ${['spice', 'army', 'other'][t.nib === 4 ? 1 : t.nib === 8 ? 2 : 0]}`], 'edit');
    // 7dd9: the place's window is the troop box's width less 0x30 from the left ([18E9] + 0x30 .. its right edge), 0x28 high, just under the troop box (+1; above it, -0x6d, when that is
    // 0x70 or more: the troop box high); 7d0c: its words at x + 8, the kit from (x + 0x50, y + 4) down to its bottom edge ([1946]); 7e58: 'none' at the kit's place + (0x0C, 5)
    const wx = 5 + 0x30, ww = 232 - wx, wy0 = 72 + TBY + 1, wy = wy0 < 0x70 ? wy0 : wy0 - 0x6d;
    boxAt(x, wx, wy, ww, 0x28, 'rgb(64,32,18)', 'rgb(180,120,40)'); COMMAND1[110].split('\n').forEach((ln, i) => tallText(x, ln, wx + 8, wy + 4 + i * 12, GOLD)); if (!free.length) tallText(x, COMMAND1[104], wx + 0x50 + 0x0c, wy + 4 + 5, GOLD);
    await eqIcons(free, wx + 0x50, wy + 4, b => { if (!(g.st[t.o + 0x19] & (0x80 >> b))) { g.st[t.o + 0x19] |= 0x80 >> b; persist(); render(); } }, wy + 0x28, 0);
    cmds.push([COMMAND1[160], () => { if ((g.st[t.o + 3] & 15) === 8) g.ecologyCheck(t.o); troopRemark(t, 0x0c, mp.kitWas); mp.kitWas = null; persist(); mp.mode = 'troop'; render(); }]);
  } else if (mp.mode === 'siet' && mp.sk != null) {
    const s = g.sietch(mp.sk), pal = s.k < 2, village = !pal && s.area === 0x21, fort = !pal && s.area > 0x21, eq = Object.entries(s.inv ?? {}).filter(([k, n]) => n && EQSPR[k]);
    // the game names what you pick: Sietch / Palace / Village / Fort (COMMAND1 67-70); a palace is shown as Carthag (Atreides), a fort or village by its name
    const title = COMMAND1[pal ? 68 : village ? 69 : fort ? 70 : 67], name = pal ? s.name.replace(/-(.+)$/, ' ($1)') : s.name;
    // seg000:600e: the box gives the place's type and name; its size and contents come from 6252 (heights DS:11D0: 88, 60, 30): a battle there (627e:
    // +0A bit 2) 1; a fort the Harkonnens hold (5d36 without carry) 2; a place not visited yet (+0A bit 0x10) 2; otherwise by its kind (6231): a sietch
    // or a taken fort 0, a village 1, the palaces 2. Placed by 5f25: 15 right of the place (130 back past x 210), centred on it, within rows 4..148, 106 wide
    const st = g.st, o = s.o, hfort = s.area >= 0x28 && !(st[o + 10] & 8), battle = !!(st[o + 10] & 2) || (hfort && g.fighters(o)[1] > 0) /* 627e: a battle flagged (+0A bit 2), or a Harkonnen fort with Atreides attackers fighting there (5d36 without carry, 5098) */, ltype = s.area < 0x20 ? 0 : s.area === 0x20 ? 1 : s.area < 0x28 ? 2 : s.area < 0x30 ? 3 : 1;
    const kind = battle ? 1 : hfort || !(st[o + 10] & 0x10) ? 2 : ltype === 0 || ltype === 3 ? 0 : ltype === 2 ? 1 : 2, hgt = [88, 60, 30][kind];
    const [sx0, sy0] = SP(g.w(s.o + 2), s.y), px0 = Math.round(sx0) + 15, bx = px0 >= 0xd2 ? px0 - 0x82 : px0, by = Math.max(4, Math.min(0x94 - hgt, Math.round(sy0) - (hgt >> 1)));
    boxAt(x, bx, by, 106, hgt, 'rgb(65,105,170)', 'rgb(105,138,178)');   // 7b1b with DS:1668: fill colour 16 (not in ONMAP's palette: the shade of your capture), outline 248 (ONMAP: 105,138,178)
    tallText(x, title, bx + 12, by + 4, 'rgb(234,198,0)'); tallText(x, name, bx + 4, by + 13, 'rgb(190,190,190)');   // 601d-603c: the type at +12,+4 in colour 0x9A, the name at +4,+13 in 0x96 (ONMAP)
    if (kind !== 2) { let y = by + 13;
      if (kind === 0 && (st[0x0a] & 0x20)) {   // 605c: water (small font, colour 0x90): the amount with a wind-trap (+0A bit 0x20; +1B), else "No wind-trap"
        y += 10; smallText(x, COMMAND1[0x6b] + ((st[o + 10] & 0x20) ? String(st[o + 0x1b]).padStart(3, ' ') : ''), bx + 4, y, 'rgb(190,190,190)'); y += 7;   // e295: the amount in three places, the leading zeros as spaces
        if (!(st[o + 10] & 0x20)) smallText(x, COMMAND1[0x6c], bx + 10, y, 'rgb(190,190,190)');
        else { const im = await onmap(0x75); let cnt = st[o + 0x1b];   // 609d -> 617a: one water sprite (ONMAP 0x75) per unit in a row under the label, from the box's left + 4 to its right edge: a sprite's width + 2 apart, closer (down to 2) when they would not fit
          if (im && cnt) { let step = im.width + 2; const room = 106 - 4; if (Math.floor(room / cnt) < step) { const di = room - step; step = Math.floor(di / cnt); if (step < 2) { step = 2; cnt = di >> 1; } }
            for (let k = 0; k < cnt; k++) x.drawImage(im, bx + 4 + k * step, y); } } }
      y += 12;
      if (battle) { tallText(x, COMMAND1[0x4b], bx + 4, y, 'rgb(234,198,0)');   // 60d6: "Battle:", then the arm wrestle: ONMAP sprite 0x8E + ((tide + 15) >> 5) (60f8: the tide, 0x80 = even, 9 pictures) at 0x2F right of the text's start and 6 below it
        const arm = await onmap(0x8e + ((g.tideAt(o) + 0x0f) >> 5)); if (arm) x.drawImage(arm, bx + 4 + 0x2f, y + 6); }
      else { tallText(x, COMMAND1[0x6d], bx + 4, y, 'rgb(234,198,0)'); y += 10;   // 60c3: "Equipment:", then 7e3d: the place's stock (+14..+1A)
        const kit = [0, 1, 2, 3, 4, 5, 6].map(b => st[o + 0x14 + b]);
        if (kit.every(n => !n)) tallText(x, COMMAND1[0x68], bx + 4 + 12, y + 5, 'rgb(190,190,190)');   // 7e58: none
        else { let cx = bx + 4; const bottom = by + hgt;
          for (let b = 0; b < 7; b++) { const n = kit[b]; if (!n) continue; const im = await onmap(KITSPR[b]); if (!im) continue;
            // 61d3: one column per kind, the copies one under another (height + 2 apart), closer together when they would pass the box's bottom
            let step = im.height + 2, cnt = n; const room = bottom - y; if (Math.floor(room / cnt) < step) { const di = room - step; step = Math.floor(di / cnt); if (step < 2) { step = 2; cnt = di >> 1; } }   // 61f5-620d: the count then is half of what is left after one step
            for (let k = 0, yy = y; k < cnt; k++, yy += step) x.drawImage(im, cx, yy);
            cx += im.width + 1; } } } }
    hot.addEventListener('click', ev => { if (ev.target !== hot || flight) return; const r = hot.getBoundingClientRect(), cx = (ev.clientX - r.left) / r.width * 320, cy = (ev.clientY - r.top) / r.height * 152;   // a click on the open map, outside the box, puts it away
      if (cx >= bx && cx < bx + 106 && cy >= by && cy < by + hgt) return; mp.mode = 'idle'; mp.sk = null; V.overlay = false; mp.dens = null; render(); });   // 5cca: the boxes and the density window (58fa)
    if (!flight && V.mapFrom?.desert && (g.st[0x0a] & 0x40) && s.k !== here().k) cmds.push([COMMAND1[89], () => wormRide(s, true)]);   // 5ff9: Paul in the open ([8] = FF) and [0A] bit 0x40 (chapter 0x50): GO THERE RIDING A WORM (50ea)
    else if (!flight && s.k !== here().k && !(here().area >= 0x20 && (V.mapFrom?.room ?? 1) >= 3) && !(V.mapFrom?.desert)) cmds.push([COMMAND1[88], () => { if (canFlyFromMap()) flyTo(s); }, !canFlyFromMap()]);   // 5fb0: not offered from room 3 on at a palace, village or fort, nor in the desert (5ff9 offers another line there); greyed without a free ornithopter   // seg000:5fb0: another place picked on the Dune Map: GO THERE FLYING AN ORNI, greyed without an ornithopter ([46FF])
    cmds.push([COMMAND1[162], () => { mp.mode = 'idle'; mp.sk = null; render(); }]);
  } else if (mp.mode === 'contact') {
    cmds.push([COMMAND1[162], () => { mp.mode = 'idle'; render(); }]);
  } else {
    if (flight) cmds.push([COMMAND1[162], () => { if (V.fly) { V.kind = 'flying'; render(); } else go('outside'); }]);   // Cancel during a flight goes back to it
    // EXIT MAPS (186b -> 189a): the view and its panel drawn behind, then transition 0x34 over the whole screen - no panel flip
    // EXIT MAPS: back to Paul's own place - the room he was in (the game redraws his position [4]), not always the outside
    else cmds.push([COMMAND1[98], () => dissolve(async () => { V.holdRender = true; try { V.mp = null; const f = V.mapFrom; V.mapFrom = null; if (f) { V.desert = !!f.desert; V.view = f.view ?? 0; if (f.kind === 'cave') V.rec = f.room ?? V.rec; } go(f?.kind === 'cave' ? 'cave' : 'outside'); } finally { V.holdRender = false; } lastPanel = null; await render(); })], ...(() => {   // seg000:87df: early (reach [1176] < 2) GIVE ORDERS TO TROOP for the troop of the sietch you are at, greyed unless it is recruited;
        // once the reach is 2 or more CONTACT FREMEN TROOPS, greyed while no troop is rallied ([3CBE] = 0)
        if (g.w(0x1176) < 2) { const own = T.find(q => q.atreides && q.rallied && q.at?.k === here().k); return [[COMMAND1[146], () => { if (own) clickTroop(own); }, !own]]; }
        const any = T.some(q => q.atreides && q.rallied); return [[COMMAND1[97], () => { if (any) { mp.mode = 'contact'; mp.intro = false; render(); } }, !any]]; })(), [COMMAND1[99], () => { if (g.phase < 5) return; V.overlay = !V.overlay; mp.dens = null; mp.intro = false; render(); }, g.phase < 5], [COMMAND1[166], () => { if (canFlyFromMap()) { V.mp = null; go('flight'); } }, !canFlyFromMap()],
      ...(g.phase >= 5 ? [[COMMAND1[102], findProspectors]] : []));
    // seg000:87cf: SEE SPICE DENSITY stays greyed and the fifth line is not there until the story phase [2A] reaches 5 (after meeting the prospectors) (53f1: SEE SPICE DENSITY sets [4722] = 0, then the map window)
  }
  // FIND PROSPECTORS (seg000:5b1e): the map centred on troop 3 (record 08E0, the prospectors) where it is (+6 / +8, also on the way: 5b60), then
  // (5b34) a contact only when it can be reached - Paul has the long reach ([1176] >= 2), or it is at Paul's place ([114E]) and not on the move -
  // through 86cc: none while no troop is rallied ([28]); with the short reach the first troop listed at Paul's place, the map back on Paul (86b9);
  // otherwise troop 3 itself, seen on the map just centred (86dd -> 6917 -> 8685)
  function findProspectors() {
    const st = g.st, o = 0x8e0, S = v => v << 16 >> 16;
    mp.view = { xw: g.w(o + 6), row: S(g.w(o + 8)) }; mp.dens = null; mp.intro = false; V.overlay = false;
    const long = g.w(0x1176) > 1, reach = long || (!(st[o + 3] & 0x40) && g.w(o + 4) === g.w(0x114e));
    if (!reach || !st[0x28]) return render();
    if (!long) { const d = g.w(0x114e), t = T[st[d + 9] - 1]; mp.view = { xw: g.w(d + 2), row: S(g.w(d + 4)) }; return t ? clickTroop(t) : render(); }
    return T[2] ? clickTroop(T[2]) : render();
  }
  // the cockpit scrolls by the game's steps (ui_click_map_* 881f-882e, DS:145E-146D): 12 rows up or down, 4098/65536 of a turn left or right;
  // the row stays within 42 of the equator (b74a: 0x56 - 44), the planet turns round left and right
  const ckScroll = (dx, dy) => { const c = mp.cc ?? cc; if (dx) c.xw = (c.xw + Math.sign(dx) * 4098) & 0xffff; if (dy) c.row = Math.max(-42, Math.min(42, c.row + Math.sign(dy) * 12)); render(); };
  if (flight) { const st = (dx, dy) => () => ckScroll(dx, dy); cmds.push(...(cc.row > -42 ? [['Forward', st(0, -1)]] : []), ['Right', st(1, 0)], ...(cc.row < 42 ? [['Back', st(0, 1)]] : []), ['Left', st(-1, 0)]); }
  // the Dune Map scrolls by the game's steps (881f-882e): 4098/65536 of a turn across (it goes round), 12 rows up or down within +-75
  // ui_click_map_left/right/up/down (881f-8831, the compass DS:1CE4-1D0E): 4098 across or 12 rows ([145E]-[146A]); with the density window open
  // ([46EB] & 0x40) the same steps move the window's own view ([1980] / [1982], 8858) and only the window is drawn again (542f)
  const mapScroll = (dx, dy) => { if ((V.overlay || mp.mode === 'move') && !flight && mp.dens) { if (dx) mp.dens.u += Math.sign(dx) * 4098 / 256; if (dy) mp.dens.row = Math.max(-44, Math.min(44, mp.dens.row + Math.sign(dy) * 12)); return render(); }
    const v = mp.view, m = far ? 4 : 1; if (dx) v.xw = (v.xw + Math.sign(dx) * 4098 * m) & 0xffff; if (dy) v.row = Math.max(-75, Math.min(75, v.row + Math.sign(dy) * 12 * m)); render(); };
  if (!flight) { const st = (dx, dy) => () => mapScroll(dx, dy);   // the compass scrolls the map
    if (mp.view.row > -75) cmds.push(['Forward', st(0, -1)]); cmds.push(['Right', st(1, 0)]); if (mp.view.row < 75) cmds.push(['Back', st(0, 1)]); cmds.push(['Left', st(-1, 0)]); }
  { // the mouse: the hand over the map, and along the boundary an arrow in the direction the map would scroll (a click there scrolls)
    const dens = V.overlay && !flight && mp.mode !== 'move';   // with the density window up the map underneath is inert: the plain arrow cursor there, the hand only on the window's label
    hot.style.cursor = gameCursor(dens ? 'arrow' : 'hand'); hot.querySelectorAll('div').forEach(e => { e.style.cursor = gameCursor(dens ? 'arrow' : 'hand'); });
    if (dens) { const lab = [...hot.children].find(e => /^See (troop|spice)/i.test(e.title)); if (lab) lab.style.cursor = gameCursor('hand'); }
    const edge = (dir, css, dx, dy) => hot.append(h('div', { title: '', style: 'position:absolute;z-index:6;' + css, onclick: ev => { ev.stopPropagation(); mapScroll(dx, dy); } })), sty = (e) => e;
    // 5c46 -> 5692: the place under the pointer in the density window (5e6d: |dx| + |dy| under 9) is named in the window's bar: 5605 clears the strip
    // (x +6 .. right -6, y +0x62, colour 0xF5), its type and name (colours F5/FE); at a sietch (not the first two places, not a village: 56b0-56ba)
    // 6639 -> 5728 counts the Atreides troops (+3 under 0x80) in the place's list (6603) and those on their way to it (bit 0x40), job 2 left out, by job: 0/1/3, 4-7, 8 up, each shown from x +0x71
    // as ONMAP 0x82 / 0x83 / 0x84 and ':' with the number, 0x12 apart (56ed); with none, 'no troops' (phrase 0x66) in colour 0xFB after the name.
    // Off a place, 563e puts the label and the legend back
    const near = (gx, gy) => { let best = null, bd = 9; for (const d of densIcons) { const e = Math.abs(d.px - gx) + Math.abs(d.py - gy); if (e < bd) { bd = e; best = d.s; } } return best; };
    const densStrip = () => {
      const lab = h('canvas', { width: 158, height: 8, style: `position:absolute;z-index:6;pointer-events:none;display:none;image-rendering:pixelated;left:${(81 + ODX) / 3.2}%;top:${(113 + ODY) / 1.52}%;width:${158 / 3.2}%;height:${8 / 1.52}%` });
      const lx = lab.getContext('2d'), oc = k => { const c = PANELDATA.sheets.ONMAP?.[k - 239]; return c ? `rgb(${c})` : null; }; let shown;
      const show = async q => { if (q === shown) return; shown = q; if (!q) { lab.style.display = 'none'; return; }
        lx.fillStyle = oc(0xf5) ?? 'rgb(85,109,165)'; lx.fillRect(0, 0, 158, 8);
        const pal = q.k < 2, vill = !pal && q.area === 0x21, fort = !pal && q.area > 0x21, name = `${COMMAND1[pal ? 68 : vill ? 69 : fort ? 70 : 67].trim()} ${q.name}`;
        smallText(lx, name, 0, 0, oc(0xfe) ?? 'rgb(232,243,253)');
        if (!pal && !vill) { const n = [0, 0, 0];
          const add = o => { const b = g.st[o + 3]; if (b >= 0x80) return; const j = b & 15; if (j === 2) return; n[j >> 2 === 0 ? 0 : j >> 2 === 1 ? 1 : 2]++; };   // 5728 (6906 / 665c: carry = +3 < 0x80)
          for (let t = g.st[q.o + 9], guard = 0; t && guard < 68; guard++) { const o = 0x8aa + 27 * (t - 1); add(o); t = g.st[o + 1]; }   // 6603: the place's own list ([di+9], then each troop's +1)
          for (let i = 0; i < 68; i++) { const o = 0x8aa + 27 * i, b = g.st[o + 3]; if (!(b & 0x40)) continue; if (((b & 3) === 3 ? g.w(o + 12) : g.w(o + 4)) === q.o) add(o); }   // 663d-666c: and those on their way to it (+3 bit 0x40)
          if (n[0] + n[1] + n[2] === 0) { const pr = document.createElement('canvas'); pr.width = 158; pr.height = 8; smallText(pr.getContext('2d'), name, 0, 0, '#fff'); const pd = pr.getContext('2d').getImageData(0, 0, 158, 8).data; let tw = 0; for (let i = 3; i < pd.length; i += 4) if (pd[i]) tw = Math.max(tw, ((i - 3) / 4) % 158 + 1);
            smallText(lx, COMMAND1[0x65], tw + 4, 0, oc(0xfb) ?? 'rgb(190,205,245)'); }
          else { let x0 = 0x71 - 6; for (let k = 0; k < 3; k++) { if (!n[k]) continue; const ic = await onmap(0x82 + k); if (shown !== q) return; if (ic) lx.drawImage(ic, x0, 0); smallText(lx, ':' + Math.min(9, n[k]), x0 + 6, 0, oc(0xfe) ?? 'rgb(232,243,253)'); x0 += 0x12; } } }
        lab.style.display = 'block'; };
      return { lab, show }; };
    const mk = (dir, css, dx, dy) => { edge(dir, css, dx, dy); hot.lastChild.style.cursor = gameCursor(dir); };
    if (flight) {   // the cockpit: the arrows sit along the map window's edges (81,45)-(241,134)
      const ck = (dir, l, tp, w, hh, dx, dy) => { hot.append(h('div', { title: '', style: `position:absolute;z-index:6;left:${l / 3.2}%;top:${tp / 1.52}%;width:${w / 3.2}%;height:${hh / 1.52}%;cursor:${gameCursor(dir)}`, onclick: ev => { ev.stopPropagation(); ckScroll(dx, dy); } })); };
      ck('left', 57, 45, 34, 89, -1, 0); ck('right', 231, 45, 34, 89, 1, 0); if (cc.row > -42) ck('up', 91, 27, 140, 28, 0, -1); if (cc.row < 42) ck('down', 91, 124, 140, 28, 0, 1);   // each reaches 10 pixels into the map and about 24 beyond its edge
    } else if (!dens && mp.mode === 'move' && mp.dens) {   // the prospectors' destinations: no arrows on the map (the compass scrolls the window, 8831)
      // 81ec: a click in the window picks the place nearest the pointer (5e6d: |dx| + |dy| under 9) and adds it (8256); pointing at one names it in the
      // window's bar (5692: its type and name at +6, the troops there with ONMAP 0x82 and their number at +0x71); a click outside the window ends it (8246)
      const { lab, show: showLab } = densStrip();
      const wz = h('div', { title: '', style: `position:absolute;z-index:5;left:${(80 + ODX) / 3.2}%;top:${(22 + ODY) / 1.52}%;width:${160 / 3.2}%;height:${89 / 1.52}%;cursor:${gameCursor('hand')}`,
        onmousemove: ev => { const r = wz.getBoundingClientRect(); showLab(near(80 + (ev.clientX - r.left) / r.width * 160, 22 + (ev.clientY - r.top) / r.height * 89)); }, onmouseleave: () => showLab(null),
        onclick: ev => { ev.stopPropagation(); const r = wz.getBoundingClientRect(), q = near(80 + (ev.clientX - r.left) / r.width * 160, 22 + (ev.clientY - r.top) / r.height * 89); if (q) choose(q); } });
      hot.append(wz, lab);
      hot.append(h('div', { title: 'Close', style: `position:absolute;z-index:8;left:${(75 + ODX) / 3.2}%;top:${(15 + ODY) / 1.52}%;width:${11 / 3.2}%;height:${8 / 1.52}%;cursor:${gameCursor('hand')}`, onclick: ev => { ev.stopPropagation(); V.order = null; mp.mode = 'troop'; render(); } }));   // 5963 -> 82a0 -> d2e2: the X ends the choice (the window goes with it)
      hot.addEventListener('click', ev => { if (ev.target !== hot || mp.mode !== 'move') return; V.order = null; mp.mode = 'troop'; render(); });
    } else if (!dens) {
      // no scrolling zones on the map: the game's map arrows are the panel's compass only (DS:1CE4-1D0E -> 881f-882e)
    } else {   // with the density window up the arrows sit just outside its frame
      // over the window's map the pointer is the hand and the legend lights the step of the field under it (an outlined step, as in your capture); outside prospected fields nothing lights
      const hlStep = h('div', { style: 'position:absolute;display:none;box-sizing:border-box;border:1px solid rgb(190,205,245);pointer-events:none;z-index:8' });
      const pos = k => { hlStep.style.left = `${(170 + 4 * k - 1 + ODX) / 3.2}%`; hlStep.style.top = `${(113 + ODY) / 1.52}%`; hlStep.style.width = `${5 / 3.2}%`; hlStep.style.height = `${7 / 1.52}%`; };
      const zone = h('div', { title: '', style: `position:absolute;z-index:5;left:${(80 + ODX) / 3.2}%;top:${(22 + ODY) / 1.52}%;width:${160 / 3.2}%;height:${89 / 1.52}%;cursor:${gameCursor('hand')}`,
        onmousemove: ev => { const r = zone.getBoundingClientRect(), wx = Math.floor((ev.clientX - r.left) / r.width * 160), wy = Math.floor((ev.clientY - r.top) / r.height * 89), id = densGid?.[wy * 160 + wx], q = id && !mp.occ ? S.find(t => g.st[t.o + 16] === id && t.discovered && t.prospected) : null;
          const place = near(80 + wx, 22 + wy); strip.show(place); if (place) { hlStep.style.display = 'none'; return; }   // 5c46: over a place the bar names it (5692) instead of the legend
          if (q) { pos(Math.min(15, q.density >> 4)); hlStep.style.display = 'block'; } else hlStep.style.display = 'none'; }, onmouseleave: () => { hlStep.style.display = 'none'; strip.show(null); },
        onclick: ev => { ev.stopPropagation(); const r = zone.getBoundingClientRect(), gx = 80 + (ev.clientX - r.left) / r.width * 160, gy = 22 + (ev.clientY - r.top) / r.height * 89;   // a sietch or palace picked in the window: the Dune Map goes there and the window closes
          let best = null, bd = 49; for (const d of densIcons) { const e = (d.px - gx) ** 2 + (d.py - gy) ** 2; if (e < bd) { bd = e; best = d.s; } }
          if (best) { mp.view = { xw: g.w(best.o + 2), row: best.y }; V.overlay = false; mp.dens = null; render(); } } });
      const strip = densStrip(); hot.append(zone, hlStep, strip.lab);
      hot.append(h('div', { title: 'Close', style: `position:absolute;z-index:8;left:${(75 + ODX) / 3.2}%;top:${(15 + ODY) / 1.52}%;width:${11 / 3.2}%;height:${8 / 1.52}%;cursor:${gameCursor('hand')}`, onclick: ev => { ev.stopPropagation(); V.overlay = false; mp.dens = null; render(); } }));   // the X at the window's top left closes it
      { // 5978-59fb: pressing on the title bar (right of the X) drags the window: an outline (170 x 108) follows the pointer, kept within x 5-145, y 5-29; let go, it is drawn there
        const bar = h('div', { title: '', style: `position:absolute;z-index:8;left:${(86 + ODX) / 3.2}%;top:${(15 + ODY) / 1.52}%;width:${159 / 3.2}%;height:${8 / 1.52}%;cursor:${gameCursor('arrow')}` });
        bar.addEventListener('mousedown', ev => { ev.preventDefault(); ev.stopPropagation(); const r = hot.getBoundingClientRect(), sx = r.width / 320, sy = r.height / 152, x0 = g.w(0x11c1) || 75, y0 = g.w(0x11c3) || 15, mx = ev.clientX, my = ev.clientY;
          const ol = h('div', { style: `position:absolute;z-index:9;pointer-events:none;border:1px solid rgba(255,255,255,.9);width:${170 / 3.2}%;height:${108 / 1.52}%` }); hot.append(ol); let nx = x0, ny = y0;
          const place = () => { ol.style.left = `${nx / 3.2}%`; ol.style.top = `${ny / 1.52}%`; }; place();
          const mv = e => { nx = Math.max(5, Math.min(145, Math.round(x0 + (e.clientX - mx) / sx))); ny = Math.max(5, Math.min(29, Math.round(y0 + (e.clientY - my) / sy))); place(); };
          const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); ol.remove(); if (nx !== x0 || ny !== y0) { g.setw(0x11c1, nx); g.setw(0x11c3, ny); persist(); render(); } };
          addEventListener('mousemove', mv); addEventListener('mouseup', up); });
        hot.append(bar); }   // the arrows below sit just outside the frame and reach 16 pixels out (not at the Dune Map's own border)
      }
    }
  // the scanlines of the real screen, over the density window's map only (each game row is a lit scanline and a dark one; the colours above are the lit ones, so the average is the real one)
  const scanOn = ((V.overlay && !flight) || mp.mode === 'move' || (flight && V.overlay)) && !mp.noscan;
  const wormCall = flight && V.mode === 'worm';   // 2fb6: CALL A WORM ([473E] = 0)
  if (flight) { const { ck, icons, em, me: meXY, panel } = await cockpit(S, cc.xw / 256, cc.row, wormCall); sc.append(ck); if (panel) sc.append(panel);
    { const ev = h('canvas', { class: 'pic', width: 320, height: 152, style: 'z-index:2;pointer-events:none' }); ev.getContext('2d').drawImage(em, 0, 0); sc.append(ev);
      blinkLayer(ev); } cockpitTitle(sc, hot, ck, icons, s => V.fly ? startFlight(null, s, flyPos(V.fly)) : flyTo(s), meXY, t => V.fly ? startDirectional(null, t, flyPos(V.fly)) : flyTo(null, t), wormCall); } else { await mapFrame(x); sc.append(cv); if (groundSnap) hdMapGround(cv, groundSnap, hdIcons, far ? null : hdLevelsGround(mp.view.row, mp.view.xw));
    // the Dune Map: the emblem over the place you are, steady (your capture: the red emblem on the grey dome next to the palace)
    const ev = h('canvas', { class: 'pic', width: 320, height: 152, style: 'z-index:2;pointer-events:none' }), ec = ev.getContext('2d'), [px, py] = SP(g.w(me.o + 2), me.y).map(Math.round);
    const myBoxesE = BOXES;
    if (px > -20 && px < 340 && py > -20 && py < 172) { await dIcon(ec, 76, px - 13 + 11, py - 10 + 5); for (const [bx, by, bw, bh] of myBoxesE) ec.clearRect(bx, by, bw, bh); sc.append(ev); } }   // steady on the Dune Map (only the cockpit's blinks: user, from the real game)   // ICONES 0x4C placed as seg000:445d places it (top-left: x - 13, y - its height)
  if (scanOn) sc.append(h('div', { style: `position:absolute;z-index:3;pointer-events:none;left:${(80 + ODX) / 3.2}%;top:${(22 + ODY) / 1.52}%;width:${160 / 3.2}%;height:${89 / 1.52}%;background:repeating-linear-gradient(to bottom,transparent 0,transparent 72%,rgba(0,0,0,.2) 72%,rgba(0,0,0,.2) 100%);background-size:100% calc(100% / 89)` }));
  // the map's task runs every 15 ticks (6b34, 75 ms): every 4th run all the figures step (6b4b); on the others only the contact effect does
  // ([4752]): contacting a troop (697c) puts animation DS:18FD (ONMAP 133-140, the blue rings) on its figure's spot, or DS:1916 (133-136, each
  // twice) when it is out of reach (7c24); it goes when the contact ends (69a3). They move on a layer of their own, which leaves the boxes clear.
  const drawFigs = c => { for (const f of figs) c.drawImage(f.ims[f.cur], f.x, f.y); };
  const stepFig = f => { if (f.next < 0) return; const k = f.next; f.cur = k; f.x += f.frames[k][1] * (f.s ?? 1); f.y += f.frames[k][2] * (f.s ?? 1); f.next = (k + 1) % f.frames.length; };
  clearInterval(mapAnimTimer);
  if (animFigs) {
    const HDM = R.on('hdSprites') ? 4 : 1;   // (HD sprites: the figures' layer at 4x the screen's 320 x 152, drawn in its coordinates through a scale)
    const lay = h('canvas', { class: 'pic', width: 320 * HDM, height: 152 * HDM, style: 'z-index:2;pointer-events:none' }), lx = lay.getContext('2d'); lx.imageSmoothingEnabled = false; lx.setTransform(HDM, 0, 0, HDM, 0, 0); cv.after(lay);
    const sel = mp.troop != null && mp.mode !== 'idle' && mp.mode !== 'contact' ? mp.troop : null, tf = sel != null ? figs.find(f => f.troop?.i === sel) : null;
    let ring = null;
    if (tf) { const far = !troopInReach(g.troop(sel)), frames = far ? [133, 133, 134, 134, 135, 135, 136, 136].map(k => [k, 0, 0]) : [133, 134, 135, 136, 137, 138, 139, 140].map(k => [k, 0, 0]);
      const ims = await Promise.all(frames.map(f => onmap(f[0]))), cx = tf.x + (tf.ims[0].width >> 1), cy = tf.y + (tf.ims[0].height >> 1);
      ring = { frames, ims, x: cx - (ims[0].width >> 1), y: cy - (ims[0].height >> 1), cur: 0, next: Math.floor(Math.random() * frames.length) }; }
    const all = ring ? [...figs, ring] : figs;
    // drawn inside the map's window only, (4,4)-(316,148) (DS:148A), so a figure near the edge is cut there and never covers the frame or the panel
    const myBoxes = BOXES;   // this drawing's boxes (BOXES is emptied when the next drawing starts, while this layer may still be painting)
    const paint = () => { lx.clearRect(0, 0, 320, 152); lx.save(); lx.beginPath(); lx.rect(4, 4, 312, 144); lx.clip(); for (const f of all) { const im = f.ims[f.cur], k = f.s ?? 1, hd = f.hds?.[f.cur]; lx.drawImage(hd?.naturalWidth ? hd : im, f.x, f.y, im.width * k, im.height * k); } lx.restore(); for (const [bx, by, bw, bh] of myBoxes) lx.clearRect(bx, by, bw, bh); }; paint();
    let run = 0, seen = false; const born = Date.now(), mine = mapAnimTimer = setInterval(() => { if (!lay.isConnected) { if (seen || Date.now() - born > 10000) clearInterval(mine); return; } seen = true; run = run + 1 & 255;   // (the drawing is attached only once its pictures have loaded, up to 300 ms later: a first tick before that must not end the timer)
      if (!(run & 3)) all.forEach(stepFig); else if (ring) stepFig(ring); paint(); }, 75); }
  // 5caf -> 6946: a click on the map first looks for a figure under the pointer - the figures' rectangles as they stand now (3CBE: 0x11 bytes each, x0 y0
  // x1 y1), from the last drawn back, strictly inside; the first one found decides: a troop of ours (+3 under 0x80) is taken (872c), anything else
  // goes on to the places (5cb7: the nearest, 5e6d)
  if (!flight && !far && (mp.mode === 'contact' || mp.mode === 'idle' || mp.mode === 'troop')) hot.addEventListener('click', ev => {   // (not zoomed out: there a click zooms in)
    const r = hot.getBoundingClientRect(), gx = (ev.clientX - r.left) / r.width * 320, gy = (ev.clientY - r.top) / r.height * 152;
    if (ev.inWindow || (mp.troop != null && gx >= 3 && gx < 229 && gy >= 2 + TBY && gy < 72 + TBY)) return;   // (5c7c-5ca2: a window takes the click first; the troop's box covers the map there)
    for (let i = figs.length - 1; i >= 0; i--) { const f = figs[i], im = f.ims[f.cur]; if (!(f.x < gx && f.y < gy && gx < f.x + im.width && gy < f.y + im.height)) continue;
      if (f.troop && g.st[f.troop.o + 3] < 0x80) { ev.stopPropagation(); ev.preventDefault(); figureClick(f.troop); }
      return; } }, true);
  // 5ce4 (the map's pointer-move handler, with no window up) -> 6946 -> 78bc -> 78e9: the figure under the pointer, a troop of ours within the reach [1176] (7c63), gets a small window beside it (box 18DF,
  // placed by 5f25: 15 right of the figure's left edge, 130 back from x 210, its top 50 above the figure's within rows 4..48, 106 wide and 100 high; outline 0xFB, fill 0xF0), taken away when the
  // pointer leaves it (79de). Its words (small font, 31f6 first): 'Settled in' / 'Going to' (+0x40), the place's name, then 'Captured' / 'Freed Prisoner' for a troop out of the fight, else
  // its job, men and motivation (COMMAND1 0x3B); the skill name ([11F7 + (job >> 1 & 6)]) unless it is on job 2; and, if it is not walking, a state line: 'Repairing' (+10 0x200), 'Inactive' (not working:
  // +10 0x100 clear, or +12 0x30), the miners' output, the prospectors' covered area, the attackers' tally; then 'Equipment:' and its kit (7e3d).
  if (!flight && !far && (mp.mode === 'contact' || mp.mode === 'idle' || mp.mode === 'troop') && mp.mode !== 'move') { let pop = null, popFor = null;
    const drop = () => { pop?.remove(); pop = null; popFor = null; };
    const POP = async (f) => { const t = f.troop, o = t.o, st = g.st; g.troopSummary(o);
      const cv = h('canvas', { class: R.aids() ? 'pic crisp' : 'pic', width: 320, height: 152, style: 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:5;pointer-events:none' }), c = cv.getContext('2d');   // (crisp: no CRT look on the text, with the Remastered preset)
      const P = PANELDATA.sheets.ONMAP, pc = k => `rgb(${P[k - 239].map(v => Math.round(v * .87)).join(',')})`, GOLDC = 'rgb(234,198,0)', GREYC = 'rgb(190,190,190)';
      let x1 = Math.round(f.x) + 0xf; if (x1 >= 0xd2) x1 -= 0x82; let y1 = Math.round(f.y) - 50;   // (whole pixels: text drawn at a fraction of a pixel is smoothed by the browser) if (y1 < 4) y1 = 4; if (y1 >= 0x94 - 0x64) y1 = 0x94 - 0x64;   // 5f25 (cx = 0x64)
      c.fillStyle = pc(0xfb); c.fillRect(x1, y1, 0x6a, 0x64); c.fillStyle = pc(0xf0); c.fillRect(x1 + 1, y1 + 1, 0x6a - 2, 0x64 - 2);   // (as boxAt, without joining BOXES: the popup is not a window the clicks stop at)
      const job = st[o + 3], f10 = g.w(o + 0x10), f12 = g.w(o + 0x12), d = g.w(o + 4), words = s2 => fmtText(s2, st, ['', ''], { fields: true, days: g.jobDays }), lines = (t2, X, Y, col) => words(t2).split('\n').forEach((ln, k) => smallText(c, ln, X, Y + 7 * k, col));
      let y = y1 + 4; smallText(c, COMMAND1[(job & 0x40) ? 0x3a : 0x39], x1 + 12, y, GOLDC);
      y += 9; smallText(c, g.sietchByPtr(d)?.name ?? '', x1 + 4, y, GREYC);
      y += 10; const X = x1 + 4;
      if (job & 0x20) { smallText(c, COMMAND1[job === 0x22 ? 0x41 : 0x40], X, y, GOLDC); y += 0x11; }
      else { lines(COMMAND1[0x3b], X, y, GOLDC); y += 0xf;
        if (job !== 2) { smallText(c, COMMAND1[g.w(0x11f7 + ((job & 15) >> 1 & 6)) - 1] ?? '', X, y, GOLDC); y += 0xa;
          if (!(job & 0x40)) { let k = (f10 & 0x200) ? 0x3e : !(f10 & 0x100) ? 0x3f : (f12 & 0x30) ? 0x3f : job === 0 ? 0x3c : (job & 15) === 1 ? 0x42 : job === 6 ? 0x3d : null;
            if (k != null) { lines(COMMAND1[k], X, y, GOLDC); y += 0x11; } } } }
      y += 4; smallText(c, COMMAND1[0x6d], X, y, GREYC); y += 8;
      let kx = X; for (let b = 0; b < 7; b++) if (st[o + 0x19] & (0x80 >> b)) { const im = await onmap(KITSPR[b]); if (im) { c.drawImage(im, kx, y); kx += im.width + 1; } }   // 7e3d: one column a kind, a sprite's width + 1 apart
      return cv; };
    hot.addEventListener('mousemove', async ev => { if (ev.inWindow || ev.buttons) return;
      const r = hot.getBoundingClientRect(), gx = (ev.clientX - r.left) / r.width * 320, gy = (ev.clientY - r.top) / r.height * 152;
      if (inWindow(gx, gy) || (mp.troop != null && gx >= 3 && gx < 229 && gy >= 2 + TBY && gy < 72 + TBY)) return drop();
      let hit = null; for (let i = figs.length - 1; i >= 0; i--) { const f = figs[i], im = f.ims[f.cur]; if (f.x < gx && f.y < gy && gx < f.x + im.width && gy < f.y + im.height) { hit = f; break; } }
      if (!hit?.troop || g.st[hit.troop.o + 3] >= 0x80 || !(g.reachDist(hit.troop.o) < g.w(0x1176))) return drop();   // 78c2: within the reach
      if (popFor === hit.troop.o) return; popFor = hit.troop.o; const cv = await POP(hit); if (popFor !== hit.troop.o) return; pop?.remove(); pop = cv; sc.append(cv); });
    hot.addEventListener('mouseleave', drop); }
  for (const e of hot.querySelectorAll('[data-layer="map"]')) if (inWindow(+e.dataset.gx, +e.dataset.gy)) e.remove();   // (a place under a window is not there for the pointer: the window is in front)
  sc.append(hot); info = t && mp.mode !== 'idle' ? h('div', {}, ...(V.tip ? [h('div', { style: 'margin-bottom:6px' }, V.tip)] : []), infoTroop(t)) : h('div', {}, h('h4', {}, 'Dune Map'), h('div', {}, V.tip || 'Click CONTACT FREMEN TROOPS, then a troop; or a sietch for details.'), h('div', { class: 'dim' }, 'Click the planet in the left piece for the globe.'));
  if (densOver) x.putImageData(densOver, densBox[0], densBox[1]);
  if (mapDoneGen > gen) return;   // a newer drawing has already been shown (e.g. SEE SPICE DENSITY chosen while the map was still loading): this older one is dropped
  // get_mouse_cursor_image_addr (dc6a): around the current window ([DC58]: the density window's map, DS:46E3 = its frame + (5,7), 160 x 89, while it
  // is up; else the map's own (4,4)-(316,148), DS:1482) the pointer is an arrow within 50 columns left or right on its rows and 25 rows above or
  // below on its columns; a click with an arrow is the compass's arrow (d694: DS:1B9C-1BC6 -> 881f-882e)
  if (!flight) { const win = (V.overlay || mp.mode === 'move') && densBox ? [densBox[0] + 5, densBox[1] + 7, densBox[0] + 5 + 160, densBox[1] + 7 + 89] : [4, 4, 316, 148];
    const band = (dir, x0, y0, x1, y1, dx, dy) => { x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(320, x1); y1 = Math.min(152, y1); if (x1 <= x0 || y1 <= y0) return;
      hot.append(h('div', { title: '', style: `position:absolute;z-index:6;left:${x0 / 3.2}%;top:${y0 / 1.52}%;width:${(x1 - x0) / 3.2}%;height:${(y1 - y0) / 1.52}%;cursor:${gameCursor(dir)}`, onclick: ev => { ev.stopPropagation(); mapScroll(dx, dy); } })); };
    // dca1-dcb5: x0 - x and x - x1 under 0x32, unsigned (x0 itself counts). APPROXIMATION: on the map's own window ((4,4)-(316,148)) the side bands are
    // the outermost 5 / 4 columns, which a DOS pointer reaches by being stopped at the screen's edge; a browser pointer leaves the page there when the
    // picture touches the window's side, so the bands reach 10 columns into the picture
    const side = win[0] <= 4 ? 10 - win[0] : 1;
    band('left', win[0] - 49, win[1], win[0] + side, win[3], -1, 0); band('right', Math.min(win[2], 310), win[1], win[2] + 50, win[3], 1, 0);
    if (mp.view.row > -75) band('up', win[0], win[1] - 24, win[2], win[1] + 1, 0, -1); if (mp.view.row < 75) band('down', win[0], win[3], win[2], win[3] + 25, 0, 1);
    // DOS keeps the pointer on the screen: pushed past the picture's edge it stays on the edge, in the band. Ours leaves the picture, so a pointer just
    // outside it is taken as on its edge (clamped) and gets that band's arrow and click
    V.mapEdge = { win, up: mp.view.row > -75, down: mp.view.row < 75, scroll: mapScroll }; }
  else V.mapEdge = null;
  // 5c76 -> 5cca: with only the density window up, a click on the open map outside it closes it (58fa)
  hot.addEventListener('click', ev => { if (ev.target !== hot || flight || !V.overlay || mp.mode !== 'idle') return; const r = hot.getBoundingClientRect(), cx = (ev.clientX - r.left) / r.width * 320, cy = (ev.clientY - r.top) / r.height * 152;
    if (densBox && cx >= densBox[0] && cx < densBox[0] + densBox[2] && cy >= densBox[1] && cy < densBox[1] + densBox[3]) return; V.overlay = false; mp.dens = null; render(); });
  if (V.script && V.kind === 'map') cmds.splice(0, cmds.length, [COMMAND1[0xa1], () => scriptStep()], ...(V.scriptWhat !== false ? [[COMMAND1[0x94], scriptReplay]] : []));   // a script on the map: DS:1FAE / 1FBA, Continue... and " WHAT ? "
  mapDoneGen = Math.max(mapDoneGen, gen);
  return show(sc, cmds, info);
}
function clickSietch(s, flight) {
  if (flight) { flyTo(s); return; }
  if (V.order) { const o = V.order; if (!o.picked.includes(s.k)) o.picked.push(s.k); V.tip = `Destination: ${s.name}`; if (o.picked.length >= o.max) return doneOrder(); return render(); }
  V.tip = `${s.name}: ${s.prospected ? 'spice density ' + s.density : 'unprospected'}`; render();
}
// The troop box's words (seg000:7c02 -> 9719 -> 9f9e): the troop's summary (31f6) and its place's name (2e98) are set, then the next line of the
// troop leader's list (person 0x0F, list 2) from where the last one stopped ([47BA]) whose condition holds; at the end of the list nothing new is
// said and the next ask starts again from the top. Contacting a troop starts from the top; ASK FOR MORE INFORMATION (7bed) goes on.
function troopInfo(t, mp) {
  const st = g.st, o = t.o, d = g.w(o + 4); g.troopSummary(o); if (d >= 0x100) g.talkPlace(d); if (!troopInReach(t)) st[0x4c] = 0xff;   // 7c0e-7c17
  g.askStart();   // 973b: a1c4 ([47A5] = FF), the speaker 0x0F (972f), his record 10C8 (9735)
  const scratch = g.dlg ? g.dlg.slice() : null;   // (the pick on a copy: the line is marked said by speak, after its action has been checked - a219 runs only on a line not said before)
  let r = lineFrom(st, scratch, 15, 2, mp.infoPos ?? 0);
  if (!r && mp.infoPos) r = lineFrom(st, scratch, 15, 2, 0);   // 7c2d: none left: the walk starts again from the top in the same click
  if (!r) { mp.infoPos = 0; mp.infoText ??= ''; return; }
  { const ev = []; speak(st, g.dlg, r.line, e => ev.push(e), a => g.lineAction(a, 0x0f)); for (const e of ev) g.say(e); }   // 9751 -> 9f9e -> a03f: the line's action (a05a: 11 the next chapter - 'his name is Stilgar' at phase 0x25) and the said mark (a097)
  mp.infoPos = r.next; mp.infoText = fmtText(r.line.text, st, t.at ? t.at.name.split('-') : ['', ''], { fields: true, days: g.jobDays }); persist();
  startVoice({ id: 15, troopO: o }, r.line);   // the leader says it (CD voices: person 15's file of the phrase)
}
// seg000:5cb4 -> 872c: a click on a troop's figure on the map, also while another troop's box is up (not while one of its submenus is: [46F5],
// 7cbb): the same troop says its next line (7c02); another one ends the contact (8685 -> 7b58) and opens its own, the panel flipping to it
// 872c-8750: a click on a troop's figure on the Dune Map: with the short reach ([1176] < 2) nothing at all unless the troop is where Paul is
function figureClick(t) { if (g.w(0x1176) < 2 && g.w(t.o + 4) !== g.w(0x114e)) return; clickTroop(t); }
function clickTroop(t) {
  const mp = V.mp ??= { mode: 'idle' };
  if (V.order) return;
  if (mp.mode === 'troop' && mp.troop === t.i) { troopInfo(t, mp); return render(); }
  if (mp.mode === 'troop') { V.forceFlip = true; if (mp.troop != null) g.endTalk(mp.troop); }   // 8685 -> 7b58 -> 7b6a: the old contact ends
  V.sel = t.i; V.tip = ''; mp.troop = t.i; mp.mode = 'troop'; mp.more = false; mp.infoPos = 0; mp.infoText = null; g.st[0x4c] = 0; mp.intro = false; render();   // a new contact: the last one ended (7b65: [4C] = 0)
}
// 8064 / 8082: MOVE TROOP; for the prospectors (troop 3, 0x8E0) the list starts as their current route ([11D3] copied to [4718], [4738] = how many)
function newOrder(t) { const pros = t.o === 0x8e0, picked = pros ? [0, 1, 2].map(k => g.w(0x11d3 + 2 * k)).filter(d => d >= 0x100).map(d => (d - 0x100) / 28) : [];
  return { troop: t.i, max: pros ? 3 : 1, pros, picked }; }
function doneOrder() {
  const o = V.order, t = g.troop(o.troop), list = o.picked.map(k => g.sietch(k));
  // 8214 -> 82da: the leader answers the order first - asked about the first place ([si+4] set to it for 31f6 / 2e98): code 0x0B, or 0x10 when
  // he is already there (not for the prospectors); a refusal (a1e2) keeps him where he is; a yes sends him off (84a6)
  if (list.length) { const d = list[0], here0 = g.w(t.o + 4), code = t.o !== 0x8e0 && d.o === here0 ? 0x10 : 0x0b;
    g.askStart(); g.setw(t.o + 4, d.o); troopRemark(t, code); g.setw(t.o + 4, here0);
    if (g.answeredYes && code !== 0x10) { g.moveTroop(t.i, list); g.advanceHours(0); } else list.length = 0; }
  V.order = null; if (V.mp) { V.mp.mode = 'troop'; V.mp.troop = t.i; } V.tip = list.length ? `Troop ${t.id} is going to ${list[0].name}.` : ''; persist(); render();
}
function exportSave() { const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ st: hex(g.st), dlg: g.dlg ? hex(g.dlg) : null, plane: g.plane ? hex(g.plane) : null, extra: g.extra })], { type: 'application/json' })), download: 'dune-save.json' }); a.click(); }

// ---------- boot ----------
window.dune = { get g() { return g; }, V, render, start };
mixLoad(); if (V.mix?.lang) await setLanguage(V.mix.lang);   // the Mixer's settings come back with the page
// seg000:000d-0037: the program always starts a new game after the intro, credits and story pages (0024 / 0029 create_save_cl 0xFF); a saved game is
// only loaded from the game's own menu. So every page load starts DUNE37S0.SAV under the intro (loading the autosave is for the remaster); the last
// session's autosave is first put in the Load list ("Last session"), the one safeguard, so a reload loses nothing. A load from the menus
// (loadSlot / loadGameSlot) reloads the page with the marker dune.loadOnBoot: that load restores the chosen game, without the intro
const loadOnBoot = (() => { try { const v = sessionStorage.getItem('dune.loadOnBoot') === '1'; sessionStorage.removeItem('dune.loadOnBoot'); return v; } catch { return false; } })();
if (loadOnBoot && restore()) {} else { try { const data = localStorage.getItem('dune.game'); if (data) { const s = JSON.parse(data), t = parseInt(s.st.substr(4, 2), 16) | parseInt(s.st.substr(6, 2), 16) << 8;
    if (t > 2 && !slots().some(q => q.data === data)) localStorage.setItem('dune.saves', JSON.stringify([{ id: Date.now(), label: `Last session · day ${(t >> 4) + 1} · hour ${t & 15}`, data }, ...slots()].slice(0, 10))); } } catch {}   // not a game still at its start ([2] = 2, 001e), not one kept already
  await start('DUNE37S0.SAV'); }
render();
root.style.cursor = gameCursor('arrow'); document.body.style.cursor = gameCursor('arrow');
{ const edgeDir = ev => { const e = V.mapEdge, sc = document.getElementById('scene'); if (!e || V.kind !== 'map' || !sc) return null; const r = sc.getBoundingClientRect();
    if (ev.clientX >= r.left && ev.clientX < r.right && ev.clientY >= r.top && ev.clientY < r.bottom) return null;   // over the picture: its own bands answer
    if (ev.clientX < r.left - 80 || ev.clientX > r.right + 80 || ev.clientY < r.top || ev.clientY >= r.bottom) return null;   // only beside the picture, on its rows: above is the page, below is the panel (the DOS pointer is on the panel there, not clamped)
    const gx = Math.min(319, Math.max(0, (ev.clientX - r.left) / r.width * 320)), gy = Math.min(151, Math.max(0, (ev.clientY - r.top) / r.height * 152)), [x0, y0, x1, y1] = e.win;
    if (gy >= y0 && gy < y1) { if (x0 - gx >= 0 && x0 - gx < 50) return ['left', -1, 0]; if (gx - x1 >= 0 && gx - x1 < 50) return ['right', 1, 0]; }   // dc94-dcb5
    return null; };
  document.addEventListener('mousemove', ev => { const d = edgeDir(ev); document.body.style.cursor = gameCursor(d ? d[0] : 'arrow'); });
  document.addEventListener('click', ev => { const d = edgeDir(ev); if (d) V.mapEdge.scroll(d[1], d[2]); }); }   // the game's pointer everywhere unless an element sets its own (the map's finger, the globe's arrows)
// seg000:000d: the game starts with its intro (play_intro). A browser plays no sound before the page is clicked once, so the screen waits black for
// that click, then the intro runs (Esc: the story pages, Esc: the game). Every page load, as every start of the program.
// OURS: when the browser already allows sound (Chrome and Edge do after a click on this site, such as Play in the launcher), the intro starts at
// once and CLICK TO START is not shown; otherwise (Safari, or a page opened directly) the screen waits for the click as before.
(() => { if (loadOnBoot) return; const gate = h('div', { class: 'storyov', style: 'position:fixed;inset:0;background:#000;z-index:60;display:flex;align-items:center;justify-content:center;color:#8a6a3a;font:14px monospace;letter-spacing:.2em' });
  const go = e => { e?.preventDefault?.(); gate.remove(); removeEventListener('keydown', key); openingIntro(); }, key = e => { if (e.key === 'Escape') { gate.remove(); removeEventListener('keydown', key); } else go(e); };
  gate.onclick = go; addEventListener('keydown', key); document.body.append(gate);
  let allowed = false; try { const AC = window.AudioContext || window.webkitAudioContext, ac = new AC(); allowed = ac.state === 'running'; ac.close(); } catch {}
  if (allowed) go(); else gate.textContent = 'CLICK TO START'; })();
window.dune = { panelSprite, storyPages, newGame, get g() { return g; }, get V() { return V; }, get voice() { return voice; }, start, peopleHere, troopLeaders, head: headCanvas, desertPic, render, flyTo, flyPath, mapCell, groundCanvas, zoneStep, gameOver, shotOnArrival, commSend, reactAtSpot, lineFor, prep, newOrder, doneOrder, go, scriptStep, talk, roomMove, stopTalk, commView, fadeToNewHour };
