---
name: ear-training
description: Help a musician hear and practice a specific passage in a recording or Vanarana transcription. Use for questions about hearing a chord, bass line, inner voice or rhythm, targeted listening drills, and loopable A/B players with bass EQ and octave shifts.
---

# Ear training

Find one audible distinction the learner can test. Give a precise timestamp, a short action (sing, tap, predict, compare), and a way to check it in the original mix. When asked for a practice section, make a playable drill. For a quick question, lead with the listening cue.

## Locate the sound

- Use the supplied recording. For a Vanarana link, match the fragment ID against GET /api/transcriptions and fetch GET /api/transcriptions/{id}/audio from the same origin. Reuse the running server. Work on temporary copies. Keep the chart, hidden reference, learner answers, unknowns and blanks untouched.
- Match the one-based bar to timing.bars by ID. Check explicit beats, adjacent starts, timing.end, local key offsets and playback transposition. Label pitches in the key the learner hears.
- Compare short overlapping windows before, during and after the change. Check for delayed attacks, anticipations and lingering notes. Confirm likely fundamentals against harmonics and surrounding movement. Kick drums, overtones and processing artifacts can produce misleading peaks. Separate what the recording supports from what referenceText suggests.
- Include a lead-in and the landing note. Make the focus loop tight enough to repeat the gesture while preserving its direction. Avoid cutting off the resolution at a bar line.

## Pick the exercise

- **Buried bass** — boost the low end, shift the whole mix up 12 semitones at unchanged tempo, then combine both. Try centering the boost near the second harmonic for small speakers (110 Hz for A1). Follow a moving pitch across the beat. A low-pass version can help, but it still contains drums and other instruments.
- **Ambiguous chord** — sing the bass first. Then hold one common tone or trace the third or seventh into the next chord. Compare two plausible voicings with the same register, rhythm and level, changing only the disputed note when possible. Bass alone may leave the root or extension unresolved.
- **Similar passages** — use equal lead-ins and alternate two real clips with the same destination. Ask which approaches from above. For example, in Vodyanitsa bars 31 and 35, compare G → G♯ with A → G♯.
- **Inner voice** — sing one line across the change. Try reducing low frequencies or comparing left and right channels. Make a quiet guide in a singable octave with the actual onset spacing, then remove it.
- **Timing** — tap the pulse over a longer phrase, count subdivisions and predict the entrance. Try a slower pitch-preserving pass, then repeat at full speed.

Use the fewest aids that work. Label synthesized guides and filtered excerpts clearly. Keep answers behind a reveal for self-testing. Finish with an unaided check such as singing the arrival before it sounds, then replaying the original to verify it.

## Make the player

For bass work, run the bundled script from this skill directory. All times are absolute seconds in the recording. Use a fresh output path. Example for the bar 35 passage given its source audio in $audio:

```bash
out=$(mktemp -d)
uv run scripts/drill.py "$audio" 127.37 131.12 "$out/index.html" \
  --title 'Bar 35 · Bass movement' --focus 129.245 130.495 \
  --cue 'Sing the brief bass note before bar 36. Which way does it resolve?' \
  --answer 'A falls a semitone to G♯. Try it again in the original.' --center 110
```

The offline HTML embeds four synchronized mixes. Optional repeated `--extra "Label" path.wav` arguments embed entire short exercises, so trim those files first. For other listening goals adapt a temporary copy of the template and rendering code to the relevant comparisons. Keep generated recordings out of the repository.

Check duration, pitch direction, gain, loop boundaries and playback in a browser. Switch mixes mid-loop and test focus mode. For temporary cross-host access when requested, serve only the dedicated output directory on an available port with a finite lifetime. For example on this host, substitute the current LAN address and a free port:

```bash
systemd-run --user --property=RuntimeMaxSec=24h /usr/bin/python3 -m http.server "$port" --bind "$lan_ip" --directory "$out"
curl -fI "http://magent1.ljh.me:$port/"
```

Use the preferred hostname, check the actual URL and report the lifetime. Include the LAN URL when required by the project. Keep source files outside the served directory.
