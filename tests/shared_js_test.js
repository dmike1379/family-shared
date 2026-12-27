/* shared_js_test.js - checks the step 9 shared files without a browser: offline/sw_core.js, ui/sound.js,
   ui/message.js and core/report.js, each run in its own pretend window or pretend service worker.

   Run: node tests/shared_js_test.js   (from the family-shared folder; Node 18 or newer, nothing to install)
   Prints PASS/FAIL lines, then "N PASS, M FAIL" and DONE; exit code 1 on any FAIL. Called by hand before a push. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; console.log('  FAIL ' + m); } }
function src(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }

// ---------- a pretend service worker: caches, Request, Response, fetch ----------
function makeWorker(seed, net) {
  const store = new Map();                       // cache name -> Map(url -> body)
  const BASE = 'https://dmike1379.github.io/site/';
  for (const [name, urls] of Object.entries(seed || {})) store.set(name, new Map(urls.map(u => [new URL(u, BASE).href, 'old ' + u])));
  const abs = u => new URL(typeof u === 'string' ? u : u.url, BASE).href;
  const noQ = u => u.split('?')[0];
  class Response { constructor(body, ok) { this.body = body; this.ok = ok !== false; this.status = this.ok ? 200 : 404; } clone() { return new Response(this.body, this.ok); } static error() { return new Response(null, false); } }
  class Request { constructor(u, o) { this.url = abs(u); this.cache = o && o.cache; this.method = 'GET'; this.mode = (o && o.mode) || 'cors'; } }
  const fetched = [];
  function fetch(r, o) {
    const u = abs(r); fetched.push({ url: u, cache: (r && r.cache) || (o && o.cache) });
    if (net.offline) return Promise.reject(new TypeError('offline'));
    if (net.missing && net.missing.includes(noQ(u).replace(BASE, ''))) return Promise.resolve(new Response('404', false));
    return Promise.resolve(new Response('new ' + noQ(u)));
  }
  function cacheObj(name) {
    if (!store.has(name)) store.set(name, new Map());
    const m = store.get(name);
    return {
      addAll: list => Promise.all(list.map(r => fetch(r))).then(rs => { if (rs.some(x => !x.ok)) throw new TypeError('addAll failed'); rs.forEach((x, i) => m.set(abs(list[i]), x.body)); }),
      put: (k, r) => { m.set(abs(k), r.body); return Promise.resolve(); },
      match: (k, o) => { const u = abs(k); for (const [key, b] of m) if (key === u || (o && o.ignoreSearch && noQ(key) === noQ(u))) return Promise.resolve(new Response(b)); return Promise.resolve(undefined); }
    };
  }
  const caches = {
    open: n => Promise.resolve(cacheObj(n)),
    keys: () => Promise.resolve([...store.keys()]),
    delete: n => Promise.resolve(store.delete(n)),
    match: (k, o) => { const all = [...store.keys()].map(n => cacheObj(n).match(k, o)); return Promise.all(all).then(rs => rs.find(Boolean)); }
  };
  const listeners = {};
  const self = { addEventListener: (t, f) => { listeners[t] = f; }, skipWaiting: () => Promise.resolve(), clients: { claim: () => Promise.resolve() } };
  const ctx = { self, caches, fetch, Request, Response, URL, Promise, location: new URL(BASE + 'sw.js'), console };
  ctx.globalThis = ctx; vm.createContext(ctx);
  vm.runInContext(src('offline/sw_core.js'), ctx, { filename: 'sw_core.js' });
  async function fire(type, extra) {
    let p = null, answer = null;
    const e = Object.assign({ waitUntil: x => { p = x; }, respondWith: x => { answer = x; } }, extra || {});
    listeners[type](e);
    const settled = answer ? Promise.resolve(answer).then(v => ({ v }), err => ({ err })) : null;   // handled at once: no stray rejection
    if (p) await p;
    await new Promise(r => setTimeout(r, 5));    // let "save it later" steps finish
    if (!settled) return null;
    const s = await settled; if (s.err) throw s.err; return s.v;
  }
  return { self, store, fetched, fire, Request, net, BASE, run: o => ctx.self.familyOffline(o) };
}

(async () => {
  console.log('1. service worker core: refuses to start without a proper prefix');
  for (const bad of [undefined, '', '-', 'x-', 'ab', 'Big-', 'family bank-']) {
    const w = makeWorker({}, {});
    let threw = false; try { w.run({ prefix: bad, version: 'v1', files: [], way: 'cache-first' }); } catch (e) { threw = true; }
    ok(threw, 'prefix ' + JSON.stringify(bad) + ' is refused');
  }
  { const w = makeWorker({}, {}); let threw = false; try { w.run({ prefix: 'napkin-', version: 'v1', files: [], way: 'whatever' }); } catch (e) { threw = true; } ok(threw, 'an unknown way is refused'); }
  { const w = makeWorker({}, {}); let threw = false; try { w.run({ prefix: 'napkin-', version: '', files: [], way: 'own-cache' }); } catch (e) { threw = true; } ok(threw, 'an empty version is refused'); }

  console.log('2. update: only this site\'s own old copies are deleted, every other game\'s copies stay');
  const OTHERS = ['family-bank-v44.0-2', 'napkin-v30', 'thimblewink-v2.5', 'starlight-house-s1.3', 'emberlight-v4.6', 'note-ninjas-v22', 'cutesytown2-x'];
  for (const [prefix, way] of [['cutesytown-', 'cache-first'], ['napkin-', 'network-first'], ['thimblewink-', 'own-cache'], ['starlight-house-', 'own-cache'], ['emberlight-', 'cache-first']]) {
    const seed = {}; OTHERS.forEach(n => { seed[n] = ['x.js']; }); seed[prefix + 'old1'] = ['a.js']; seed[prefix + 'old2'] = ['a.js'];
    const w = makeWorker(seed, {});
    w.run({ prefix, version: 'new', files: ['index.html', 'js/a.js'], way });
    await w.fire('install'); await w.fire('activate');
    const left = [...w.store.keys()];
    const othersKept = OTHERS.filter(n => !n.startsWith(prefix)).every(n => left.includes(n));
    ok(othersKept && !left.includes(prefix + 'old1') && !left.includes(prefix + 'old2') && left.includes(prefix + 'new'),
      prefix + ' (' + way + '): own old copies gone, new one saved, ' + OTHERS.filter(n => !n.startsWith(prefix)).length + ' other copies untouched');
  }

  console.log('3. install saves the list (past the browser cache) and the big file apart');
  {
    const w = makeWorker({}, {});
    const r = w.run({ prefix: 'cutesytown-', version: 'b9', files: ['index.html', 'js/a.js', 'big.js'], big: ['big.js'], way: 'cache-first' });
    await w.fire('install');
    const c = w.store.get('cutesytown-b9');
    ok(c && c.size === 3, 'all 3 files saved in cutesytown-b9');
    ok(r.files.indexOf('big.js') < 0, 'the big file is not in the list twice');
    ok(w.fetched.every(f => f.cache === 'reload'), 'every install request skips the browser cache (cache: reload)');
  }
  {
    const w = makeWorker({}, { missing: ['big.js'] });
    w.run({ prefix: 'cutesytown-', version: 'b9', files: ['index.html'], big: ['big.js'], way: 'cache-first' });
    let failed = false; try { await w.fire('install'); } catch (e) { failed = true; }
    ok(failed, 'a missing big file fails the install (tablets keep the old working copy)');
  }
  {
    const w = makeWorker({}, {});
    w.run({ prefix: 'napkin-', version: 'v9', files: ['index.html'], way: 'network-first', reload: false });
    await w.fire('install');
    ok(w.fetched.every(f => f.cache !== 'reload'), 'reload: false (Napkin) installs as before, without cache: reload');
  }

  console.log('4. activate saves the big file again if it went missing');
  {
    const w = makeWorker({ 'emberlight-v9': [] }, {});
    w.run({ prefix: 'emberlight-', version: 'v9', files: [], big: ['big.js'], way: 'cache-first' });
    await w.fire('activate');
    ok(w.store.get('emberlight-v9').has(w.BASE + 'big.js'), 'big.js saved again on activate');
  }

  console.log('5. answering requests');
  const nav = u => ({ request: new (makeWorker({}, {}).Request)(u, { mode: 'navigate' }) });
  {   // cache-first
    const w = makeWorker({ 'cutesytown-b9': ['./'] }, {});
    w.run({ prefix: 'cutesytown-', version: 'b9', files: [], way: 'cache-first' });
    const r = await w.fire('fetch', { request: new w.Request('js/new.js') });
    ok(r && r.body === 'new ' + w.BASE + 'js/new.js', 'cache-first: a file not saved yet comes from the network');
    ok(w.store.get('cutesytown-b9').has(w.BASE + 'js/new.js'), 'cache-first: and is saved for next time');
    w.net.offline = true;
    const again = await w.fire('fetch', { request: new w.Request('js/new.js?x=1') });
    ok(again && again.ok, 'cache-first: offline, the saved copy answers (address extras ignored)');
    const off = await w.fire('fetch', nav(w.BASE + 'nowhere.html'));
    ok(off && off.body === 'old ./', 'cache-first: an offline page falls back to the saved start page');
    const other = await w.fire('fetch', { request: new w.Request('https://example.firebaseio.com/x') });
    ok(other === null, 'the database and Google sign-in are never answered by the worker');
  }
  {   // own-cache
    const w = makeWorker({ 'thimblewink-v9': [] }, {});
    w.run({ prefix: 'thimblewink-', version: 'v9', files: [], way: 'own-cache' });
    await w.fire('fetch', { request: new w.Request('js/new.js') });
    ok(!w.store.get('thimblewink-v9').has(w.BASE + 'js/new.js'), 'own-cache: nothing is saved after install (as before)');
  }
  {   // own-cache never answers from another game's copy
    const w = makeWorker({ 'cutesytown-b9': ['js/a.js'], 'thimblewink-v9': [] }, { offline: true });
    w.run({ prefix: 'thimblewink-', version: 'v9', files: [], way: 'own-cache' });
    let r = null; try { r = await w.fire('fetch', { request: new w.Request('js/a.js') }); } catch (e) { r = 'net'; }
    ok(r === 'net', 'own-cache: answers only from its own copy');
  }
  {   // network-first (Napkin)
    const w = makeWorker({ 'napkin-v9': ['js/app.js', './'] }, {});
    w.run({ prefix: 'napkin-', version: 'v9', files: [], way: 'network-first', reload: false });
    const r = await w.fire('fetch', { request: new w.Request('js/app.js') });
    ok(r && r.body === 'new ' + w.BASE + 'js/app.js', 'network-first: own code comes from the network when online');
    ok(w.fetched.some(f => f.cache === 'no-cache'), 'network-first: past the browser cache (cache: no-cache)');
    w.net.offline = true;
    const o = await w.fire('fetch', { request: new w.Request('js/app.js') });
    ok(o && o.ok, 'network-first: offline, the saved copy');
    const out = await w.fire('fetch', { request: new w.Request('https://dmike1379.github.io/cutesy-town/js/app.js') });
    ok(out === null, 'network-first: another site\'s files on the same address are left alone');
  }

  console.log('6. ui/sound.js: one player per page');
  {
    let made = 0; class FakeAC { constructor() { made++; this.state = 'suspended'; this.resumed = 0; } resume() { this.resumed++; this.state = 'running'; return Promise.resolve(); } }
    const win = { AudioContext: FakeAC, addEventListener: () => {} }; win.window = win;
    vm.createContext(win); vm.runInContext(src('ui/sound.js'), win);
    const A = win.FamilySound.Shared;
    const a = new A(), b = new A(), c = win.FamilySound.get();
    ok(a === b && b === c, 'new Shared() and get() give the same player every time');
    ok(made === 1 && win.FamilySound.made() === 1, 'only 1 player made for 3 places (was 1 each)');
    ok(a.resumed >= 1, 'a sleeping player is asked to wake');
    vm.runInContext(src('ui/sound.js'), win);
    ok(new win.FamilySound.Shared() === a, 'loaded twice: still the same one player');
  }
  {
    const win = { addEventListener: () => {} }; win.window = win;
    vm.createContext(win); vm.runInContext(src('ui/sound.js'), win);
    ok(win.FamilySound.Shared === null && win.FamilySound.get() === null, 'no sound in the browser: Shared is null, so callers keep their own check');
  }

  console.log('7. ui/message.js: messages stack, the oldest go first, text stays text');
  {
    const doc = { createElement: () => { const el = { children: [], classList: { set: new Set(), add(c) { this.set.add(c); } }, parentNode: null, textContent: '' }; return el; } };
    const box = { ownerDocument: doc, children: [], appendChild(d) { d.parentNode = box; box.children.push(d); }, removeChild(d) { box.children.splice(box.children.indexOf(d), 1); d.parentNode = null; }, get firstChild() { return box.children[0]; } };
    const timers = []; const win = { setTimeout: (f, ms) => timers.push([ms, f]) }; win.window = win;
    vm.createContext(win); vm.runInContext(src('ui/message.js'), win);
    const M = win.FamilyMessage;
    M.show(box, '<b>one</b>', { max: 3 }); M.show(box, 'two', { max: 3 }); M.show(box, 'three', { max: 3 }); M.show(box, 'four', { max: 3 });
    ok(box.children.length === 3 && box.children[0].textContent === 'two', 'max 3: the 4th message pushes out the oldest');
    const first = box.children.length && M.show(box, '<img src=x onerror=alert(1)>', { max: 9 });
    ok(first.textContent === '<img src=x onerror=alert(1)>' && first.innerHTML === undefined, 'text is set as text, never as HTML');
    ok(timers.some(t => t[0] === 2000) && timers.some(t => t[0] === 2600), 'default: fades at 2 s, gone at 2.6 s');
    let filled = null; M.show(box, 'x', { fill: (d, close) => { filled = typeof close; d.textContent = 'filled'; } });
    ok(filled === 'function', 'fill gets the element and a close function (the town\'s X button)');
    ok(M.show(null, 'x') === null, 'no box on the page: nothing happens, no error');
  }

  console.log('8. core/report.js: local only, no personal data, own key per site');
  {
    const ls = new Map(); const handlers = {};
    const win = { localStorage: { getItem: k => ls.has(k) ? ls.get(k) : null, setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) },
      addEventListener: (t, f) => { handlers[t] = f; }, document: { currentScript: { getAttribute: () => 'cutesy-town' } } };
    win.window = win; ls.set('family_report_napkin-sketch', '[{"msg":"keep me"}]');
    vm.createContext(win); vm.runInContext(src('core/report.js'), win);
    const R = win.FamilyReport;
    ok(R.key === 'family_report_cutesy-town', 'its own key: family_report_cutesy-town');
    handlers.error({ message: 'boom for kid@example.com at https://dmike1379.github.io/napkin-sketch/?room=ABCD#x', filename: 'https://dmike1379.github.io/cutesy-town/js/app.js?v=1', lineno: 12 });
    const line = R.list()[0];
    ok(line && line.msg.indexOf('example.com') < 0 && line.msg.indexOf('[email]') >= 0, 'an email address becomes [email]');
    ok(line && line.msg.indexOf('room=') < 0 && line.msg.indexOf('ABCD') < 0, 'everything after ? and # in a web address is dropped');
    ok(line && line.where === 'js/app.js:12', 'only the file name and line are kept: ' + (line && line.where));
    R.note('bank', new Error('token AIzaSyD-abcdefghijklmnopqrstuvwxyz12 refused'));
    ok(R.list()[1].msg.indexOf('[id]') >= 0, 'a long id or key becomes [id]');
    R.note('db', new Error('permission_denied at /rooms/ABCD/p/1: Client doesn\'t have permission'));
    ok(R.list()[2].msg.indexOf('ABCD') < 0 && R.list()[2].msg.indexOf('[path]') >= 0, 'a database path becomes [path]');
    R.note('parse', new Error('Unexpected token \'K\', "Kid One\'s t"... is not valid JSON'));
    R.note('prop', new TypeError("Cannot read properties of undefined (reading 'Kid Two')"));
    ok(R.list()[3].msg.indexOf('Kid One') < 0 && R.list()[4].msg.indexOf('Kid Two') < 0, 'quoted data in an error is taken out');
    R.note('rel', 'could not open /cutesy-town/?room=ABCD#x and img.png?room=WXYZ');
    ok(!/ABCD|WXYZ|room=/.test(R.list()[5].msg), 'extras after ? and # are dropped from relative addresses too');
    for (let i = 0; i < 50; i++) R.note('loop', 'x'.repeat(1000));
    ok(R.list().length === 30 && R.list().every(l => l.msg.length <= 300), 'at most 30 lines of at most 300 letters');
    handlers.unhandledrejection({ reason: { message: 'failed promise' } });
    ok(R.list().slice(-1)[0].kind === 'promise', 'a failed promise is noted');
    R.clear();
    ok(R.list().length === 0 && ls.get('family_report_napkin-sketch') === '[{"msg":"keep me"}]', 'clear() empties only this site\'s list');
    win.localStorage.setItem = () => { throw new Error('full'); };
    let threw = false; try { handlers.error({ message: 'x' }); R.note('a', 'b'); } catch (e) { threw = true; }
    ok(!threw, 'storage full: it never throws');
    ok(!/fetch\(|XMLHttpRequest|sendBeacon|navigator\./.test(src('core/report.js')), 'it sends nothing anywhere (no fetch, beacon or request in the file)');
  }

  console.log(pass + ' PASS, ' + fail + ' FAIL');
  console.log('DONE');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL crashed: ' + e.stack); console.log('DONE'); process.exit(1); });
