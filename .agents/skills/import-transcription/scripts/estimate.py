# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2", "imageio-ffmpeg"]
# ///
"""Suggest bar counts for different pulse groupings before a chart exists. Check meter and cues by ear."""
import argparse
import math

import numpy as np

from align import RATE, attacks, ff, pitches


def tempo_candidates(onsets):
    # Each onset frame is 10 ms. Reward recurring pulses at the beat and bar.
    centered = onsets - onsets.mean()
    size = 1 << (2 * len(centered)).bit_length()
    corr = np.fft.irfft(abs(np.fft.rfft(centered, size)) ** 2, size)
    if corr[0] < 1e-8:
        raise ValueError("No clear attacks. Check the audio and musical boundaries.")
    corr /= corr[0]
    periods = np.arange(30, min(150, (len(centered) - 1) // 4) + 1)
    scores = sum(weight * corr[periods * multiple]
                 for multiple, weight in [(1, 1), (2, .6), (3, .3), (4, .5)])
    chosen = []
    for index in np.argsort(-scores):
        period = periods[index]
        if all(abs(period - prior) > 3 for prior in chosen):
            chosen.append(period)
        if len(chosen) == 4:
            break
    return [6000 / period for period in chosen]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("audio")
    parser.add_argument("--start", type=float, default=0)
    parser.add_argument("--end", type=float)
    parser.add_argument("--bpm", type=float)
    args = parser.parse_args()
    audio = np.frombuffer(ff("-i", args.audio, "-t", 901, "-vn", "-ac", 1,
                             "-ar", RATE, "-f", "f32le", "-"), "<f4")
    duration = len(audio) / RATE
    start = args.start
    end = duration if args.end is None else args.end
    if not 0 <= start < end <= duration <= 900 or end - start < 2:
        parser.error("Supply a valid musical span of at least two seconds within a track up to 15 minutes.")
    if args.bpm is not None and not 0 < args.bpm <= 300:
        parser.error("Check the beat rate.")
    flux, bass = attacks(audio)
    score = flux + .55 * bass
    left, right = round(start * 100), round(end * 100)
    span = score[left:right]
    print(f"Duration {duration:.3f}s. Candidate counts for {start:.3f}–{end:.3f}s (compare pulses per bar):")
    for bpm in ([args.bpm] if args.bpm else tempo_candidates(span)):
        pulses = (end - start) * bpm / 60
        counts = "  ".join(f"{n} pulses: {pulses/n:.2f} bars" for n in (2, 3, 4, 6))
        print(f"{bpm:6.2f} BPM  {counts}")
    # Local estimates expose tempo shifts and half/double-time ambiguities.
    for block in np.array_split(span, math.ceil(len(span) / 1600)):
        at = left / 100
        local = tempo_candidates(block)[:2] if block.max() > block.min() else []
        print(f"{at:7.2f}s  local BPM", *(round(b, 1) for b in local))
        left += len(block)
    print("Boundary attacks and pitches (include harmonics):")
    for frame in range(round(start * 100), right, 25):
        if start + 6 < frame / 100 < end - 6:
            continue
        peak = frame + int(score[frame:min(frame + 25, right)].argmax())
        print(f"{peak/100:7.2f}s  attack {score[peak]:.2f}  bass {bass[peak]:.2f}  {pitches(audio, peak/100)}")


if __name__ == "__main__":
    main()
