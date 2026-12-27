"""Tests for the dollhouse engine (dollhouse/): every file parses, and the engine holds nothing that belongs to one house.

A house's own name, save database and pictures live in that house (js/name.js, js/house.js, js/designs.js). The only places
the engine may name a house are the visiting list in online.js (GAMES and its fallback) and comments.
Run with the other tests: python -m unittest discover -s tests -v"""
import re
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENGINE = ROOT / "dollhouse"
HOUSES = ("thimblewink-house", "starlight-house")


def code_only(text):
    """The file without /* */ and // comments (good enough for these files: no '//' inside their strings except URLs)."""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return re.sub(r"(?<![:'\"])//[^\n]*", "", text)


class DollhouseEngine(unittest.TestCase):
    def test_files_present(self):
        names = sorted(p.name for p in ENGINE.iterdir())
        self.assertIn("core.js", names)
        self.assertIn("main.js", names)
        self.assertIn("style.css", names)
        self.assertEqual(len([n for n in names if n.endswith(".js")]), 20, names)

    @unittest.skipUnless(shutil.which("node"), "node not installed")
    def test_every_file_parses(self):
        for f in sorted(ENGINE.glob("*.js")):
            r = subprocess.run(["node", "-e", "new Function(require('fs').readFileSync(process.argv[1], 'utf8'))", str(f)],
                               capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, f"{f.name}: {r.stderr[:300]}")

    def test_no_house_inside_the_engine(self):
        for f in sorted(ENGINE.glob("*.js")):
            code = code_only(f.read_text(encoding="utf-8"))
            for house in HOUSES + ("Thimblewink", "Starlight"):
                hits = [ln for ln in code.splitlines() if house in ln]
                if f.name == "online.js":
                    hits = [ln for ln in hits if "GAMES = {" not in ln]
                self.assertEqual(hits, [], f"{f.name} names {house}: {hits[:2]}")

    def test_save_address_comes_from_the_house(self):
        core = (ENGINE / "core.js").read_text(encoding="utf-8")
        self.assertIn("indexedDB.open(GAME.SAVE_ID, 1)", core)   # database name and version: never change (the children's saves)
        ui = (ENGINE / "ui.js").read_text(encoding="utf-8")
        self.assertIn("app: GAME.SAVE_ID", ui)                    # Save to file tag
        self.assertIn("q.app === GAME.SAVE_ID", ui)               # Load from file refuses another house's file


if __name__ == "__main__":
    unittest.main()
