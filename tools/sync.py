#!/usr/bin/env python3
"""sync.py - copies the shared files into each game site, and checks that no copy has drifted.

What it does, top to bottom:
  1. Reads the list of sites (sites/<name>.json in this repo) and where each one lives on this PC
     (tools/sites.local.json, not committed, because it holds this PC's folder names).
  2. For each site, works out which shared file goes where:
       - if the site has its own shared.json, it uses that (the target layout: files land in <site>/shared/);
       - otherwise it uses this repo's sites/<name>.json (the current layout: the old copies at their old paths,
         for example js/firebase_config.js, until the site is switched over in a later step).
  3. Plain run: copies each file into place and writes <site>/shared/VERSION.json with a fingerprint of each file.
     It only writes into a site's shared/ folder. The old copies at old paths are never written; they are only checked.
     Then the offline list: if the site's sw.js has the "shared-files" block, it writes there the shared files the
     offline copy must hold (every shared.json file except those in its "not_offline" list) and a stamp of them.
     When the stamp changes it raises the sw.js VERSION by one step (v30 -> v31, v4.6 -> v4.7, b1226b -> b1226c),
     so tablets fetch the new files. A second run with nothing changed writes nothing and raises nothing.
  4. --check: copies nothing. Compares every site copy with the source here and prints any file that differs.
     Also checks that the sw.js block lists the right files with the right stamp (a shared file copied without a new
     offline version is drift too). Ends with "all sites match" (exit code 0) or a list of drifted files (exit code 1).

Why fingerprints ignore line endings: on this PC git checks files out with Windows line endings (CRLF) in some
folders and plain ones (LF) in others, but stores the same content in every repo. So a fingerprint here is the
SHA-256 of the file with CRLF turned into LF. Any other change, even one letter, changes the fingerprint.

Who calls it: Mike or a Claude session, by hand, before pushing a site (python tools/sync.py --check).
Needs: Python 3.10 or newer, standard library only. Tested on Python 3.12.10.
"""
import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent      # the family-shared folder
SITES_DIR = REPO / "sites"                          # one manifest per site (committed)
LOCAL_FILE = REPO / "tools" / "sites.local.json"    # site name -> folder on this PC (not committed)
SHARED_DIR_NAME = "shared"                          # target folder inside each site
SITE_MANIFEST = "shared.json"                       # a site's own list, once it is switched over
SHARED_TOP = {"config", "ui", "core", "game", "dollhouse", "offline", "test", "vendor"}  # folders that may be copied
VERSION_NAME = "VERSION.json"                       # written by this script inside shared/; no shared file may use it
SW_NAME = "sw.js"                                   # the site's service worker, holding the shared-files block
BLOCK_START = "// shared-files: written by family-shared tools/sync.py from shared.json. Do not edit by hand."
BLOCK_END = "// end shared-files"
VERSION_RE = re.compile(r"const VERSION = '([^']+)'")


def fingerprint(data: bytes) -> str:
    """SHA-256 of the content with Windows line endings made plain, so a checkout difference is not drift."""
    return hashlib.sha256(data.replace(b"\r\n", b"\n")).hexdigest()


def same(src: str, a: bytes, b: bytes) -> bool:
    """Library files under vendor/ must match byte for byte: pages load them with an integrity value, and the browser refuses
    a file whose line endings changed. Our own files may differ only in Windows vs plain line endings."""
    return a == b if Path(src).parts[0] == "vendor" else fingerprint(a) == fingerprint(b)


def safe_rel(path_text: str) -> Path:
    """A relative path that cannot climb out of its folder (no absolute paths, no '..')."""
    p = Path(path_text)
    # p.drive and p.root catch Windows forms that is_absolute() misses: "\x.js", "/x.js", "D:x.js"
    if p.is_absolute() or p.drive or p.root or ".." in p.parts or not p.parts:
        raise ValueError(f"unsafe path in a manifest: {path_text!r}")
    return p


def shared_source(path_text: str) -> Path:
    """A source file that may be copied into a public site: only from the shared code folders,
    never tools/ (holds this PC's folder list) or .git/."""
    p = safe_rel(path_text)
    if p.parts[0] not in SHARED_TOP or len(p.parts) < 2:
        raise ValueError(f"not a shared file (must be under {', '.join(sorted(SHARED_TOP))}/): {path_text!r}")
    return p


def source_commit() -> str:
    """The family-shared commit the copies come from, or 'uncommitted' if git can't say."""
    try:
        out = subprocess.run(["git", "-C", str(REPO), "rev-parse", "--short", "HEAD"],
                             capture_output=True, text=True, check=True).stdout.strip()
        dirty = subprocess.run(["git", "-C", str(REPO), "status", "--porcelain"],
                               capture_output=True, text=True, check=True).stdout.strip()
        return out + ("+changes" if dirty else "")
    except (OSError, subprocess.CalledProcessError):
        return "uncommitted"


def load_sites(local_file: Path) -> dict:
    """Site name -> folder on this PC. Every site with a manifest here must have a folder in the local file."""
    if not local_file.exists():
        sys.exit(f"ERROR: {local_file} is missing. Copy tools/sites.local.example.json to it and fill in the folders.")
    folders = json.loads(local_file.read_text(encoding="utf-8"))
    sites = {}
    for manifest in sorted(SITES_DIR.glob("*.json")):
        name = manifest.stem
        if name not in folders:
            sys.exit(f"ERROR: site '{name}' has no folder in {local_file.name}.")
        sites[name] = Path(folders[name])
    return sites


def file_map(name: str, folder: Path) -> tuple[dict, str]:
    """Which shared file goes where in this site: {source path: path inside the site}, and where the list came from.
    A site's own shared.json wins. It lists source files; each lands at shared/<same path>."""
    own = folder / SITE_MANIFEST
    if own.exists():
        listed = json.loads(own.read_text(encoding="utf-8"))["files"]
        mapping, origin = {f: str(Path(SHARED_DIR_NAME) / safe_rel(f)) for f in listed}, SITE_MANIFEST
    else:
        listed = json.loads((SITES_DIR / f"{name}.json").read_text(encoding="utf-8"))["files"]
        mapping, origin = dict(listed), f"sites/{name}.json"
    for src, dest in mapping.items():                # refuse anything unsafe before a single file is touched
        shared_source(src)
        if safe_rel(dest) == Path(SHARED_DIR_NAME) / VERSION_NAME:
            raise ValueError(f"{dest} is reserved for the fingerprint file")
    return mapping, origin


def legacy_map(name: str) -> dict:
    """Old copies a site keeps at old paths (this repo's sites/<name>.json): {source path: path inside the site}. Only checked."""
    manifest = SITES_DIR / f"{name}.json"
    listed = json.loads(manifest.read_text(encoding="utf-8")).get("files", {}) if manifest.exists() else {}
    for src, dest in listed.items():
        shared_source(src); safe_rel(dest)
    return dict(listed)


def offline_list(folder: Path) -> list[str]:
    """The shared files the site's offline copy must hold, as paths inside the site (shared/...), in shared.json order.
    Every listed file except those in "not_offline" (licence and package files, the PDF reader Napkin keeps once
    used, the 3D engine the worker saves on its own)."""
    own = json.loads((folder / SITE_MANIFEST).read_text(encoding="utf-8"))
    skip = set(own.get("not_offline", []))
    unknown = skip - set(own["files"])
    if unknown:
        raise ValueError(f"not_offline names files that shared.json does not list: {sorted(unknown)}")
    return [f"{SHARED_DIR_NAME}/{safe_rel(f).as_posix()}" for f in own["files"] if f not in skip]


def stamp_of(folder: Path, mapping: dict, offline: list[str]) -> str:
    """12 letters that change when any shared file of the site or its offline list changes (from the SOURCE files here)."""
    h = hashlib.sha256()
    for src in sorted(mapping):
        h.update(src.encode() + b"\0" + fingerprint((REPO / safe_rel(src)).read_bytes()).encode() + b"\n")
    h.update("\n".join(offline).encode())
    return h.hexdigest()[:12]


def render_block(offline: list[str], stamp: str) -> str:
    lines = [BLOCK_START, "const SHARED_FILES = ["]
    lines += [f"  '{f}'," for f in offline]
    lines += ["];", f"const SHARED_STAMP = '{stamp}';", BLOCK_END]
    return "\n".join(lines)


def find_block(text: str):
    """(start, end) of the shared-files block in sw.js text, or None if the site has none."""
    a = text.find(BLOCK_START)
    if a < 0:
        return None
    b = text.find(BLOCK_END, a)
    if b < 0:
        raise ValueError(f"{SW_NAME}: the shared-files block has no end line")
    return a, b + len(BLOCK_END)


def next_version(v: str) -> str:
    """One step up: a trailing number goes up by one (v30 -> v31, v4.6 -> v4.7), a trailing letter goes to the next
    letter (b1226b -> b1226c). Anything else stops the run: raise it by hand."""
    m = re.fullmatch(r"(.*?)(\d+)", v)
    if m:
        return m.group(1) + str(int(m.group(2)) + 1).zfill(len(m.group(2)))
    m = re.fullmatch(r"(.*\d)([a-y])", v)
    if m:
        return m.group(1) + chr(ord(m.group(2)) + 1)
    raise ValueError(f"{SW_NAME}: VERSION '{v}' has no number or letter a-y at its end; raise it by hand")


def sw_problems(name: str, folder: Path, mapping: dict) -> list[str]:
    """--check part for the offline list: the sw.js block must be exactly what a plain run would write."""
    sw = folder / SW_NAME
    if not sw.exists():
        return []
    text = sw.read_text(encoding="utf-8")
    where = find_block(text)
    if where is None:
        print(f"    (no shared-files block in {SW_NAME}: offline list kept by hand)")
        return []
    offline = offline_list(folder)
    want = render_block(offline, stamp_of(folder, mapping, offline))
    got = text[where[0]:where[1]].replace("\r\n", "\n")
    if got != want:
        return [f"{name}: {SW_NAME} shared-files block is out of date (run tools/sync.py --site {name})"]
    print(f"    ok  {SW_NAME} offline list ({len(offline)} shared files)")
    return []


def precheck_sw(folder: Path) -> None:
    """Before copying: if the site's sw.js has the block, its VERSION must be one this script can raise (else ValueError)."""
    sw = folder / SW_NAME
    if not sw.exists():
        return
    text = sw.read_text(encoding="utf-8")
    if find_block(text) is None:
        return
    m = VERSION_RE.search(text)
    if not m:
        raise ValueError(f"{SW_NAME}: no const VERSION = '...' line")
    next_version(m.group(1))
    offline_list(folder)


def update_sw(name: str, folder: Path, mapping: dict) -> None:
    """Plain run: write the shared-files block, and raise VERSION once when the stamp changed."""
    sw = folder / SW_NAME
    if not sw.exists():
        return
    raw = sw.read_bytes()
    crlf = b"\r\n" in raw
    text = raw.decode("utf-8").replace("\r\n", "\n")
    where = find_block(text)
    if where is None:
        print(f"    {SW_NAME} has no shared-files block: offline list and version left as they are")
        return
    offline = offline_list(folder)
    block = render_block(offline, stamp_of(folder, mapping, offline))
    if text[where[0]:where[1]] == block:
        print(f"    {SW_NAME} offline list already current; VERSION not raised")
        return
    m = VERSION_RE.search(text)
    if not m:
        raise ValueError(f"{SW_NAME}: no const VERSION = '...' line")
    new_v = next_version(m.group(1))
    text = text[:where[0]] + block + text[where[1]:]
    m = VERSION_RE.search(text)
    text = text[:m.start(1)] + new_v + text[m.end(1):]
    sw.write_bytes((text.replace("\n", "\r\n") if crlf else text).encode("utf-8"))
    print(f"    {SW_NAME}: offline list written ({len(offline)} shared files), VERSION {m.group(1)} -> {new_v}")


def check_site(name: str, folder: Path) -> list[str]:
    """Every file in this site that differs from its source here, as printable lines. Empty = the site matches."""
    problems = []
    mapping, origin = file_map(name, folder)
    pairs = list(mapping.items())
    if origin == SITE_MANIFEST:      # a switched site may still keep old copies at old paths (sites/<name>.json): pages of
        pairs += list(legacy_map(name).items())      # other sites, cached on tablets, load them, so they stay and are still checked
    print(f"  {name}: {len(pairs)} file(s), list from {origin}")
    for src, dest in pairs:
        source = REPO / safe_rel(src)
        copy = folder / safe_rel(dest)
        if not source.exists():
            problems.append(f"{name}: {dest} -> source {src} is missing in family-shared")
        elif not copy.exists():
            problems.append(f"{name}: {dest} is missing (should be a copy of {src})")
        elif not same(src, copy.read_bytes(), source.read_bytes()):
            problems.append(f"{name}: {dest} differs from {src}")
        else:
            print(f"    ok  {dest}")
    if origin == SITE_MANIFEST and not problems:
        problems += sw_problems(name, folder, mapping)
    return problems


def sync_site(name: str, folder: Path, commit: str) -> int:
    """Copy this site's shared files into its shared/ folder and write shared/VERSION.json. Returns files copied.
    Sites still on the old layout are left alone: their old copies are only checked, never overwritten."""
    mapping, origin = file_map(name, folder)
    if origin != SITE_MANIFEST:
        print(f"  {name}: not switched over yet (no {SITE_MANIFEST}); nothing copied, run --check for its old copies")
        return 0
    precheck_sw(folder)                              # a version it cannot raise stops the run before anything is copied
    prints = {}
    for src, dest in mapping.items():
        data = (REPO / safe_rel(src)).read_bytes()
        target = folder / safe_rel(dest)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        prints[src] = fingerprint(data)
        print(f"    copied {src} -> {dest}")
    version = {"note": "Written by family-shared tools/sync.py. Do not edit shared/ by hand.",
               "source_commit": commit, "files": prints}
    (folder / SHARED_DIR_NAME / VERSION_NAME).write_text(json.dumps(version, indent=2) + "\n", encoding="utf-8")
    print(f"    wrote {SHARED_DIR_NAME}/{VERSION_NAME}")
    update_sw(name, folder, mapping)
    return len(prints)


def main() -> int:
    ap = argparse.ArgumentParser(description="Copy family-shared files into each site, or check them for drift.")
    ap.add_argument("--check", action="store_true", help="copy nothing; report any site copy that differs")
    ap.add_argument("--site", help="only this site (default: all)")
    ap.add_argument("--local", type=Path, default=LOCAL_FILE, help="site folders file (default tools/sites.local.json)")
    args = ap.parse_args()

    sites = load_sites(args.local)
    if args.site:
        if args.site not in sites:
            sys.exit(f"ERROR: no site called '{args.site}'. Sites: {', '.join(sites)}")
        sites = {args.site: sites[args.site]}
    for name, folder in sites.items():
        if not folder.is_dir():
            sys.exit(f"ERROR: folder for '{name}' not found: {folder}")

    if args.check:
        print(f"Checking {len(sites)} site(s) against family-shared ...")
        problems = []
        for name, folder in sites.items():
            problems += check_site(name, folder)
        if problems:
            print("DRIFT FOUND:")
            for line in problems:
                print(f"  {line}")
            print("DONE (drift found)")
            return 1
        print("all sites match")
        print("DONE")
        return 0

    commit = source_commit()
    print(f"Copying family-shared {commit} into {len(sites)} site(s) ...")
    total = sum(sync_site(name, folder, commit) for name, folder in sites.items())
    print(f"DONE ({total} file(s) copied)")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except ValueError as err:                       # a bad manifest: say which entry, change nothing more
        print(f"ERROR: {err}")
        print("DONE (stopped)")
        sys.exit(2)
