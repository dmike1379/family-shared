/* Step 12 proof: the shared ui/input.js, given a site's keys, behaves exactly like that site's old js/input.js.
   node input_equiv.js <family-shared dir> <old town dir> <old ember dir> [steps]
   One seeded random stream of keys (game keys, walking keys, typing in a text box, repeats), touch fingers (joystick,
   look, pinch), mouse drags and clicks, wheel, every on-screen button, blur, enable/disable, invert, zoom and collect()
   is played into OLD and NEW side by side. After every event the camera, collect() result, fired listeners, joystick
   drawing, touch-mode calls, button classes and preventDefault calls must be identical. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const [FS, OLDT, OLDE, STEPS] = process.argv.slice(2); const N = +STEPS || 20000;
if (!OLDE) { console.log('usage: node input_equiv.js <family-shared dir> <old town dir> <old emberlight dir> [events]   (see README.md here)'); process.exit(2); }
const TOWN_KEYS = { edgeKeys: { KeyE: 'action', Space: 'action', KeyG: 'wave' }, fireKeys: { KeyM: 'map', Escape: 'menu', KeyP: 'menu' }, fireActs: ['map', 'menu'], edges: ['wave'], stick: true };
const EMBER_KEYS = { edgeKeys: { KeyE: 'action', Space: 'action', KeyQ: 'eat', KeyF: 'cook', KeyT: 'torch', KeyR: 'sling', KeyG: 'emote' },
  fireKeys: { KeyC: 'craft', KeyM: 'map', KeyJ: 'journal', KeyB: 'sack', KeyI: 'sack', Escape: 'pause', KeyP: 'pause' }, fireActs: ['craft', 'map', 'journal', 'pause', 'sack'], edges: ['eat', 'cook', 'torch', 'sling', 'emote'], stick: false };
// the keys must match what the pages pass (read from the live files, not retyped)
function pageKeys(file, name) { const s = fs.readFileSync(file, 'utf8'); const m = s.match(new RegExp('var ' + name + ' = (\\{[\\s\\S]*?\\n\\s*\\});')); if (!m) throw new Error('no ' + name + ' in ' + file); return vm.runInNewContext('(' + m[1] + ')'); }
const ACTS = ['action', 'sprint', 'zoomIn', 'zoomOut', 'map', 'menu', 'craft', 'journal', 'pause', 'sack', 'eat', 'cook', 'torch', 'sling', 'emote', 'wave', 'other'];
const CODES = ['KeyE', 'Space', 'KeyG', 'KeyM', 'Escape', 'KeyP', 'KeyQ', 'KeyF', 'KeyT', 'KeyR', 'KeyC', 'KeyJ', 'KeyB', 'KeyI', 'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'Tab', 'KeyX', 'Digit1', 'constructor'];
function world(file, keys) {
  const log = []; let now = 0;
  function target() { const L = {}; return { L, addEventListener(t, f) { (L[t] = L[t] || []).push(f); }, emit(t, e) { (L[t] || []).forEach(f => f(e)); } }; }
  const win = target(), canvas = Object.assign(target(), { style: {}, setPointerCapture(id) { log.push('cap' + id); } });
  const buttons = ACTS.map(a => { const b = target(); b.act = a; b.cls = new Set(); b.getAttribute = () => a; b.classList = { add: c => { b.cls.add(c); log.push(a + '+' + c); }, remove: c => { b.cls.delete(c); log.push(a + '-' + c); }, toggle: (c, v) => { if (v) b.cls.add(c); else b.cls.delete(c); log.push(a + '~' + c + v); } }; return b; });
  const ctx = { console, Math, JSON, Object, Array, String, Number, isNaN, innerWidth: 1000, performance: { now: () => now },
    document: { querySelectorAll: () => buttons } };
  ctx.addEventListener = win.addEventListener; ctx.globalThis = ctx; vm.createContext(ctx);
  ctx.EH = { clamp: (v, a, b) => Math.max(a, Math.min(b, v)), C: { ZOOM_MIN: 0.6, ZOOM_MAX: 30 } };
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  const ui = { joystick: (...a) => log.push('joy' + JSON.stringify(a)), setTouch: v => log.push('touch' + v) };
  const inp = keys ? ctx.EH.createInput(canvas, ui, keys) : ctx.EH.createInput(canvas, ui);
  for (const n of ['map', 'menu', 'craft', 'journal', 'pause', 'sack', 'wave', 'emote', 'eat']) inp.on(n, () => log.push('fire:' + n));
  return { win, canvas, buttons, inp, log, tick: dt => { now += dt; }, ctx };
}
function seeded(s) { return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
function ev(o) { let pd = 0, sp = 0; return Object.assign({ preventDefault() { pd++; this._pd = pd; }, stopPropagation() { sp++; this._sp = sp; } }, o); }
function play(label, oldFile, keys) {
  const W = [world(oldFile, null), world(path.join(FS, 'ui/input.js'), keys)];
  const rnd = seeded(4242), pick = a => a[Math.floor(rnd() * a.length)];
  let mism = 0, first = null, collects = 0, fires = 0;
  const fingers = [11, 12, 13];
  for (let i = 0; i < N; i++) {
    const r = rnd(), dt = Math.floor(rnd() * 400), choice = [];
    // one random event, built ONCE so both worlds get the same data
    let act;
    if (r < 0.22) { const code = pick(CODES), up = rnd() < 0.4; const tgt = rnd() < 0.05 ? { tagName: pick(['INPUT', 'TEXTAREA']) } : { tagName: 'CANVAS' };
      act = w => { const e = ev({ code, repeat: rnd2 < 0.1, target: tgt }); w.win.emit(up ? 'keyup' : 'keydown', e); return e._pd || 0; }; var rnd2 = rnd(); }
    else if (r < 0.5) { const id = pick(fingers), t = pick(['pointerdown', 'pointermove', 'pointermove', 'pointermove', 'pointerup', 'pointercancel']);
      const x = Math.floor(rnd() * 1000), y = Math.floor(rnd() * 700); act = w => { const e = ev({ pointerType: 'touch', pointerId: id, clientX: x, clientY: y }); w.canvas.emit(t, e); return e._pd || 0; }; }
    else if (r < 0.64) { const t = pick(['pointerdown', 'pointermove', 'pointermove', 'pointerup']), x = Math.floor(rnd() * 1000), y = Math.floor(rnd() * 700), btn = pick([0, 0, 0, 2]);
      act = w => { const e = ev({ pointerType: 'mouse', pointerId: 1, clientX: x, clientY: y, button: btn }); w.canvas.emit(t, e); return e._pd || 0; }; }
    else if (r < 0.68) { const d = Math.floor(rnd() * 600 - 300); act = w => { const e = ev({ deltaY: d }); w.canvas.emit('wheel', e); return e._pd || 0; }; }
    else if (r < 0.82) { const b = Math.floor(rnd() * ACTS.length), t = pick(['pointerdown', 'pointerdown', 'pointerup', 'pointercancel', 'pointerleave']);
      act = w => { const e = ev({ pointerType: 'touch' }); w.buttons[b].emit(t, e); return (e._pd || 0) + ':' + (e._sp || 0); }; }
    else if (r < 0.84) act = w => { w.win.emit('blur', {}); return 0; };
    else if (r < 0.86) { const v = rnd() < 0.5; act = w => { w.inp.setEnabled(v); return 0; }; }
    else if (r < 0.87) { const v = rnd() < 0.5; act = w => { w.inp.setInvert(v); return 0; }; }
    else if (r < 0.88) { const d = rnd() * 40; act = w => { w.inp.setZoom(d); return 0; }; }
    else if (r < 0.89) { const f = pick([0.7, 1 / 0.7, 2]); act = w => { w.inp.zoomBy(f); return 0; }; }
    else act = w => { collects++; return JSON.stringify(w.inp.collect()); };
    const out = W.map(w => { w.tick(dt); w.log.length = 0; const res = act(w); return JSON.stringify([res, w.log, w.inp.cam, w.inp.isTouch()]); });
    fires += (out[0].match(/fire:/g) || []).length;
    if (out[0] !== out[1]) { mism++; if (!first) first = { i, old: out[0].slice(0, 400), neu: out[1].slice(0, 400) }; }
  }
  console.log(label + ': ' + N + ' events, ' + collects + ' collect() calls, ' + fires + ' listener calls, ' + mism + ' differences');
  if (first) console.log('  first difference at event ' + first.i + '\n  old ' + first.old + '\n  new ' + first.neu);
  return mism;
}
const T = process.env.TOWN_APP ? pageKeys(process.env.TOWN_APP, 'TOWN_KEYS') : TOWN_KEYS, E = process.env.EMBER_MAIN ? pageKeys(process.env.EMBER_MAIN, 'EMBER_KEYS') : EMBER_KEYS;
const m = play('town', path.join(OLDT, 'input.js'), T) + play('emberlight', path.join(OLDE, 'input.js'), E);
// the result object has exactly the old keys, in the old order
const kt = Object.keys(world(path.join(FS, 'ui/input.js'), T).inp.collect()).join(), ko = Object.keys(world(path.join(OLDT, 'input.js'), null).inp.collect()).join();
const ke = Object.keys(world(path.join(FS, 'ui/input.js'), E).inp.collect()).join(), koe = Object.keys(world(path.join(OLDE, 'input.js'), null).inp.collect()).join();
console.log('collect() keys town ' + (kt === ko ? 'same: ' : 'DIFFER: ') + kt); console.log('collect() keys emberlight ' + (ke === koe ? 'same: ' : 'DIFFER: ') + ke);
let threw = false; try { world(path.join(FS, 'ui/input.js'), null); } catch (e) { threw = /must pass its keys/.test(e.message); }
console.log('no keys passed -> clear error: ' + threw);
console.log(m === 0 && kt === ko && ke === koe && threw ? 'ALL IDENTICAL' : 'DIFFERENCES FOUND'); console.log('DONE');
