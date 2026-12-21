# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy", "soundfile>=0.13", "pedalboard", "scipy"]
# ///
"""Render a short listening exercise as standalone HTML."""

import argparse
import base64
import io
import json
from html import escape
from pathlib import Path
from string import Template

import numpy as np
import soundfile as sf
from pedalboard import PitchShift
from scipy.signal import butter, sosfiltfilt


def encode(samples, rate):
    samples = samples.copy()
    fade = min(round(rate * 0.012), len(samples) // 2)
    ramp = np.linspace(0, 1, fade)[:, None]
    samples[:fade] *= ramp
    samples[-fade:] *= ramp[::-1]
    samples *= 0.89 / max(1e-6, np.max(np.abs(samples)))
    out = io.BytesIO()
    sf.write(out, samples, rate, format="WAV", subtype="PCM_16")
    return base64.b64encode(out.getvalue()).decode()


def render(path, start, end, center):
    with sf.SoundFile(path) as audio:
        rate = audio.samplerate
        if not 0 <= start < end <= len(audio) / rate or end - start < 0.1:
            raise ValueError("Choose at least 0.1 seconds inside the recording")
        if audio.channels > 2 or not 20 <= center <= min(400, rate / 4):
            raise ValueError("Use mono or stereo and a bass center of 20–400 Hz")
        # Keep context on both sides for the filter and pitch shifter.
        left = max(0, round(start * rate) - rate)
        audio.seek(left)
        x = audio.read(round(end * rate) + rate - left, always_2d=True)
        clip = slice(round(start * rate) - left, round(end * rate) - left)

    def up(y):
        return PitchShift(semitones=12)(y.T.copy(), rate).T.reshape(y.shape)

    def low(y, hz):
        return sosfiltfilt(butter(3, hz, fs=rate, output="sos"), y, axis=0)

    boosted = x + 2 * low(x, center * 1.35)
    band = butter(3, [center / 2, center * 1.5], "bandpass", fs=rate, output="sos")
    boosted += 1.5 * sosfiltfilt(band, x, axis=0)
    return [encode(y[clip], rate) for y in (x, boosted, up(x), up(boosted))]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("audio", type=Path)
    parser.add_argument("start", type=float)
    parser.add_argument("end", type=float)
    parser.add_argument("output", type=Path)
    parser.add_argument("--title", required=True)
    parser.add_argument("--cue", required=True)
    parser.add_argument("--answer", default="")
    parser.add_argument("--focus", type=float, nargs=2, metavar=("START", "END"))
    parser.add_argument("--center", type=float, default=110)
    parser.add_argument(
        "--extra", nargs=2, action="append", default=[], metavar=("LABEL", "AUDIO")
    )
    args = parser.parse_args()
    lo, hi = args.focus or (args.start, args.end)
    if not args.start <= lo < hi <= args.end:
        parser.error("Focus must lie inside the excerpt, in recording seconds")
    data = dict(
        duration=args.end - args.start,
        lo=lo - args.start,
        hi=hi - args.start,
        mixes=render(args.audio, args.start, args.end, args.center),
    )
    extras = []
    for label, path in args.extra:
        samples, rate = sf.read(path, always_2d=True)
        extras.append(
            f'<h3>{escape(label)}</h3><audio controls src="data:audio/wav;base64,{encode(samples, rate)}"></audio>'
        )
    template = Path(__file__).resolve().parents[1] / "assets/player.html"
    page = Template(template.read_text()).substitute(
        title=escape(args.title),
        cue=escape(args.cue),
        data=json.dumps(data),
        answer=f"<details><summary>Reveal the answer</summary><p>{escape(args.answer)}</p></details>"
        if args.answer
        else "",
        extras="".join(extras),
        timing=f"{args.start:g} – {args.end:g} s",
    )
    with args.output.open("x", encoding="utf-8") as out:
        out.write(page)


if __name__ == "__main__":
    main()
