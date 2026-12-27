"""test_economy.py - checks tools/economy.py (the one price list) on throwaway copies, never the real config files.

Run: python -m unittest discover -s tests -v   (from the family-shared folder; standard library only)
"""
import copy
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "tools"))
import economy  # noqa: E402

REAL = json.loads((REPO / "config" / "economy.json").read_text(encoding="utf-8"))


def run(*args):
    r = subprocess.run([sys.executable, str(REPO / "tools" / "economy.py"), *args], capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr


class EconomyTests(unittest.TestCase):
    def test_real_file_is_valid_and_written_copy_matches(self):
        economy.check_values(REAL)
        code, out = run("--check")
        self.assertEqual(code, 0, out)
        self.assertIn("matches", out)

    def test_written_copy_loads_in_node_with_same_values(self):
        r = subprocess.run(["node", "-e", "process.stdout.write(JSON.stringify(require(process.argv[1])))",
                            str(REPO / "config" / "economy.js")], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(json.loads(r.stdout), REAL)
        self.assertEqual(list(json.loads(r.stdout)["shop"]), list(REAL["shop"]))   # order kept

    def test_one_letter_change_is_reported_stale(self):
        with tempfile.TemporaryDirectory() as t:
            src, tgt = Path(t) / "e.json", Path(t) / "e.js"
            src.write_text(json.dumps(REAL), encoding="utf-8")
            self.assertEqual(run("--source", str(src), "--target", str(tgt))[0], 0)
            self.assertEqual(run("--check", "--source", str(src), "--target", str(tgt))[0], 0)
            bad = copy.deepcopy(REAL)
            bad["shop"]["cake"]["price"] = 4
            src.write_text(json.dumps(bad), encoding="utf-8")
            code, out = run("--check", "--source", str(src), "--target", str(tgt))
            self.assertEqual(code, 1)
            self.assertIn("OUT OF DATE", out)

    def test_bad_values_are_refused(self):
        cases = []
        e = copy.deepcopy(REAL); e["jobs"]["robber"]["pay"] = 6; cases.append(("pay above the limit", e))
        e = copy.deepcopy(REAL); e["jobs"]["robber"]["pay"] = 1.5; cases.append(("pay not whole", e))
        e = copy.deepcopy(REAL); e["jobs"]["robber"]["pay"] = True; cases.append(("pay is true/false", e))
        e = copy.deepcopy(REAL); e["jobs"]["suitcase"]["stamp"] = "r"; cases.append(("stamp used twice", e))
        e = copy.deepcopy(REAL); e["jobs"]["suitcase"]["stamp"] = "c"; cases.append(("stamp c is the credits", e))
        e = copy.deepcopy(REAL); e["extra_stamps"] = ["p", "z"]; cases.append(("extra stamp of no job", e))
        e = copy.deepcopy(REAL); e["shop"]["cake"] = {"price": 0, "keep": False}; cases.append(("free item", e))
        e = copy.deepcopy(REAL); e["shop"]["cake"] = {"price": 3}; cases.append(("keep missing", e))
        e = copy.deepcopy(REAL); e["daily_fun_cap"] = 0; cases.append(("limit 0", e))
        e = copy.deepcopy(REAL); del e["about"]; cases.append(("key missing", e))
        e = copy.deepcopy(REAL); e["jobs"]["suitcase"]["stamp"] = "\u00e9"; cases.append(("non-plain letter stamp", e))
        e = copy.deepcopy(REAL); e["shop"]["cr\u00eape"] = {"price": 2, "keep": False}; cases.append(("non-plain shop id", e))
        e = copy.deepcopy(REAL); e["shop"] = []; cases.append(("shop not an object", e))
        e = copy.deepcopy(REAL); e["extra_stamps"] = "pwhm"; cases.append(("extra not a list", e))
        for name, bad in cases:
            with self.subTest(name):
                with self.assertRaises(ValueError):
                    economy.check_values(bad)


if __name__ == "__main__":
    unittest.main()
