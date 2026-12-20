# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2", "imageio-ffmpeg"]
# ///
"""Run with uv run tests/transcription-voicing.py."""
from pathlib import Path
import sys
import unittest

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / ".agents/skills/import-transcription/scripts"))
from check_thirds import RATE, voicing_review

time = np.arange(2 * RATE) / RATE


def tone(hz):
    return np.sin(2 * np.pi * hz * time)


class VoicingReview(unittest.TestCase):
    def test_shared_partial_envelopes(self):
        bass = 77.78
        sound = (tone(bass) + .4 * tone(3 * bass) + .3 * tone(5 * bass)) * np.exp(-time)
        report = ' '.join(voicing_review(sound, 0, 2, 3))
        self.assertIn('Bb3', report)
        self.assertIn('3× Eb2', report)
        self.assertIn('5× Eb2', report)
        self.assertNotIn('compare', report)

    def test_independent_release_and_same_bass_readings(self):
        sound = tone(77.78) * (time < 1) + tone(233) + tone(196) + tone(262) + tone(208)
        report = ' '.join(voicing_review(sound, 0, 2, 3))
        self.assertIn('upper also strong with weak bass', report)
        self.assertIn('compare Eb, Eb6, Cm/Eb, Ab/Eb', report)
        self.assertEqual(voicing_review(tone(77.78) * (time < 1) + tone(233), 0, 2, 3), [])

    def test_no_invented_fundamental_or_short_slot(self):
        for sound in (tone(233), np.zeros_like(time)):
            self.assertEqual(voicing_review(sound, 0, 2, 3), [])
        self.assertEqual(voicing_review(tone(78) + tone(233), 0, .2, 3), [])
        self.assertEqual(voicing_review(tone(78) + tone(233), 0, 2, None), [])


if __name__ == "__main__":
    unittest.main()
