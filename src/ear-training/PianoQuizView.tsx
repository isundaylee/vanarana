import { useEffect, useRef, useState } from 'react'
import { ChordPlayer } from '../transcription/player'
import { shuffledStudies } from './round'
import { KEYS } from '../transcription/model'
import { phrase, questions, type PianoQuiz } from './pianoQuizzes'

type Choice = PianoQuiz['choices'][number]

export default function PianoQuizView({ title, quiz }: { title: string; quiz: PianoQuiz }) {
  const [order, setOrder] = useState(() => questions(quiz))
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Choice[]>([])
  const [heard, setHeard] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const player = useRef<ChordPlayer | null>(null)
  const target = order[index]
  const answer = answers[index]
  const correct = answer && answer.label === target.label
  const missed = order.filter((choice, i) => answers[i] && answers[i].label !== choice.label)

  useEffect(() => {
    const piano = new ChordPlayer()
    player.current = piano
    return () => { piano.dispose(); player.current = null }
  }, [])

  async function play(choice: Choice, context = target) {
    const piano = player.current
    if (!piano) return
    setError('')
    setLoading(true)
    try {
      await piano.playPhrase(phrase(quiz, choice, context))
      setHeard(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not play the piano. Try again.')
    } finally {
      setLoading(false)
    }
  }

  function start(next: typeof order) {
    player.current?.stop()
    setOrder(next)
    setIndex(0)
    setAnswers([])
    setError('')
    setHeard(false)
  }

  function advance() {
    const next = order[index + 1]
    setIndex(index + 1)
    setHeard(false)
    setError('')
    if (next) void play(next, next)
    else player.current?.stop()
  }

  return <>
    <nav className="quiz-breadcrumb" aria-label="Quiz breadcrumb">
      <a href="#quizzes">← All quizzes</a> / Ear training / <span aria-current="page">{title}</span>
    </nav>
    <main className="ear-training piano-quiz">
      <div className="ear-heading">
        <h1>{title}</h1>
        {target && <button className="ear-text-button" disabled={loading} onClick={() => start(questions(quiz))}>Restart</button>}
      </div>
      {target ? <>
        <div className="ear-meta"><span>Question {index + 1} / {order.length}</span><span>{answers.length - missed.length} correct</span></div>
        <div className="ear-progress"><div style={{ width: (answers.length / order.length) * 100 + '%' }} /></div>
        <h2>{quiz.prompt}</h2>
        <div className="ear-player ear-player-row">
          <button className="ear-play" disabled={loading} onClick={() => play(target)}>{loading ? 'Loading…' : heard ? 'Replay' : 'Play'}</button>
          <span>{quiz.resolution.length ? 'Key of' : 'Root'} {KEYS[(12 + target.shift) % 12]} · Piano</span>
        </div>
        {error && <p className="ear-error" role="alert">{error}</p>}
        <div className={quiz.resolution.length ? 'ear-answers' : 'ear-answers piano-colors'}>
          {quiz.choices.map(choice => {
            const result = !answer ? '' : choice.label === target.label ? 'correct' : choice.label === answer.label ? 'wrong' : ''
            return <button key={choice.label} className={'ear-answer ' + result} disabled={!heard || loading}
              onClick={() => answer ? play(choice) : setAnswers([...answers, choice])}>
              <strong>{choice.label}</strong>
              {answer && <span>{result === 'correct' ? '✓ ' : result === 'wrong' ? '✗ ' : ''}▶</span>}
            </button>
          })}
        </div>
        {answer && <>
          <div role="status" className={'ear-feedback' + (correct ? '' : ' missed')}>
            <h3>{correct ? 'Correct' : 'The answer was ' + target.label}</h3>
            <p>{target.hint} Tap any answer to compare.</p>
          </div>
          <button className="ear-primary" disabled={loading} onClick={advance}>{index + 1 === order.length ? 'See results' : 'Play next'}</button>
        </>}
      </> : <>
        <h2>Round complete</h2>
        <div className="ear-score">{order.length - missed.length} / {order.length}</div>
        {missed.length > 0 && <button className="ear-primary" onClick={() => start(shuffledStudies(missed))}>Practice missed questions ({missed.length})</button>}
        <button className="ear-primary ear-secondary" onClick={() => start(questions(quiz))}>New round</button>
      </>}
    </main>
  </>
}
