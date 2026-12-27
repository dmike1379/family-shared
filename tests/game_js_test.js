/* game_js_test.js - checks the step 12 shared files without a browser: game/avatar.js, ui/input.js and test/fakedb.js.
   (The proof that each site behaves exactly as before - old file against new, event by event and mesh by mesh - was run
   once against the old copies at the switch; its results are in RESULTS.txt. These checks guard the shared files from now on.)

   Run: node tests/game_js_test.js   (from the family-shared folder; Node 18 or newer, nothing to install)
   Prints PASS/FAIL lines, then "N PASS, M FAIL" and DONE; exit code 1 on any FAIL. test_game.py runs it too. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; console.log('  FAIL ' + m); } }
function src(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }

// ---------- ui/input.js in a pretend page ----------
function page(keys) {
  const L = {}, CL = {}, log = [];
  const ctx = { console, Math, JSON, Object, Array, innerWidth: 1000, performance: { now: () => 0 }, document: { querySelectorAll: () => [] },
    addEventListener: (t, f) => { (L[t] = L[t] || []).push(f); } };
  ctx.globalThis = ctx; vm.createContext(ctx);
  ctx.EH = { clamp: (v, a, b) => Math.max(a, Math.min(b, v)), C: { ZOOM_MIN: 0.6, ZOOM_MAX: 30 } };
  vm.runInContext(src('ui/input.js'), ctx);
  const canvas = { style: {}, addEventListener: (t, f) => { (CL[t] = CL[t] || []).push(f); }, setPointerCapture() {} };
  const inp = ctx.EH.createInput(canvas, { joystick() {}, setTouch() {} }, keys);
  const key = (t, code) => (L[t] || []).forEach(f => f({ code, target: {}, preventDefault() {} }));
  return { inp, key, log };
}
const TOWNLIKE = { edgeKeys: { KeyE: 'action', Space: 'action', KeyG: 'wave' }, fireKeys: { KeyM: 'map', Escape: 'menu' }, fireActs: ['map', 'menu'], edges: ['wave'], stick: true };
const FORESTLIKE = { edgeKeys: { KeyE: 'action', KeyQ: 'eat' }, fireKeys: { KeyC: 'craft' }, fireActs: ['craft'], edges: ['eat'], stick: false };
{
  let threw = '';
  try { page(null); } catch (e) { threw = e.message; }
  ok(/must pass its keys/.test(threw), 'input: a game that passes no keys gets a clear error');
  const t = page(TOWNLIKE);
  ok(Object.keys(t.inp.collect()).join() === 'mx,mz,sprint,action,tap,hold,wave,ix,iy', 'input: town-like keys give mx..hold, wave, ix, iy');
  const f = page(FORESTLIKE);
  ok(Object.keys(f.inp.collect()).join() === 'mx,mz,sprint,action,tap,hold,eat', 'input: forest-like keys give mx..hold, eat (no stick)');
  t.key('keydown', 'KeyG'); ok(t.inp.collect().wave === true && t.inp.collect().wave === false, 'input: an edge key is one press, read once');
  let fired = 0; f.inp.on('craft', () => fired++); f.key('keydown', 'KeyC'); ok(fired === 1, 'input: a fire key calls its listener');
  f.key('keydown', 'KeyM'); ok(fired === 1, 'input: a key the game did not name does nothing');
  t.key('keydown', 'KeyW'); const w = t.inp.collect(); ok(w.iy === 1 && Math.abs(w.mz + 1) < 1e-9, 'input: W walks forward (camera facing -z)');
  t.key('keydown', 'Equal'); ok(t.inp.cam.want < 8.5, 'input: + zooms in for every game');
  t.key('keydown', 'constructor'); ok(true, 'input: odd key names are ignored safely');
}

// ---------- test/fakedb.js ----------
(async () => {
  const F = require(path.join(ROOT, 'test/fakedb.js'));
  let threw = false; try { F.make({ tag: 'Bad Tag' }); } catch (e) { threw = true; }
  ok(threw, 'fakedb: a site must give a short lower-case tag');
  const A = F.make({ tag: 'alpha' }), st = new A.FakeStore(), c = st.client();
  await c.ref('a/b').set({ x: 1, t: A.FAKE_TS });
  ok(st.get('a/b/x') === 1 && typeof st.get('a/b/t') === 'number', 'fakedb: set and the server-time mark');
  await c.ref('a/b').remove(); ok(st.get('a') === null, 'fakedb: removing the last child drops empty parents');
  st.deny = ['a']; let denied = ''; await c.ref('a/z').set(1).catch(e => { denied = e.code; }); st.deny = null;
  ok(denied === 'PERMISSION_DENIED', 'fakedb: a denied path is refused like the real database');
  globalThis.__alphaFakeDeny = ['q']; ok(st.denied('q/1') && !st.denied('qq'), 'fakedb: the page switch __<tag>FakeDeny is read'); delete globalThis.__alphaFakeDeny;
  const R = F.make({ tag: 'beta', rules: function (pairs, uid) { return pairs.every(p => p[0].startsWith('own/' + uid)); } });
  const rs = new R.FakeStore(), me = rs.client({ uid: 'u1' });
  let r1 = 'ok', r2 = 'ok'; await me.ref('own/u1/n').set(1).catch(() => { r1 = 'no'; }); await me.ref('own/u2/n').set(1).catch(() => { r2 = 'no'; });
  ok(r1 === 'ok' && r2 === 'no', 'fakedb: the site rules decide (own account yes, someone else\'s no)');
  let seen = []; me.ref('own/u1').on('child_changed', s => seen.push(s.key)); await me.ref('own/u1/n').set(2); ok(seen.join() === 'n', 'fakedb: child_changed fires');
  const od = me.ref('own/u1/n'); await od.onDisconnect().remove(); me.disconnect(); ok(rs.get('own/u1/n') === null, 'fakedb: onDisconnect runs when the device leaves');
  rs.skew = 86400000; const off = (await rs.client({ clock: () => Date.now() }).ref('.info/serverTimeOffset').once('value')).val();
  ok(Math.abs(off - 86400000) < 50, 'fakedb: a skewed server clock shows as serverTimeOffset');
  const Z = F.make({ tag: 'gamma', clock: false }), zs = new Z.FakeStore(); zs.skew = 5000;
  ok((await zs.client().ref('.info/serverTimeOffset').once('value')).val() === 0, 'fakedb: clock:false keeps serverTimeOffset 0');
  const au = new A.FakeAuth({ v: {}, getItem(k) { return this.v[k] || null; }, setItem(k, v) { this.v[k] = v; }, removeItem(k) { delete this.v[k]; } });
  await au.signIn(); ok(au.user && au.user.email === 'test@example.com' && au.tab.v.alpha_fake_user, 'fakedb: pretend Google sign-in, kept as <tag>_fake_user');
  // a site file that ran BEFORE the shared file (the dollhouse loads the town's): it is finished when the shared file runs
  const ctx = { console, JSON, Object, Array, Promise, Date, String };
  ctx.globalThis = ctx; vm.createContext(ctx);
  ctx.FamilyFakeDB_pending = [Fx => { ctx.done = typeof Fx.make === 'function'; }];
  vm.runInContext(src('test/fakedb.js'), ctx);
  ok(ctx.done === true && ctx.FamilyFakeDB_pending.length === 0, 'fakedb: a waiting site file is finished as soon as the shared file runs');
  ok(!/fetch\(|XMLHttpRequest|WebSocket|firebaseio/.test(src('test/fakedb.js')), 'fakedb: it never reaches a real database (no fetch, socket or Firebase address)');

  // ---------- game/avatar.js with the real Babylon.js (NullEngine, no screen) ----------
  const B = require(path.join(ROOT, 'vendor/babylonjs/9.40.0/babylon.js')); B.Logger.LogLevels = 0;
  const ectx = { console, Math, JSON, BABYLON: B, performance: { now: () => 0 } };
  ectx.globalThis = ectx; vm.createContext(ectx);
  ectx.EH = { normalizeAvatar: a => Object.assign({ skin: '#f1c6a8', hair: 'short', hairColor: '#5a3a22', eyes: 'round', eyeColor: '#3a2a1a', outfit: 'tee', outfitColor: '#8b5cf6',
    pantsColor: '#334455', boots: 'boots', bootsColor: '#553322', hat: 'none', hatColor: '#aa3333', glasses: 'none', scarf: 'none', scarfColor: '#ffffff',
    backpack: 'none', packColor: '#665544', facePaint: 'none' }, a || {}) };
  vm.runInContext(src('game/avatar.js'), ectx);
  const sc = new B.Scene(new B.NullEngine());
  const verts = () => sc.meshes.reduce((n, m) => n + m.getTotalVertices(), 0);
  const plain = ectx.EH.buildAvatar(sc, {}), n0 = sc.meshes.length, v0 = verts();
  ok(n0 > 10 && plain.root && typeof plain.animate === 'function', 'avatar: builds a character (' + n0 + ' meshes)');
  const elf = ectx.EH.buildAvatar(sc, { hat: 'elfhat' }), v1 = verts() - v0;
  ok(v1 > v0, 'avatar: the town gift (elf hat) adds its pieces when a site allows it (' + v0 + ' -> ' + v1 + ' corners)');
  plain.setGear({ cloak: 1, axe: 2 }, false); plain.animate(0.1, { speed: 3 }); plain.emote('wave', 2); plain.animate(0.1, { speed: 0 });
  ok(true, 'avatar: gear, walking and emotes run');
  plain.dispose(); elf.dispose(); ok(sc.meshes.length === 0, 'avatar: dispose removes every mesh');

  console.log(pass + ' PASS, ' + fail + ' FAIL');
  console.log('DONE');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL crashed: ' + e.stack); console.log('DONE'); process.exit(1); });
