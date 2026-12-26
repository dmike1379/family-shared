# family-shared

One home for the code that several family game sites use. Each site gets its own copy, made by a script, so no site loads another site's files when it runs. A broken change only reaches the sites it is copied into and pushed to.

## What is in here

1. `config/firebase.js` - the Firebase web settings for the family-games project. The key in it is a public app identifier, not a password. The database rules control who can read and write.
2. `config/libraries.js` - written by `tools/vendor.py`: the pinned version of every outside library, the folder of its checked copy, and a sha384 integrity value for each file.
3. `core/signin.js` - the one Google sign-in. It loads Firebase from the site's own `shared/vendor/` copy with those integrity values (the browser refuses a changed file), and opens the one Firebase app named `cutesytown`. Every site uses that name, so signing in at the town is signing in everywhere on `dmike1379.github.io`. Changing the name signs everyone out. It only signs in; the approved list and the locking are in the database rules.
4. `vendor/` - checked copies of the outside libraries: Firebase 10.12.2 (app, auth, database compat), Babylon.js 9.40.0, three.js 0.160.0 (the core and the 5 add-ons Napkin uses), pdf.js 4.10.38. Each was downloaded from 2 hosts and kept only because both gave the same bytes. Their license files sit beside them. Git keeps them byte for byte (`.gitattributes`).
5. `ui/recorder.js` - the "My Play Video" recorder (game picture plus front camera, saved on the device only).
6. `tools/sync.py` - copies the shared files into each site and checks that no copy has drifted.
7. `tools/vendor.py` - downloads and checks the libraries, and writes `config/libraries.js`.
8. `sites/<name>.json` - for each site, the old copies it keeps at old paths (checked, never written).
9. `tests/test_sync.py` - tests for `sync.py` and `vendor.py`, run on throwaway copies, never on the real sites.
10. `tests/signin_check.py` - opens one site (local or live) without the test database and checks the shared sign-in, that no library came from an outside host, 0 page errors, and the new offline copy.

Only Google's own sign-in window and the database itself still come from outside.

## Which sites use what (today)

| Site | shared/ folder (shared.json) | Old copies still kept |
|---|---|---|
| cutesy-town | firebase config, libraries, signin.js, Firebase, Babylon.js | js/firebase_config.js (older dollhouse copies on tablets load it), js/playrec.js |
| napkin-sketch | firebase config, libraries, signin.js, Firebase, three.js, pdf.js | - (old js/firebase_config.js deleted) |
| thimblewink-house | firebase config, libraries, signin.js, Firebase | - |
| starlight-house | firebase config, libraries, signin.js, Firebase | - |
| emberlight-hollow | firebase config, libraries, signin.js, Firebase, Babylon.js (step 8) | js/playrec.js (old js/firebase_config.js deleted) |

No site loads Firebase or Babylon.js from an outside host any more (Emberlight switched in step 8).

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

Not built yet: adding the shared files to each site's offline list and raising its offline version number is still done by hand in each site's `sw.js`. That comes with the shared service worker (step 9).

## How the check decides "the same"

It takes a SHA-256 fingerprint of each file with Windows line endings (CRLF) turned into plain ones (LF). Git on a Windows PC can check the same file out either way, and both are the same file once committed. Any other change, even one letter, is drift. Library files under `vendor/` are the exception: they must match byte for byte, line endings too, because pages load them with an integrity value.

## Common problems

1. `sites.local.json is missing` - do step 1 of "How to use it".
2. `folder for '<name>' not found` - the folder in `sites.local.json` is wrong or the site was moved.
3. `DRIFT FOUND` on a file you did not mean to change - someone edited the site's copy. Either copy the change into family-shared (if it is wanted everywhere) or restore the site's file from git (`git checkout -- <file>` in that site).
4. `unsafe path` - a manifest names a path with `..`, a drive letter or a leading slash. Only relative paths inside the folder are allowed.
5. A page shows "Could not reach" after a library update - the integrity value and the file do not match (often line endings). Run `python tools/sync.py --check`: library files must match byte for byte, and each site's `.gitattributes` must say `shared/vendor/** -text`.
6. `not a shared file` - a site's `shared.json` lists something outside the shared folders (`config`, `core`, `dollhouse`, `game`, `offline`, `test`, `ui`, `vendor`). This stops a private file, such as `tools/sites.local.json`, from being copied into a public site.

## Rolling back

1. A bad shared change: `git revert` it here, run `python tools/sync.py`, and push the affected sites again.
2. One site only: revert that site's last push in its own repo. The other sites are not affected.

## Running the tests

```
python -m unittest discover -s tests -v
```

The latest real results are in `tests/RESULTS.txt`.
