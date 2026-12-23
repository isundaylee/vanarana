import HarmonyPrompt from '../HarmonyPrompt'
import { compare, grade, playPrompt, type Row as HarmonyRow } from '../harmony'
import AnswerPiano from '../AnswerPiano'
import QuizPage from '../QuizPage'
import { NewRoundButton, ProgressBar } from '../PracticeControls'
import { quizCategories } from '../quizRegistry'
import { useState } from 'react'
import { KEYS } from '../../transcription/model'
import { isSecondary, phrase, targetIndex, toggle, type Color } from '../dominantVoicings'
import { Prompt } from '../MistakeQuiz'
import { cadence, voicing } from '../mistakes'
import { example } from '../progressions'
import { shuffled } from '../shuffle'
import { usePlayback } from '../usePractice'
import { labels } from './analytics'
import { colorAnswer, mistakeAnswer, progressionAnswer } from './answers'
import type { Answer, QuizResult } from './schema'
import { useRecorder } from './useResults'

type Mistake = Extract<QuizResult, { quizId: 'my-mistakes' }>
type Generated = Exclude<QuizResult, Mistake | HarmonyRow>
type Controls = { played: () => void; submit: (answer: Answer) => void; next: () => void; last: boolean }

function changeKey(key: number) {
  return (key + 1 + Math.floor(Math.random() * 11)) % 12
}

function isHarmony(row: QuizResult): row is HarmonyRow {
  return row.quizId === 'chord-quality' || row.quizId === 'bass-inversions' ||
    row.quizId === 'voice-separation' || row.quizId === 'chromatic-solfege'
}

// Keep recordings at their original pitch and time. Generated variations use
// a fresh key while preserving the musical distinction from the missed prompt.
function vary(r: QuizResult, swap = false): QuizResult {
  if (isHarmony(r)) {
    const prompt = compare(r.data, swap ? r.data.response : r.data.expected, changeKey(0))
    const settings = 'randomRoot' in prompt.settings ? { ...prompt.settings, randomRoot: true } : { ...prompt.settings, randomKey: true }
    return { ...r, data: { ...r.data, ...prompt, settings } } as HarmonyRow
  }
  if (r.quizId === 'dominant-colors') {
    const { question } = r.data
    const expected = swap ? r.data.response : r.data.expected
    const q = { ...question, root: changeKey(question.root) }
    return { ...r, data: { ...r.data, expected, settings: { ...r.data.settings, randomRoot: true }, question: { ...q, phrase: phrase(expected, { ...q, answer: expected }) } } }
  }
  if (r.quizId === 'chord-progressions') {
    const { question } = r.data
    const expected = swap ? r.data.response : r.data.expected
    const q = { ...question, home: changeKey(question.home) }
    return { ...r, data: { ...r.data, expected, settings: { ...r.data.settings, key: q.home },
      question: { ...q, phrase: example({ ...q, answer: expected }).full } } }
  }
  const { question, settings } = r.data
  const expected = swap && settings.mode === 'Piano' ? r.data.response : r.data.expected
  const key = settings.mode === 'Piano' ? changeKey(question.key) : question.key
  return { ...r, data: { ...r.data, expected, question: { ...question, key, options: shuffled(question.options),
    phrase: [...cadence(key), voicing(expected, key, question.floor)] } } }
}

function Passage({ row, played, submit, next, last }: Controls & { row: Mistake }) {
  const { settings, question, expected } = row.data
  const [padding, setPadding] = useState(settings.padding)
  const { options, source, key, floor } = question
  // The original quiz compares option objects by identity. Resolve that identity after JSON decoding.
  const target = options.find(c => c.root === expected.root && c.quality === expected.quality && c.bass === expected.bass)
  if (!target) return <button className="ear-primary" onClick={next}>Skip unavailable question</button>
  const q = { item: source, key, floor, options, target }
  return <Prompt question={q} savedPhrase={question.phrase} mode={settings.mode} group={settings.group}
    padding={padding} setPadding={setPadding} onPlay={played} onNext={next} last={last}
    onGrade={choice => submit(mistakeAnswer({ ...settings, padding }, q, choice))} />
}

function HarmonyReview({ row, played, submit, next, last }: Controls & { row: HarmonyRow }) {
  const audio = usePlayback(row.data.settings.instrument, 'Practice')
  const [heard, setHeard] = useState(false)
  const [guess, setGuess] = useState<string>()
  return <HarmonyPrompt prompt={row.data} audio={audio} heard={heard} guess={guess} next={next} last={last}
    listen={async () => {
      if (await audio.play(p => playPrompt(p, row.data)) && !guess) { played(); setHeard(true) }
    }} submit={choice => {
      setGuess(choice)
      submit(grade(row.data, choice))
    }} />
}

function ListeningQuestion({ row, played, submit, next, last }: Controls & { row: Generated }) {
  const { settings, question } = row.data
  const { play, loading, error } = usePlayback(settings.instrument, 'Practice')
  const [heard, setHeard] = useState(false)
  const [draft, setDraft] = useState<Color[]>()
  const [feedback, setFeedback] = useState<Answer>()
  async function listen() {
    const ok = await play(player => {
      if (row.quizId === 'dominant-colors') {
        const { cadence } = row.data.question
        return player.playPhrase(question.phrase, row.data.settings.arpeggio ? [targetIndex(cadence)] : [], isSecondary(cadence))
      }
      return player.playPhrase(row.data.settings.predict ? question.phrase.slice(0, -1) : question.phrase)
    })
    if (ok && !feedback) { played(); setHeard(true) }
  }
  function check(answer: Answer) {
    submit(answer)
    setFeedback(answer)
    if (row.quizId === 'chord-progressions' && row.data.settings.predict) {
      void play(player => player.playPhrase(question.phrase.slice(-1)))
    }
  }
  const disabled = !heard || loading || !!feedback
  function state(expected: boolean, selected: boolean) {
    if (!feedback) return ''
    return expected ? ' correct' : selected ? ' wrong' : ''
  }
  return <>
    <h2>{row.quizId === 'dominant-colors' ? 'Which colors do you hear?'
      : row.data.settings.approach === 'direct' ? 'Which chord followed the tonic?'
      : row.data.settings.predict ? 'Where will it resolve?' : 'Where did it resolve?'}</h2>
    <div className="ear-player ear-player-row">
      <button aria-keyshortcuts="Space" className="ear-play" disabled={loading} onClick={listen}>{heard ? 'Replay' : 'Play'}</button>
      <span>{'home' in question ? 'Home · ' + KEYS[question.home] : 'Root · ' + KEYS[question.root]}</span>
    </div>
    {error && <p role="alert">{error}</p>}
    {row.quizId === 'dominant-colors' ? <>
      <div className="ear-answers piano-colors">
        {[...(row.data.settings.plain ? [null] : []), ...row.data.settings.pool].map((c, i) =>
          <button aria-keyshortcuts={String(i + 1)} className={'ear-answer' + state(c ? row.data.expected.includes(c) : !row.data.expected.length,
            c ? !!draft?.includes(c) : draft?.length === 0)} key={c ?? 'plain'} disabled={disabled}
            aria-pressed={c ? !!draft?.includes(c) : draft?.length === 0}
            onClick={() => {
              const choice = c ? toggle(draft ?? [], c, row.data.settings.combine) : []
              setDraft(c && !choice.length ? undefined : choice)
            }}>{c ?? 'Plain 7'}</button>)}
      </div>
      {!feedback && <button aria-keyshortcuts="Enter" className="ear-primary" disabled={disabled || !draft} onClick={() => draft &&
        check(colorAnswer(row.data.settings, settings.instrument, { ...row.data.question, answer: row.data.expected }, draft))}>Check answer</button>}
    </> : <div className="ear-answers piano-colors">
      {row.data.settings.pool.map((choice, i) => <button key={choice} disabled={disabled}
        aria-keyshortcuts={String(i + 1)} className={'ear-answer' + state(choice === row.data.expected, choice === feedback?.data.response)}
        onClick={() => check(progressionAnswer(row.data.settings, settings.instrument,
          { ...row.data.question, answer: row.data.expected }, choice))}>{choice}</button>)}
    </div>}
    {feedback && <div role="status" className={'ear-feedback' + (feedback.score === 1 ? '' : ' missed')}>
      <h3>{feedback.score === 1 ? '✓ Correct' : 'Answer · ' + labels(row)[0]}</h3>
      {row.quizId === 'dominant-colors'
        ? <AnswerPiano pitches={question.phrase[targetIndex(row.data.question.cadence)] ?? []}
            dominant={{ root: row.data.question.root, answer: row.data.expected }} />
        : <AnswerPiano pitches={question.phrase.at(-1)!} label="Arrival voicing" />}
      {feedback.score !== 1 && <p>You chose {labels(feedback)[1]}</p>}
    </div>}
    {(feedback || error) && <button aria-keyshortcuts={feedback ? 'Enter' : undefined} className="ear-primary" onClick={next}>
      {!feedback ? 'Skip' : last ? 'See results' : 'Next question'}</button>}
  </>
}

export type ReviewPlan = { rows: QuizResult[]; mode: 'exact' | 'adaptive' | 'pair' }

function makeReview({ rows, mode }: ReviewPlan) {
  if (mode === 'exact') return rows
  if (mode === 'adaptive') return rows.map(row => vary(row))
  // Interleave both directions so the confusion label cannot give the answer away.
  // A recording can only demonstrate the actual reference.
  const examples = shuffled(rows).slice(0, 4)
  const prompts = examples.flatMap(row => row.quizId === 'my-mistakes' && row.data.settings.mode === 'Recordings'
    ? [vary(row)] : [vary(row), vary(row, true)])
  return shuffled(prompts)
}

export default function Review({ rows, mode, close }: ReviewPlan & { close: () => void }) {
  const [round, setRound] = useState(() => makeReview({ rows, mode }))
  const [index, setIndex] = useState(0)
  const [scores, setScores] = useState<number[]>([])
  const recorder = useRecorder()
  function newRound() {
    recorder.reset()
    setRound(makeReview({ rows, mode }))
    setIndex(0)
    setScores([])
  }
  const row = round[index]
  const controls: Controls = {
    played: recorder.played, last: index + 1 === round.length,
    next: () => { recorder.next(); setIndex(index + 1) },
    submit(answer) {
      // Preserve the actual pitches heard even if generation has since changed.
      answer.data.question.phrase = row.data.question.phrase
      recorder.record(index, answer, row.id)
      setScores([...scores, answer.score])
    },
  }
  const correct = scores.filter(score => score === 1).length
  const title = mode === 'adaptive' ? 'Weak spots' : mode === 'pair' ? 'Common confusions' : 'Review'
  return <QuizPage title={title} back={close}>
    {!row ? <>
      <h2>Review complete</h2>
      <div className="ear-score">{correct} / {scores.length}</div>
      {scores.length < round.length && <p>{round.length - scores.length} skipped</p>}
      <NewRoundButton start={newRound} />
      <button className="ear-primary ear-secondary" onClick={close}>Done</button>
    </> : <>
      <ProgressBar index={index} total={round.length} completed={scores.length} score={correct + ' correct'} />
      <div className="quiz-caption">{quizCategories.flatMap(c => c.quizzes).find(q => q.id === row.quizId)?.title}</div>
      {row.quizId === 'my-mistakes' ? <Passage key={index} row={row} {...controls} />
        : isHarmony(row) ? <HarmonyReview key={index} row={row} {...controls} />
        : <ListeningQuestion key={index} row={row} {...controls} />}
    </>}
  </QuizPage>
}
