"""Tests for the step 12 shared files: game/avatar.js (the character), ui/input.js (touch, keys, joystick) and
test/fakedb.js (the pretend database for tests).

Runs tests/game_js_test.js in Node, and checks that nothing in these files belongs to one game: the input reader names
no game key (each game passes its own), and the pretend database holds no game's rules or paths.
Run with the other tests: python -m unittest discover -s tests -v"""
import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class GameFiles(unittest.TestCase):
    def test_game_js_tests_pass(self):
        r = subprocess.run(["node", str(ROOT / "tests" / "game_js_test.js")], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn(" 0 FAIL", r.stdout)

    def test_input_names_no_game_key(self):
        code = (ROOT / "ui" / "input.js").read_text(encoding="utf-8").split("EH.createInput = function", 1)[1]
        for word in ("'wave'", "'eat'", "'craft'", "'menu'", "'pause'", "'map'", "KeyM", "KeyG", "KeyQ"):
            self.assertNotIn(word, code, word + " belongs to a game: pass it in")

    def test_fakedb_holds_no_site(self):
        code = (ROOT / "test" / "fakedb.js").read_text(encoding="utf-8")
        body = re.sub(r"/\*.*?\*/|//[^\n]*", "", code, flags=re.S)
        for word in ("cutesy", "bank", "napkin", "emberlight", "CT.", "NAPKIN"):
            self.assertNotIn(word, body, word + " belongs to a site: put it in that site's js/fakedb.js")


if __name__ == "__main__":
    unittest.main()
