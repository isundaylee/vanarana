# Vanarana

A personal music practice space for exploring chord voicings and training your ear.

**[Open Vanarana](https://vanarana.ljh.me)**

## Chords

- Browse voicings by their top note in a compact, filterable library.
- Filter by chord family, voicing type, and any of the 12 chromatic top notes.
- Connect a MIDI keyboard in a supported browser: hold two notes to filter by base and top note, or three or more to find matching voicings.
- Add, edit, or delete rows and voicings, including capturing voicings from your keyboard. Changes stay in your browser; export your edits to keep a copy.

## Transcription

Create named chord charts with one or more chords per bar. Choose a major-key reference (1=C, for example), then audition the five common chord qualities across all 12 roots. Selecting a bar makes grid taps both play and append chords; **Done editing** returns to audition only.

Tap a bar to edit it inline with scale-degree chords such as `1 . 5/7 6m`. A dot holds the previous chord without another attack, including across bar boundaries. Use `m`, `m7b5`, `dim7`, `7`, `sus4`, `9`, or `m9` for chord qualities and `/` for slash bass. Grid taps still append to the selected bar. On plain charts, filling the last bar automatically adds eight empty bars. Clearing content trims redundant trailing blocks of eight, keeping one blank working block; the cell you are editing stays until you finish. The compact chart defaults to degree notation; switch to letter chords and a target key to transpose display and playback. The inline editor always uses degrees. Press Enter or **Done editing** to return to the chart.

Select a bar after the first and choose **Key from bar** to change the tonic until the next key change. Choose **Continue in** to remove a change. Transposing the whole chart moves the keys together. A held chord keeps sounding at its original pitch.

On plain charts, use **Play chart** (or **Play from bar**) to hear the chart through the end at 40–240 BPM. Every bar has four beats divided evenly among its entries; empty bars contain no chords. The metronome ticks on each beat with a stronger first beat; turn it off with the Metronome toggle. Playback highlights its position separately from your selection. Unfinished invalid text stays in the editor until you fix or discard it; the last valid chart stays saved.

On plain charts, select a bar and press **Record melody** to open the full-screen keyboard with a four-beat count-in. Its Stop recording button stays in reach, and closing it restores your chart position. You can play during the count-in; notes held into the first beat are recorded from that beat. Choose **½×** recording speed to hear the count-in and backing at half tempo; normal playback keeps the chart’s BPM and pitch. Touch multiple keys to play together; octave controls change its range. **Stop recording** replaces the melody in every covered bar, including silence, and **Undo take** restores the previous take. Timing is unquantized. A green top edge marks bars containing melody; playback layers a flute-like sound over the piano chords. Leaving the page or switching away starts saving a take; stopping during the count-in leaves the melody unchanged.

Transcriptions autosave to a shared server library. Anyone who can reach the server can read, edit, and delete charts. Wait for **Saved on server** before closing the tab. Reload to see edits made on another device. If a save conflicts, export your edits before reloading. JSON imports add copies without replacing existing charts.

Press **Space** to play, pause or resume and **C** to toggle the metronome. Shortcuts leave text entry and melody recording alone.

### Play along with a recording

Use **Import** to open a ZIP from the [import-transcription skill](.agents/skills/import-transcription/SKILL.md). A single package contains one chart, the MP3 and its timing map. **Play chart** includes the pickup and final decay. Select a bar and use **Play from bar** to start directly on its downbeat. During playback, click any bar to jump to it. Pause, resume or drag the position slider to move both layers together. While paused, clicking a bar cues its downbeat for resume. Toggle the metronome at any time without moving the playhead. Press **backtick** (&#96;) to cycle through recording only, chords only, and both without changing the volume settings. Click a speaker button to mute that layer, or use its volume slider.

The recording sets the tempo. Select a bar and use **Set downbeat** to correct its start in seconds. Adjacent beats adjust proportionally. Chord edits preserve the timing and number of bars. Changing key transposes the synthesized parts while the recording keeps its original pitch. Timed charts play existing melody notes. New melody takes and automatic bar growth are available on plain charts.

**Export ZIP** downloads the selected recorded chart with its audio and corrections. On a plain chart, JSON export includes all plain charts. Reimporting either format creates new copies.

## Quizzes

The quiz hub groups practice exercises by category. Start with **[Picardy Thirds](https://vanarana.ljh.me/#quizzes/ear-training/picardy-thirds)** under Ear training: listen to eight short piano and orchestral examples and distinguish a minor-tonic ending from a Picardy third.

Replay or seek within an example, review explanations for missed answers, check your score, and practice just the questions you missed. Correct answers advance immediately; missed answers stay open for review. Enable **Autoplay next** to play each next example automatically (off by default). New rounds are shuffled by default. Keyboard shortcuts support playback, answers, and advancing through the quiz.

## Your data and audio

Chord edits are stored locally in your browser and do not sync between devices; quiz scores reset when you refresh. Quiz and transcription audio use self-hosted instrument samples; transcription uses the bundled piano. Held chords sustain without a new attack and decay naturally. No third-party audio service is used.

Instrument samples are derived from CC0 libraries by Versilian Studios and contributors. See [sample credits and provenance](public/audio/instruments/ATTRIBUTION.md).

For local setup, checks, and maintenance notes, see [DEVELOPMENT.md](DEVELOPMENT.md).
