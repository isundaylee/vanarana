# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2", "imageio-ffmpeg"]
# ///
"""Flag third conflicts for human review. Called by reference.mjs with parsed chords."""
import json
import subprocess
import sys
from zipfile import ZipFile

import imageio_ffmpeg
import numpy as np

RATE = 16000
NAMES = "C C# D Eb E F F# G Ab A Bb B".split()


def strengths(audio, start, end):
    """Maximum peak by pitch class, relative to the strongest peak in this window."""
    samples = audio[round(start * RATE):round(end * RATE)]
    scores = np.zeros(12)
    if len(samples) < RATE * .12:
        return scores
    spectrum = abs(np.fft.rfft(samples * np.hanning(len(samples)), 2 * RATE))
    peaks = np.flatnonzero((spectrum[1:-1] > spectrum[:-2]) & (spectrum[1:-1] > spectrum[2:])) + 1
    peaks = peaks[(peaks >= 2 * 100) & (peaks <= 2 * 1000)]
    midi = 69 + 12 * np.log2(peaks / (2 * 440))
    tuned = abs(midi - np.rint(midi)) < .35
    np.maximum.at(scores, np.rint(midi[tuned]).astype(int) % 12, spectrum[peaks[tuned]])
    return scores / max(scores.max(), 1e-8)


def audit(audio, timing, checks):
    bars = timing["bars"]
    flagged = 0
    for check in checks:
        n, slot, count = check["number"], check["slot"], check["slots"]
        bar = bars[n - 1]
        end = bars[n]["start"] if n < len(bars) else timing["end"]
        beats = [bar["start"], *bar["beats"], end] if "beats" in bar else np.linspace(bar["start"], end, 5)
        a, b = np.interp([slot * 4 / count, (slot + 1) * 4 / count], range(5), beats)
        expected = check["third"] % 12
        other_interval = 4 if check["third"] - check["root"] == 3 else 3
        other = (check["root"] + other_interval) % 12
        attack = strengths(audio, a, min(b, a + .27))
        later = strengths(audio, max(a, b - .27), b)
        # Surface strong competing thirds, including when both are prominent.
        if attack[other] < .25 or attack[other] < .65 * attack[expected]:
            continue
        flagged += 1
        print(f"Review {n}.{slot+1} at {a:.2f}s ({check['label']}) "
              f"expected {NAMES[expected]} vs {NAMES[other]}: "
              f"attack {attack[expected]:.2f}/{attack[other]:.2f}, "
              f"late {later[expected]:.2f}/{later[other]:.2f}")
    print(f"Third conflicts flagged: {flagged} of {len(checks)} candidates. Check against the recording.")


if __name__ == "__main__":
    with ZipFile(sys.argv[1]) as package:
        timing = json.loads(package.read("timing.json"))
        raw = subprocess.check_output(
            [imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-i", "-", "-ac", "1",
             "-ar", str(RATE), "-f", "f32le", "-"], input=package.read("audio.mp3"))
    audit(np.frombuffer(raw, "<f4"), timing, json.load(sys.stdin))
