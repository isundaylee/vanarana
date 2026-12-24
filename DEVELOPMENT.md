# Developing Vanarana

## Run and check

Use Node.js 24+.

```sh
npm ci
npm run dev
```

Before opening another development server, check for an existing one and reuse it. When sharing a development preview, include the reachable network URL rather than only localhost.

Before shipping:

```sh
npm test
npm run build
npm run lint
```

DOM and playback tests mock Web Audio and MIDI. Passing tests do not verify audible output, real MIDI hardware, or mobile-browser behavior. Check those in a real browser when changing playback or keyboard input, especially audio activation on mobile Safari and cleanup when switching features.

## Run the transcription library

Vite dev and preview include the API. Keep the server on a trusted internal network. Anyone with access can read, change, or delete transcriptions without signing in.

For production, build with Node 24+ and run `npm start` from the repository root. The Node server needs `dist/`, `server.mjs`, `library.mjs`, `revision-feed.mjs`, `src/transcription/model.ts`, `src/transcription/package.ts` and production dependencies. Static hosting alone cannot save charts. The server binds to `127.0.0.1:3000` by default. Override `HOST` and `PORT` as needed. For direct LAN access, set `HOST` to the internal interface address. If using a reverse proxy, preserve the public Host, Origin, If-Match, If-None-Match and ETag headers and pass WebSocket upgrades on `/api/transcriptions/events`, `/api/quiz-results/queue/events` and `/api/quiz-results/milestones/events`. Allow requests up to 36 MB for ZIP imports.

Set `VANARANA_DATA_DIR` to a persistent, private directory outside the project and web root. It defaults to `~/.vanarana/transcriptions`. Use one server process per directory, including dev and preview. Back up the entire directory while writes are paused. Each chart has a stable ID folder holding a JSON file named by its content hash. The ordered `index.json` references the current files. A save writes changed files, atomically replaces the index, then removes old files. An interrupted save can leave unreferenced files. Avoid editing files directly.

`GET /api/transcriptions` returns the complete library and its ETag. `PUT` accepts the same JSON with `If-Match`. An active transcription tab subscribes to `/api/transcriptions/events` over WebSocket. On a changed write, the server pushes the new ETag. Tabs use conditional GETs to fetch changes and catch up on focus or reconnection. A matching `If-None-Match` returns 304. Tabs check every three seconds while disconnected and once a minute while connected.

A stale write returns 412. The editor compares the last acknowledged snapshot with the latest local and server copies, merges independent fields by chart and bar ID, then retries. Answers and hidden references are separate fields. A bar's chord sequence, a bar's melody and a chart's timing map each merge as a unit. For competing edits, choose which value to keep in the dialog. If another session deleted a recording, the local chart can only be recovered as a plain chart. ZIP imports retry only after explicit rejection of a stale revision. After an interrupted upload, check the library before trying again.

The existing chart count and JSON size limits apply across the library. Browsers can interrupt pending saves during unload, especially over 64 KB. Wait for the server acknowledgement before closing.

### Repeated passages

An optional `repeatOf` on a bar points to an earlier one-based bar number. For example, use `"50": {"referenceText":"2m7 2mM7/#1","repeatOf":21}` in the import skill’s references.json to mark bar 50 as a reprise of bar 21. Use the repeated bar’s own reference. The marker shades the bar gray and shows ↺ 21 on an empty answer. It never copies answers, changes grades or skips playback. If you reorder bars outside the app, update the numbers as well.

### Reviewed transcription grades

When a review in chat settles a grade, add `gradeOverrides` to the relevant bar through the revision-checked library API. Keep the learner’s chords and reference intact. For example, this grants partial credit to one answer in the second slot of a bar.

```json
{
  "gradeOverrides": [
    {
      "slot": 2,
      "answer": "b2aug",
      "reference": "2mM7/#1",
      "level": "minor",
      "reason": "The bass and two upper notes match. The voicing omits the root."
    }
  ]
}
```

Slots start at 1. Use one entry per reviewed slot. Levels are `minor` for partial credit, `correct` for full credit and `major` for a major difference. The optional reason can contain up to 240 characters. Specify the sounding degree chords in the active key, including any slash bass. For a dot, write the chord it sustains. A review applies only while both harmonies match, including after a reload or ZIP import. A single reference chord sustains across all answer slots for grading and correction display. For example, the grader compares `513sus4 5` against `59sus4` as if the reference read `59sus4 .`. Extra slots against a multi-slot reference still count as major differences. Remove the entry to restore automatic grading.

## Editing built-in content

Vite bundles the JSON in [content/](content/) at build time. Run the checks above and rebuild for deployment after editing. Chord catalog edits remain local.

- `chords/voicings.json` holds the catalog. Keep IDs stable so local edits still match. **Export edits** copies a JSON object. Merge its `shapes` into the array by ID and remove rows in `deletedIds`. The last degree in the final stack determines the top note.
- `chords/families.json` supplies labels and descriptions. Family inference and supported IDs live in `src/data/chords.ts`.
- `quizzes/categories.json` lists quizzes. Keep links aligned with `src/FeatureApp.tsx`.
- For synthetic quizzes and lessons, render `instrumentSelect` from `useInstrument()` and pass its `instrument` to `new ChordPlayer(samples, instrument)`. Use `sampleBank(instrument)` for offline audio so pitch selection and gain match live playback. Keep the instrument outside the quiz reset key so learners can compare the same question across sounds.
- `instruments/manifest.json` maps each zero-based MIDI program to available pitches. Each pair needs a file at `public/audio/instruments/<program>-<pitch>.wav`. Quizzes and transcription share this bank.

## Compatibility and content constraints

- Keep the existing `chord-atlas.local-shapes.v1` and `chord-atlas.last-voicing-type` storage keys. The Vanarana rebrand must not discard saved edits or preferences; any future format change needs a migration.
- Preserve the legacy `#ear-training` deep link alongside the current quiz route.
- Chord catalog edits can be prepared in the UI and copied with **Export edits**. Commit exported changes before clearing local overrides; clearing unmatched edits discards them.
- Self-hosted instrument samples derive from CC0 VSCO 2 Community Edition and VCSL recordings. Preserve the bundled license texts, [attribution](public/audio/instruments/ATTRIBUTION.md), and [per-sample provenance](public/audio/instruments/provenance.json) when changing assets. The provenance records source commits, pitches, and offline transformations. VSCO orchestral filenames use an octave convention one lower than scientific pitch notation; verify actual pitches rather than trusting names.

## Synchronized packages

Use the [import-transcription skill](.agents/skills/import-transcription/SKILL.md) with Node 24 and uv. Its chart script uses the app parser. The alignment script analyzes the exact MP3 in the output, proposes beat times using the active time signature and writes a CSV for reviewing attacks, harmony and tempo. Treat the output as estimates until checked against the recording. Explicit anchors can correct pickups, transitions and final decay.

A package is a ZIP containing exactly three files at its root.

| File | Contents |
| --- | --- |
| `chart.json` | Version 1 backup with exactly one nonempty chart |
| `audio.mp3` | MP3 up to 32 MB and 15 minutes |
| `timing.json` | Version 1 map with source title, optional web URL, decoded duration, musical end and ordered bar entries |

For a single-bar chart with ID `a`, an example timing file is

```json
{"version":1,"title":"Study","url":"","duration":3.2,"end":2.7,
 "bars":[{"id":"a","start":0.5,"beats":[1.0,1.6,2.1]}]}
```

All times are absolute seconds. Optional `beats` lists the interior beat times, one fewer than the active time signature’s numerator. The following bar or musical end supplies the last beat’s end. Without interior markers the beats are equally spaced. Chord entries divide the bar in musical beats. Transposition changes synthesized pitches only. The recording can begin before bar 1 and ring out after the musical end.

POST the ZIP to `/api/transcriptions` with `Content-Type: application/zip` and the current `If-Match`. The server validates every anchor and decodes the recording before publishing a new chart with fresh IDs. A successful response returns the library and new ETag. The map lives in the stored chart's `timing` field, with `audio.mp3` beside that chart's JSON. Normal saves change only the JSON. GET `/api/transcriptions/<id>/audio` or `/api/transcriptions/<id>/package` serves the MP3 or a current ZIP. Deletion removes the chart's recording. Keep recordings in the private data directory and out of Git.

For browser verification, import, reload, compare the first downbeat with the recording, start from a middle bar and a final bar, pause, seek and resume. Check each mixer channel alone and together. Edit chords during playback, verify the downbeats stay fixed, reload and confirm that exporting and reimporting adds an independent copy with identical timing and audio. Check on Chromium and macOS Safari with real audio output. The small test fixture `tests/fixtures/tempo-study.mp3` is an original four-bar synthesized exercise with a tempo change from 120 to 150 BPM.

## Transcription data

Use Left and Right to move through the chart in bar order. Up and Down follow the rendered rows and use the nearest available column on short rows. Enter starts or finishes inline editing. Inside the field, arrows move the cursor and Tab moves to the next editor. Outside text entry, A toggles corrections. The chart measures both views to reserve each row’s larger height while keeping unrevealed references out of the visible grid.

The transcription API and backups use a versioned JSON envelope. Chord roots and slash basses are semitone offsets from the active major tonic. A bar’s optional `keyOffset` sets the tonic relative to the chart key until the next change (0–11 semitones, zero returns to the chart key). Optional `rootSpelling` and `bassSpelling` fields preserve enharmonic degrees on timed charts. Each must agree with its semitone value. Rendering and auditioning in another key must never rewrite those offsets. Grid auditions are fixed root-position chords; slash bass is only applied to edited chart chords. Keep transcription playback isolated from the quiz's fixed authored arrangements. Import validates the full envelope before adding copies with fresh IDs; it never replaces existing work.

The optional chart field `timeSignature` defaults to `"4/4"`. A bar’s `timeSignature` replaces the current meter from that bar onward. Use numerators 1–16 and denominators 2, 4, 8 or 16. Enter `T=3/4` in bar 1 for the opening meter or in any later bar to start a change. Remove the marker to inherit the preceding meter. A bare `3/4` remains a slash chord. Combine prefixes as in `^ T=6/8 1=Eb 1 5/7`. Changing the meter interpolates existing interior beat times within each affected bar and preserves recorded downbeats. If a melody onset would fall outside a shorter bar, validation rejects the edit.

The bar length in quarters is four times the numerator divided by the denominator. Playback splits this length evenly among the chord and hold entries. BPM and melody positions use quarter notes. An empty bar is a full-bar rest. Tempo is an optional per-chart `bpm` field (120 by default; integer 40–240), so older version-1 backups remain valid. The playhead is independent of edit selection. Stop pending playback before switching charts, changing keys, hiding the document, or leaving the feature.

Hold entries use `hold: true` on the backward-compatible chord object; their root/quality fields are inert placeholders. The sequencer resolves harmony from explicit chords and combines contiguous holds into one audio phrase while advancing the visible playhead per entry. Empty bars interrupt sound. Legacy bar `time` and `section` metadata still round-trips but is no longer editable or shown. Bar text is always degree syntax even in transposed letter view; partial invalid drafts must never overwrite saved entries.

On plain charts, bar growth is event-driven: a valid nonempty edit to the final bar appends exactly eight blank bars in the same commit, never on load/import. Trimming removes trailing groups of eight only when at least sixteen blanks remain, retaining 8–15 working blanks and protecting the currently edited cell until Done. Legacy metadata prevents a bar from counting as empty for trimming. Existing zero-bar charts expose a virtual starter cell; persistence changes only when content is entered. Limit checks preserve the entered content even when a full extra block cannot fit.

Transcription piano playback reuses the self-hosted program-0 sample bank. Exact pitches are preferred; other pitches use the closest recorded pitch with a semitone playback-rate adjustment. Keep this separate from quiz playback, which must preserve exact authored pitches and samples. Holds use a single attack and natural piano decay, never repeated notes or looping.

The optional per-chart `metronome` boolean defaults to on for old charts. It is playback-only, counts the written beat units independently of chord slots and accents beat one. Compound eighth and sixteenth meters such as 6/8 and 9/8 accent each group of three. Start its audio-clock schedule only after piano preparation completes; cancel its timer and scheduled clicks independently from ordinary chord voice changes.


Melody notes are optional per-bar source-key absolute MIDI pitches with beat offsets, durations (which may cross bars), and velocity. Keep cross-bar notes as a single onset; the green bar-edge indicator and automatic trimming include sustained tails. Recording uses the player audio clock after a forced four-beat count-in, with previous melody muted. Replacing a take clears all covered bars, including a partial last bar and silence, clips incoming earlier holds, and retains a one-step undo. Navigation or backgrounding triggers an immediate asynchronous save of a started take; count-in cancellation is a no-op.

The optional per-chart `recordingRate` is 1 or 0.5. Apply it only to recording snapshots, after validating the chart’s normal BPM; the audio metronome supports 20 BPM so a 40 BPM chart can record at half speed. Count-in, chords, playhead, and capture timestamps share this effective beat duration. Saved melody remains in musical beats and ordinary playback ignores the preference.

Keep iOS callout/selection guards scoped to the piano keybed and its labels. Its non-passive touchstart/selectstart guards prevent native long-press gestures without replacing pointer-based note handling; the separate scroll rail and chart text inputs must remain unblocked.

Count-in keyboard monitoring is enabled after audio preparation. Track pre-roll contacts at beat zero, discard contacts released before/at the boundary, and retain positive-duration overlapping holds without reattacking. Only the initial audio-loading state gates keys.

RecordingDialog owns a body portal, background inert state, focus trapping, and fixed-body scroll locking. Restore original inline styles, inert/aria-hidden attributes, focus with preventScroll, and exact scroll coordinates on every exit. Keep the Stop header outside the keyboard scroller; modal sizing includes dynamic viewport and safe-area insets.

Recording must not clear in-flow notices or add a background transport-status row before the dialog captures scroll. Keep existing notices stable; announce recording results in the existing out-of-flow live region so closing cannot shift the chart by inserting a banner.

Keep chart editing/recording actions in the top settings grid. Done and Undo stay mounted (disabled when unavailable), preventing selection or a completed take from adding/removing toolbar rows above the chart. Recording speed is a normal aligned settings field; avoid recreating a lower recording panel.

## Quiz results

Run one server process per private results directory. Set `VANARANA_QUIZ_DIR` to override
`~/.vanarana/quiz-results`. Back up this directory alongside the transcription library.
Include `content/quizzes/categories.json`, `src/ear-training/quizRegistry.ts`,
`src/ear-training/milestones.ts`, `src/ear-training/practicePlanData.ts`, `quiz-results.mjs`, `practice-queue.mjs`, `src/ear-training/results/schema.ts`,
`src/ear-training/practiceLinks.ts`, `src/ear-training/dominantVoicings.ts`,
`src/ear-training/mistakes.ts`, `src/transcription/model.ts`,
`src/ear-training/voices.ts`, `src/ear-training/bass.ts`, `src/ear-training/chromatic.ts`, `src/ear-training/dictationSchema.ts`,
`src/ear-training/chordQuality.ts`, `src/ear-training/shuffle.ts`, and
`src/transcription/qualities.ts` in production. All visitors share the same results.
Keep this API on a trusted network. Session files include answers and transcription
reference excerpts. Recording replay depends on the original chart audio remaining available.

POST a versioned graded answer as JSON to `/api/quiz-results`. Reuse its ID, session ID
and question index on retry. GET the same path (optionally with `?quizId=...`) for
`{ results, imports, milestones }`. Each round is one array at
`<quizId>/YYYY/MM/DD/<sessionId>.json`. The timestamp on the first accepted
answer determines the UTC folder. Later answers stay in that file, even across
midnight or when offline submissions arrive out of order. For rounds spanning
multiple dates, `<quizId>/cross-date.json` records the folder date and the first
and last answer dates. Include this index in backups so date-filtered coaching
checks can find those answers. The `legacy` directory holds separate browser
imports of My Mistakes tag totals.

### Coach-managed milestones

GET `/api/quiz-results/milestones` returns the curriculum, revision and completed steps with UTC completion times. The first unfinished step is active. Milestone IDs live in `practicePlanData.ts`. Preserve their order and setup once completed. The server stores changes in `milestones.json` at the archive root. Absence means revision zero. Keep the directory private and outside the web root.

Use `python3 .agents/skills/ear-practice-coach/scripts/milestones.py` on the server host. The helper supports the same local origin and results directory overrides as the queue and score tools. Its first write creates a private `.coach-token` file. POST to the same endpoint accepts `{ track, action, milestone, revision }` from a local non-browser client with that bearer token. Use `advance` with the active ID or `undo` with the most recently completed ID. A stale revision or step returns 409. The milestones event feed broadcasts the new revision. Neither action changes quiz results or queued exercises.

### Shared queue

GET `/api/quiz-results/queue` for the shared pending exercises in order. POST
`{ action: "append", items: [{ title, href }] }` with graded practice links or
`{ action: "complete", id }` or `{ action: "remove", id }` to drop one item.
All three actions return the updated `{ items: [{ id, title, href }] }`.
The queue lives in `practice-queue.json` at the archive root, separate from scores.
Subscribe to `/api/quiz-results/queue/events` over a same-origin WebSocket.
After a queue change is saved the server sends `changed`. Fetch the queue on
connection and on each message to catch changes made by other clients.

To reset the current answer, POST `{ id, undoOf, quizId, sessionId, questionIndex }`
to `/api/quiz-results/undo`. Use a new request ID and the original answer ID as
`undoOf`. Submit the corrected answer with a fresh answer ID at the same session
and question index. Include `<quizId>/undone/<sessionId>.json` in backups.
These markers prevent a delayed upload from restoring a cancelled answer.

The API indexes session paths on first use per quiz. Restart the process after
restoring files externally. Flat session files are ignored. The history endpoint
still returns all matching sessions. To test date filtering, run
`python3 -B tests/ear-practice-archive.py` alongside `npm test`.

## Exercise development

See the [ear-training checklist](EAR-TRAINING.md) for lesson design, shared components, data contracts, coaching integration and verification.
