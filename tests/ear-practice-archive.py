"""Run with python3 -B tests/ear-practice-archive.py."""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / ".agents/skills/ear-practice-coach/scripts"))
from practice import instant, read_answers, session_files


class Archive(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name) / "voice-separation"

    def save(self, day, session, *rows):
        path = self.folder / day / (session * 32 + ".json")
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps([{"quizId": self.folder.name, **row} for row in rows]))
        return path

    def test_utc_limits_deduplication_and_retries(self):
        first = dict(id="a", timestamp="2026-12-31T23:59:59Z")
        second = dict(id="b", timestamp="2027-01-01T00:00:00Z")
        self.save("2026/12/31", "a", first)
        self.save("2027/01/01", "b", second, second, dict(second, id="c", retryOf="a"))
        self.save("2027/01/01", "d", dict(second, id="d", timestamp="2027-01-01T00:00:01Z"))
        rows = read_answers(self.folder, instant("2027-01-01T00:59:59+01:00"), instant(second["timestamp"]))
        self.assertEqual([r["id"] for r in rows], ["b"])
        self.assertEqual([r["id"] for r in read_answers(self.folder, None, None)], ["a", "b", "d"])

    def test_prune_windows_and_follow_cross_date_index_in_both_directions(self):
        early = dict(id="a", timestamp="2026-12-31T23:58:00Z")
        late = dict(id="b", timestamp="2027-01-01T00:02:00Z")
        forward = self.save("2026/12/31", "a", early, late)
        backward = self.save("2027/01/01", "b", dict(late, id="c"), dict(early, id="d"))
        span = dict(first="2026-12-31", last="2027-01-01")
        index = {"a" * 32: dict(span, day=span["first"]), "b" * 32: dict(span, day=span["last"]),
                 "c" * 32: dict(span, day=span["first"])}  # Missing session.
        (self.folder / "cross-date.json").write_text(json.dumps(index))
        for day in ("2025/12/31", "2026/11/30", "2026/12/30", "2027/01/02", "2028/01/01"):
            self.save(day, "f").write_text("must not parse")
        (self.folder / "unused.json").write_text("must not parse")
        for day, expected in (("2026-12-31", {"a", "d"}), ("2027-01-01", {"b", "c"})):
            start = instant(day + "T00:00:00Z")
            end = instant(day + "T23:59:59Z")
            self.assertCountEqual(session_files(self.folder, start, end), [forward, backward])
            self.assertEqual({r["id"] for r in read_answers(self.folder, start, end)}, expected)
        self.assertCountEqual(session_files(self.folder, instant(early["timestamp"]), instant(late["timestamp"])),
                              [forward, backward])


if __name__ == "__main__":
    unittest.main()
