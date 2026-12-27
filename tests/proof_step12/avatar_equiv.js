/* Step 12 proof: the shared game/avatar.js draws exactly what each site's old js/avatar.js drew.
   node avatar_equiv.js <family-shared dir> <old town dir> <old ember dir>
   For each site: that site's own core.js (options + normalizeAvatar) + OLD avatar.js in one sandbox, + NEW shared avatar.js
   in another. Every look (default, every option of every part, 60 random, gift pieces, robber stripes), then gear, swing,
   emotes and walking: every mesh's name, parent, enabled, position/rotation/scaling and its vertex positions/colours hashed. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const [FS, OLDT, OLDE] = process.argv.slice(2);
if (!OLDE) { console.log('usage: node avatar_equiv.js <family-shared dir> <old town dir> <old emberlight dir>   (see README.md here)'); process.exit(2); }
const B = require(path.join(FS, 'vendor/babylonjs/9.40.0/babylon.js'));
B.Logger.LogLevels = 0;
const engine = new B.NullEngine();
function sandbox(coreFile, avatarFile) {
  let clock = 1000;
  const ctx = { console, Math, JSON, BABYLON: B, performance: { now: () => clock }, Date, setClock: v => { clock = v; } };
  ctx.globalThis = ctx; vm.createContext(ctx);
  for (const f of [path.join(FS, 'config/economy.js'), coreFile, avatarFile]) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
  return ctx;
}
const r6 = v => Math.round(v * 1e6) / 1e6;
function dump(scene) {
  const h = crypto.createHash('sha256');
  const nodes = scene.getNodes().slice().sort((a, b) => a.uniqueId - b.uniqueId);
  for (const n of nodes) {
    const row = [n.getClassName(), n.name, n.parent ? n.parent.name : '-', n.isEnabled(false)];
    if (n.position) row.push(['x', 'y', 'z'].map(k => r6(n.position[k])));
    if (n.rotation) row.push(['x', 'y', 'z'].map(k => r6(n.rotation[k])));
    if (n.scaling) row.push(['x', 'y', 'z'].map(k => r6(n.scaling[k])));
    if (n.getVerticesData) {
      const p = n.getVerticesData(B.VertexBuffer.PositionKind), c = n.getVerticesData(B.VertexBuffer.ColorKind);
      row.push(p ? Array.from(p, r6) : null, c ? Array.from(c, r6) : null, n.material ? n.material.name : null);
    }
    h.update(JSON.stringify(row));
  }
  return { hash: h.digest('hex').slice(0, 16), n: nodes.length };
}
function seeded(s) { return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
function run(site, coreFile, oldAv, optsList) {
  const A = sandbox(coreFile, oldAv), N = sandbox(coreFile, path.join(FS, 'game/avatar.js'));
  const EH = A.EH, looks = [['default', EH.defaultAvatar()]];
  for (const k of EH.AVATAR_KEYS) { const d = EH.AVATAR[k]; for (const o of (d.colors || d.options)) { const a = EH.defaultAvatar(); a[k] = o.id || o; looks.push([k + '=' + (o.id || o), a]); } }
  const rnd = seeded(12345); for (let i = 0; i < 60; i++) looks.push(['random' + i, EH.randomAvatar(rnd)]);
  looks.push(['gift elfhat', Object.assign(EH.defaultAvatar(), { hat: 'elfhat' })], ['gift elfcollar', Object.assign(EH.defaultAvatar(), { scarf: 'elfcollar' })]);
  let same = 0, diff = 0, nodes = 0; const bad = [];
  for (const [name, look] of looks) for (const o of optsList) {
    const hs = [];
    for (const ctx of [A, N]) {
      const sc = new B.Scene(engine); ctx.setClock(1000);
      const oo = Object.assign({}, o); if (oo.material) { oo.material = new B.StandardMaterial('given', sc); }
      const av = ctx.EH.buildAvatar(sc, JSON.parse(JSON.stringify(look)), oo);
      const steps = [dump(sc)];
      av.setGear({ cloak: 1, pack: 2, sling: 1, lantern: 1, axe: 2 }, false); steps.push(dump(sc));
      av.setGear({ spear: 3, pack: 3 }, true); steps.push(dump(sc));
      av.swing(); ctx.setClock(1500); av.animate(0.05, { speed: 3, torch: true }); steps.push(dump(sc));
      for (const em of ['wave', 'cheer', 'dance', 'bow']) { av.emote(em, 2); ctx.setClock(2000); av.animate(0.1, { speed: 0 }); steps.push(dump(sc)); }
      av.animate(0.1, { speed: 6, hidden: true, ko: false }); steps.push(dump(sc));
      hs.push(steps.map(s => s.hash).join(',')); nodes += steps[0].n;
      av.dispose(); sc.dispose();
    }
    if (hs[0] === hs[1]) same++; else { diff++; bad.push(name + (o.stripe ? ' +stripe' : '') + (o.material ? ' +material' : '')); }
  }
  console.log(site + ': ' + same + ' looks x steps identical, ' + diff + ' different' + (bad.length ? ' -> ' + bad.join('; ') : '') + ' (' + looks.length * optsList.length + ' builds, ~' + Math.round(nodes / 2 / (looks.length * optsList.length)) + ' nodes each)');
  return { same, diff, bad };
}
const t = run('town', path.join(OLDT, 'core.js'), path.join(OLDT, 'avatar.js'), [{}, { stripe: '#2b2b2b' }, { material: 1 }]);   // the town's robber passes stripe
const e = run('emberlight', path.join(OLDE, 'core.js'), path.join(OLDE, 'avatar.js'), [{}, { material: 1 }]);   // Emberlight never passes stripe (render.js, avatar_ui.js)
console.log(t.diff === 0 && e.diff === 0 ? 'ALL IDENTICAL' : 'DIFFERENCES FOUND'); console.log('DONE');
