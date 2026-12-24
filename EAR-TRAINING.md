# Adding an ear-training exercise

Start with a single listening decision. Use the existing tracks, shared controls and saved setup identity whenever the decision fits an existing exercise. Use Dictation as an example of sequence entry and HarmonyQuiz as an example of a single choice.

## Design the exercise

- [ ] Name the skill, the audible cue, the learner's response, and the feedback that would resolve a common error. Decide what constitutes a fully correct answer and how partial credit works.
- [ ] Choose a short progression from guided comparison to independent recognition or production, and finally a fresh example. Keep fixed keys, stronger references, repeated keys and boosts available as scaffolds. Reserve milestones for changing keys or roots, varied voicings where meaningful, and equal levels. Rhythm-only drills have no tonal key.
- [ ] Use comparable distractors and balance alternatives within each round where possible. Never make the label inferable from spelling, register, volume, answer order or a displayed preview. Test enharmonic collisions and boundary octaves.
- [ ] Keep Explore ungraded. Practice normally has eight questions. Offer Listen when a useful hands-free version exists and include its cues, replay and cancellation. Explain exceptions in the module documentation. Transfer needs trusted recordings and explicit source selection.
- [ ] Keep the notes and timings used for playback, grading and reveal together. Replaying must preserve the question. For recording tasks, use the local library, respect clip bounds, and keep unknown or disputed references out of assessments. Never write to transcription answers.

## Integrate with Vanarana

- [ ] Put the generator and validation in testable TypeScript. Use explicit extensions on imports reachable from the Node server. Keep server dependencies free of React, CSS, browser APIs and audio initialization. Update the production file list in [DEVELOPMENT.md](DEVELOPMENT.md).
- [ ] Register a new quiz in `content/quizzes/categories.json`, `src/FeatureApp.tsx`, the quiz hub, `quiz-results.mjs`, and the queue validator. Add the settings and data variant to `results/schema.ts`. Validate the expected answer, response shape and errors against the question. Older archives must still parse.
- [ ] Use `QuizPage`, `PracticeControls`, `useRound`, `usePlayback` and the shared recorder. Preserve instrument choice. Cancel playback and stale timers on reset, settings changes, navigation and unmount. Do not start audio on route load.
- [ ] Use buttons with meaningful labels, visible focus, touch targets and keyboard shortcuts. Support Space, answer keys, Enter, Backspace, and E/P/L where applicable. Keep text fields and sliders independent. Auto-advance only after a correct response and any required reveal. Wait after a miss or partial answer.
- [ ] Support optional first judgment. Lock replay until the first complete response, withhold feedback until confirmation, then save a single final row. Set the informative cue offset and task time target in `results/timing.ts` or pass the actual scheduled offset to the recorder. Preserve the original decision on undo after replay.
- [ ] Reveal the exact voicing with `AnswerPiano` when pitched. Allow comparison without grading again. On sequence tasks, show each error in context. Include a compact history label, initial/final responses and a fresh-round action.
- [ ] Round-trip all settings through `practiceLinks.ts` and `results/setups.ts`. Give distinct difficulty, assistance, and source settings distinct keys. Preserve equivalent defaults. Update `results/analytics.ts` and test history and repeat links. Keep answer data out of practice URLs.
- [ ] Add ordered drills and stable milestone IDs in `practicePlanData.ts`. Existing completed IDs must remain a prefix. Plan a migration before retiring or reordering them. Keep a single graded setup per step and keep warm-ups separate. Add coach links and extend the archive reader in `.agents/skills/ear-practice-coach`.
- [ ] Verify queue inclusion, automatic arrival, one completion, retry on failed writes, and Enter on both empty and nonempty queues. Link missed-question retries to the original answers. Replays, retries, partial sessions and changed settings must not manufacture benchmark rounds.
- [ ] Check the seven-day calendar, milestone matching and frozen promotion scores. Verify that due reviews create fresh rounds, that same-day repeats cannot advance spacing, and that maintenance is tracked separately. Keep assessments based on recordings separate from synthesized benchmarks.

## Before merging

Use Node 24 with the project's installed dependencies. Run these from the project root.

```sh
npm test
npm run lint
npm run build
python3 -B tests/ear-practice-archive.py
git diff --check
```

- [ ] Cover valid and malformed URLs, a generated round, submission/undo, feedback, history round-trip, queue progression, and navigation using the existing audio mock. Test archive persistence in a temporary directory. Include day boundaries, retry handling and partial answers as appropriate.
- [ ] Keep personal results, transcription files and recordings out of fixtures and commits. Update README, coaching guidance and issue references. Commit coherent verified changes separately.
