# family-shared

One home for the code that several family game sites use. Each site gets its own copy, made by a script, so no site loads another site's files when it runs. A broken change only reaches the sites it is copied into and pushed to.

## What is in here

1. `config/firebase.js` - the Firebase web settings for the family-games project. The key in it is a public app identifier, not a password. The database rules control who can read and write.
2. `ui/recorder.js` - the "My Play Video" recorder (game picture plus front camera, saved on the device only).
3. `tools/sync.py` - copies the shared files into each site and checks that no copy has drifted.
4. `sites/<name>.json` - for each site, which shared file sits where in it today.
5. `tests/test_sync.py` - tests for `sync.py`, run on throwaway copies, never on the real sites.

## Which sites use what (today)

| Site | config/firebase.js | ui/recorder.js |
|---|---|---|
| cutesy-town | js/firebase_config.js | js/playrec.js |
| emberlight-hollow | js/firebase_config.js | js/playrec.js |
| napkin-sketch | js/firebase_config.js | - |

The sites still keep these files at their old paths. They have not been switched to a `shared/` folder yet. Until a site is switched, `sync.py` only checks those old copies and never writes them.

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

Not built yet: adding the shared files to each site's offline list and raising its offline version number. That comes with the shared service worker.

## How the check decides "the same"

It takes a SHA-256 fingerprint of each file with Windows line endings (CRLF) turned into plain ones (LF). Git on a Windows PC can check the same file out either way, and both are the same file once committed. Any other change, even one letter, is drift.

## Common problems

1. `sites.local.json is missing` - do step 1 of "How to use it".
2. `folder for '<name>' not found` - the folder in `sites.local.json` is wrong or the site was moved.
3. `DRIFT FOUND` on a file you did not mean to change - someone edited the site's copy. Either copy the change into family-shared (if it is wanted everywhere) or restore the site's file from git (`git checkout -- <file>` in that site).
4. `unsafe path` - a manifest names a path with `..`, a drive letter or a leading slash. Only relative paths inside the folder are allowed.
5. `not a shared file` - a site's `shared.json` lists something outside the shared folders (`config`, `core`, `dollhouse`, `game`, `offline`, `test`, `ui`, `vendor`). This stops a private file, such as `tools/sites.local.json`, from being copied into a public site.

## Rolling back

1. A bad shared change: `git revert` it here, run `python tools/sync.py`, and push the affected sites again.
2. One site only: revert that site's last push in its own repo. The other sites are not affected.

## Running the tests

```
python -m unittest discover -s tests -v
```

The latest real results are in `tests/RESULTS.txt`.
