#!/usr/bin/env python3
"""economy.py - checks config/economy.json (the one price list) and writes config/economy.js from it.

What it does, top to bottom:
  1. load(): reads config/economy.json and refuses it (ValueError) unless every value has the right shape:
     whole numbers, a pay never above the daily fun limit, one letter per stamp and no letter used twice,
     every extra stamp belongs to a job, every shop item has a price and keep true/false.
  2. Plain run: writes config/economy.js, the same values as a script a page can load before its own files
     (pages cannot read a .json file without waiting for it, and the town builds its job list as it loads).
     It sets self.FAMILY_ECONOMY in a page and module.exports in Node (the town's Node checks require it).
  3. --check: writes nothing. Says whether config/economy.js still matches config/economy.json (exit 1 if not).

Why economy.js is written and never edited: it must hold exactly the numbers in economy.json, because the database
rule builder reads economy.json and the page reads economy.js. One source, one written copy, one check.

Who calls it: Mike or a Claude session after changing economy.json (then tools/sync.py copies economy.js into each
site). The rule builder imports load() so the page and the rules are checked the same way.
Needs: Python 3.10 or newer, standard library only. Tested on Python 3.12.10.
"""
import argparse
import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SOURCE = REPO / "config" / "economy.json"
TARGET = REPO / "config" / "economy.js"
TOP_KEYS = ["about", "daily_fun_cap", "extra_stamps", "jobs", "shop"]

HEADER = """/* family-shared config/economy.js - WRITTEN BY tools/economy.py from config/economy.json, do not edit by hand.
   Every Cutesy Town job pay, the daily fun limit and every shop price. The database rule builder reads the same
   economy.json, so the page and the rules always use the same numbers. Called by: cutesy-town js/core.js (loaded
   before it in index.html; the Node checks require it). */
(function (G) {
  'use strict';
  var E = """
FOOTER = """;
  G.FAMILY_ECONOMY = E;
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
})(typeof globalThis !== 'undefined' ? globalThis : this);
"""


def _whole(v) -> bool:
    return isinstance(v, int) and not isinstance(v, bool) and v >= 0


def check_values(e: dict) -> None:
    """Raise ValueError naming the first wrong value."""
    if not isinstance(e, dict) or list(e) != TOP_KEYS:
        raise ValueError(f"top-level keys must be {TOP_KEYS} in that order, got {list(e) if isinstance(e, dict) else e!r}")
    if not isinstance(e["jobs"], dict) or not e["jobs"] or not isinstance(e["shop"], dict) or not isinstance(e["extra_stamps"], list):
        raise ValueError("jobs and shop must be objects (jobs not empty), extra_stamps a list")
    cap = e["daily_fun_cap"]
    if not _whole(cap) or cap == 0:
        raise ValueError(f"daily_fun_cap must be a whole number above 0, got {cap!r}")
    stamps = {}
    for job, j in e["jobs"].items():
        if not re.fullmatch(r"[a-z][a-z0-9]*", job):
            raise ValueError(f"job id must be plain lower-case letters and digits, got {job!r}")
        if not isinstance(j, dict) or set(j) - {"stamp", "pay"} or "pay" not in j:
            raise ValueError(f"job {job}: only 'pay' (needed) and 'stamp' allowed, got {j!r}")
        if not _whole(j["pay"]) or j["pay"] > cap:
            raise ValueError(f"job {job}: pay must be a whole number from 0 to {cap}, got {j['pay']!r}")
        if "stamp" in j:
            st = j["stamp"]
            if not (isinstance(st, str) and re.fullmatch(r"[a-z]", st)) or st in "cob":
                raise ValueError(f"job {job}: stamp must be one lower-case letter other than c, o, b, got {st!r}")
            if st in stamps:
                raise ValueError(f"stamp {st} is used by both {stamps[st]} and {job}")
            stamps[st] = job
    extra = e["extra_stamps"]
    if not isinstance(extra, list) or len(set(extra)) != len(extra) or any(x not in stamps for x in extra):
        raise ValueError(f"extra_stamps must be distinct stamps of jobs above, got {extra!r}")
    if not e["shop"]:
        raise ValueError("shop is empty")
    for item, s in e["shop"].items():
        if not re.fullmatch(r"[a-z]+", item):
            raise ValueError(f"shop item id must be lower-case letters, got {item!r}")
        if not isinstance(s, dict) or list(s) != ["price", "keep"] or not _whole(s["price"]) or s["price"] == 0 or not isinstance(s["keep"], bool):
            raise ValueError(f"shop item {item}: needs price (whole number above 0) then keep (true/false), got {s!r}")


def load(path: Path = SOURCE) -> dict:
    """The checked price list. Key order is kept (it is the shop and stamp order the rules use)."""
    e = json.loads(Path(path).read_text(encoding="utf-8"))
    check_values(e)
    return e


def render(e: dict) -> str:
    body = json.dumps(e, indent=2, ensure_ascii=False).replace("\n", "\n  ")
    return HEADER + body + FOOTER


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="check config/economy.json and write config/economy.js")
    ap.add_argument("--check", action="store_true", help="write nothing; exit 1 if economy.js is out of date")
    ap.add_argument("--source", default=str(SOURCE))
    ap.add_argument("--target", default=str(TARGET))
    a = ap.parse_args(argv)
    try:
        want = render(load(Path(a.source)))
    except (ValueError, json.JSONDecodeError) as ex:
        print(f"economy.json refused: {ex}")
        print("DONE (refused)")
        return 1
    target = Path(a.target)
    have = target.read_text(encoding="utf-8").replace("\r\n", "\n") if target.exists() else None
    if a.check:
        ok = have == want
        print("economy.js matches economy.json" if ok else "economy.js is OUT OF DATE: run python tools/economy.py")
        print("DONE")
        return 0 if ok else 1
    if have == want:
        print("economy.js already up to date (nothing written)")
    else:
        target.write_text(want, encoding="utf-8", newline="\n")
        print(f"wrote {target.name}: {len(want.encode('utf-8'))} bytes")
    print("DONE")
    return 0


if __name__ == "__main__":
    sys.exit(main())
