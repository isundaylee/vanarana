import { useAutoAdvance } from './usePractice'
import AnswerPiano from './AnswerPiano'
import type { SavedSettings } from './results/setups'
import QuizPage from './QuizPage'
import { JudgmentControls, NewRoundButton, ProgressBar, ResetAnswerButton } from './PracticeControls'
import { Results, useRecorder } from './results/useResults'
import { mistakeAnswer, totals } from './results/answers'
import { useContext, useEffect, useEffectEvent, useRef, useState } from 'react'
import { loadLibrary } from '../transcription/library'
import { chordLabel, degreeName, KEYS, noteName, type Chord } from '../transcription/model'
import { ChordPlayer } from '../transcription/player'
import { cadence, clipWindow, defaultContext, bass, groups, makeRound, mistakes, practicePool, rankedTags, scoreKey, voicing, type Group, type Mistake, type Mode, type Question } from './mistakes'
import ClipTimeline from './ClipTimeline'
import { QueueContext } from './practiceQueueClient'
import QueuedNext from './QueuedNext'
import { TransferOptions, TransferSetup } from './TransferSetup'
import { transferPool, transferRound, transferSources, transferTasks, type TransferSources } from './transfer'
import { shuffled } from './shuffle'

function degrees(c: Chord) { return chordLabel(c, 'degrees', 0) }

function cue({ options, key, floor }: Question) {
  const [a, b] = options.map(c => voicing(c, key, floor))
  const note = (n: number) => noteName((n - key) % 12, key)
  if (a[0] !== b[0]) return 'Sing the bass first. Compare ' + note(a[0]) + ' and ' + note(b[0]) + '.'
  const changes = [...a.filter(n => !b.includes(n)), ...b.filter(n => !a.includes(n))]
  return 'Hold ' + note(a[0]) + ' in the bass. Listen for ' + changes.map(note).join(', ') + ' above it.'
}

const descriptions: Record<Group, string> = {
  'Root pairs': 'Compare chord roots across qualities and inversions. Choose All for mixed review.',
  'Same bass': 'Both chords share the lowest note. Hold it in mind and listen to the notes above it.',
  'Different bass': 'Listen to the full chord and identify only its lowest note. After answering, compare the bass notes alone.',
  'Chord quality': 'Compare chords on the same root. A passage can involve several interval changes.',
  'Shared notes': 'Look for a missing, extra or replaced note. The labels describe your earlier entry relative to the reference.',
}

export function Prompt({ autoPlay = false, savedPhrase, question, mode, group, padding, setPadding, recorder, index, onGrade, onReset, onNext, last }: {
  autoPlay?: boolean
  onReset?: () => void
  savedPhrase?: number[][]
  group: Group
  padding: typeof defaultContext
  setPadding: (value: typeof defaultContext) => void
  question: Question; mode: Mode; recorder: ReturnType<typeof useRecorder>; index: number; onGrade: (choice: Chord, commit: () => void) => void; onNext: () => void; last: boolean
}) {
  const { item, key, floor, target, options } = question
  const bassOnly = group === 'Different bass'
  const label = (chord: Chord) => bassOnly ? degreeName(bass(chord)) : degrees(chord)
  const clip = mode !== 'Piano' && item.clip ? clipWindow(item.clip, padding) : undefined
  const [answer, setAnswer] = useState<Chord>()
  const { heard } = recorder
  const locked = recorder.replayLocked && !answer
  const firstListen = recorder.measureFirst && !recorder.pending && !answer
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

  const targetPitches = savedPhrase?.at(-1) ?? voicing(target, key, floor)
  function comparisonPitches(chord: Chord) {
    const notes = voicing(chord, key, floor)
    return bassOnly ? [notes[0]] : notes
  }

  async function play(compare?: number[], seek?: number) {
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
        if (compare) await piano.current!.play(compare)
        else await piano.current!.playPhrase(savedPhrase ?? [...cadence(key), targetPitches])
      }
      if (!signal.aborted) {
        if (!compare && !answer) recorder.played(clip ? Math.max(0, Math.round((clip.target - (seek ?? clip.start)) * 1000)) : undefined)
      }
    } catch {
      if (!signal.aborted) setError(clip && !compare ? 'Recording unavailable. Retry or skip this passage.' : 'Piano unavailable. Try again.')
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }

  const playOnMount = useEffectEvent(() => { void play() })
  useEffect(() => {
    if (!autoPlay) return
    let cancelled = false
    queueMicrotask(() => { if (!cancelled) playOnMount() })
    return () => { cancelled = true }
  }, [autoPlay])

  return <>
    <JudgmentControls recorder={recorder} index={index} answered={!!answer} loading={loading} reset={recorder.undo} />
    <h2>{bassOnly
      ? (clip ? 'Which bass note fits the target?' : 'What’s the bass of the last chord?')
      : (clip ? 'Which chord fits the target?' : 'Which chord did you hear last?')}</h2>
    {!clip && <p>IV → V7 → I sets the key. Identify {bassOnly ? 'the bass of the fourth chord' : 'the fourth chord'}.</p>}
    {clip && <p>{item.name} · Bar {item.bar}, slot {item.slot} · {clip.target.toFixed(2)}s</p>}
    <div className="ear-player">
      {clip && item.clip ? <>
        <div className="ear-player-row clip-controls">
          <button aria-keyshortcuts="Space" className="ear-play" disabled={locked && position === undefined} onClick={() => position !== undefined || loading ? stop() : play()}>
            {loading ? 'Cancel' : position !== undefined ? 'Stop' : heard ? 'Replay' : 'Play'}
          </button>
          <span>1 = {KEYS[key]}</span>
          <button className="ear-text-button" aria-pressed={loop} disabled={loading || firstListen}
            onClick={() => adjust(padding, !loop)}>Loop</button>
          <button className="ear-text-button" disabled={loading} onClick={() => adjust(defaultContext)}>Reset</button>
        </div>
        <ClipTimeline clip={clip} duration={item.clip.duration} padding={padding} position={position}
          disabled={loading || firstListen} change={adjust} seek={time => void play(undefined, time)} />
      </> : <div className="ear-player-row">
        <button aria-keyshortcuts="Space" className="ear-play" disabled={loading || locked} onClick={() => play()}>{loading ? 'Loading…' : heard ? 'Replay' : 'Play'}</button>
        <span>1 = {KEYS[key]} · Piano</span>
        <button className="ear-text-button" onClick={stop}>Stop</button>
      </div>}
    </div>
    {error && <p className="ear-error" role="alert">{error}</p>}
    <div className="ear-answers">{options.map((choice, i) => {
      const selected = choice === answer
      const result = !answer ? '' : choice === target ? 'correct' : selected ? 'wrong' : ''
      return <button key={i} aria-keyshortcuts={String(i + 1)} className={'ear-answer ' + result}
        disabled={!heard || loading} onClick={() => {
          if (answer) return void play(comparisonPitches(choice))
          stop()
          onGrade(choice, () => { stop(); setAnswer(choice) })
        }}>
        <strong>{label(choice)}</strong>
        <span>
          {selected && 'Your answer · '}{bassOnly ? noteName(bass(choice), key) : chordLabel(choice, 'letters', key)}
          {answer && (result === 'correct' ? ' ✓ ▶' : result === 'wrong' ? ' ✗ ▶' : ' ▶')}
        </span>
      </button>
    })}</div>
    {answer ? <>
      {onReset && <ResetAnswerButton reset={() => {
        stop()
        setAnswer(undefined)
        onReset()
      }} />}
      <div role="status" className={'ear-feedback' + (answer === target ? '' : ' missed')}>
        <h3>{answer === target ? 'Correct' : 'Answer · ' + label(target)}</h3>
        <AnswerPiano onPlay={pitch => play([pitch])} label={clip ? 'Piano comparison' : 'Target voicing'}
          pitches={clip ? comparisonPitches(target) : targetPitches} />
        <p>{cue(question)} Tap either {bassOnly ? 'note' : 'chord'} to compare on piano, then replay.</p>
        <p>{!clip && item.name + ' · Bar ' + item.bar + ' · '}
          {mode !== 'Transfer' && 'Earlier transcription ' + degrees(item.entry) + ' · '}
          Reference {degrees(item.reference)}</p>
      </div>
      <button aria-keyshortcuts="Enter" className="ear-primary" onClick={onNext}>{last ? 'See results' : 'Next question'}</button>
    </> : error && <button className="ear-text-button" onClick={onNext}>Skip without scoring</button>}
  </>
}

export default function MistakeQuiz({ bassSeven = false, initial }: { bassSeven?: boolean; initial?: SavedSettings<'my-mistakes'> }) {
  const [items, setItems] = useState<Mistake[]>()
  const [library, setLibrary] = useState<TransferSources>([])
  const [sources, setSources] = useState(initial?.sources ?? [])
  const [reviewSeen, setReviewSeen] = useState(initial?.reviewSeen ?? false)
  const [retry, setRetry] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [selectedMode, setMode] = useState<Mode | undefined>(initial?.mode)
  const mode = selectedMode ?? (items?.some(item => item.clip) ? 'Recordings' : 'Piano')
  const [padding, setPadding] = useState(initial?.padding ?? defaultContext)
  const [group, setGroup] = useState<Group>(initial?.group ?? 'Root pairs')
  const [focus, setFocus] = useState(initial?.focus ?? '')
  const [round, setRound] = useState<Question[]>([])
  const [index, setIndex] = useState(0)
  const [results, setResults] = useState<boolean[]>([])
  const recorder = useRecorder()
  const { history } = useContext(Results)
  const stats = totals(history)
  const transfer = mode === 'Transfer'
  const ready = !!history.milestones
  const clips = transferPool(library, sources, history.results, reviewSeen)
  const skill = transfer ? transferTasks[group === 'Different bass' ? group : 'Root pairs'] : group
  const resume = useEffectEvent((loaded: Mistake[]) => {
    if (initial && initial.mode !== 'Transfer') setRound(makeRound(loaded, initial.mode, stats, initial.group, initial.focus))
  })

  useEffect(() => {
    const controller = new AbortController()
    loadLibrary(controller.signal).then(({ charts }) => {
      if (controller.signal.aborted) return
      const loaded = mistakes(charts)
      if (bassSeven) {
        const matches = loaded.filter(item => item.tags['Same bass'].includes('Bass 7'))
        if (matches.length) {
          setGroup('Same bass')
          setFocus('Bass 7')
          if (!matches.some(item => item.clip)) setMode('Piano')
        }
      }
      const recordings = transferSources(charts)
      setSources(previous => previous.filter(id => recordings.some(chart => chart.id === id)))
      setLibrary(recordings)
      setItems(loaded)
      resume(loaded)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [attempt, bassSeven])

  const available = practicePool(items ?? [], mode, group)
  const pool = focus ? practicePool(available, mode, group, focus) : available
  const count = mode === 'Piano' ? 12 : Math.min(12, pool.length)
  const newRound = () => start(transfer ? transferRound(clips, group)
    : makeRound(items ?? [], mode, stats, group, focus))
  const question = round[index]
  const missed = round.filter((_, i) => results[i] === false)
  const score = results.filter(Boolean).length
  const answered = score + missed.length

  const queue = useContext(QueueContext)
  const finished = useRef(false)
  const queueComplete = queue.active && initial?.mode === 'Transfer' && transfer && !retry &&
    group === initial.group && reviewSeen === !!initial.reviewSeen &&
    sources.length === initial.sources?.length && sources.every(id => initial.sources?.includes(id)) &&
    round.length > 0 && index === round.length && answered === round.length
  useEffect(() => {
    if (!queueComplete || queue.busy || finished.current) return
    finished.current = true
    queue.finish()
  }, [queueComplete, queue])

  function advance() {
    recorder.next()
    setIndex(index + 1)
  }
  useAutoAdvance(results[index] === true, advance)

  function start(next: Question[], retrying = false) {
    setRetry(retrying)
    recorder.reset()
    setIndex(0)
    setResults([])
    setRound(next)
  }

  function grade(choice: Chord, commit: () => void) {
    const settings = { mode, group, focus, padding, ...(transfer && { sources, reviewSeen: reviewSeen || retry }) }
    recorder.record(index, mistakeAnswer(settings, question, choice), () => {
      commit()
      const next = results.slice()
      next[index] = choice === question.target
      setResults(next)
    })
  }

  const choosing = items && !round.length
  return <QuizPage title="My Mistakes"
    controls={choosing ? <div className="mistake-modes" role="group" aria-label="Audio source">
      {(['Piano', 'Recordings', 'Transfer'] as const).map(m =>
        <button key={m} aria-pressed={m === mode} onClick={() => {
          setMode(m)
          setFocus('')
          if (m === 'Transfer' && group !== 'Different bass') setGroup('Root pairs')
        }}>{m}</button>)}
    </div> : !!round.length && <button className="ear-text-button" onClick={() => start([])}>Change practice</button>}
    summary={skill}
    setup={choosing && (transfer
      ? <TransferOptions group={group} change={setGroup} review={reviewSeen} setReview={setReviewSeen} />
      : <>
      <h3>Listening skill</h3>
      <div className="mistake-groups" role="group" aria-label="Listening skill">
        {groups.map(g => <button key={g} aria-pressed={group === g} onClick={() => { setGroup(g); setFocus('') }}>
          {g} <span>{practicePool(items, mode, g).length}</span>
        </button>)}
      </div>
      <p>{items.length} major mistakes across {new Set(items.map(m => m.chart)).size} charts. Unknowns and blanks are excluded.</p>
    </>)}>
      {failed ? <p>Couldn’t load your transcriptions. <button className="ear-text-button" onClick={() => { setFailed(false); setAttempt(attempt + 1) }}>Retry</button></p>
        : !items ? <p>Reading your transcriptions…</p>
        : transfer && !round.length ? <TransferSetup library={library} sources={sources} setSources={setSources}
          review={reviewSeen} ready={ready} count={clips.pool.length} start={newRound} group={group} padding={padding} />
        : !transfer && !items.length ? <p>No comparable major mistakes yet. <a href="#transcription">Open Transcription</a> to practice a chart with a hidden reference.</p>
        : !round.length ? <>
          <h2>{group}</h2>
          <p>{descriptions[group]}</p>
          {pool.length ? <>
            <h3>Choose a focus</h3>
            <div className="mistake-list" key={group + mode}>
              <div><span>Focus</span><span>Misses</span><span>Songs</span><span>Quiz score</span></div>
              <button aria-pressed={!focus} onClick={() => setFocus('')}>All</button>
              {rankedTags(available, group).map(({ tag, count, songs }) => {
                const stat = stats[scoreKey(mode, group, tag)]
                return <button key={tag} aria-pressed={focus === tag} onClick={() => setFocus(tag)}>
                  <strong>{tag}</strong><span>{count}</span><span>{songs}</span><span>{stat ? stat.correct + ' / ' + stat.attempts : '—'}</span>
                </button>
              })}
            </div>
            <button className="ear-primary" onClick={newRound}>
              Start {focus || 'mixed practice'} · {count} {count === 1 ? 'question' : 'questions'}
            </button>
            <p>Mixed practice favors patterns that appear in several songs and gives you fewer questions on skills you’ve mastered.</p>
          </> : <p>No matching {mode === 'Recordings' ? 'recordings' : 'mistakes'} for this skill yet. Choose another skill in Setup.</p>}
        </> : question ? <>
          <ProgressBar index={index} total={round.length} completed={index + Number(results[index] !== undefined)} score={score + ' correct'} />
          <div className="quiz-caption">{mode} · {skill}{transfer && (reviewSeen || retry ? ' · Review' : ' · Unseen')}</div>
          <Prompt key={index} autoPlay={index > 0} group={group} padding={padding} setPadding={setPadding} question={question} mode={mode}
            recorder={recorder} index={index} onGrade={grade} onNext={advance} last={index === round.length - 1}
            onReset={() => {
              recorder.undo()
              setResults(results.slice(0, index))
            }} />
        </> : <>
          <h2>Round complete</h2>
          <div className="ear-score">{score} / {answered}</div>
          {queueComplete && <QueuedNext />}
          {answered < round.length && <p>{round.length - answered} skipped</p>}
          {transfer && <ol>{round.map(({ item, target }, i) =>
            <li key={i}>{item.name} · Bar {item.bar}, slot {item.slot} · {results[i] === undefined ? 'Skipped'
              : (results[i] ? '✓ ' : '✗ ') + (group === 'Different bass' ? degreeName(bass(target)) : degrees(target))}</li>)}</ol>}
          {!!missed.length && <button className="ear-primary" onClick={() => start(shuffled(missed).map(q => ({ ...q, options: shuffled(q.options) })), true)}>Retry missed questions ({missed.length})</button>}
          {transfer && !clips.pool.length
            ? <button className="ear-primary" aria-keyshortcuts={queueComplete ? undefined : 'Enter'} onClick={() => start([])}>Choose more recordings</button>
            : <NewRoundButton enter={!queueComplete} secondary={missed.length > 0} start={newRound} />}
        </>}
  </QuizPage>
}
