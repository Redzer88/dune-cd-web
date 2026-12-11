// The remaster's options. Every improvement is a switch: Classic (all off) is the baseline exactly, the port of the original's routines;
// Remastered turns on the recommended set. Kept in this browser (like the Mixer's settings), not in the save, so a save stays the original's format.
// docs/REMASTER_PLAN.md lists the planned improvements; each one adds an entry here and reads its switch with on('key').

/** key: [label shown in the menu, on in the Remastered preset] */
export const OPTIONS = {
  sendAnywhere: ['Send spice anywhere', true],   // 1. the Emperor's demand: Duncan's offers by call, the load sent at once (ui.js callDuncan)
  hdSprites: ['HD sprites (test)', true],     // docs/REMASTER_PLAN.md HD sprites: the Dune Map's troop figures drawn from hqx 4x versions (tools/build_hd.py; ui.js onmapHD)
};

const KEY = 'dune.remaster';
let state = load();

function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && typeof s === 'object') { if (s.fixes === undefined && Object.entries(OPTIONS).some(([k]) => s[k])) s.fixes = true; return s; } } catch {}   // settings saved before the fixes flag: a remastered game gets the fixes too
  return {};
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} }

/** Is improvement `key` switched on? Unknown or unset keys are off (Classic). */
export const on = key => !!state[key];
export function set(key, v) { state[key] = !!v; save(); }
export function toggle(key) { set(key, !on(key)); }
/** 'classic': everything off; 'remastered': the recommended set. */
export function preset(name) { state = {}; if (name === 'remastered') { for (const [k, [, rec]] of Object.entries(OPTIONS)) if (rec) state[k] = true; state.fixes = true; } save(); }
/** The original game's bugs fixed in the remaster (docs/REMASTER_FIXES.md): no switch of their own, they come with the Remastered preset and are off in Classic. */
export const fixes = () => !!state.fixes;
/** The small aids that come with the Remastered preset, as the fixes do (no switch): the flight's hours in the cockpit (ui.js flightHours). */
export const aids = () => !!state.fixes;
/** The preset the switches match now, or 'custom'. */
export function current() {
  const keys = Object.keys(OPTIONS);
  if (keys.every(k => !on(k)) && !fixes()) return 'classic';
  if (keys.every(k => on(k) === !!OPTIONS[k][1]) && fixes()) return 'remastered';
  return 'custom';
}
