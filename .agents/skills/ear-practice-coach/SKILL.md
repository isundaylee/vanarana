---
name: ear-practice-coach
description: Continue the learner’s Vanarana ear-training progression across sessions. Use for recent quiz analysis, deciding when to advance, recommending the next listening drill, or updating the persistent practice journal. For a specific passage or transcription, use ear-training.
---

# Coach Vanarana ear practice

At the start of a session, read `~/.vanarana/ear-practice.md`. It holds the learner's current focus, agreed plan, learning cues, and last reviewed timestamp. A new session can start from this file alone. If it is missing, recover what you can from practice data and the learner's request. Label any reconstructed plan as tentative.

## Check the evidence

For a quick “check”, use the active drill and last reviewed UTC timestamp from the conversation or journal. Run the bundled read-only helper once from the skill directory. Use the latest checkpoint for that specific quiz, including its date.

```sh
python3 scripts/practice.py --quiz chord-quality --after "$last_reviewed"
```

Choose `dominant-colors` (default), `chord-quality`, `bass-inversions`, `voice-separation`, `chord-progressions`, `chromatic-solfege`, or `dictation`. Use `--quiz all` for a shared time window across those seven. Omit `--after` for a full baseline. Use `--through` for an inclusive cutoff. The helper reads `~/.vanarana/quiz-results` or the root specified by `VANARANA_QUIZ_DIR` or `--directory`. Session files live under `<quiz>/YYYY/MM/DD/<session>.json` in UTC. The helper uses each quiz’s `cross-date.json` when present to include sessions crossing UTC dates. Offline uploads can arrive late. If you suspect a missing answer, widen the timestamp window. Investigate discrepancies only when needed.

Keep routine replies short. Lead with the score, one useful observation and the next drill link. If there are no new answers, say so and stop. Reuse session context and batch local reads. Avoid unrelated history checks and repeated explanations.

For other quizzes, use the corresponding results folder or API. Preserve all quiz records, favorites, and transcriptions. Keep personal results in the journal, outside the code repository.

- Compare like setups. Separate isolated chords from cadences, actual major from minor arrivals, and two-choice from four-choice practice. Consider random roots, voicing, playback, and instrument. Give sample sizes.
- Count unique graded answers. Exclude linked retries from baseline accuracy. In-app missed-question rounds can have fresh session IDs without retry links. The helper includes partial sessions and shows their denominators. A history cutoff or setup change can split a round. Check the full session before reporting completed rounds.
- Read confusion pairs as expected → chosen. An empty color list means plain 7. Use median response time and replays per answer alongside accuracy. Replays count before submission. Treat gains as provisional until a later cold check.

## Link directly to each recommended drill

Whenever recommending a next exercise, especially when the learner is ready to move on, include a clickable Markdown link that opens the exact setup at question one. Include it in the response even if the journal already has the link. Keep the next block's link current in the journal.

Use https://vanarana.ljh.me for all Vanarana links unless the learner explicitly requests another address. This origin opens the installed Mac web app. Skip browser checks, server probes and link validation for every coaching recommendation, including new setups. Only troubleshoot links if the learner asks.

Append the query **after** the hash route. Examples below are paths to join to the saved origin. The parser and serializer are in `src/ear-training/practiceLinks.ts`.

- `/#quizzes/ear-training/dominant-colors?practice=7,b9,9&randomRoot=1&vary=1` opens plain 7, ♭9 and 9. List at least two unique choices in button order from `7,b9,9,s9,s11,b13,13`. Use `s` for sharp. Omit 7 to exclude plain. Defaults are isolated, block, fixed C, fixed voicing, single colors, piano, both qualities and all destinations. Add `context=tonic&quality=minor` for minor ii–V–i. Other options include `context=secondary`, `context=mixed`, `quality=major`, `destinations=ii,iii,vi`, `arpeggio=1`, `combine=1` and `instrument=Strings`.
- `/#quizzes/ear-training/chord-quality?practice=maj7,7,m7&randomRoot=1` opens common sevenths. Choose two to eight distinct tokens from `qualities` in `src/ear-training/chordQuality.ts`. Omit `randomRoot` for C. Use `inversions=1` for mixed bass positions.
- `/#quizzes/ear-training/bass-inversions?practice=inversion` asks for the chord tone in the bass. Use `practice=degree` for movable-do after a tonic chord. Defaults are major-key triads in C. For bass degrees, progress through `stage=solo`, `stage=pair`, `stage=octave`, ordinary triads (omit stage), then `stage=line` for the final bass degree of a four-chord progression. Optional `boost=6` emphasizes the bass by 6 dB. Reduce toward zero and track assisted scores separately. Solo has no boost or voicing variation. Use `sevenths=1` only without a stage. Add `randomKey=1` for all major keys. Both quizzes support `instrument=Strings` and, for chords, `vary=1`.
- `/#quizzes/ear-training/chromatic-solfege?practice=b2,2&mode=explore` plays the chromatic scale in both directions. Start graded practice at `/#quizzes/ear-training/chromatic-solfege?practice=b2,2` (Ra vs Re). Add `&randomKey=1` for transfer. Avoid combining two spellings of the same pitch.
- `/#quizzes/ear-training/voice-separation?practice=order` plays a triad and one of its pitches in the same octave. Ask whether it was lowest, middle or highest. Use equal levels only. Compare position accuracy with inversion results to distinguish pitch ordering from naming the bass role.
- `/#quizzes/ear-training/voice-separation?practice=embedded&mode=explore` opens ungraded focus practice. Use 1–4 from bottom to top to hear the chord, the isolated voice and the same chord at equal levels. Switch off the cue and sing each voice again. Omit `mode=explore` for a fresh scored round. Prefer equal-level scores for tracking progress. Use volume boosts for occasional demonstrations. Stages are `wide` (thirds and fourths), `major`, `minor`, `embedded` (seconds in chords), and `change` (which voice moved). Use `randomKey=1` for all major keys. Balance ranges from −12 to +12 dB and defaults to zero. Separate results by level and voice position. Minor seconds in major keys have just two possible pairs, Mi–Fa and Ti–Do.
- `/#quizzes/ear-training/chord-progressions?practice=I,IV,V&approach=direct&predict=0` starts with a tonic triad and a second triad to identify. Add vi, then ii and iii. Use `key=random` to transpose. Direct only supports identification.
- `/#quizzes/ear-training/chord-progressions?practice=I,ii,iii,IV,V,vi&approach=mixed&key=random&vary=1` uses at least two destinations. Default exercise is prediction. Use `predict=0` to identify. Approach can also be `pair` or `dominant`. Fixed keys are 0–11 from C.
- `/#quizzes/ear-training/my-mistakes?practice=Piano&group=Root+pairs` uses Piano or Recordings with optional URL-encoded group and focus, leadIn and release. Check the local library has eligible material.

## Reviews and transfer

Run `node scripts/reviews.mjs` with Node 24 in the skill directory for due and upcoming reviews. Use `--json` for structured data and match the learner’s local calendar using TZ if known. Prefer one cold check per track before warm-ups, with active targets first on ties. Completed milestones have separate maintenance checks. A typical focused block combines a due check, a focused contrast and a short application. Do not fill every day with every track. Only extend gaps with delayed, fluent checks. Treat timing as a guide. Distinguish the first judgment, final result, early responses, replay use and transfer.

For Dictation use `?practice=motion&length=4&randomKey=1&vary=1` or substitute bass, top or outer. Use contour or melody without vary. Use rhythm or attacks without tonal options. For chromatic support try `?practice=b2,b3&randomKey=1&grouped=1&cadence=1` and remove one aid at a time. The Do check is `?practice=1,3,5&randomKey=1`.

Recording transfer is under My Mistakes. Read the my-mistakes results separately and filter settings.mode to Transfer. Only use explicitly selected trusted sources. Never infer which recordings are independent from their names. Keep review and unseen evidence separate. When assessing independent skill, exclude known externally sourced and ambiguous answers.

## Manual milestones

Use random keys or roots and varied voicings where supported for every milestone. Keep volume assistance off. Fixed or boosted drills are available for learning and diagnosis. Only use matching rounds to judge a milestone.

Run `python3 scripts/milestones.py` at session start for the current primary checks, or pass one track ID to see its full path and practice links. The API is authoritative if the journal differs. The calendar counts practice across setups. The benchmark uses up to eight recent complete, matching eight-question rounds during that milestone, excluding linked retries. Accuracy, median response time and replays per answer use the whole sample. At eight rounds the trend compares the latest four with the previous four. Retention uses the most recent qualifying first round on a later local day after at least eight hours away from that track, with an earlier benchmark for comparison. After promotion only rounds started after the change count. Earlier checks keep their scores.

Make promotion decisions in chat. Look for two consistent checks of at least 7/8, evidence after a break, manageable replays and response times, and what the learner reports hearing. Treat these as guidance. Scores alone never advance a track. Keep the existing target during warm-ups for a harder exercise. Explain the decision and use `python3 scripts/milestones.py TRACK --advance ACTIVE_ID` to complete one milestone. Read back the result and log the decision, including the next check and link, in the journal. Use `--undo LAST_COMPLETED_ID` only to correct an erroneous promotion. A conflict requires a fresh read. Leave the queue intact and use the queue helper separately for warm-ups, checks and maintenance. The final completion leaves no active target.

## Shared practice queue

Whenever you queue practice, immediately start or continue monitoring local graded answers without waiting for a separate request. Resume monitoring when returning to a pending queue during active practice. Report results as rounds finish and keep watching across follow-ups until the learner stops or five minutes pass without a new answer.

When asked to prepare a practice block, use the local queue API through the helper in this skill directory. Run `python3 scripts/queue_practice.py` to read pending rounds. Append only missing rounds in the intended order. For example:

```sh
python3 scripts/queue_practice.py --add "Mixed ninths" '#quizzes/ear-training/dominant-colors?practice=7,b9,9,s9&context=tonic&quality=both&randomRoot=1&vary=1' --add "Triad inversions" '#quizzes/ear-training/bass-inversions?practice=inversion'
```

Share the [practice queue](https://vanarana.ljh.me/#quizzes/practice-plan) so rounds count toward the queue. Ordinary drill links run independently. Use one graded check per requested track for a morning block. Always queue every graded exercise you recommend, including baselines and suggestions outside active monitoring. Check recent results and the live queue first. Append the entire recommended block in order, skipping rounds already completed for that block or pending. Verify the queue and share its link. For adaptive practice, queue each new recommendation as you make it. Respect requests to stop, discuss only or observe. Repeated additions create separate rounds. Check pending items before retrying an uncertain append. The queue persists across sessions. Keep unfinished rounds unless the learner requests removal.

## Coach and remember

Answer the immediate question first. Recommend one concrete next block with the exact settings, a manageable number of rounds, one listening cue, and a way to decide what comes next. Follow the journal's progression flexibly. Keep the learner's movable-do strategy and build chord-relative hearing alongside it. Allow for spontaneous practice outside the plan.

After a meaningful new result, agreed decision, or correction, update the journal in place unless the user requests read-only analysis. Re-read before editing. Keep the current plan near the top, preserve prior checkpoints and user notes, and append a concise dated entry with counts, interpretation, and next step. Advance the reviewed timestamp only through results actually analyzed. Avoid duplicate entries when nothing has changed. Separate proposed practice from completed practice. Verify the saved file. Do not commit raw results or unrelated files. Mention what changed in the journal.
