"""signin_check.py - opens one family site in a headless browser WITHOUT the test database, and checks the shared sign-in.

Checks, for a local copy or the live site:
  1. the page loads with 0 page errors and 0 console errors (requests this check blocks itself are not counted);
  2. core/signin.js is there, the 3 Firebase files came from the site's own shared/vendor/ folder (HTTP 200), and the
     one Firebase app 'cutesytown' runs SDK 10.12.2;
  3. nothing was asked of gstatic.com/firebasejs, cdn.jsdelivr.net or unpkg.com (every library is our own copy);
  4. the page reached its signed-out state (--ready, a JavaScript test written for that site);
  5. with --cache NAME: the new service worker took over and its cache NAME holds the files in --cached.
Every browser here is muted and speechSynthesis is a silent stand-in: nothing may speak through the PC speakers.
--block-db aborts every request to the database and Google sign-in (for local runs). No account is ever signed in.

Run:  python tests/signin_check.py URL --ready "JS" [--block-db] [--cache NAME --cached a,b] [--wait-js "JS"]
Prints PASS/FAIL lines and DONE; exit code 1 on any FAIL. Called by hand (Mike or a Claude session) before and after a push.
"""
import argparse
import re
import sys
import time
from playwright.sync_api import sync_playwright

SILENT = """(() => { const s = { speak(u){ setTimeout(()=>{ try{u.onend&&u.onend();}catch(e){} },5); }, cancel(){}, pause(){}, resume(){},
 getVoices(){ return []; }, speaking:false, pending:false, paused:false, addEventListener(){}, removeEventListener(){} };
 try { Object.defineProperty(window, 'speechSynthesis', { value: s, configurable: true }); } catch (e) { window.speechSynthesis = s; } })();"""
OUTSIDE = re.compile(r"gstatic\.com/firebasejs|cdn\.jsdelivr\.net|unpkg\.com")
DB = re.compile(r"firebaseio\.com|firebasedatabase\.app|googleapis\.com|firebaseapp\.com|accounts\.google\.com|apis\.google\.com")

ap = argparse.ArgumentParser()
ap.add_argument("url")
ap.add_argument("--ready", required=True, help="JavaScript that is true once the page shows its signed-out state")
ap.add_argument("--wait-js", default="", help="JavaScript to run first (e.g. start the dollhouse's online link)")
ap.add_argument("--block-db", action="store_true")
ap.add_argument("--cache", default="")
ap.add_argument("--cached", default="")
ap.add_argument("--timeout", type=float, default=60)
a = ap.parse_args()

passes, fails = [0], []
def check(ok, what):
    print(("  PASS " if ok else "  FAIL ") + what, flush=True)
    if ok: passes[0] += 1
    else: fails.append(what)

def wait(pg, js, s):
    end = time.time() + s
    while time.time() < end:
        try:
            if pg.evaluate(js): return True
        except Exception:
            pass
        time.sleep(0.25)
    return False

outside, blocked, errors, vendor = [], [], [], {}
with sync_playwright() as p:
    br = p.chromium.launch(headless=True, args=["--mute-audio"])
    ctx = br.new_context(viewport={"width": 1180, "height": 820})
    ctx.add_init_script(SILENT)
    def guard(route):
        u = route.request.url
        if OUTSIDE.search(u): outside.append(u[:120]); return route.abort()
        if a.block_db and DB.search(u): blocked.append(u[:120]); return route.abort()
        return route.continue_()
    ctx.route("**/*", guard)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("page error: " + str(e)[:200]))
    pg.on("console", lambda m: m.type == "error" and errors.append("console: " + m.text[:200]))
    pg.on("response", lambda r: "/shared/vendor/firebase/" in r.url and vendor.__setitem__(r.url.rsplit("/", 1)[1], r.status))
    print("opening " + a.url, flush=True)
    pg.goto(a.url, wait_until="load", timeout=int(a.timeout * 1000))
    if a.wait_js: pg.evaluate(a.wait_js)
    ready = wait(pg, a.ready, a.timeout)
    check(ready, "the page reached its signed-out state")
    has_app = wait(pg, "(() => { try { return !!firebase.app('cutesytown'); } catch (e) { return false; } })()", 20)
    check(pg.evaluate("!!self.FamilySignin"), "core/signin.js is loaded (self.FamilySignin)")
    check(has_app, "the one Firebase app 'cutesytown' is open")
    check(pg.evaluate("self.firebase ? firebase.SDK_VERSION : ''") == "10.12.2", "Firebase SDK version is 10.12.2")
    want = ["firebase-app-compat.js", "firebase-auth-compat.js", "firebase-database-compat.js"]
    check(all(vendor.get(f) == 200 for f in want), "the 3 Firebase files came from this site's shared/vendor/ " + str(vendor))
    if a.cache:
        names = []
        end = time.time() + 120
        while time.time() < end:
            names = pg.evaluate("caches.keys()")
            if a.cache in names: break
            time.sleep(1)
        check(a.cache in names, "service worker cache %s exists %s" % (a.cache, names))
        if a.cached and a.cache in names:
            # the cache name appears as soon as the install starts; the files land when it finishes (the 3D engine is 9 MB)
            end, missing = time.time() + 180, a.cached.split(",")
            while missing and time.time() < end:
                missing = pg.evaluate("""async ([n, fs]) => { const c = await caches.open(n); const out = [];
                  for (const f of fs) if (!(await c.match(new URL(f, location.href).href, { ignoreSearch: true }))) out.push(f); return out; }""",
                                      [a.cache, a.cached.split(",")])
                if missing: time.sleep(1)
            check(not missing, "the new cache holds " + a.cached + (" (missing: %s)" % missing if missing else ""))
    pg.wait_for_timeout(1500)
    # a request this check aborted shows as "Failed to load resource" in the console: that one is ours, not the page's
    real_errors = [e for e in errors if not ((blocked or outside) and "Failed to load resource" in e)]
    check(not real_errors, "0 page errors and 0 console errors " + "; ".join(real_errors[:4]))
    check(not outside, "0 requests to gstatic/jsdelivr/unpkg " + "; ".join(outside[:3]))
    br.close()
print("blocked database/sign-in requests (by this check): %d" % len(blocked))
print("%d PASS, %d FAIL" % (passes[0], len(fails)))
for f in fails: print("  FAILED " + f[:300])
print("ALL PASSED" if not fails else "FAILED %d" % len(fails))
print("DONE")
sys.exit(1 if fails else 0)
