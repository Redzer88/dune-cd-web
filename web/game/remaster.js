// The remaster's options. Every improvement is a switch: Classic (all off) is the baseline exactly, the port of the original's routines;
// Remastered turns on the recommended set. Kept in this browser (like the Mixer's settings), not in the save, so a save stays the original's format.
// They are chosen in the launcher (web/launcher.html, "Experience"), which lists OPTIONS as they are; docs/REMASTER_PLAN.md lists the planned
// improvements, and each one adds an entry here and reads its switch with on('key').
//
// What is kept is the player's choice (Classic or Remastered) and only the switches they changed from it. A switch added later therefore
// comes on for a Remastered player and stays off for a Classic one, unless they set it themselves.

/** key: [label, on in the Remastered preset, one line for the launcher] */
export const OPTIONS = {
  sendAnywhere: ['Send spice anywhere', true, 'When the Emperor asks for spice and Paul is away from the palace, he can answer by call and Duncan sends the shipment.'],   // 1. the Emperor's demand: Duncan's offers by call, the load sent at once (ui.js callDuncan)
  hdSprites: ['HD sprites', true, 'Draws the talking heads, the people in the rooms and the Dune Map\'s figures at four times the resolution, from your own game files, and smooths the Dune Map\'s ground.'],     // docs/REMASTER_PLAN.md HD sprites: hqx 4x versions (tools/build_hd.py; ui.js onmapHD, headPicHD)
};

const KEY = 'dune.remaster';
let state = load();

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && typeof s === 'object') {
      if (s.base === 'classic' || s.base === 'remastered') return { base: s.base, changed: s.changed && typeof s.changed === 'object' ? s.changed : {} };
      // the older format: every switch stored on or off, plus the fixes flag (set by the Remastered preset; older still, any switch on meant Remastered)
      const base = s.fixes || (s.fixes === undefined && Object.keys(OPTIONS).some(k => s[k])) ? 'remastered' : 'classic', changed = {};
      for (const [k, [, rec]] of Object.entries(OPTIONS)) { const was = !!s[k], def = base === 'remastered' && rec; if (was !== def) changed[k] = was; }
      return { base, changed };
    }
  } catch {}
  return { base: 'classic', changed: {} };
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} }

/** The switch's setting in the chosen preset, before any change of the player's. */
export const preferred = key => state.base === 'remastered' && !!OPTIONS[key]?.[1];
/** Is improvement `key` switched on? The player's own setting if they changed it, otherwise the preset's. Unknown keys are off. */
export const on = key => key in OPTIONS && (key in state.changed ? !!state.changed[key] : preferred(key));
/** Set a switch; set back to the preset's own setting, it is no longer kept as a change. */
export function set(key, v) { if (!!v === preferred(key)) delete state.changed[key]; else state.changed[key] = !!v; save(); }
export function toggle(key) { set(key, !on(key)); }
/** Choose 'classic' (everything off) or 'remastered' (the recommended set); the player's changes are cleared. */
export function preset(name) { state = { base: name === 'remastered' ? 'remastered' : 'classic', changed: {} }; save(); }
/** The original game's bugs fixed in the remaster (docs/REMASTER_FIXES.md): no switch of their own, they come with the Remastered preset and are off in Classic. */
export const fixes = () => state.base === 'remastered';
/** The small aids that come with the Remastered preset, as the fixes do (no switch): the flight's hours in the cockpit (ui.js flightHours). */
export const aids = () => state.base === 'remastered';
/** The chosen preset: 'classic' or 'remastered'. */
export const current = () => state.base;
/** Has the player changed any switch from the preset? */
export const customised = () => Object.keys(state.changed).some(k => k in OPTIONS);
