import { useState } from 'react'
import { KEYS, noteName } from '../transcription/model'
import AnswerPiano from './AnswerPiano'
import { ModePicker, ResetAnswerButton, RoundProgress, RoundResults, type Mode } from './PracticeControls'
import QuizPage from './QuizPage'
import { useInstrument } from './useInstrument'
import { usePlayback, useRound } from './usePractice'
import { degree, isHarmony, isRhythm, mistakes, taskNames, tasks, type Settings, type Task } from './dictationSchema'
import { beatMs, choices, countIn, grade, instructions, label, playDrill, round, type Prompt } from './dictationDrills'
import './dictation.css'

export default function Dictation({ initial, explore }: { initial?: Settings; explore?: boolean }) {
  const { instrument, instrumentSelect } = useInstrument(initial?.instrument)
  const [mode, setMode] = useState<Mode>(initial && !explore ? 'Practice' : 'Explore')
  const [setup, setSetup] = useState<Settings>(initial ?? { task: 'bass', instrument, randomKey: false, vary: false, length: 4 })
  const { task, length, randomKey, vary } = setup
  const change = (patch: Partial<Settings>) => setSetup({ ...setup, ...patch })
  const settings = { ...setup, instrument }
  return <QuizPage title="Dictation" summary={taskNames[task] + ' · ' + length}
    controls={<ModePicker mode={mode} onChange={setMode} allowListen={false} />}
    setup={<div className="dc-fields">
      <label>Lesson<select value={task} onChange={event => {
        const task = event.target.value as Task
        change({ task, randomKey: !isRhythm(task) && randomKey, vary: isHarmony(task) && vary })
      }}>
        {tasks.map(t => <option key={t} value={t}>{taskNames[t]}</option>)}
      </select></label>
      <label>{isRhythm(task) ? 'Beats' : isHarmony(task) ? 'Chords' : 'Notes'}
        <select value={length} onChange={event => change({ length: Number(event.target.value) as Settings['length'] })}>
          {[2, 3, 4].map(n => <option key={n}>{n}</option>)}
        </select>
      </label>
      {!isRhythm(task) && <>
        {instrumentSelect}
        <div className="dc-checks">
          <label><input type="checkbox" checked={randomKey} onChange={() => change({ randomKey: !randomKey })} />Random keys</label>
          {isHarmony(task) && <label><input type="checkbox" checked={vary} onChange={() => change({ vary: !vary })} />Vary voicings</label>}
        </div>
      </>}
    </div>}>
    <Session key={JSON.stringify(settings)} settings={settings} mode={mode} initialSetup={setup === initial && instrument === initial.instrument} />
  </QuizPage>
}

type Audio = ReturnType<typeof usePlayback>

function Breakdown({ prompt, audio }: { prompt: Prompt; audio: Audio }) {
  const { question: { key, phrase }, settings: { task }, expected } = prompt
  const [index, setIndex] = useState(0)
  if (isRhythm(task)) return <div className="dc-actions">
    {expected.map((value, i) => <button key={i} disabled={audio.loading}
      onClick={() => audio.play(p => playDrill(p, { ...prompt, expected: [value] }))}>
      Beat {i + 1} · {label(task, value)}
    </button>)}
  </div>
  const targets = phrase.slice(1)
  const pitches = targets[index]
  return <>
    {isHarmony(task) ? <div className="dc-actions">
      {[0, -1].map(position => <button key={position} disabled={audio.loading}
        onClick={() => audio.play(p => p.playPhrase((task === 'motion' ? phrase : targets).map(chord => [chord.at(position)!])))}>
        {position === 0 ? 'Bass only' : 'Top only'}
      </button>)}
    </div> : <p>Contour · {targets.map(([pitch], i) => {
      if (!i && task === 'melody') return label('melody', degree(key, pitch))
      const previous = phrase[i][0]
      return (pitch === previous ? '→ ' : pitch > previous ? '↑ ' : '↓ ') + label('melody', degree(key, pitch))
    }).join('  ')}</p>}
    <div className="mistake-groups" aria-label="Inspect position">
      {targets.map((chord, i) => <button key={i} disabled={audio.loading} aria-pressed={index === i}
        onClick={() => { setIndex(i); void audio.play(p => p.play(chord)) }}>
        {isHarmony(task) ? 'Chord' : 'Note'} {i + 1}
      </button>)}
    </div>
    <AnswerPiano pitches={pitches} onPlay={audio.playNote} label={'Position ' + (index + 1)}
      spell={pitch => ({ name: noteName((pitch - key + 12) % 12, key), degree: degree(key, pitch) })} />
  </>
}

function Session({ settings, mode, initialSetup }: { settings: Settings; mode: Mode; initialSetup: boolean }) {
  const { task, length } = settings
  const audio = usePlayback(settings.instrument, mode)
  const [example, setExample] = useState(() => round(settings)[0])
  const [draft, setDraft] = useState<string[]>([])
  const [cursor, setCursor] = useState(0)
  function clear() {
    setDraft([])
    setCursor(0)
    audio.stop()
  }
  const session = useRound<Prompt, string[]>(() => round(settings), (q, a) => grade(q, a).score, {
    initialSetup, mode, loading: audio.loading, delayMs: 1400,
    onAdvance(next) {
      clear()
      if (next) void ask(next)
    },
    onResetAnswer: clear,
  })
  const { heard, index, guess, answers } = session
  const explore = mode === 'Explore'
  const prompt = explore ? example : session.target
  const replay = (q: Prompt) => audio.play(p => playDrill(p, q))
  async function ask(q: Prompt) {
    if (await replay(q)) session.played(isRhythm(task) ? beatMs * (length + countIn(task)) : undefined)
  }
  function restart(order?: Prompt[]) {
    clear()
    session.start(order)
  }
  if (!prompt) return <RoundResults session={session} restart={restart}>
    <p>{answers.filter((answer, i) => !mistakes(session.round[i].expected, answer).length).length} complete sequences correct</p>
    <ul className="round-misses">{answers.map((answer, i) => {
      const errors = mistakes(session.round[i].expected, answer)
      return errors.length > 0 && <li key={i}>Question {i + 1}<span>{errors.map(e =>
        position(e.position - 1) + ' · ' + label(task, e.response) + ' → ' + label(task, e.expected)).join(', ')}</span></li>
    })}</ul>
  </RoundResults>

  const { expected, question } = prompt
  const visible = explore || !!guess
  const errors = !explore && guess ? mistakes(expected, guess) : []
  function position(i: number) {
    return (task === 'outer' ? (i < length ? 'Bass ' : 'Top ') : 'Position ') + (i % length + 1)
  }
  function enter(value: string) {
    const next = [...draft]
    next[cursor] = value
    setDraft(next)
    const empty = expected.findIndex((_, i) => !next[i])
    setCursor(empty < 0 ? (cursor + 1) % expected.length : empty)
  }
  return <div className="dictation">
    {!explore && <RoundProgress manualConfirm session={session} loading={audio.loading} restart={() => restart()} />}
    <h2>{taskNames[task]}</h2>
    <p>{instructions[task]}</p>
    <div className="ear-player ear-player-row">
      <button className="ear-play" aria-keyshortcuts="Space" disabled={audio.loading || (!explore && session.replayLocked)}
        onClick={() => visible ? replay(prompt) : ask(prompt)}>{audio.loading ? 'Loading…' : !explore && heard ? 'Replay' : 'Play'}</button>
      <span>{isRhythm(task) ? '60 BPM' : KEYS[question.key] + ' major'}</span>
      {!explore && (guess || draft.length > 0) && <ResetAnswerButton reset={session.resetAnswer} />}
    </div>
    {audio.error && <p role="alert">{audio.error}</p>}
    {(task === 'outer' ? ['Bass', 'Top'] : [taskNames[task]]).map((name, row) =>
      <div key={name}>
        {task === 'outer' && <h3>{name}</h3>}
        <div className="dictation-sequence" role="group" aria-label={name}>
          {expected.slice(row * length, row * length + length).map((value, offset) => {
            const i = row * length + offset
            const answer = draft[i]
            const wrong = !explore && guess && answer !== value
            return <button key={i} aria-label={position(i) + ' ' + (visible ? label(task, value) : answer ? label(task, answer) : 'empty')}
              className={visible ? (wrong ? 'miss' : 'hit') : ''} aria-pressed={!visible && cursor === i}
              disabled={visible || !heard} onClick={event => { setCursor(i); event.currentTarget.blur() }}>
              <small>{offset + 1}{visible && !explore && (wrong ? ' ✗' : ' ✓')}</small>
              <strong>{visible ? label(task, value) : answer ? label(task, answer) : '–'}</strong>
              {visible && task === 'attacks' && <small aria-hidden="true">
                {value === 'on' || value === 'both' ? '●' : '·'}&emsp;{value === 'off' || value === 'both' ? '●' : '·'}
              </small>}
              {wrong && <s>{label(task, answer)}</s>}
            </button>
          })}
        </div>
      </div>)}
    {!visible && <>
      <div className="dictation-choices">{choices(task).map((value, i) =>
        <button className="ear-answer" key={value} aria-keyshortcuts={task === 'rhythm' ? value : String(i + 1)}
          disabled={!heard || audio.loading} onClick={() => enter(value)}>{label(task, value)}</button>)}</div>
      <button className="ear-primary" aria-keyshortcuts="Enter" disabled={audio.loading || expected.some((_, i) => !draft[i])}
        onClick={() => session.submit(draft, grade(prompt, draft))}>{session.replayLocked ? 'Lock first answer' : 'Check answer'}</button>
    </>}
    {!explore && guess && <>
      <div role="status" className={'ear-feedback' + (errors.length ? ' missed' : '')}>
        <h3>{expected.length - errors.length} / {expected.length} positions correct</h3>
        {errors.map(e => <p key={e.position}>{position(e.position - 1)} · Heard {label(task, e.response)}, expected {label(task, e.expected)}</p>)}
      </div>
      <button className="ear-primary" aria-keyshortcuts="Enter" disabled={audio.loading} onClick={session.advance}>
        {index + 1 === session.round.length ? 'See results' : 'Next question'}
      </button>
    </>}
    {visible && <Breakdown key={JSON.stringify(prompt)} prompt={prompt} audio={audio} />}
    {explore && <button className="ear-primary" aria-keyshortcuts="Enter" disabled={audio.loading}
      onClick={() => { const next = round(settings)[0]; setExample(next); void replay(next) }}>Another example</button>}
  </div>
}
