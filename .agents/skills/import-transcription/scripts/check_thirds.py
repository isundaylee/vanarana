# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2", "imageio-ffmpeg"]
# ///
"""Review proposed chord tones, competing thirds and dominant tensions. Called by reference.mjs with parsed chords."""
import json
import subprocess
import sys
from zipfile import ZipFile

import imageio_ffmpeg
import numpy as np

RATE = 16000
NAMES = "C C# D Eb E F F# G Ab A Bb B".split()


def spectrum_notes(audio, start, end):
    """Relative peak strength for each MIDI note in the window."""
    samples = audio[round(start * RATE):round(end * RATE)]
    scores = np.zeros(120)
    if len(samples) < RATE * .12:
        return scores
    spectrum = abs(np.fft.rfft(samples * np.hanning(len(samples)), 2 * RATE))
    peaks = np.flatnonzero((spectrum[1:-1] > spectrum[:-2]) & (spectrum[1:-1] > spectrum[2:])) + 1
    peaks = peaks[(peaks >= 2 * 40) & (peaks <= 2 * 1000)]
    midi = 69 + 12 * np.log2(peaks / (2 * 440))
    tuned = abs(midi - np.rint(midi)) < .35
    np.maximum.at(scores, np.rint(midi[tuned]).astype(int), spectrum[peaks[tuned]])
    return scores / max(scores.max(), 1e-8)


def pitch_classes(notes):
    # Keep the third check focused on the original 100–1000 Hz range.
    upper = notes.copy()
    upper[:44] = 0
    scores = upper.reshape(-1, 12).max(axis=0)
    return scores / max(scores.max(), 1e-8)


def evidence(check, start, end, windows):
    expected = {note % 12 for note in check["notes"]}
    seen = set()
    observations = []
    for notes in windows:
        if not notes.any():
            observations.append("n/a")
            continue
        low = np.flatnonzero(notes >= .18)[0]
        peaks = notes.reshape(-1, 12).max(axis=0)
        seen.update(np.flatnonzero(peaks >= .12))
        unexplained = [NAMES[i] for i in np.argsort(-peaks) if peaks[i] >= .25 and i not in expected]
        observations.append(f"{NAMES[low % 12]}{low // 12 - 1}+" + ",".join(unexplained))
    weak = ",".join(NAMES[i] for i in sorted(expected - seen)) or "-"
    print(f"{check['number']}.{check['slot']+1} {start:.2f}-{end:.2f} {check['label']} "
          f"{' '.join(observations)} weak={weak}")


TENSIONS = {1: "b9", 2: "9", 3: "#9", 6: "#11", 8: "b13", 9: "13"}


def dominant_evidence(audio, start, end, tones):
    """Check for tensions sounding together with the major third and minor seventh."""
    root = tones[0]
    declared = {(note - root) % 12 for note in tones}
    width = min(.24, end - start)
    # Cover the whole slot so a voicing arriving on the last beat still counts.
    starts = np.linspace(start, end - width, 1 + int(np.ceil((end - start - width) / .12)))
    frames = np.array([pitch_classes(spectrum_notes(audio, t, t + width)) for t in starts])
    if not frames.any():
        return "n/a", []
    third = frames[:, (root + 4) % 12]
    seventh = frames[:, (root + 10) % 12]
    shell = (third >= .12) & (seventh >= .12)
    evidence = []
    review = []
    for interval, name in TENSIONS.items():
        pitch = (root + interval) % 12
        strong = frames[:, pitch] >= .25
        together = strong & shell
        count = int(together.sum())
        evidence.append(f"{name}({NAMES[pitch]})={count}/{strong.sum()}")
        # Require evidence across time, not just one overlapping transient.
        if count and interval not in declared:
            hits = np.flatnonzero(together)
            for run in np.split(hits, np.flatnonzero(np.diff(hits) > 1) + 1):
                if len(starts) == 1 or starts[run[-1]] - starts[run[0]] >= width / 2:
                    review.append(f"{name}@{starts[run[0]]:.2f}s")
                    break
    return " ".join(evidence), review


def audit(audio, timing, checks, challenge):
    if challenge:
        print("Bar.slot seconds draft | early/middle/late: lowest strong note + unexplained pitch classes | weak draft tones")
    bars = timing["bars"]
    flagged = candidates = 0
    for check in checks:
        n, slot, count = check["number"], check["slot"], check["slots"]
        bar = bars[n - 1]
        end = bars[n]["start"] if n < len(bars) else timing["end"]
        beats = [bar["start"], *bar["beats"], end] if "beats" in bar else np.linspace(bar["start"], end, 5)
        a, b = np.interp([slot * 4 / count, (slot + 1) * 4 / count], range(5), beats)
        width = min(b - a, .27)
        first = spectrum_notes(audio, a, a + width)
        last = spectrum_notes(audio, b - width, b)
        if challenge:
            mid = (a + b) / 2
            middle = spectrum_notes(audio, mid - width / 2, mid + width / 2)
            evidence(check, a, b, (first, middle, last))
        if "dominant" in check:
            detail, review = dominant_evidence(audio, a, b, check["dominant"])
            if challenge or review:
                print(f"Dominant {n}.{slot+1} ({check['label']}) {detail}"
                      + (" review " + ", ".join(review) if review else ""))
        if "third" not in check or check["third"] - check["root"] not in (3, 4):
            continue
        candidates += 1
        expected = check["third"] % 12
        other_interval = 4 if check["third"] - check["root"] == 3 else 3
        other = (check["root"] + other_interval) % 12
        attack = pitch_classes(first)
        later = pitch_classes(last)
        # Surface strong competing thirds, including when both are prominent.
        if attack[other] < .25 or attack[other] < .65 * attack[expected]:
            continue
        flagged += 1
        print(f"Review {n}.{slot+1} at {a:.2f}s ({check['label']}) "
              f"expected {NAMES[expected]} vs {NAMES[other]}: "
              f"attack {attack[expected]:.2f}/{attack[other]:.2f}, "
              f"late {later[expected]:.2f}/{later[other]:.2f}")
    print(f"Third conflicts flagged: {flagged} of {candidates} candidates. Check against the recording.")


if __name__ == "__main__":
    with ZipFile(sys.argv[1]) as package:
        timing = json.loads(package.read("timing.json"))
        raw = subprocess.check_output(
            [imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-i", "-", "-ac", "1",
             "-ar", str(RATE), "-f", "f32le", "-"], input=package.read("audio.mp3"))
    audit(np.frombuffer(raw, "<f4"), timing, **json.load(sys.stdin))
