# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2", "imageio-ffmpeg"]
# ///
"""Fit a metered grid to spectral attacks, constrained by chart cues."""
import argparse
import csv
import json
import math
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import imageio_ffmpeg
import numpy as np

FF = imageio_ffmpeg.get_ffmpeg_exe()
RATE = 16000


def ff(*args):
    return subprocess.check_output([FF, "-nostdin", "-v", "error", "-xerror", *map(str, args)])


def attacks(audio):
    # Spectral flux in 10 ms hops. Low-frequency changes give extra evidence for downbeats.
    frames = np.lib.stride_tricks.sliding_window_view(np.pad(audio, 512), 1024)[::160]
    previous = 0
    flux = []
    for block in np.array_split(frames, 1 + len(frames) // 500):
        spec = np.log1p(10 * abs(np.fft.rfft(block * np.hanning(1024))))
        diff = np.maximum(0, np.diff(spec, axis=0, prepend=np.broadcast_to(previous, spec[:1].shape)))
        flux.append(np.stack([diff.mean(1), diff[:, 2:15].mean(1)]))
        previous = spec[-1]
    flux = np.hstack(flux)
    flux /= np.maximum(1e-6, np.percentile(flux, 96, axis=1, keepdims=True))
    return np.minimum(2, flux)


def pitches(audio, start):
    """Prominent spectral peaks, for checking tonal changes by ear."""
    part = audio[int(start * RATE):int((start + .35) * RATE)]
    if len(part) < RATE // 10:
        return ""
    spectrum = abs(np.fft.rfft(part * np.hanning(len(part)), RATE))
    peaks = np.where((spectrum[1:-1] > spectrum[:-2]) & (spectrum[1:-1] > spectrum[2:]))[0] + 1
    peaks = peaks[(peaks >= 40) & (peaks < 900)]
    notes = []
    for hz in sorted(peaks, key=lambda p: -spectrum[p]):
        midi = round(69 + 12 * np.log2(hz / 440))
        pitch = "C C# D Eb E F F# G Ab A Bb B".split()[midi % 12] + str(midi // 12 - 1)
        if pitch not in notes:
            notes.append(pitch)
        if len(notes) == 5:
            break
    return " ".join(notes)


def bar_meters(song):
    signature = song.get("timeSignature", "4/4")
    for bar in song["bars"]:
        signature = bar.get("timeSignature", signature)
        count, denominator = map(int, signature.split("/"))
        if not (1 <= count <= 16 and denominator in (2, 4, 8, 16)):
            raise ValueError(f"Invalid time signature {signature}")
        yield count, denominator


def fit(bars, meters, flux, bass, start, end, anchors):
    boundaries = np.cumsum([0] + [n for n, _ in meters]).tolist()
    downbeats = set(boundaries)
    count = boundaries[-1]
    # Interpolate cues in quarter notes so a change of beat unit preserves tempo.
    quarters = np.cumsum([0] + [4 / d for n, d in meters for _ in range(n)])
    cues = {}
    for i, bar in enumerate(bars):
        if bar.get("time"):
            t = 0
            for part in bar["time"].split(":"):
                t = t * 60 + float(part)
            cues[boundaries[i]] = t
    fixed = {count: end}
    if start is not None:
        fixed[0] = start
    for anchor in anchors:
        n, sec = anchor.split("=")
        if not 1 <= int(n) <= len(bars):
            raise ValueError("Anchor outside the chart")
        fixed[boundaries[int(n) - 1]] = float(sec)
    cues = dict(sorted(({0: 0} | cues | fixed).items()))
    prior = np.interp(quarters, quarters[list(cues)], list(cues.values()))
    if np.min(np.diff(prior)) <= 0 or prior[0] < 0:
        raise ValueError("Check cue order and recording duration")

    # Viterbi path through plausible beat times. Soft cues can move off the second.
    choices, links = [], []
    for i, center in enumerate(prior):
        radius = 100 if i in cues else 200
        frames = np.arange(max(0, round(center*100)-radius), min(len(flux), round(center*100)+radius+1))
        if i in fixed:
            frames = np.array([min(len(flux)-1, round(center*100))])
        times = frames / 100 if i not in fixed else np.array([center])
        score = flux[frames] + (0.55*bass[frames] if i in downbeats else 0)
        score -= ((times-center) / (0.65 if i in cues else 1.5))**2
        if i:
            period = center - prior[i-1]
            step = (times[:, None]-choices[-1]) / period
            paths = best - 16*(step-1)**2
            paths[step < 0.25] = -np.inf
            links.append(paths.argmax(axis=1))
            score += paths.max(axis=1)
        best = score
        choices.append(times)
    if not np.isfinite(best.max()):
        raise ValueError("No monotonic beat path. Check anchors.")
    idx = best.argmax()
    grid = [end]
    for i in reversed(range(count)):
        idx = links[i][idx]
        grid.append(round(float(choices[i][idx]), 6))
    grid.reverse()
    return [{"id": bar["id"], "start": grid[left], "beats": grid[left + 1:right]}
            for bar, left, right in zip(bars, boundaries, boundaries[1:])]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for key in ("chart", "audio", "output"):
        p.add_argument(key, type=Path)
    p.add_argument("--title", required=True)
    p.add_argument("--url", default="")
    p.add_argument("--start", type=float)
    p.add_argument("--end", type=float)
    p.add_argument("--anchor", action="append", default=[])
    p.add_argument("--timing", type=Path)
    p.add_argument("--inspect", action="append", default=[], metavar="FROM-TO",
                   help="Print strong attacks and nearby spectral peaks for a range in seconds")
    args = p.parse_args()
    if args.output.suffix.lower() != ".zip":
        p.error("Choose a .zip output path")
    if not args.title.strip() or (args.url and not args.url.startswith(("https://", "http://"))):
        p.error("Provide a title and a valid source URL or omit --url")
    chart = json.loads(args.chart.read_text())
    song, = chart["charts"]
    bars = song["bars"]
    if not bars or chart.get("version") != 1:
        raise ValueError("Use chart.mjs to prepare a nonempty v1 chart first")
    with TemporaryDirectory() as folder:
        mp3 = args.audio
        if mp3.suffix.lower() != ".mp3":
            mp3 = Path(folder) / "audio.mp3"
            ff("-i", args.audio, "-vn", "-ac", 2, "-b:a", "192k", mp3)
        if mp3.stat().st_size > 32_000_000:
            raise ValueError("Audio exceeds 32 MB")
        audio = np.frombuffer(ff("-i", mp3, "-vn", "-ac", 1, "-ar", RATE, "-f", "f32le", "-"), "<f4")
        duration = len(audio)/RATE
        if not 0 < duration <= 900:
            raise ValueError("Expected up to 15 minutes of audio")
        end = args.end if args.end is not None else duration
        flux, bass = attacks(audio)
        for interval in args.inspect:
            lo, hi = map(float, interval.split("-"))
            if not 0 <= lo < hi <= duration:
                raise ValueError("Inspection range outside recording")
            for i in range(round(lo*100), round(hi*100), 25):
                j = i + np.argmax((flux + bass)[i:i+25])
                print(f"{j/100:7.2f} s   attack {flux[j]+bass[j]:.1f}   {pitches(audio, j/100)}")
        meters = list(bar_meters(song))
        columns = max(n for n, _ in meters)
        if args.timing:
            timing = json.loads(args.timing.read_text())
            mapped, end = timing["bars"], timing["end"]
        else:
            mapped = fit(bars, meters, flux, bass, args.start, end, args.anchor)
        if [b["id"] for b in mapped] != [b["id"] for b in bars] or not 0 < end <= duration:
            raise ValueError("Invalid bar coverage or end")
        report = []
        for i, b in enumerate(mapped):
            count, denominator = meters[i]
            stop = mapped[i+1]["start"] if i+1 < len(mapped) else end
            beats = [b["start"], *b.get("beats", np.linspace(b["start"], stop, count + 1)[1:-1]), stop]
            steps = np.diff(beats)
            if len(steps) != count or not all(map(math.isfinite, beats)) or beats[0] < 0 or min(steps) <= 0:
                raise ValueError(f"Invalid beats at bar {i+1}")
            strength = flux[np.rint(np.array(beats[:-1])*100).astype(int)]
            weak = strength.mean() < .45 or strength[0] < .35 or max(steps)/min(steps) > 1.25
            bpm = 240 * count / denominator / sum(steps)
            report.append([i+1, *beats[:-1], *([""] * (columns - count)), stop, round(bpm, 2),
                           "review" if weak else "", bars[i].get("time", ""), pitches(audio, beats[0]),
                           pitches(audio, beats[count // 2]), f"{count}/{denominator}"])
        timing = dict(version=1, title=args.title, url=args.url, duration=duration, end=end, bars=mapped)
        with ZipFile(args.output, "w") as z:
            z.writestr("chart.json", json.dumps(chart))
            z.writestr("timing.json", json.dumps(timing))
            z.write(mp3, "audio.mp3")
        with args.output.with_suffix(".csv").open("w", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["bar", "start", *[f"beat{i}" for i in range(2, columns + 1)], "end", "bpm", "flag", "hint", "downbeat peaks", "middle beat peaks", "meter"])
            writer.writerows(report)
        print("Duration", duration, "Review bars", [r[0] for r in report if r[columns + 3]])


if __name__ == "__main__":
    main()
