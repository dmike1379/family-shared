# family-shared

One home for the code that several family game sites use. Each site gets its own copy, made by a script, so no site loads another site's files when it runs. A broken change only reaches the sites it is copied into and pushed to.

## What is in here

1. `config/firebase.js` - the Firebase web settings for the family-games project. The key in it is a public app identifier, not a password. The database rules control who can read and write.
2. `config/libraries.js` - written by `tools/vendor.py`: the pinned version of every outside library, the folder of its checked copy, and a sha384 integrity value for each file.
3. `core/signin.js` - the one Google sign-in. It loads Firebase from the site's own `shared/vendor/` copy with those integrity values (the browser refuses a changed file), and opens the one Firebase app named `cutesytown`. Every site uses that name, so signing in at the town is signing in everywhere on `dmike1379.github.io`. Changing the name signs everyone out. It only signs in; the approved list and the locking are in the database rules.
4. `vendor/` - checked copies of the outside libraries: Firebase 10.12.2 (app, auth, database compat), Babylon.js 9.40.0, three.js 0.160.0 (the core and the 5 add-ons Napkin uses), pdf.js 4.10.38. Each was downloaded from 2 hosts and kept only because both gave the same bytes. Their license files sit beside them. Git keeps them byte for byte (`.gitattributes`).
5. `ui/recorder.js` - the "My Play Video" recorder (game picture plus front camera, saved on the device only).
6. `offline/sw_core.js` - the one service-worker logic (the offline copy). Each site's `sw.js` keeps only its cache prefix, version, file list and which of 3 ways it uses: `cache-first` (town, Emberlight; the 3D engine saved apart and saved again if missing), `network-first` (Napkin: an update shows on the next open) or `own-cache` (dollhouses). It deletes only its OWN old caches (names that start with its prefix), never another game's, and refuses to start without a proper prefix. `sw.js` loads it with `importScripts('shared/offline/sw_core.js?v=' + VERSION)`, so a new version never pairs with an old copy.
7. `ui/sound.js` - the one sound player per page. Places ask for `new FamilySound.Shared()` and all get the same player, so an iPad never runs out of players (the town had about 10). One tap anywhere wakes it.
8. `ui/message.js` - short on-screen messages that stack and fade (`FamilyMessage.show(box, text, opts)`); text is always set as text. Each site keeps its look in its own `.toast` style and its own timings.
9. `core/report.js` - one place for failures. It keeps the last 30 page errors, failed promises and `FamilyReport.note(...)` lines in this browser only (`localStorage` key `family_report_<site>`), with web-address extras, email addresses and long ids taken out. Nothing is sent anywhere. Read it with `FamilyReport.list()` in the browser console.
10. `config/economy.json` - the ONE price list: every Cutesy Town job pay and stamp letter, the daily fun limit (5), the extra stamps that pay outside it (p, w, h, m) and every shop price. `config/economy.js` is written from it by `tools/economy.py` (never by hand) so the page can load it before its own files; the town's rule builder (`cutesy_town\rules_2026-12-26_economy\build_merged.py`) reads the `.json` itself. See "Changing a price" below.
10a. `tools/economy.py` - checks `economy.json` (whole numbers, no pay above the limit, one letter per stamp, keep true/false) and writes `config/economy.js`; `--check` says whether it is up to date.
10c. `dollhouse/` - the ONE dollhouse engine (20 script files and `style.css`) that Thimblewink House and Starlight House run, and that every future dollhouse-style game must use (Mike, 12/25). It came from Starlight House (step 11). A house keeps only what makes it itself: see "A new dollhouse" below.
10d. `game/avatar.js` - the ONE character builder (Babylon.js) for the town and Emberlight (step 12, from the town's copy). It draws every piece either game has, including the town's gift pieces (elf hat, elf collar) and the robber's stripes. Each game keeps its own option lists and `EH.normalizeAvatar` in its own `core.js`, so it only ever draws the looks that game allows (Emberlight's list has no gift pieces, so a gift never reaches its drawing).
10e. `ui/input.js` - the ONE input reader (keyboard, mouse, touch joystick, look-drag, pinch zoom) for the town and Emberlight (step 12). Walking, looking and zoom are the same everywhere; each game passes its own keys: `EH.createInput(canvas, ui, keys)` with `edgeKeys`, `fireKeys`, `fireActs`, `edges` and `stick` (see the file's header; the town's are `TOWN_KEYS` in its `js/app.js`, Emberlight's `EMBER_KEYS` in its `js/main.js`). What `collect()` returns has exactly the keys each game had before (Emberlight sends it to the room).
10f. `test/fakedb.js` - the ONE pretend database for tests and for trying a game on this PC (`?fake=1`), plus a pretend Google sign-in (step 12, from the town's copy). `FamilyFakeDB.make({ tag, rules, clock })` gives a site its own `FakeStore`/`FakeAuth`; the site's own small `js/fakedb.js` holds what is only its (the town: the credits rule and `keepBank`). It is never in a site's offline copy (`not_offline`). A dollhouse in fake mode loads the town's `js/fakedb.js` alone; that file then asks for the shared one itself.
10b. `tools/sync.py` - copies the shared files into each site and checks that no copy has drifted.
11. `tools/vendor.py` - downloads and checks the libraries, and writes `config/libraries.js`.
12. `sites/<name>.json` - for each site, the old copies it keeps at old paths (checked, never written).
13. `tests/test_sync.py` - tests for `sync.py` and `vendor.py`, run on throwaway copies, never on the real sites.
13a. `tests/test_economy.py` - tests for `economy.py`: the real list is valid, the written copy matches and loads in Node, a changed price is caught, bad values are refused.
14. `tests/signin_check.py` - opens one site (local or live) without the test database and checks the shared sign-in, that no library came from an outside host, 0 page errors, and the new offline copy.

Only Google's own sign-in window and the database itself still come from outside.

## Which sites use what (today)

| Site | shared/ folder (shared.json) | Old copies still kept |
|---|---|---|
| cutesy-town | firebase config, economy.js (price list), libraries, signin.js, Firebase, Babylon.js, sw_core, sound, message, report, avatar, input, fakedb (tests only, not offline) | js/firebase_config.js (older dollhouse copies on tablets load it), js/playrec.js |
| napkin-sketch | firebase config, libraries, signin.js, Firebase, three.js, pdf.js, sw_core, report (no sounds or toasts in Napkin) | - (old js/firebase_config.js deleted) |
| thimblewink-house | firebase config, libraries, signin.js, Firebase, sw_core, sound, report, dollhouse engine | - (old js/ engine copies and style.css deleted in step 11) |
| starlight-house | firebase config, libraries, signin.js, Firebase, sw_core, sound, report, dollhouse engine | - (old js/ engine copies and style.css deleted in step 11) |
| emberlight-hollow | firebase config, libraries, signin.js, Firebase, Babylon.js, sw_core, sound, message, report, avatar, input | js/playrec.js (old js/firebase_config.js deleted) |

Napkin still has its own `js/fakedb.js` (an older, smaller copy). It was tried against `test/fakedb.js` on a scratch copy (`make({ tag: 'napkin', clock: false })`): its logic and sketch checks gave the same results (355 and 130 PASS). Switching it needs a Napkin push. Emberlight has no pretend database: its online tests use the local Firebase emulator.

The dollhouses' one-line status (`U.say`) is not a stacking message, so it stays theirs. Note Ninjas is not on the shared layer yet (step 23).

No site loads Firebase or Babylon.js from an outside host any more (Emberlight switched in step 8).

## A new dollhouse

Every dollhouse-style game is the engine in `dollhouse/` plus a few files of its own. Copy Starlight House (the plain one) and change only these:

1. `js/name.js` - `NAME` (shown on the splash and the tab), optional `SHORT` (the label under the Home Screen icon) and `SAVE_ID` (the browser database the house lives in, and the tag inside its "Save to file" file). Pick a new `SAVE_ID` once, before any child plays, and never change it again: a changed `SAVE_ID` opens a new empty house and hides the old one. It must differ from every other house's, or two houses would share one save.
2. `js/house.js` (optional; Thimblewink House has one) - sets `TH.house = { firstDay({ put, on }), roofIcon(c, R0), homeTop(c, R0), logo(c, R0) }`. `firstDay` furnishes the house the very first time (no save yet); left out, the house starts empty with only her girl. The three pictures are the roof floor button, the topper on the house on the Map and the splash picture; any left out use the engine's star pictures. Load it right after `shared/dollhouse/holidays.js`.
3. `js/designs.js` (optional; Starlight House has one) - a child's own furniture, friends and room looks, loaded after `holidays.js`. How: Starlight House's `ADDING_DESIGNS.md`.
4. `index.html` - the title, `apple-mobile-web-app-title`, theme colour, the splash heading, `data-site` on `report.js`, and the script list (copy it from a house: `js/name.js` before `shared/dollhouse/core.js`, the house's own files after `holidays.js`). `manifest.webmanifest` and the icons.
5. `sw.js` - a new cache `PREFIX` that no other site's starts with (never change it later), `VERSION`, and its own files in `CORE`. The engine files come in through the shared-files block.
6. `shared.json` - copy a house's list (the engine is the `dollhouse/...` lines).
7. To visit and be visited from the town, add the new `SAVE_ID` and name to `GAMES` in `dollhouse/online.js` (then sync both houses) and to `GAMES` in the town's `js/dollvisit.js`. The database rules also name the dollhouses (`g` must match `^(thimblewink-house|starlight-house)$` in `cutesy/dollhouse` and `cutesy/home`): add the new `SAVE_ID` there with the town's rule builder, emulator test, and publish only on Mike's yes. A house missing from any of the three cannot go online or be visited; it still plays on the tablet.
8. Then `python tools/sync.py --site <name>`, run the dollhouse checks (`Family_Games\dollhouse\v2\checks\tour.py`, `v2.py`, `loadsafe.py`) against it, and add a row to "Which sites use what".

Changing the engine changes every house: change it here, run `python tools/sync.py` (it copies it into each house and raises each `VERSION`), test both houses, push both. A house must never edit its `shared/dollhouse/` copy (`--check` catches it). Never rename the engine's save key `state`, the `img:` and `backup:` keys, or the database version: the children's saves live in those, on each tablet only.

## Changing a price

1. Change the number in `config/economy.json`, then `python tools/economy.py` (writes `config/economy.js`) and `python tools/sync.py` (copies it into the town and raises its offline version). Then, in the town folder, `node checks/economy_check.js` (every job and shop item on both sides; a missing one would stop the page loading). The page uses the new number after the push.
2. The database still checks the OLD number until the rules change: run the newest `cutesy_town\rules_*_economy\build_merged.py` from a fresh live GET, test in the emulator, and publish only on Mike's yes. Until then a pay or buy at the new number is refused.

## Updating a library

1. Change its version in `LIBS` at the top of `tools/vendor.py`, and add a new folder (the old version's folder stays until no site uses it).
2. `python tools/vendor.py` - it downloads from both hosts and stops without writing anything if they differ.
3. Change each site's `shared.json` and the version in its page and service worker, then `python tools/sync.py --site <name>`, run the site's tests and `tests/signin_check.py`, and push.
4. `python tools/vendor.py --check` (no internet) confirms the files in `vendor/` still match `config/libraries.js`.

## How to use it

You need Python 3.10 or newer (tested on 3.12.10). Nothing to install.

1. First time on a PC: copy `tools/sites.local.example.json` to `tools/sites.local.json` and put in the folder of each site on that PC. That file is not committed, because folder names belong to the PC.
2. Before pushing a site, check it:

   ```
   python tools/sync.py --check
   ```

   It prints each file with `ok`, then `all sites match` and `DONE`. If a copy differs, it prints `DRIFT FOUND`, the site and the file, and stops with exit code 1.
3. Only one site: add `--site cutesy-town`.
4. To change a shared file: change it here, commit, then run `python tools/sync.py` to copy it into the switched sites, run each site's tests, and push each site.

## Switching a site to the shared folder (later steps)

Put a `shared.json` in the site:

```
{ "files": ["config/firebase.js", "ui/recorder.js"] }
```

Then `python tools/sync.py --site <name>` copies each file to `<site>/shared/<same path>` and writes `<site>/shared/VERSION.json` with the family-shared commit and a fingerprint of each file. The site's page then loads `shared/...` instead of its old copy, and the old copy is deleted in the same job. Nobody edits `shared/` by hand; `--check` catches it if they do.

The offline list and version (step 9): a site's `sw.js` holds a block between `// shared-files: written by family-shared tools/sync.py ...` and `// end shared-files`. A plain run writes there every shared file the offline copy must hold (all of `shared.json` "files" except its "not_offline" list: licence and package files, Napkin's PDF reader, the 3D engine that the worker saves on its own, and `sw_core.js`, which the browser keeps with the worker) and a stamp of them. When the stamp changes it raises `VERSION` one step (v30 -> v31, v4.6 -> v4.7, b1226b -> b1226c); a version it cannot read stops the run, so raise that one by hand. Run again with nothing changed: nothing is written or raised. `--check` reports a block that is out of date. A change to a site's own files still needs its `VERSION` raised by hand.

## How the check decides "the same"

It takes a SHA-256 fingerprint of each file with Windows line endings (CRLF) turned into plain ones (LF). Git on a Windows PC can check the same file out either way, and both are the same file once committed. Any other change, even one letter, is drift. Library files under `vendor/` are the exception: they must match byte for byte, line endings too, because pages load them with an integrity value.

## Common problems

1. `sites.local.json is missing` - do step 1 of "How to use it".
2. `folder for '<name>' not found` - the folder in `sites.local.json` is wrong or the site was moved.
3. `DRIFT FOUND` on a file you did not mean to change - someone edited the site's copy. Either copy the change into family-shared (if it is wanted everywhere) or restore the site's file from git (`git checkout -- <file>` in that site).
4. `unsafe path` - a manifest names a path with `..`, a drive letter or a leading slash. Only relative paths inside the folder are allowed.
5. A page shows "Could not reach" after a library update - the integrity value and the file do not match (often line endings). Run `python tools/sync.py --check`: library files must match byte for byte, and each site's `.gitattributes` must say `shared/vendor/** -text`.
6. `not a shared file` - a site's `shared.json` lists something outside the shared folders (`config`, `core`, `dollhouse`, `game`, `offline`, `test`, `ui`, `vendor`). This stops a private file, such as `tools/sites.local.json`, from being copied into a public site.
7. `shared-files block is out of date` - a shared file changed but the site's offline list was not rewritten. Run `python tools/sync.py --site <name>`; it raises the version too.
8. A site stops working offline after an update - open `chrome://serviceworker-internals` (or Safari's Develop menu) and look for a failed install: one file in the list that the server does not have (404) stops the whole install, and the tablet keeps its old copy. Fix the list, raise `VERSION`, push.

## Rolling back

1. A bad shared change: `git revert` it here, run `python tools/sync.py`, and push the affected sites again.
2. One site only: revert that site's last push in its own repo. The other sites are not affected.

## Running the tests

```
python -m unittest discover -s tests -v
node tests/shared_js_test.js
node tests/game_js_test.js
```

(`test_sync.py` runs `shared_js_test.js` and `test_game.py` runs `game_js_test.js` too.)

The latest real results are in `tests/RESULTS.txt`.
