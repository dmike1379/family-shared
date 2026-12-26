#!/usr/bin/env python3
"""vendor.py - keeps one copy of every outside library in vendor/, checked, and writes config/libraries.js.

What it does, top to bottom:
  1. LIBS below names each library, its pinned version, the files the sites use, and 2 independent download addresses.
  2. Plain run (needs the internet): downloads each file from BOTH addresses. If the 2 copies differ by even one byte, it stops
     and writes nothing, because one of the hosts would then be serving something other than the published package.
  3. Saves the files under vendor/<library>/<version>/ exactly as downloaded (byte for byte; .gitattributes marks vendor/ as
     binary so git never changes a line ending), plus the library's license file.
  4. Writes config/libraries.js: the version, folder and a sha384 integrity value of every file. Pages load the files with that
     integrity value, so the browser refuses a file that was changed after it was checked here.
  5. --check (no internet): re-hashes every file in vendor/ and compares it with config/libraries.js. Exit 1 on any difference.

Who calls it: Mike or a Claude session, by hand, only when a library version changes (edit LIBS, run it, run sync.py, test, push).
Needs: Python 3.10 or newer, standard library only. Tested on Python 3.12.10.
"""
import argparse
import base64
import hashlib
import json
import sys
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
VENDOR = REPO / "vendor"
OUT = REPO / "config" / "libraries.js"

# name: version, files (paths inside the published package), the 2 download addresses ({v} version, {f} file), license file
LIBS = {
    "firebase": {
        "version": "10.12.2",
        "files": ["firebase-app-compat.js", "firebase-auth-compat.js", "firebase-database-compat.js"],
        "sources": ["https://www.gstatic.com/firebasejs/{v}/{f}", "https://cdn.jsdelivr.net/npm/firebase@{v}/{f}"],
        "license": "https://cdn.jsdelivr.net/npm/firebase@{v}/package.json",   # no license file in the package; its package.json says Apache-2.0
    },
    "babylonjs": {
        "version": "9.40.0",
        "files": ["babylon.js"],
        "sources": ["https://cdn.jsdelivr.net/npm/babylonjs@{v}/{f}", "https://unpkg.com/babylonjs@{v}/{f}"],
        "license": "https://cdn.jsdelivr.net/npm/babylonjs@{v}/license.md",
    },
    "three": {
        "version": "0.160.0",
        "files": ["build/three.module.js", "examples/jsm/controls/OrbitControls.js", "examples/jsm/exporters/STLExporter.js",
                  "examples/jsm/loaders/GLTFLoader.js", "examples/jsm/loaders/STLLoader.js", "examples/jsm/utils/BufferGeometryUtils.js"],
        "sources": ["https://cdn.jsdelivr.net/npm/three@{v}/{f}", "https://unpkg.com/three@{v}/{f}"],
        "license": "https://cdn.jsdelivr.net/npm/three@{v}/LICENSE",
    },
    "pdfjs-dist": {
        "version": "4.10.38",
        "files": ["build/pdf.min.mjs", "build/pdf.worker.min.mjs"],
        "sources": ["https://cdn.jsdelivr.net/npm/pdfjs-dist@{v}/{f}", "https://unpkg.com/pdfjs-dist@{v}/{f}"],
        "license": "https://cdn.jsdelivr.net/npm/pdfjs-dist@{v}/LICENSE",
    },
}
HEADER = """/* family-shared config/libraries.js - WRITTEN BY tools/vendor.py, do not edit by hand.
   Every outside library the family sites use: its pinned version, the folder of its checked copy (inside a site's shared/
   folder) and the sha384 integrity value of each file. core/signin.js loads Firebase with these values; pages put the same
   values on their <script> tags. Called by: core/signin.js and each site's pages. */
"""


def sri(data: bytes) -> str:
    """The browser's integrity value for these exact bytes."""
    return "sha384-" + base64.b64encode(hashlib.sha384(data).digest()).decode()


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "family-shared-vendor/1"})
    with urllib.request.urlopen(req, timeout=120) as r:
        if r.status != 200:
            raise RuntimeError(f"{url}: HTTP {r.status}")
        return r.read()


def folder(name: str) -> str:
    return f"vendor/{name}/{LIBS[name]['version']}/"


def table() -> dict:
    """What config/libraries.js holds, from the files now in vendor/."""
    out = {}
    for name, lib in LIBS.items():
        files = {f: sri((REPO / folder(name) / f).read_bytes()) for f in lib["files"]}
        out[name] = {"version": lib["version"], "path": folder(name), "files": files}
    return out


def render(t: dict) -> str:
    return HEADER + "self.FAMILY_LIBS = " + json.dumps(t, indent=2) + ";\n"


def download() -> int:
    got = {}
    for name, lib in LIBS.items():
        v = lib["version"]
        for f in lib["files"]:
            copies = []
            for src in lib["sources"]:
                url = src.format(v=v, f=f)
                print(f"  downloading {url}", flush=True)
                copies.append(fetch(url))
            if len({hashlib.sha256(c).hexdigest() for c in copies}) != 1:
                print(f"STOP: {name} {v} {f} differs between {lib['sources']} - nothing written")
                print("DONE (stopped)")
                return 1
            got[(name, f)] = copies[0]
            print(f"    same from both ({len(copies[0]):,} bytes)")
        got[(name, lib["license"].rsplit("/", 1)[1])] = fetch(lib["license"].format(v=v))   # kept beside the files
    for (name, f), data in got.items():
        target = REPO / folder(name) / f
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    OUT.write_text(render(table()), encoding="utf-8", newline="\n")
    print(f"wrote {OUT.relative_to(REPO)}")
    print("DONE")
    return 0


def check() -> int:
    try:
        want = render(table())
    except FileNotFoundError as e:
        print(f"MISSING: {e.filename}")
        print("DONE (check failed)")
        return 1
    have = OUT.read_text(encoding="utf-8") if OUT.exists() else ""
    if have.replace("\r\n", "\n") != want:
        print("DIFFERENT: a file in vendor/ does not match config/libraries.js (or LIBS changed). Run vendor.py again.")
        print("DONE (check failed)")
        return 1
    n = sum(len(lib["files"]) for lib in LIBS.values())
    print(f"all {n} library files match config/libraries.js")
    print("DONE")
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Download and check the outside libraries kept in vendor/.")
    ap.add_argument("--check", action="store_true", help="no internet: re-hash vendor/ and compare with config/libraries.js")
    sys.exit(check() if ap.parse_args().check else download())
