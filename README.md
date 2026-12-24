# Vanarana

A personal music practice space for exploring chord voicings and training your ear.

**[Open Vanarana](https://vanarana.ljh.me)**

## Chords

- Browse voicings by their top note in a compact, filterable library.
- Filter by chord family, voicing type, and any of the 12 chromatic top notes.
- Connect a MIDI keyboard in a supported browser: hold two notes to filter by base and top note, or three or more to find matching voicings.
- Add, edit, or delete rows and voicings, including capturing voicings from your keyboard. Changes stay in your browser; export your edits to keep a copy.

## Transcription

Open **Library** to create, import, export or delete a chart. Choose a song from the dropdown to switch charts.

On a plain chart, click a bar to edit its scale-degree chords. On a synchronized or reviewed chart, double-click a bar to edit it, or select it and press Enter or F2. Press **Tab** to edit the next bar or **Shift+Tab** for the previous bar. The entire destination bar is selected for replacement. Enter or Escape closes a valid edit. Incomplete text stays in the editor until you fix or discard it. The last valid chart stays saved.

Enter chords such as `1 . 5/7 6m`. A dot holds a chord across slots or bars. Type `?` for a chord you tried but could not identify, as in `1 ? 6m`. It marks that slot red and leaves it silent until you reveal a reference or replace it. Build a chord from a degree, optional quality and extension, then modifiers and a slash bass.

- Use a bare degree for major, or append `m`, `dim` or `aug`. Put `sus2` or `sus4` after the extension, as in `57sus4`.
- Extensions include `6`, `69`, `7`, `9`, `11` and `13`. Use `maj` for a major seventh family (`1maj9`) and `mM` for minor with a major seventh (`2mM7`, `2mM9`, `2mM13`). A diminished seventh is `7dim7`, half-diminished is `7m7b5`.
- Combine `b5`, `#5`, `b9`, `#9`, `#11`, `b13`, `add9`, `add11`, `add13`, `no3` and `no5`. Alterations replace the natural tone. Examples include `57b9b13`, `513#11` and `4maj9#11no5`.
- Put the bass last. In `169/3`, `69` is the extension and `/3` is the bass.

Equivalent chord spellings grade alike. The piano can omit the implied ninth of a thirteenth or the natural fifth of a dense voicing. Grading uses the full chord.

On plain charts, filling the last bar adds eight more bars. Empty trailing blocks are trimmed automatically.

Prefix a bar with `^` to start a new row, as in `^ 6m` or `^ 1=Eb 6m`. Remove the prefix to wrap automatically. Row breaks do not add time to playback.

Type `1=Eb` in a bar to set its key without replacing its chords, or enter both together with `1=Eb 1 6m`. Bar 1 sets the opening key. Each change lasts until the next marker. Remove a later marker to continue in the preceding key. In letter notation you can temporarily transpose display and synthesized playback together. The editor always uses degrees.

Give `$import-transcription` a song title, link or recording for a blank, beat-mapped chart. You can also supply a partial transcription. The skill checks the full recording for clear chord references, including bars you skipped. Type your own chords to see a green check for matches, amber for bass or extension differences and red for larger changes. A dashed question mark indicates each missing chord at the end of a partial answer. Grey marks bars without a reference. Other blank answers stay neutral. **Show corrections** reveals the references and plays them on the piano. Editing always opens your entry on practice charts.

Older reviewed charts start with your original chords and highlight minor bass or extension changes and major harmonic changes. **Show corrections** switches the chart and piano between original and revised chords, even mid-playback. The recording keeps playing at the same position. Editing opens the revised version of that bar even when the other answers are hidden. Your original transcription remains available.

Click a chord in the grid to preview it. While editing a bar, the grid also appends that chord. Outside text fields, press **1–7** for a preview without adding it, **Shift+1–7** for alternate qualities or **Ctrl+1–7** for dominant sevenths.

Transcriptions autosave to a shared server library. Anyone who can reach the server can read, edit, and delete charts. Wait for **Saved on server** before closing the tab. Reload to see edits made on another device. If a save conflicts, export your edits before reloading. JSON imports add copies without replacing existing charts.

Press **Space** to play, then press it again to stop and return to the last starting point. Press **Space** again to repeat the passage. Selecting a bar or seeking with the slider sets a new starting point. Use the on-screen pause and resume button to continue mid-phrase. **C** toggles the metronome. Plain charts play at 40–240 BPM with four beats per bar.

### Play along with a recording

Use **Import** to open a ZIP from the [import-transcription skill](.agents/skills/import-transcription/SKILL.md). A single package contains one chart, the MP3 and its timing map. With no bar selected, playback includes the pickup and final decay. Select a bar before pressing Play to start directly on its downbeat. Click the selected bar again to clear it. During playback, click any bar to jump to it. Pause, resume or drag the position slider to move both layers together. While paused, clicking a bar cues its downbeat for resume. Toggle the metronome at any time without moving the playhead. Press **backtick** (&#96;) to toggle chords without changing the recording or either volume slider. Click a speaker button to mute that layer, or use its volume slider.

The imported map sets bar and beat timing. To correct timing, revise the map during import. Double-click a bar to edit while the recording continues. Synthesized chords follow the displayed version. Chord edits preserve bar count and timing. Transposing leaves the recording at its original pitch. Existing melody data in older charts is preserved.

**Export ZIP** downloads the selected recorded chart with its audio and corrections. On a plain chart, JSON export includes all plain charts. Reimporting either format creates new copies.

## Quizzes

The [practice plan](#quizzes/practice-plan) lists all curated exercises by track, with one active milestone per unfinished track. Up to three recently practiced setups appear first, followed by the remaining exercises in teaching order.

Milestones use changing keys or roots, varied voicings where the exercise supports them, and no volume boosts. Voice separation varies the notes within each listening task. Chromatic solfège uses one target note against a tonic chord. Fixed drills stay available for practice and count toward daily activity. Only matching rounds count toward the milestone.

**Spaced review** on the [practice plan](#quizzes/practice-plan) lists due checks for active targets and maintenance of completed skills. **Queue due** takes one due check per available track and skips tracks already queued. Review before warming up. The first matching complete round of the local day drives scheduling. Strong, rested checks can lengthen the gap from 1 day to 3, 7, 14, 30 and 60 days. Repeated confusions or a score below 7/8 bring the next check forward. Same-day practice cannot extend the gap. Maintenance scores stay separate from the original milestone.

**First judgment before replay** is an optional setting before question one, remembered in this browser. Give a complete first answer to unlock replay, then confirm or revise it. Feedback waits for the final choice. History compares both answers and shows replay use. Timing uses the scheduled target cue and excludes early decisions from the median. Device latency can affect estimates. Older rounds have no recorded first judgment.

Use **+ Queue** to add a graded round to the shared practice queue. You can add the same setup more than once. Choose **Start** at the top of the plan or in the queue below quiz settings. The sidebar marks the active round and lets you remove upcoming exercises. When you reach the score screen, the completed round leaves the queue and **Next in queue** opens the next exercise. The plan, sidebar and score screen receive live queue changes over WebSocket. If disconnected, visible pages check once per second while reconnecting. Leaving early, changing the setup, or using a regular practice link leaves the queued round pending. Reopening it starts a fresh round. Use × to remove an exercise.

Choose **Wait for next exercise** on an empty queue to open the [waiting screen](#quizzes/wait). The first round that arrives opens automatically. You can also stay on the score screen after finishing the queue. A new addition opens automatically there too. Press Space to play the first question. Leaving either page stops waiting.

[Practice history](#quizzes/history) shows the seven training tracks across the last seven days in your local time zone. Each cell counts graded answers, excluding linked retries. Select a count to see that day's rounds and scores for the track. Select it again to clear the filter. My Mistakes remains available in the history dropdown.

A practice link opens a new round with the specified settings. For example, [plain 7, ♭9 and 9](#quizzes/ear-training/dominant-colors?practice=7,b9,9&randomRoot=1&vary=1) uses random roots and varied voicings. Starting from Practice history also gives you a link you can bookmark. The URL captures the starting setup. Later edits stay in the current session.

In practice, a correct answer plays the next question after 750 ms by default, after 1.4 seconds in Dictation, or after the audio reveal in Chord Progressions and Pitch Order. Incorrect and partial answers wait for Enter.

If you mistype during practice, press **Backspace** or choose **Reset answer** while the question is still on screen. This cancels auto-advance and clears your answer from the score and synced practice history. Answer the same question again to record the correction. Once you advance, the previous answer is final.

Switch modes with **E** for Explore, **P** for Practice and **L** for Listen where available. During practice, press **Space** to play or replay the prompt. Press **1**, **2**, **3**, **4**, and so on to choose answers in display order. Press **Enter** to check a selection, advance after feedback, or see results after the last question. On the results screen, **Enter** opens the next queued exercise even if you missed questions. When the queue is empty, Enter leaves the score screen open for the next addition. In standalone practice, Enter starts a new round.

After grading a pitched exercise, the clickable keyboard shows the target voicing with note names and octaves. Dominant Colors highlights extensions in orange. Chord Progressions shows the arrival chord. For recorded My Mistakes prompts, the keyboard shows the piano comparison.

Each segment under **Target progress** represents one milestone in teaching order. Scores below 60% appear red, 60–74% orange, 75–84% amber and 85% or higher green. Darker greens indicate higher accuracy. Blue-grey means the active target has no full round yet, and grey marks upcoming checks. Only a coach can advance a track. A new milestone starts with a fresh score. Completed milestones retain the scores from their active period.

In **Practice history**, select a track’s **Target progress** to see skill accuracy and common confusions for up to eight complete rounds matching its primary target. The arrow compares the latest four rounds with the previous four once all eight are available. The retention check uses the first round on a later local day after at least an eight-hour break from the track if that round matches the target and follows an earlier benchmark. Warm-ups and other exercises still appear in the calendar and archive. Use **+ Queue** to add that exercise to the practice queue. Expand **Recent rounds** and select **Practice again** to generate a fresh round with the same settings. If you changed settings during a round, the last graded question supplies the settings. Expand a round to see its answers.

- **[Dictation](https://vanarana.ljh.me/#quizzes/ear-training/dictation)** offers Explore and Practice for bass motion, bass or top lines, both outer voices, melodic contour, scale degrees, attack placement and subdivisions. Enter two to four positions, choose any slot to revise, and press Enter to check. Each correct position earns partial credit. A fully correct sequence counts toward accuracy. Compare lines in isolation and inspect pitches after grading. Rhythm uses the chart metronome. These response-driven exercises omit hands-free Listen.
- **[Recording transfer](https://vanarana.ljh.me/#quizzes/ear-training/my-mistakes?practice=Transfer)** in My Mistakes checks bass or harmony against timed chart references. Select trusted recordings yourself. Leave charts from online answers or with uncertain timing unchecked. Unseen skips slots already graded in Recordings or Transfer. Review selects those slots. A queued link opens setup for confirmation. Rounds contain up to eight excerpts. No transcription answer is changed.
- **[Tonal center](https://vanarana.ljh.me/#quizzes/ear-training/chromatic-solfege?practice=1,3,5&randomKey=1)** in Chromatic Solfège checks Do, Mi and Sol. Practice four questions in each key or establish it with IV–V7–I. Each aid creates a separate practice setup.
- **[My Mistakes](https://vanarana.ljh.me/#quizzes/ear-training/my-mistakes)** builds two-choice questions from major mistakes in saved transcriptions. Practice with original recordings when available or use Piano to hear new keys. Choose a root pair, shared bass, different bass, chord quality or shared notes. For chords over degree 7, select **Same bass → Bass 7**.
- **[Dominant Colors](https://vanarana.ljh.me/#quizzes/ear-training/dominant-colors)** teaches ♭9, 9, ♯9, ♯11, ♭13 and 13 over a dominant seventh. In Explore, hear each color alone or over a held chord. Switch to Practice for eight questions with replay, partial credit and missed-question review. Choose isolated chords, a local ii–V–I, secondary dominants or a mix. The fixed root is C for isolated and tonic practice. Secondary and mixed contexts use C as the home key, with the target dominant highlighted. Settings lets you randomize roots or keys, select major or minor arrivals, and choose V/ii, V/iii, V/IV, V/V or V/vi. Secondary phrases establish the home key with ii–V–I on beats 1–3. Beat 4 connects to the local ii–V–I on beats 5–7. Identify the dominant on beat 6. Playback defaults to Block. Arpeggio sounds the target notes from low to high, keeping the surrounding chords together. Switching modes keeps the round. Changing settings starts a new one. **Listen** plays a continuous mix with a three-second gap before each spoken answer. The browser renders 120 shuffled questions into a looping WAV using bundled piano samples and [synthetic voice clips](public/audio/dominant/README.md). Start playback before locking the phone, or download the mix to repeat in another player.
- **[Chord Quality](https://vanarana.ljh.me/#quizzes/ear-training/chord-quality)** compares triads, sevenths, suspensions and ninths. Choose a lesson or two to eight qualities. Start on C, then vary the root, spacing or inversion. After answering, use the answer buttons to compare voicings over the same root.
- **[Bass & Inversions](https://vanarana.ljh.me/#quizzes/ear-training/bass-inversions)** uses major-key triads and seventh chords. For scale degrees, start with a single note after a tonic chord, add a higher note, then try triads with the bass lowered an octave and with normal spacing. In Moving bass lines, sing along through four chords and name the last bass degree. Use Bass boost to raise the lowest voice by up to 12 dB relative to the other notes. Changes apply on replay without restarting the round. The inversion lessons ask which chord tone is in the bass. In Explore, keep the bass fixed to hear its role change. Both quizzes include eight-question rounds and downloadable listening mixes with [spoken answers](public/audio/harmony/README.md).
- **[Chromatic Solfège](https://vanarana.ljh.me/#quizzes/ear-training/chromatic-solfege?practice=b2,2&mode=explore)** plays a movable-Do scale with raised syllables going up and lowered syllables coming down. Play individual notes or sing along with the whole scale. [Ra vs Re](https://vanarana.ljh.me/#quizzes/ear-training/chromatic-solfege?practice=b2,2) starts eight graded questions with a major tonic chord before each target. Add `&randomKey=1` to vary the tonic. Use `1` through `9`, then `0`, `-` and `=` for up to twelve answers. Listen mode speaks the syllables.
- **[Voice Separation](https://vanarana.ljh.me/#quizzes/ear-training/voice-separation)** starts with thirds and fourths, then major seconds, minor seconds and seconds within four-note chords. Sing the requested voice after the tonic and press its scale degree. Diatonic minor seconds use only Mi–Fa and Ti–Do (keys 3, 4, 7 and 1). Which voice moved? compares two chords (1–4 from the bottom). [Pitch order in a triad](https://vanarana.ljh.me/#quizzes/ear-training/voice-separation?practice=order) plays an equal-level chord followed by one note from it. Press 1 for lowest, 2 for middle or 3 for highest. Each answer plays the three notes from low to high. In [Explore](https://vanarana.ljh.me/#quizzes/ear-training/voice-separation?practice=embedded&mode=explore), press 1–4 from the bottom to focus on a voice. Hear the chord, sing the isolated note and hold it as the same chord returns. Uncheck Include isolated note to switch voices without the cue. These controls always use equal levels. Voice balance adjusts the target from −12 to +12 dB in Tonic + chord, Practice and Listen. Listen mode speaks the requested voice before the tonic and the answer after the pause.
- **[Chord Progressions](https://vanarana.ljh.me/#quizzes/ear-training/chord-progressions)** starts with [I, IV and V](https://vanarana.ljh.me/#quizzes/ear-training/chord-progressions?practice=I,IV,V&approach=direct&predict=0). Hear the tonic triad, then identify the second triad. Add vi, compare the minor triads, then try six destinations and random keys. The later lessons introduce secondary dominants. Explore a dominant or ii–V after a home ii–V–I, isolate the bass or leading tone, or hear the return home. Practice predicting the missing root or identifying a played arrival. In those later lessons I returns home and V lands on a local major seventh. Choose any two or more destinations, a fixed or random major key, and piano or strings. Eight-question rounds show which destinations you confused and let you retry misses. Listen renders 64 questions with three seconds to sing, spoken answers and full replays.

## Your data and audio

Chord edits and My Mistakes scores are stored in this browser. Scores are separate from transcription grades. Graded quiz answers sync to practice history when the results server is available. Piano playback uses bundled samples. Held chords sustain without a new attack and decay naturally. No third-party audio service is used.

Instrument samples are derived from CC0 libraries by Versilian Studios and contributors. See [sample credits and provenance](public/audio/instruments/ATTRIBUTION.md).

For local setup, checks, and maintenance notes, see [DEVELOPMENT.md](DEVELOPMENT.md).
