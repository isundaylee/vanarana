# Local chord reviewers

Use only after completing the independent audio draft. Reuse a working installation when available. Keep the models, audio and predictions in scratch space outside the project. The first run downloads several GB of weights. For noncommercial use see the [Tsumugi-Chords](https://huggingface.co/anime-song/Tsumugi-Chords) and [SheetSage2-Refined](https://huggingface.co/anime-song/SheetSage2-Refined) model cards.

## One-time setup on Linux CPU

Run in a fresh scratch directory. Install Refined first because Tsumugi uses its beat and key trackers. This dependency does not run the optional full transcription. The pinned [ChordFormer revision](https://github.com/mwaseemrandhawa/ChordFormer/tree/3da11c078c802b3f5a2ff0f6f8ec184a41537844) includes all five checkpoints. In this scratch clone only, disable the hardcoded GPU selection and fail if a checkpoint is missing.

```sh
uv venv --python 3.12
uv pip install --index https://download.pytorch.org/whl/cpu --index-strategy unsafe-best-match torch==2.10.0+cpu torchaudio==2.10.0+cpu
uv pip install librosa mir-eval pretty-midi h5py matplotlib pydub jams pumpp 'setuptools<81' huggingface-hub==0.36.0 'git+https://github.com/anime-song/SheetSage2-Refined@edb9e7562be134aac92d1eadf5bfe868453d9386'
uv pip install --no-deps 'git+https://github.com/anime-song/Tsumugi-Chords@755b1e2a3838853c66321dfe29a5fc2c7bf0c325'
git clone https://github.com/mwaseemrandhawa/ChordFormer.git
git -C ChordFormer checkout --detach 3da11c078c802b3f5a2ff0f6f8ec184a41537844
sed -i '/^set_specific_gpu()/d' ChordFormer/confor_head16.py
sed -i '/net = NetworkInterface/a\        if not net.finalized: raise RuntimeError("Missing checkpoint: " + model_name)' ChordFormer/chord_recognition.py
```

## Review a recording

From that directory set `job` to the absolute path of a fresh per-song scratch directory containing the packaged `audio.mp3`. Use the whole recording without chart, key or beat hints. Run both default checks even if one fails. Confirm each command succeeded and produced a fresh file spanning the passage before using it.

```sh
export OMP_NUM_THREADS=4
.venv/bin/tsumugi-chords "$job/audio.mp3" --notation harte --out-dir "$job/tsumugi"
(cd ChordFormer && ../.venv/bin/python chord_recognition.py "$job/audio.mp3" "$job/chordformer.lab")
```

Read `tsumugi/audio.chords.lab` and `chordformer.lab` under the job directory as start seconds, end seconds and Harte label. Compare all overlaps using the chart's actual beat map and slot subdivisions. Resolve holds from the preceding sounding chord. Convert scale degrees to absolute pitches in the active key. Harte slash degrees are relative to the chord root, while Vanarana slash degrees are relative to the key. For example, in A♭ major, `C:min7/5` has G in the bass and maps to `3m7/7`. Treat gaps and no-chord predictions as prompts to check the audio. Models can smooth over brief changes.

If a decision still needs the extra review described in step 6, run the full Refined decoder once for that recording and inspect the relevant events in `refined/audio.json`. Its beat and key evidence overlaps with Tsumugi's. Record what the audio supports for each disputed slot in the scratch notes. Only the reviewed references.json goes into the existing packaging workflow.

```sh
.venv/bin/sheetsage2-refined "$job/audio.mp3" --out-dir "$job/refined"
```

## Fallback

If a default reviewer is unavailable, [LV-Chordia](https://pypi.org/project/lv-chordia/1.1.0/) remains an optional local check. In a separate scratch directory with ffmpeg and the packaged recording, run `uv venv --python 3.12 && uv pip install --index https://download.pytorch.org/whl/cpu --index-strategy unsafe-best-match torch==2.10.0+cpu lv-chordia==1.1.0 && .venv/bin/lv-chordia audio.mp3 --chord-dict full > model.json`. Note the substitution in the report. Continue the acoustic review even if no local model can run.
