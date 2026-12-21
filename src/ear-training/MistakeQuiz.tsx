import { useEffect, useRef, useState } from 'react'
import { loadLibrary } from '../transcription/library'
import { chordLabel, KEYS, noteName, type Chord } from '../transcription/model'
import { ChordPlayer } from '../transcription/player'
import { cadence, clipWindow, defaultContext, makeRound, mistakes, rankedPairs, voicing, type History, type Mistake, type Mode, type Question } from './mistakes'
import ClipTimeline from './ClipTimeline'
import { shuffledStudies } from './round'

const storageKey = 'vanarana.mistakes.v1'
function loadHistory(): History {
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? '{}')
    return Object.fromEntries(Object.entries<History[string]>(saved).filter(([, score]) =>
      Number.isSafeInteger(score.attempts) && Number.isSafeInteger(score.correct) &&
      score.correct >= 0 && score.attempts >= score.correct))
  } catch { return {} }
}

function degrees(c: Chord) { return chordLabel(c, 'degrees', 0) }

function cue({ options, key, floor }: Question) {
  const [a, b] = options.map(c => voicing(c, key, floor))
  const note = (n: number) => noteName((n - key) % 12, key)
  if (a[0] !== b[0]) return 'Sing the bass first. Compare ' + note(a[0]) + ' and ' + note(b[0]) + '.'
  const changes = [...a.filter(n => !b.includes(n)), ...b.filter(n => !a.includes(n))]
  return 'Hold ' + note(a[0]) + ' in the bass. Listen for ' + changes.map(note).join(', ') + ' above it.'
}

function Prompt({ question, mode, padding, setPadding, onGrade, onNext, last }: {
  padding: typeof defaultContext
  setPadding: (value: typeof defaultContext) => void
  question: Question; mode: Mode; onGrade: (correct: boolean) => void; onNext: () => void; last: boolean
}) {
  const { item, key, floor, target, options } = question
  const clip = mode === 'Recordings' && item.clip ? clipWindow(item.clip, padding) : undefined
  const [answer, setAnswer] = useState<Chord>()
  const [heard, setHeard] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [position, setPosition] = useState<number>()
  const [loop, setLoop] = useState(false)
  const piano = useRef<ChordPlayer | null>(null)
  const context = useRef<AudioContext | null>(null)
  const recording = useRef<AudioBuffer | null>(null)
  const source = useRef<{ node: AudioBufferSourceNode; origin: number } | null>(null)
  const request = useRef<AbortController | null>(null)

  useEffect(() => {
    piano.current = new ChordPlayer()
    return () => {
      request.current?.abort()
      piano.current?.dispose()
      source.current?.node.stop()
      source.current = null
      if (context.current) void context.current.close()
    }
  }, [])

  function stop() {
    request.current?.abort()
    source.current?.node.stop()
    source.current = null
    piano.current?.stop()
    setLoading(false)
    setPosition(undefined)
  }

  function playRecording(ctx: AudioContext, buffer: AudioBuffer, bounds: ReturnType<typeof clipWindow>,
    offset: number, repeat: boolean) {
    const node = ctx.createBufferSource()
    node.buffer = buffer
    node.loopStart = bounds.start
    node.loopEnd = Math.min(bounds.stop, buffer.duration)
    if (node.loopEnd <= bounds.target) throw Error()
    node.loop = repeat
    node.connect(ctx.destination)
    const now = ctx.currentTime
    const active = { node, origin: now - offset }
    source.current?.node.stop()
    source.current = active
    node.start(now, offset)
    if (!repeat) node.stop(active.origin + node.loopEnd)
    node.onended = () => {
      if (source.current === active) {
        source.current = null
        setPosition(undefined)
      }
    }
    function tick() {
      if (source.current !== active) return
      const elapsed = ctx.currentTime - active.origin
      const length = node.loopEnd - node.loopStart
      if (node.loop && elapsed >= node.loopEnd) {
        active.origin += Math.floor((elapsed - node.loopStart) / length) * length
      }
      setPosition(Math.min(node.loopEnd, ctx.currentTime - active.origin))
      requestAnimationFrame(tick)
    }
    tick()
  }

  function adjust(next: typeof defaultContext, repeat = loop) {
    setPadding(next)
    setLoop(repeat)
    const active = source.current
    const ctx = context.current
    if (!active || !ctx || !item.clip || !recording.current) return
    const bounds = clipWindow(item.clip, next)
    const { node } = active
    const now = ctx.currentTime - active.origin
    const time = node.loop ? node.loopStart + (now - node.loopStart) % (node.loopEnd - node.loopStart) : now
    const end = Math.min(bounds.stop, recording.current.duration)
    if (time >= end && !repeat) return stop()
    if (time < bounds.start || time >= end || repeat !== node.loop) {
      playRecording(ctx, recording.current, bounds, time >= end ? bounds.start : Math.max(time, bounds.start), repeat)
      return
    }
    // Update the playing source in place. A later stop() replaces the scheduled end.
    active.origin = ctx.currentTime - time
    node.loopStart = bounds.start
    node.loopEnd = end
    if (!repeat) node.stop(active.origin + end)
  }

  async function play(compare?: Chord, seek?: number) {
    stop()
    const controller = new AbortController()
    request.current = controller
    const { signal } = controller
    setError('')
    setLoading(true)
    try {
      if (clip && !compare) {
        const ctx = context.current ??= new AudioContext()
        await ctx.resume()
        if (!recording.current) {
          const response = await fetch('/api/transcriptions/' + item.chart + '/audio', { signal })
          if (!response.ok) throw Error()
          recording.current = await ctx.decodeAudioData(await response.arrayBuffer())
        }
        if (signal.aborted) return
        let bounds = clip
        if (seek !== undefined && item.clip && (seek < clip.start || seek > clip.stop)) {
          // Seeking into the margins extends the selection to include the new position.
          const next = seek < clip.start
            ? { ...padding, leadIn: Math.min(10, Math.ceil((clip.target - seek) * 10) / 10) }
            : { ...padding, release: Math.min(10, Math.ceil((seek - clip.end) * 10) / 10 + .5) }
          setPadding(next)
          bounds = clipWindow(item.clip, next)
        }
        const end = Math.min(bounds.stop, recording.current.duration)
        const offset = Math.max(bounds.start, Math.min(seek ?? bounds.start, end - .05))
        playRecording(ctx, recording.current, bounds, offset, loop)
      } else {
        const notes = voicing(compare ?? target, key, floor)
        if (compare) await piano.current!.play(notes)
        else await piano.current!.playPhrase([...cadence(key), notes])
      }
      if (!signal.aborted) setHeard(true)
    } catch {
      if (!signal.aborted) setError(clip && !compare ? 'Recording unavailable. Retry or skip this passage.' : 'Piano unavailable. Try again.')
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }

  return <>
    <h2>{clip ? 'Which chord fits the target?' : 'Which chord did you hear last?'}</h2>
    {!clip && <p>IV → V7 → I sets the key. Identify the fourth chord.</p>}
    {clip && <p>{item.name} · Bar {item.bar}, slot {item.slot} · {clip.target.toFixed(2)}s</p>}
    <div className="ear-player">
      {clip && item.clip ? <>
        <div className="ear-player-row clip-controls">
          <button className="ear-play" onClick={() => position !== undefined || loading ? stop() : play()}>
            {loading ? 'Cancel' : position !== undefined ? 'Stop' : heard ? 'Replay' : 'Play'}
          </button>
          <span>1 = {KEYS[key]}</span>
          <button className="ear-text-button" aria-pressed={loop} disabled={loading}
            onClick={() => adjust(padding, !loop)}>Loop</button>
          <button className="ear-text-button" disabled={loading} onClick={() => adjust(defaultContext)}>Reset</button>
        </div>
        <ClipTimeline clip={clip} duration={item.clip.duration} padding={padding} position={position}
          disabled={loading} change={adjust} seek={time => void play(undefined, time)} />
      </> : <div className="ear-player-row">
        <button className="ear-play" disabled={loading} onClick={() => play()}>{loading ? 'Loading…' : heard ? 'Replay' : 'Play'}</button>
        <span>1 = {KEYS[key]} · Piano</span>
        <button className="ear-text-button" onClick={stop}>Stop</button>
      </div>}
    </div>
    {error && <p className="ear-error" role="alert">{error}</p>}
    <div className="ear-answers">{options.map((choice, i) => {
      const selected = choice === answer
      const result = !answer ? '' : choice === target ? 'correct' : selected ? 'wrong' : ''
      return <button key={i} className={'ear-answer ' + result}
        disabled={!heard || loading} onClick={() => {
          if (answer) return void play(choice)
          stop()
          setAnswer(choice)
          onGrade(choice === target)
        }}>
        <strong>{degrees(choice)}</strong>
        <span>
          {selected && 'Your answer · '}{chordLabel(choice, 'letters', key)}
          {answer && (result === 'correct' ? ' ✓ ▶' : result === 'wrong' ? ' ✗ ▶' : ' ▶')}
        </span>
      </button>
    })}</div>
    {answer ? <>
      <div role="status" className={'ear-feedback' + (answer === target ? '' : ' missed')}>
        <h3>{answer === target ? 'Correct' : 'Answer · ' + degrees(target)}</h3>
        <p>{cue(question)} Tap either chord to compare on piano, then replay.</p>
        <p>{!clip && item.name + ' · Bar ' + item.bar + ' · '}Earlier transcription {degrees(item.entry)} · Reference {degrees(item.reference)}</p>
      </div>
      <button className="ear-primary" onClick={onNext}>{last ? 'See results' : 'Next question'}</button>
    </> : error && <button className="ear-text-button" onClick={onNext}>Skip without scoring</button>}
  </>
}

export default function MistakeQuiz() {
  const [items, setItems] = useState<Mistake[]>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [mode, setMode] = useState<Mode>('Piano')
  const [padding, setPadding] = useState(defaultContext)
  const [focus, setFocus] = useState('')
  const [round, setRound] = useState<Question[]>([])
  const [index, setIndex] = useState(0)
  const [results, setResults] = useState<boolean[]>([])
  const [history, setHistory] = useState(loadHistory)
  const [temporary, setTemporary] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    loadLibrary(controller.signal).then(({ charts }) => {
      if (!controller.signal.aborted) setItems(mistakes(charts))
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [attempt])

  const available = (items ?? []).filter(item => mode === 'Piano' || item.clip)
  const pool = available.filter(item => !focus || item.pair === focus)
  const question = round[index]
  const missed = round.filter((_, i) => results[i] === false)
  const score = results.filter(Boolean).length
  const answered = score + missed.length

  function start(next: Question[]) {
    setIndex(0)
    setResults([])
    setRound(next)
  }

  function grade(correct: boolean) {
    const id = mode + question.item.pair
    const prev = history[id] ?? { attempts: 0, correct: 0 }
    const updated = { ...history, [id]: { attempts: prev.attempts + 1, correct: prev.correct + Number(correct) } }
    setHistory(updated)
    try { window.localStorage.setItem(storageKey, JSON.stringify(updated)) } catch { setTemporary(true) }
    const next = results.slice()
    next[index] = correct
    setResults(next)
  }

  return <>
    <nav className="quiz-breadcrumb" aria-label="Quiz breadcrumb">
      <a href="#quizzes">← All quizzes</a> / Ear training / <span aria-current="page">My Mistakes</span>
    </nav>
    <main className="ear-training piano-quiz mistake-quiz">
      <div className="ear-heading"><h1>My Mistakes</h1>
        {!!round.length && <button className="ear-text-button" onClick={() => start([])}>Change practice</button>}
      </div>
      {temporary && <p>Scores are available for this session only.</p>}
      {failed ? <p>Couldn’t load your transcriptions. <button className="ear-text-button" onClick={() => { setFailed(false); setAttempt(attempt + 1) }}>Retry</button></p>
        : !items ? <p>Reading your transcriptions…</p>
        : !items.length ? <p>No comparable major mistakes yet. <a href="#transcription">Open Transcription</a> to practice a chart with a hidden reference.</p>
        : !round.length ? <>
          <p>{items.length} major mistakes across {new Set(items.map(m => m.chart)).size} charts. Unknowns and blanks are excluded.</p>
          <div className="mistake-modes">{(['Piano', 'Recordings'] as const).map(m =>
            <button key={m} aria-pressed={m === mode} onClick={() => { setMode(m); setFocus('') }}>{m}</button>
          )}</div>
          <p>{mode === 'Piano' ? 'Hear IV → V7 → I in a new key, then identify the last chord from two choices.' :
            'Listen to the original passage and identify the reference chord. Watch for the target after the lead-in.'}</p>
          {pool.length ? <>
            <button className="ear-primary" onClick={() => start(makeRound(pool, mode, history))}>
              Start {focus || 'mixed practice'} · {mode === 'Piano' ? 12 : Math.min(12, pool.length)} {mode === 'Recordings' && pool.length === 1 ? 'question' : 'questions'}
            </button>
            <h2>Focus by root</h2>
            <p>Mixed practice favors recurring pairs across songs. Stronger quiz scores reduce their frequency.</p>
            <div className="mistake-list">
              <div><span>Root pair</span><span>Misses</span><span>Songs</span><span>Quiz score</span></div>
              <button aria-pressed={!focus} onClick={() => setFocus('')}>All pairs</button>
              {rankedPairs(available).map(({ pair, count, songs }) => {
                const stat = history[mode + pair]
                return <button key={pair} aria-pressed={focus === pair} onClick={() => setFocus(pair)}>
                  <strong>{pair}</strong><span>{count}</span><span>{songs}</span><span>{stat ? stat.correct + ' / ' + stat.attempts : '—'}</span>
                </button>
              })}
            </div>
            <p>Scores are saved in this browser separately for each mode. Your charts stay unchanged.</p>
          </> : <p>No timed passages available. Try piano practice.</p>}
        </> : question ? <>
          <div className="ear-meta"><span>{mode} · Question {index + 1} / {round.length}</span><span>{score} correct</span></div>
          <div className="ear-progress"><div style={{width: (index + Number(results[index] !== undefined)) / round.length * 100 + '%'}} /></div>
          <Prompt key={index} padding={padding} setPadding={setPadding} question={question} mode={mode} onGrade={grade} onNext={() => setIndex(index + 1)} last={index === round.length - 1} />
        </> : <>
          <h2>Round complete</h2>
          <div className="ear-score">{score} / {answered}</div>
          {answered < round.length && <p>{round.length - answered} skipped</p>}
          {!!missed.length && <button className="ear-primary" onClick={() => start(shuffledStudies(missed).map(q => ({ ...q, options: shuffledStudies(q.options) })))}>Retry missed questions ({missed.length})</button>}
          <button className="ear-primary ear-secondary" onClick={() => start(makeRound(pool, mode, history))}>New round</button>
        </>}
    </main>
  </>
}
