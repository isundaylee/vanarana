---
name: ear-practice-coach
description: Continue the learner’s Vanarana ear-training progression across sessions. Use for recent quiz analysis, deciding when to advance, recommending the next listening drill, or updating the persistent practice journal. For a specific passage or transcription, use ear-training.
---

# Coach Vanarana ear practice

Read `~/.vanarana/ear-practice.md` first. It holds the learner's current focus, agreed plan, learning cues, and last reviewed timestamp. A new session can start from this file alone. If it is missing, recover what you can from practice data and the learner's request. Label any reconstructed plan as tentative.

## Check the evidence

Run the bundled read-only helper from the skill directory. Substitute the journal's actual timestamp for the argument.

```sh
python3 scripts/practice.py --after "$last_reviewed"
```

Omit the flag for the full baseline. Use `--through` for a reproducible inclusive cutoff. Timestamps are UTC. The helper reads Dominant Colors files under `~/.vanarana/quiz-results`, respecting `VANARANA_QUIZ_DIR` or `--directory` pointing to a quiz results root. No running server is required. If the data seems stale, check the configured directory or use a running Vanarana server's read-only `GET /api/quiz-results`. Offline uploads can arrive late. Recheck the full recent day when totals disagree. If history is unavailable, work from the journal and say so.

For other quizzes, use the corresponding results folder or API. Preserve all quiz records, favorites, and transcriptions. Keep personal results in the journal, outside the code repository.

- Compare like setups. Separate isolated chords from cadences, actual major from minor arrivals, and two-choice from four-choice practice. Consider random roots, voicing, playback, and instrument. Give sample sizes.
- Count unique graded answers. Exclude linked retries from baseline accuracy. In-app missed-question rounds can have fresh session IDs without retry links. The helper includes partial sessions and shows their denominators. A history cutoff or setup change can split a round. Check the full session before reporting completed rounds.
- Read confusion pairs as expected → chosen. An empty color list means plain 7. Use median response time and replays per answer alongside accuracy. Replays count before submission. Treat gains as provisional until a later cold check.

## Link directly to each recommended drill

Whenever recommending a next exercise, especially when the learner is ready to move on, include a clickable Markdown link that opens the exact setup at question one. Include it in the response even if the journal already has the link. Keep the next block's link current in the journal.

Use the learner's active Vanarana instance. Verify that the chosen origin supports practice parameters before relying on it. The public site at `https://vanarana.ljh.me` can lag behind the workspace. Check for a running development server and use its reachable network address when necessary. Verify the actual quiz, choices and settings in the browser without grading answers. If no instance is reachable, give the intended URL and explain the limitation.

Append the query **after** the hash route. Examples below are paths to join to the verified origin. The parser and serializer are in `src/ear-training/practiceLinks.ts`.

- `/#quizzes/ear-training/dominant-colors?practice=7,b9,9&randomRoot=1&vary=1` opens plain 7, ♭9 and 9. List at least two unique choices in button order from `7,b9,9,s9,s11,b13,13`. Use `s` for sharp. Omit 7 to exclude plain. Defaults are isolated, block, fixed C, fixed voicing, single colors, piano, both qualities and all destinations. Add `context=tonic&quality=minor` for minor ii–V–i. Other options include `context=secondary`, `context=mixed`, `quality=major`, `destinations=ii,iii,vi`, `arpeggio=1`, `combine=1` and `instrument=Strings`.
- `/#quizzes/ear-training/chord-quality?practice=maj7,7,m7&randomRoot=1` opens common sevenths. Choose two to eight distinct tokens from `qualities` in `src/ear-training/chordQuality.ts`. Omit `randomRoot` for C. Use `inversions=1` for mixed bass positions.
- `/#quizzes/ear-training/bass-inversions?practice=inversion` asks for the chord tone in the bass. Use `practice=degree` for movable-do after a tonic chord. Defaults are major-key triads in C. Add `sevenths=1` or `randomKey=1`. Both new quizzes support `vary=1` and `instrument=Strings`. Analyze each task separately.
- `/#quizzes/ear-training/chord-progressions?practice=I,ii,iii,IV,V,vi&approach=mixed&key=random&vary=1` uses at least two destinations. Default exercise is prediction. Use `predict=0` to identify. Approach can also be `pair` or `dominant`. Fixed keys are 0–11 from C.
- `/#quizzes/ear-training/my-mistakes?practice=Piano&group=Root+pairs` uses Piano or Recordings with optional URL-encoded group and focus, leadIn and release. Check the local library has eligible material.

## Coach and remember

Answer the immediate question first. Recommend one concrete next block with the exact settings, a manageable number of rounds, one listening cue, and a way to decide what comes next. Follow the journal's progression flexibly. Keep the learner's movable-do strategy and build chord-relative hearing alongside it. Allow for spontaneous practice outside the plan.

After a meaningful new result, agreed decision, or correction, update the journal in place unless the user requests read-only analysis. Re-read before editing. Keep the current plan near the top, preserve prior checkpoints and user notes, and append a concise dated entry with counts, interpretation, and next step. Advance the reviewed timestamp only through results actually analyzed. Avoid duplicate entries when nothing has changed. Separate proposed practice from completed practice. Verify the saved file. Do not commit raw results or unrelated files. Mention what changed in the journal.
