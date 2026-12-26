"""test_sync.py - checks tools/sync.py on throwaway copies of the sites (never the real site folders).

Run: python -m unittest discover -s tests -v   (from the family-shared folder; standard library only)
Each test builds pretend sites in a temp folder, points sync.py at them with --local, and reads its output and exit code.
"""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SYNC = REPO / "tools" / "sync.py"
SITES = {name: json.loads(p.read_text(encoding="utf-8")) for name, p in
         ((p.stem, p) for p in sorted((REPO / "sites").glob("*.json")))}


def run(local: Path, *extra):
    r = subprocess.run([sys.executable, str(SYNC), "--local", str(local), *extra],
                       capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr


class SyncTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        folders = {}
        for name, manifest in SITES.items():           # one pretend site per real one, holding exact copies
            site = root / name
            site.mkdir(parents=True, exist_ok=True)         # a site may have no copies yet (the dollhouses before step 7)
            for src, dest in manifest["files"].items():
                (site / dest).parent.mkdir(parents=True, exist_ok=True)
                (site / dest).write_bytes((REPO / src).read_bytes())
            folders[name] = str(site)
        self.root = root
        self.local = root / "sites.local.json"
        self.local.write_text(json.dumps(folders), encoding="utf-8")

    def tearDown(self):
        self.tmp.cleanup()

    def test_exact_copies_match(self):
        code, out = run(self.local, "--check")
        self.assertEqual(code, 0, out)
        self.assertIn("all sites match", out)
        self.assertIn("DONE", out)

    def test_one_letter_change_is_reported(self):
        f = self.root / "cutesy-town" / "js" / "playrec.js"
        data = bytearray(f.read_bytes())
        i = data.index(b"recorder")                     # change one letter: recorder -> rEcorder
        data[i + 1] = ord("E")
        f.write_bytes(bytes(data))
        code, out = run(self.local, "--check")
        self.assertEqual(code, 1, out)
        self.assertIn("cutesy-town: js/playrec.js differs from ui/recorder.js", out)
        self.assertNotIn("emberlight-hollow: js/playrec.js differs", out)
        self.assertNotIn("all sites match", out)

    def test_windows_line_endings_are_not_drift(self):
        f = self.root / "emberlight-hollow" / "js" / "firebase_config.js"
        f.write_bytes(f.read_bytes().replace(b"\n", b"\r\n"))
        code, out = run(self.local, "--check")
        self.assertEqual(code, 0, out)

    def test_missing_copy_is_reported(self):
        (self.root / "emberlight-hollow" / "js" / "firebase_config.js").unlink()
        code, out = run(self.local, "--check")
        self.assertEqual(code, 1, out)
        self.assertIn("emberlight-hollow: js/firebase_config.js is missing", out)

    def test_switched_site_gets_shared_folder_and_version(self):
        site = self.root / "cutesy-town"
        (site / "shared.json").write_text(json.dumps({"files": ["config/firebase.js", "ui/recorder.js"]}))
        code, out = run(self.local, "--site", "cutesy-town")
        self.assertEqual(code, 0, out)
        self.assertEqual((site / "shared/ui/recorder.js").read_bytes(), (REPO / "ui/recorder.js").read_bytes())
        version = json.loads((site / "shared/VERSION.json").read_text())
        self.assertEqual(sorted(version["files"]), ["config/firebase.js", "ui/recorder.js"])
        self.assertEqual(len(version["files"]["ui/recorder.js"]), 64)
        code, out = run(self.local, "--check", "--site", "cutesy-town")
        self.assertEqual(code, 0, out)
        p = site / "shared/config/firebase.js"            # hand edit inside shared/ is caught
        p.write_bytes(p.read_bytes().replace(b"family-games", b"family-gamez", 1))
        code, out = run(self.local, "--check", "--site", "cutesy-town")
        self.assertEqual(code, 1, out)
        self.assertIn("shared", out)
        self.assertIn("firebase.js differs from config/firebase.js", out)

    def test_plain_run_never_touches_old_copies(self):
        f = self.root / "emberlight-hollow" / "js" / "playrec.js"
        f.write_bytes(b"hand edited")
        code, out = run(self.local)
        self.assertEqual(code, 0, out)
        self.assertEqual(f.read_bytes(), b"hand edited")

    def test_unsafe_path_is_refused(self):
        site = self.root / "napkin-sketch"
        (site / "shared.json").write_text(json.dumps({"files": ["../../outside.js"]}))
        code, out = run(self.local, "--site", "napkin-sketch")
        self.assertNotEqual(code, 0, out)
        self.assertIn("unsafe path", out)
        self.assertFalse((self.root.parent / "outside.js").exists())

    def test_windows_rooted_paths_are_refused(self):
        site = self.root / "napkin-sketch"
        for bad in ["/outside.js", "\\outside.js", "D:outside.js", "C:/outside.js"]:
            (site / "shared.json").write_text(json.dumps({"files": [bad]}))
            code, out = run(self.local, "--site", "napkin-sketch")
            self.assertEqual(code, 2, bad + out)
            self.assertIn("unsafe path", out)

    def test_private_files_cannot_be_listed(self):
        site = self.root / "napkin-sketch"
        for bad in ["tools/sites.local.json", ".git/config", "README.md"]:
            (site / "shared.json").write_text(json.dumps({"files": [bad]}))
            code, out = run(self.local, "--site", "napkin-sketch")
            self.assertEqual(code, 2, bad + out)
            self.assertIn("not a shared file", out)
        self.assertFalse((site / "shared").exists())

    def test_switched_site_still_checks_its_old_copies(self):
        site = self.root / "cutesy-town"
        (site / "shared.json").write_text(json.dumps({"files": ["config/firebase.js"]}))
        code, out = run(self.local, "--site", "cutesy-town")
        self.assertEqual(code, 0, out)
        old = site / "js" / "firebase_config.js"           # the old address other sites' cached pages still load
        old.write_bytes(old.read_bytes().replace(b"family-games", b"family-gamez", 1))
        code, out = run(self.local, "--check", "--site", "cutesy-town")
        self.assertEqual(code, 1, out)
        self.assertIn("js/firebase_config.js differs from config/firebase.js", out)

    def test_library_line_endings_are_drift(self):
        site = self.root / "napkin-sketch"
        lib = "vendor/firebase/10.12.2/firebase-app-compat.js"
        (site / "shared.json").write_text(json.dumps({"files": [lib]}))
        code, out = run(self.local, "--site", "napkin-sketch")
        self.assertEqual(code, 0, out)
        copy = site / "shared" / lib                        # pages load it with an integrity value: CRLF would be refused
        copy.write_bytes(copy.read_bytes().replace(b"\n", b"\r\n"))
        code, out = run(self.local, "--check", "--site", "napkin-sketch")
        self.assertEqual(code, 1, out)
        self.assertIn("firebase-app-compat.js differs", out)

    def test_library_copies_match_their_integrity_values(self):
        r = subprocess.run([sys.executable, str(REPO / "tools" / "vendor.py"), "--check"], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("library files match config/libraries.js", r.stdout)
        libs = (REPO / "config" / "libraries.js").read_text(encoding="utf-8")
        self.assertIn('"version": "10.12.2"', libs)
        self.assertNotIn("\r\n", (REPO / "vendor/firebase/10.12.2/firebase-app-compat.js").read_bytes().decode("utf-8", "replace"))


if __name__ == "__main__":
    unittest.main()
