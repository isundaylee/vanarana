# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2", "imageio-ffmpeg"]
# ///
"""Show low and upper spectral peaks per beat with approximate levels in dBFS."""
import json
import subprocess
import sys
from align import bar_meters
import imageio_ffmpeg
import numpy as np

FF = imageio_ffmpeg.get_ffmpeg_exe()
RATE = 16000


def ff(*args):
    return subprocess.check_output([FF, "-nostdin", "-v", "error", "-xerror", *map(str, args)])


chart, = json.load(open(sys.argv[1]))["charts"]
timing = json.load(open(sys.argv[3])) if len(sys.argv) > 3 else chart["timing"]
audio = np.frombuffer(ff("-i", sys.argv[2], "-ac", 1, "-ar", RATE, "-f", "f32le", "-"), "<f4")


def peaks(start, end):
    samples = audio[round(start * RATE):round(end * RATE)]
    size = max(RATE, len(samples))
    window = np.hanning(len(samples))
    # Normalize for beat length so a fading note can be tracked across the bar line.
    spectrum = abs(np.fft.rfft(samples * window, size)) * (2 / max(window.sum(), 1))
    bins = np.flatnonzero((spectrum > np.roll(spectrum, 1)) & (spectrum > np.roll(spectrum, -1)))
    names = "C C# D Eb E F F# G Ab A Bb B".split()

    def strongest(low, high, count):
        notes = {}
        for index in bins:
            hz = index * RATE / size
            if not low <= hz < high:
                continue
            midi = round(69 + 12 * np.log2(hz / 440))
            name = names[midi % 12] + str(midi // 12 - 1)
            notes[name] = max(notes.get(name, 0), spectrum[index])
        ranked = sorted(notes, key=notes.get, reverse=True)[:count]
        return " ".join(f"{name}({20 * np.log10(notes[name]):.0f})" for name in ranked)

    return strongest(35, 160, 2) + " | " + strongest(160, 900, 6)


bars = timing["bars"]
for i, (bar, (count, _)) in enumerate(zip(bars, bar_meters(chart))):
    end = bars[i + 1]["start"] if i + 1 < len(bars) else timing["end"]
    points = [bar["start"], *bar.get("beats", np.linspace(bar["start"], end, count + 1)[1:-1]), end]
    for beat, (a, b) in enumerate(zip(points, points[1:])):
        print(f"{i+1}.{beat+1} {a:.2f} {peaks(a, b)}")
