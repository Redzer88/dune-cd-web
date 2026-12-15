// Classic is the original exactly: a guard that no Remastered change reaches it. Usage: node tools/classic_check.mjs
//  - the Classic preset (and a first start, with nothing chosen yet) leaves every switch in remaster.js OPTIONS off, and the fixes and aids
//    that come with the Remastered preset off too;
//  - a Game made without the page (as the emulator checks and e2e tests make it: tools/emu_js.mjs, e2e_palace.mjs, save_roundtrip.mjs) has
//    no remaster rules wired in, so those checks compare the original's behaviour.
// Node has no localStorage, so remaster.js starts as on a first visit and keeps nothing.
import * as R from '../web/game/remaster.js';
import { Game } from '../web/game/core.js';

let bad = 0;
const check = (ok, what) => { if (!ok) { bad++; console.log('FAIL ' + what); } };
const keys = Object.keys(R.OPTIONS);

const classic = where => {
  check(R.current() === 'classic', `${where}: the preset is ${R.current()}, not classic`);
  for (const k of keys) check(!R.on(k), `${where}: switch '${k}' is on in Classic`);
  check(!R.fixes(), `${where}: the original's bug fixes are on in Classic`);
  check(!R.aids(), `${where}: the remaster's aids are on in Classic`);
};

classic('first start');

R.preset('remastered');
check(R.current() === 'remastered', 'the Remastered preset does not take');
check(R.fixes() && R.aids(), 'the Remastered preset leaves its fixes or aids off');
for (const k of keys) check(R.on(k) === !!R.OPTIONS[k][1], `Remastered: switch '${k}' is not at its preset setting`);

R.preset('classic');
classic('back to Classic');
check(!R.on('noSuchSwitch'), 'an unknown switch reads as on');

const game = Object.create(Game.prototype);   // (no constructor run: only the prototype's own fields matter here)
check(game.fix === undefined, 'Game has remaster rules (fix) before the page wires them in');

console.log(bad ? `${bad} problem(s): Classic is no longer the original exactly` : `Classic ok: ${keys.length} switches, fixes and aids all off`);
process.exit(bad ? 1 : 0);
