/* family-shared - test/fakedb.js (TESTS AND TRYING A GAME ON THIS PC ONLY; never in a site's offline copy)
   The ONE pretend database (step 12, from the town's copy, which came from Napkin's): a tiny in-memory stand-in for the
   Firebase Realtime Database "compat" API, just the parts the games use, plus a stand-in for Google sign-in.
   One FakeStore = the database; store.client() = one device connected to it (with its own onDisconnect list).

   Who calls it: a site's own small js/fakedb.js, which says what belongs to that site and puts the result in its namespace:
       var F = FamilyFakeDB.make({ tag: 'town', rules: function (pairs, uid, now) { ... } });
       CT.FakeStore = F.FakeStore; CT.FakeAuth = F.FakeAuth; CT.FAKE_TS = F.FAKE_TS;
   site.tag    names the test switches on the page: window.__<tag>FakeDeny (paths refused), __<tag>FakeGoogle (the pretend
               Google account), __<tag>FakeAuthError (make sign-in fail) and the sessionStorage key '<tag>_fake_user'.
   site.rules  optional: the site's database rules played in JavaScript, called as store.rulesOk(pairs, uid, now)
               (this = the store). false = PERMISSION_DENIED. Left out, every write the deny list allows is allowed.
   site.clock  optional, default true: the pretend SERVER clock can run ahead (store.skew, for "tomorrow" in tests) and each
               device can have its own clock (client({ clock })); serverTimeOffset is their difference. false = server time
               is this PC's time and serverTimeOffset is always 0 (Napkin's old fake).
   Loaded by Node checks (require) and by a page only when its address has ?fake=1.
   A site's js/fakedb.js may be loaded before this file (a dollhouse loads the town's): it then waits in
   FamilyFakeDB_pending and is finished the moment this file runs. */
(function (G) {
  'use strict';
  var TS_MARK = { '.sv': 'timestamp' };

  function split(p) { return String(p || '').split('/').filter(Boolean); }
  function clone(v) { return v === undefined ? null : JSON.parse(JSON.stringify(v)); }
  function resolve(v, now) {
    if (v && typeof v === 'object') {
      if (v['.sv'] === 'timestamp') return now;
      var o = Array.isArray(v) ? [] : {}, any = false;
      for (var k in v) { var r = resolve(v[k], now); if (r !== null && r !== undefined) { o[k] = r; any = true; } }
      return any ? o : null;
    }
    return v === undefined ? null : v;
  }
  function snap(key, val, ref) { return { key: key, val: function () { return clone(val); }, exists: function () { return val !== null && val !== undefined; }, ref: ref }; }
  function putOn(root, path, val) {
    var ks = split(path);
    if (!ks.length) return val;
    if (!root || typeof root !== 'object') root = {};
    var o = root, chain = [o];
    for (var i = 0; i < ks.length - 1; i++) {
      if (!o[ks[i]] || typeof o[ks[i]] !== 'object') o[ks[i]] = {};
      o = o[ks[i]]; chain.push(o);
    }
    if (val === null) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = val;
    // drop empty parents, as the real database does
    for (var j = chain.length - 1; j >= 1; j--) if (!Object.keys(chain[j]).length) delete chain[j - 1][ks[j - 1]];
    return Object.keys(root).length ? root : null;
  }
  function getOn(root, path) {
    var v = root, ks = split(path);
    for (var i = 0; i < ks.length; i++) { if (!v || typeof v !== 'object') return null; v = v[ks[i]]; if (v === undefined) return null; }
    return v === undefined ? null : v;
  }
  function nope() { var e = new Error('PERMISSION_DENIED: Permission denied'); e.code = 'PERMISSION_DENIED'; return Promise.reject(e); }

  function make(site) {
    site = site || {};
    if (!/^[a-z]{2,12}$/.test(site.tag || '')) throw new Error('FamilyFakeDB.make: site.tag must be a short lower-case name');
    var TAG = site.tag, RULES = site.rules || null, CLOCK = site.clock !== false;
    var DENY = '__' + TAG + 'FakeDeny', GOOGLE = '__' + TAG + 'FakeGoogle', AUTHERR = '__' + TAG + 'FakeAuthError', USERKEY = TAG + '_fake_user';

    // skew = how far the pretend SERVER clock is ahead of this PC (tests use it to make "tomorrow")
    function FakeStore() {
      this.data = null; this.subs = []; this.n = 0; this.writes = 0; this.bytes = 0; this.skew = 0;
    }
    FakeStore.prototype.now = function () { return CLOCK ? Date.now() + (this.skew || 0) : Date.now(); };
    FakeStore.prototype.get = function (path) { return getOn(this.data, path); };
    FakeStore.prototype._put = function (path, val) { this.data = putOn(this.data, path, val); };
    // the site's rules; false = PERMISSION_DENIED
    FakeStore.prototype.rulesOk = function (pairs, uid, now) { return RULES ? RULES.call(this, pairs, uid, now) : true; };
    // apply several writes, then tell listeners what changed
    FakeStore.prototype.write = function (pairs) {
      var self = this, before = this.subs.map(function (s) { return clone(self.get(s.path)); });
      var now = this.now();
      pairs.forEach(function (pv) { var v = resolve(clone(pv[1]), now); self.bytes += JSON.stringify(v === null ? 'null' : v).length; self._put(pv[0], v); });
      this.writes++;
      this.subs.slice().forEach(function (s, i) { if (self.subs.indexOf(s) >= 0) self._notify(s, before[i]); });
    };
    FakeStore.prototype._notify = function (s, old) {
      var now = this.get(s.path), key = split(s.path).pop() || null;
      if (s.type === 'value') { if (JSON.stringify(old) !== JSON.stringify(now)) s.fn(snap(key, now)); return; }
      var a = (old && typeof old === 'object') ? old : {}, b = (now && typeof now === 'object') ? now : {}, k;
      if (s.type === 'child_removed') { for (k in a) if (!(k in b)) s.fn(snap(k, a[k])); }
      if (s.type === 'child_added') { for (k in b) if (!(k in a)) s.fn(snap(k, b[k])); }
      if (s.type === 'child_changed') { for (k in b) if (k in a && JSON.stringify(a[k]) !== JSON.stringify(b[k])) s.fn(snap(k, b[k])); }
    };
    // opts.uid = who this device is signed in as (for the site's rules); opts.clock = this TABLET's clock (tests skew it)
    FakeStore.prototype.client = function (opts) { return new FakeClient(this, opts); };
    // fake mode on this PC: keep one part of the pretend database across reloads (in this browser only)
    FakeStore.prototype.keepPath = function (tab, key, path) {
      try { var saved = JSON.parse(tab.getItem(key) || 'null'); if (saved) this._put(path, saved); } catch (e) { /* ignore */ }
      this.subs.push({ path: path, type: 'value', fn: function (sn) { try { tab.setItem(key, JSON.stringify(sn.val())); } catch (e) { /* ignore */ } } });
    };
    // tests: paths the "rules" refuse (store.deny = ['some/path'], or the page global __<tag>FakeDeny)
    FakeStore.prototype.denied = function (path) {
      var list = this.deny || G[DENY] || [];
      return list.some(function (p) { return path === p || path.indexOf(p + '/') === 0; });
    };

    function FakeClient(store, opts) {
      opts = opts || {};
      this.store = store; this.od = []; this.connSubs = []; this.on = true;
      this.uid = opts.uid || null; this.clock = opts.clock || function () { return Date.now(); };
    }
    FakeClient.prototype.allowed = function (pairs) { return this.store.rulesOk(pairs, this.uid, this.store.now()); };
    FakeClient.prototype.ref = function (path) { return new FakeRef(this, split(path).join('/')); };
    FakeClient.prototype.disconnect = function () {
      var st = this.store, ops = this.od; this.od = []; this.on = false;
      ops.forEach(function (o) { st.write([[o.path, o.val]]); });
      this.connSubs.forEach(function (f) { f(snap('connected', false)); });
    };
    FakeClient.prototype.reconnect = function () { this.on = true; this.connSubs.forEach(function (f) { f(snap('connected', true)); }); };

    function FakeRef(cl, path) { this.c = cl; this.path = path; this.key = split(path).pop() || null; }
    FakeRef.prototype.child = function (p) { return new FakeRef(this.c, split(this.path + '/' + p).join('/')); };
    FakeRef.prototype.set = function (v) {
      if (this.c.store.denied(this.path) || !this.c.allowed([[this.path, v]])) return nope();
      this.c.store.write([[this.path, v]]); return Promise.resolve();
    };
    FakeRef.prototype.remove = function () { return this.set(null); };
    FakeRef.prototype.update = function (o) {
      var self = this;
      var pairs = Object.keys(o).map(function (k) { return [split(self.path + '/' + k).join('/'), o[k]]; });
      if (pairs.some(function (pv) { return self.c.store.denied(pv[0]); }) || !this.c.allowed(pairs)) return nope();
      this.c.store.write(pairs);
      return Promise.resolve();
    };
    FakeRef.prototype.push = function () {
      var st = this.c.store;
      return this.child('-K' + String(Date.now()).slice(-9) + String(++st.n).padStart(5, '0'));
    };
    FakeRef.prototype.once = function () {
      if (this.path === '.info/serverTimeOffset') return Promise.resolve(snap('serverTimeOffset', CLOCK ? this.c.store.now() - this.c.clock() : 0));
      if (this.c.store.denied(this.path)) return nope();
      return Promise.resolve(snap(this.key, clone(this.c.store.get(this.path)), this));
    };
    FakeRef.prototype.on = function (type, fn) {
      if (this.path === '.info/connected') { this.c.connSubs.push(fn); fn(snap('connected', this.c.on)); return fn; }
      var st = this.c.store, s = { path: this.path, type: type, fn: fn };
      st.subs.push(s);
      var now = st.get(this.path), key = this.key;
      if (type === 'value') fn(snap(key, clone(now)));
      else if (type === 'child_added' && now && typeof now === 'object') for (var k in now) fn(snap(k, clone(now[k])));
      return fn;
    };
    FakeRef.prototype.off = function (type, fn) {
      if (this.path === '.info/connected') { this.c.connSubs = this.c.connSubs.filter(function (f) { return f !== fn; }); return; }
      var self = this;
      this.c.store.subs = this.c.store.subs.filter(function (s) { return !(s.path === self.path && s.type === type && s.fn === fn); });
    };
    FakeRef.prototype.onDisconnect = function () {
      var self = this, cl = this.c;
      return {
        remove: function () { cl.od = cl.od.filter(function (o) { return o.path !== self.path; }); cl.od.push({ path: self.path, val: null }); return Promise.resolve(); },
        cancel: function () { cl.od = cl.od.filter(function (o) { return o.path !== self.path; }); return Promise.resolve(); }
      };
    };
    FakeRef.prototype.transaction = function (fn) {
      if (this.c.store.denied(this.path)) return nope();
      var cur = clone(this.c.store.get(this.path)), nv = fn(cur), self = this;
      if (nv === undefined) return Promise.resolve({ committed: false, snapshot: snap(this.key, cur) });
      if (!this.c.allowed([[this.path, nv]])) return nope();
      this.c.store.write([[this.path, nv]]);
      return Promise.resolve({ committed: true, snapshot: snap(self.key, clone(self.c.store.get(self.path))) });
    };

    // a stand-in for Google sign-in (the same calls the pages use). The "Google account" is window.__<tag>FakeGoogle = {uid, email, name}.
    function FakeAuth(tab) {
      this.tab = tab || null; this.subs = []; this.user = null;
      try { this.user = JSON.parse((tab && tab.getItem(USERKEY)) || 'null'); } catch (e) { /* ignore */ }
    }
    FakeAuth.prototype._set = function (u) {
      this.user = u;
      try { if (this.tab) { if (u) this.tab.setItem(USERKEY, JSON.stringify(u)); else this.tab.removeItem(USERKEY); } } catch (e) { /* ignore */ }
      this.subs.forEach(function (f) { f(u); });
    };
    FakeAuth.prototype.onUser = function (f) { var self = this; this.subs.push(f); Promise.resolve().then(function () { f(self.user); }); };
    FakeAuth.prototype.signIn = function () {
      if (G[AUTHERR]) { var e = new Error(G[AUTHERR]); e.code = G[AUTHERR]; return Promise.reject(e); }
      this._set(G[GOOGLE] || { uid: 'uTest', email: 'test@example.com', name: 'Test Person' });
      return Promise.resolve();
    };
    FakeAuth.prototype.signOut = function () { this._set(null); return Promise.resolve(); };

    return { FakeStore: FakeStore, FakeAuth: FakeAuth, FAKE_TS: TS_MARK };
  }

  var F = G.FamilyFakeDB || { make: make, util: { split: split, clone: clone, resolve: resolve, putOn: putOn, getOn: getOn } };
  G.FamilyFakeDB = F;
  // a site's js/fakedb.js that ran first (see the header) is finished now
  var waiting = G.FamilyFakeDB_pending || [];
  G.FamilyFakeDB_pending = [];
  waiting.forEach(function (fn) { fn(F); });
  if (typeof module !== 'undefined' && module.exports) module.exports = F;
})(typeof globalThis !== 'undefined' ? globalThis : this);
