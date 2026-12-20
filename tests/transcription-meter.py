# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2", "imageio-ffmpeg"]
# ///
"""Run with uv run tests/transcription-meter.py."""
from pathlib import Path
import sys
import unittest

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / ".agents/skills/import-transcription/scripts"))
from align import bar_meters, fit


class MeterAlignment(unittest.TestCase):
    def test_mixed_units_at_constant_quarter_tempo(self):
        bars = [{"id": "a"}, {"id": "b"}, {"id": "c", "timeSignature": "6/8"},
                {"id": "d", "timeSignature": "4/4"}]
        meters = list(bar_meters({"bars": bars, "timeSignature": "3/4"}))
        self.assertEqual(meters, [(3, 4), (3, 4), (6, 8), (4, 4)])
        silence = np.zeros(651)
        points = fit(bars, meters, silence, silence, 0, 6.5, ["3=3"])
        self.assertEqual([p["start"] for p in points], [0, 1.5, 3, 4.5])
        self.assertEqual(points[2]["beats"], [3.25, 3.5, 3.75, 4, 4.25])
        self.assertEqual(points[3]["beats"], [5, 5.5, 6])

    def test_legacy_default_and_invalid_meter(self):
        self.assertEqual(list(bar_meters({"bars": [{}]})), [(4, 4)])
        with self.assertRaises(ValueError):
            list(bar_meters({"bars": [{"timeSignature": "3/5"}]}))


if __name__ == "__main__":
    unittest.main()
