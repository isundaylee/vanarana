import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { samples, type Instrument } from '../data/samples'
import { useInstrument } from './useInstrument'
import DominantListen from './DominantListen'
import { ChordPlayer } from '../transcription/player'
import { KEYS, noteName } from '../transcription/model'
import { shuffled } from './shuffle'
import { cadences, contexts, destinations, homeKey, progression, isMinor, isSecondary, resolutions, targetIndex, targetRoot, usesHome, colors, grade, lessons, notes, phrase, questions, resolution, toggle, tones, type Color, type Question, type Settings } from './dominantVoicings'

const defaults: Settings = { pool: ['9'], plain: true, combine: false, randomRoot: false, vary: false, arpeggio: false, context: 'isolated', quality: 'both', destinations: [...destinations] }
const modes = ['Explore', 'Practice', 'Listen'] as const
type Mode = typeof modes[number]

const practiceKey = 'vanarana.dominantColors.practice.v1'
type PracticeSetup = { lesson: number; settings: Settings }

function loadPractice(): PracticeSetup | null {
  try {
    const saved: PracticeSetup | null = JSON.parse(window.localStorage.getItem(practiceKey) ?? 'null')
    if (!saved) return null
    const { lesson, settings } = saved
    // Upgrade the old Play ii–V–I checkbox while preserving the saved colors.
    if (typeof settings.context === 'boolean') {
      const enabled = settings.context
      settings.context = enabled ? 'tonic' : 'isolated'
      settings.quality = enabled ? 'major' : 'both'
      settings.destinations = [...destinations]
    }
    const { pool, plain, combine, randomRoot, vary, arpeggio = false, context, quality } = settings
    if (!Number.isInteger(lesson) || lesson < -1 || lesson >= lessons.length ||
        !Array.isArray(pool) || !pool.length || new Set(pool).size !== pool.length ||
        !pool.every(c => colors.includes(c)) || (pool.length === 1 && !plain) ||
        !Object.hasOwn(contexts, context) || !Object.hasOwn(resolutions, quality) ||
        !Array.isArray(settings.destinations) ||
        !settings.destinations.length || !settings.destinations.every(d => destinations.includes(d)) ||
        !cadences(settings).length || ![plain, combine, randomRoot, vary, arpeggio].every(flag => typeof flag === 'boolean')) return null
    return { lesson, settings: { pool, plain, combine, randomRoot, vary, arpeggio, context, quality, destinations: settings.destinations } }
  } catch {
    return null
  }
}

function label(selection: Color[]) {
  return selection.length ? selection.join(' + ') : 'Plain 7'
}

export default function DominantColors() {
  const { instrument, instrumentSelect } = useInstrument()
  const [mode, setMode] = useState<Mode>('Explore')
  const [lastPractice, setLastPractice] = useState(loadPractice)
  const [settings, setSettings] = useState(lastPractice?.settings ?? defaults)
  const [lesson, setLesson] = useState(lastPractice?.lesson ?? 0)
  const [selection, setSelection] = useState<Color[]>([settings.pool[0]])
  const [restart, setRestart] = useState(0)

  function remember(setup: PracticeSetup) {
    setLastPractice(setup)
    try {
      window.localStorage.setItem(practiceKey, JSON.stringify(setup))
    } catch {
      // The shortcut still works for this visit when browser storage is unavailable.
    }
  }

  function configure(next: Settings, index: number) {
    // Retain the other resolution family's selections when switching filters.
    if (!cadences({ ...next, context: 'secondary' }).length) {
      next = { ...next, destinations: [...next.destinations, ...destinations.filter(d => isMinor(d) === (next.quality === 'minor'))] }
    }
    setSettings(next)
    setLesson(index)
    if (mode === 'Practice') remember({ settings: next, lesson: index })
  }

  const byKey = usesHome(settings.context)
  const available = destinations.filter(d => settings.quality === 'both' || isMinor(d) === (settings.quality === 'minor'))
  const activeDestinations = available.filter(d => settings.destinations.includes(d))
  function update(change: Partial<Settings>) {
    const next = { ...settings, ...change }
    if (next.pool.length === 1) next.plain = true
    const kept = selection.filter(c => next.pool.includes(c))
    if (!kept.length && selection.length) kept.push(next.pool[0])
    setSelection(next.combine ? kept : kept.slice(0, 1))
    configure(next, change.pool || change.plain !== undefined ? -1 : lesson)
  }

  return <>
    <nav className="quiz-breadcrumb" aria-label="Quiz breadcrumb">
      <a href="#quizzes">← All quizzes</a> / Ear training / <span aria-current="page">Dominant Colors</span>
    </nav>
    <main className="ear-training piano-quiz dominant">
      <h1>Dominant Colors</h1>
      <div className="mistake-modes">
        {modes.map(m => <button key={m} aria-pressed={mode === m} onClick={() => {
          if (m === 'Practice') remember({ settings, lesson })
          setMode(m)
        }}>{m}</button>)}
      </div>
      {mode === 'Explore' && lastPractice && <button className="dc-restart" onClick={() => {
        configure(lastPractice.settings, lastPractice.lesson)
        setSelection([lastPractice.settings.pool[0]])
        setRestart(n => n + 1)
        setMode('Practice')
      }}>
        <strong>Restart last practice</strong>
        <span>{lessons[lastPractice.lesson]?.name ?? label(lastPractice.settings.pool)} · {usesHome(lastPractice.settings.context) ? contexts[lastPractice.settings.context] : lastPractice.settings.randomRoot ? 'Random roots' : 'C'}</span>
      </button>}
      <div className="dc-fields">
        <label>Lesson<select value={lesson} onChange={e => {
          const index = Number(e.target.value)
          const { pool, plain, combine, context } = lessons[index]
          configure({ ...settings, pool, plain, combine: !!combine, context: context ? 'tonic' : settings.context }, index)
          setSelection([pool[0]])
        }}>
          {lesson === -1 && <option value={-1} disabled>Custom colors</option>}
          {lessons.map((l, i) => <option key={l.name} value={i}>{i + 1}. {l.name}</option>)}
        </select></label>
        <label>Context<select value={settings.context} onChange={e => update({ context: e.target.value as Settings['context'] })}>
          {Object.entries(contexts).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select></label>
        {instrumentSelect}
      </div>
      <details className="dc-options">
        <summary>Settings · {settings.plain && '7 · '}{settings.pool.join(' · ')}{settings.combine && ' · Mix'}{settings.arpeggio && ' · Arpeggio'}{settings.randomRoot ? byKey ? ' · Random keys' : ' · Random roots' : byKey ? ' · Home C' : ' · Root C'}</summary>
        <div className="mistake-groups">
          <button aria-pressed={settings.plain} disabled={settings.pool.length === 1} onClick={() => update({ plain: !settings.plain })}>Plain 7</button>
          {colors.map(c => <button key={c} aria-pressed={settings.pool.includes(c)}
            disabled={settings.pool.length === 1 && settings.pool.includes(c)}
            onClick={() => update({ pool: colors.filter(t => t === c ? !settings.pool.includes(t) : settings.pool.includes(t)) })}>{c}</button>)}
        </div>
        <div className="dc-checks">
          {([['randomRoot', byKey ? 'Random keys' : 'Random roots'], ['vary', 'Vary voicings'], ['combine', 'Combine colors']] as const)
            .map(([key, title]) => <label key={key}><input type="checkbox" checked={settings[key]}
              onChange={() => update({ [key]: !settings[key] })} />{title}</label>)}
        </div>
        <div className="dc-context">
          <label>Playback<select value={settings.arpeggio ? 'arpeggio' : 'block'} onChange={e => update({ arpeggio: e.target.value === 'arpeggio' })}>
            <option value="block">Block</option>
            <option value="arpeggio">Arpeggio</option>
          </select></label>
          {settings.context !== 'isolated' && <label>Resolution<select value={settings.quality} onChange={e => update({ quality: e.target.value as Settings['quality'] })}>
            {Object.entries(resolutions).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
          </select></label>}
        </div>
        {byKey && <>
          <p>Secondary destinations in the home major key. The home ii–V–I starts on beat 1. Listen for the second ii–V–I on beats 5–7.</p>
          <div className="mistake-groups">
            {available.map(d => {
              const active = settings.destinations.includes(d)
              return <button key={d} aria-pressed={active} disabled={active && activeDestinations.length === 1}
                onClick={() => update({ destinations: active ? settings.destinations.filter(c => c !== d) : [...settings.destinations, d] })}>V/{d}</button>
            })}
          </div>
        </>}
        <p>Choose colors from different families to combine them. Changing settings starts a fresh {mode === 'Listen' ? 'mix' : 'round'}.</p>
      </details>
      {mode === 'Listen' && <DominantListen instrument={instrument} settings={settings} />}
      <Session instrument={instrument} key={JSON.stringify([restart, settings])} settings={settings} mode={mode} selection={selection} setSelection={setSelection} />
    </main>
  </>
}

function Progression({ example }: { example: Question }) {
  const home = homeKey(example)
  return <p className="dc-progression">{progression([], example).map(({ pitches, suffix, target }, i) => {
    const step = (pitches[0] - home) % 12
    const name = noteName(step, home, step === 6 ? 3 : undefined) + suffix
    return <span key={i}>{i > 0 && ' → '}{target ? <strong>{name}</strong> : name}</span>
  })}</p>
}

function Session({ instrument, settings, mode, selection, setSelection }: {
  instrument: Instrument; settings: Settings; mode: Mode; selection: Color[]; setSelection: (value: Color[]) => void
}) {
  const { pool, context, plain, combine, vary } = settings
  const options = cadences(settings)
  const [position, setPosition] = useState(0)
  const cadence = options[position]
  const [key, setKey] = useState(0)
  const root = targetRoot(settings, cadence, key)
  const multi = combine && new Set(pool.map(c => tones[c].family)).size > 1
  const [voicing, setVoicing] = useState(0)
  const [round, setRound] = useState(() => questions(settings))
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Color[][]>([])
  const [draft, setDraft] = useState<Color[] | null>(null)
  const [heard, setHeard] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const player = useRef<ChordPlayer | null>(null)
  const target = round[index]
  const guess = answers[index]
  const result = guess && grade(target.answer, guess)
  const correct = result?.score === 1
  const practice = useRef<HTMLDivElement>(null)
  const review = useRef<HTMLDivElement>(null)
  const autoAdvance = useEffectEvent(advance)
  useEffect(() => {
    if (mode !== 'Practice' || !correct) return
    const timer = setTimeout(autoAdvance, 750)
    return () => clearTimeout(timer)
  }, [mode, correct, index])

  // Keep the controls together when feedback appears or the next question loads.
  useLayoutEffect(() => {
    if (mode === 'Practice' && (heard || index > 0) && !correct) {
      const controls = review.current ?? practice.current
      controls?.scrollIntoView?.({ block: 'nearest' })
    }
  }, [mode, heard, index, guess, correct])

  const scores = answers.map((a, i) => grade(round[i].answer, a).score)
  const score = Number(scores.reduce((sum, n) => sum + n, 0).toFixed(2))
  const missed = round.filter((_, i) => scores[i] < 1)
  const example = { root, voicing, answer: selection, cadence }
  const { base, extra, full } = notes(selection, example)
  const single = selection.length === 1 ? selection[0] : null
  const landing = single && tones[single].landing

  function pitchName(n: number) {
    const color = selection[extra.indexOf(n)]
    if (color) return noteName(tones[color].step, root, tones[color].family - 8)
    const interval = (n - base[0]) % 12
    return noteName(interval, root, interval === 10 ? 6 : interval === 4 ? 2 : 0)
  }

  useEffect(() => {
    if (mode === 'Listen') return
    const chordPlayer = new ChordPlayer(samples, instrument)
    player.current = chordPlayer
    return () => { chordPlayer.dispose(); player.current = null }
  }, [mode, instrument])

  function playTarget(choice: Color[], q: Question, action: 'listen' | 'question' = 'listen') {
    return play(phrase(choice, q), action, [targetIndex(q.cadence)], isSecondary(q.cadence))
  }

  async function play(chords: number[][], action: 'listen' | 'question' | 'layer' = 'listen', targets = chords.map((_, i) => i), fixedPulse = false) {
    const chordPlayer = player.current
    if (!chordPlayer) return
    setError('')
    setLoading(true)
    try {
      if (action === 'layer') await chordPlayer.playOverChord(base, extra)
      else await chordPlayer.playPhrase(chords, settings.arpeggio ? targets : [], fixedPulse)
      if (action === 'question' && chordPlayer === player.current) setHeard(true)
    } catch (e) {
      if (chordPlayer === player.current) setError(e instanceof Error ? e.message : 'Could not play the chord.')
    } finally {
      setLoading(false)
    }
  }

  function start(order: Question[]) {
    player.current?.stop()
    setRound(order)
    setIndex(0)
    setAnswers([])
    setDraft(null)
    setHeard(false)
    setError('')
  }

  function advance() {
    const next = round[index + 1]
    setIndex(index + 1)
    setDraft(null)
    setHeard(false)
    setError('')
    if (next) void playTarget(next.answer, next, 'question')
    else player.current?.stop()
  }

  function submit(choice: Color[]) {
    const { score: credit } = grade(target.answer, choice)
    setAnswers([...answers, choice])
    if (credit < 1) void play([notes(choice, target).full, notes(target.answer, target).full])
  }

  if (mode === 'Listen') return null
  return <>
    {error && <p className="ear-error" role="alert">{error}</p>}
    {mode === 'Explore' ? <>
      <h2>{KEYS[root]}7{selection.length > 0 && ' · ' + label(selection)}</h2>
      {options.length > 1 && <div className="mistake-groups">
        {options.map((c, i) => <button key={c} aria-pressed={i === position} disabled={loading} onClick={() => {
          player.current?.stop()
          setPosition(i)
        }}>{c === 'isolated' ? 'Isolated' : 'V/' + c}</button>)}
      </div>}
      {cadence !== 'isolated' && <Progression example={example} />}
      <p>{multi ? 'Layer one color from each family.' : 'Tap a color to add or remove it.'}</p>
      <div className="mistake-groups">
        {pool.map(c => <button key={c} disabled={loading} aria-pressed={selection.includes(c)} onClick={() => {
          const next = toggle(selection, c, multi)
          setSelection(next)
          void playTarget(next, example)
        }}>{c} <span>{noteName(tones[c].step, root, tones[c].family - 8)}</span></button>)}
      </div>
      <div className="ear-player ear-player-row">
        <button className="ear-play" disabled={loading} onClick={() => playTarget(selection, example)}>
          {loading ? 'Loading…' : cadence === 'isolated' ? 'Play chord' : 'Play progression'}
        </button>
        <span>{full.map(pitchName).join(' · ')}</span>
      </div>
      <div className="dc-actions">
        <button disabled={loading} onClick={() => play([base])}>Base only</button>
        <button disabled={loading || !extra.length} onClick={() => play([[...extra].sort((a, b) => a - b)])}>Color only</button>
        <button disabled={loading || !extra.length} onClick={() => play([], 'layer')}>Add & remove</button>
      </div>
      {single && landing !== null && <button className="ear-text-button" disabled={loading}
        onClick={() => play([extra, [resolution(single, extra[0])]])}>
        ▶ Hear {pitchName(extra[0])} resolve to {noteName(landing, root)}
      </button>}
      {settings.randomRoot && <button className="ear-text-button" disabled={loading} onClick={() => {
        const next = shuffled(KEYS.map((_, i) => i).filter(i => i !== key))[0]
        setKey(next)
        void playTarget(selection, { ...example, root: targetRoot(settings, cadence, next) })
      }}>{usesHome(context) ? 'Change key' : 'Change root'}</button>}
      {vary && <button className="ear-text-button" disabled={loading} onClick={() => {
        const next = (voicing + 1) % 4
        setVoicing(next)
        void playTarget(selection, { ...example, voicing: next })
      }}>Change voicing · {voicing + 1} / 4</button>}
      {selection.map(c => <p key={c}><strong>{c}</strong> · {tones[c].hint}</p>)}
      {selection.length > 0 && <p>Play the base, sing the color, then check it with “Color only”.</p>}
    </> : target ? <div className="dc-practice" ref={practice}>
      <div className="ear-meta"><span>Question {index + 1} / {round.length}</span><span>{score} points</span>
        <button className="ear-text-button" disabled={loading} onClick={() => start(questions(settings))}>Restart</button>
      </div>
      <div className="ear-progress"><div style={{ width: (answers.length / round.length) * 100 + '%' }} /></div>
      <h2 aria-live="polite">{correct ? '✓ Correct' : multi ? 'Which colors do you hear?' : 'Which sound do you hear?'}</h2>
      <div className="ear-player ear-player-row">
        <button className="ear-play" disabled={loading || correct} onClick={() => playTarget(target.answer, target, 'question')}>
          {loading ? 'Loading…' : heard ? 'Replay' : 'Play'}
        </button>
        <span>{target.cadence === 'isolated' ? 'Root' : isSecondary(target.cadence) ? 'Beat 6 ·' : 'Middle chord'} {KEYS[target.root]}</span>
      </div>
      {target.cadence !== 'isolated' && <Progression example={target} />}
      {multi && <p>Choose one or more colors, up to one per family.</p>}
      <div className="ear-answers piano-colors">
        {[...(plain ? [null] : []), ...pool].map(c => {
          const includes = (set: Color[]) => c ? set.includes(c) : !set.length
          const selected = !!draft && includes(draft)
          const state = !guess ? '' : includes(target.answer) ? 'correct' : includes(guess) ? 'wrong' : ''
          const choice = c ? [c] : []
          return <button key={c ?? 'plain'} className={'ear-answer ' + state} disabled={!heard || loading || correct}
            aria-pressed={multi && !guess ? selected : undefined} onClick={() => {
              if (guess) void play([notes(choice, target).full])
              else if (!multi) submit(choice)
              else if (!c) setDraft([])
              else {
                const next = toggle(draft ?? [], c, true)
                setDraft(next.length ? next : null)
              }
            }}><strong>{label(choice)}</strong>{guess && <span>{state === 'correct' ? '✓ ' : state === 'wrong' ? '✗ ' : ''}▶</span>}</button>
        })}
      </div>
      {multi && !guess && <button className="ear-primary" disabled={!draft || loading} onClick={() => draft && submit(draft)}>Check answer</button>}
      {result && !correct && <>
        <div role="status" className="ear-feedback missed">
          <h3>Answer · {label(target.answer)}</h3>
          <p>{result.heard.length > 0 && 'Heard ' + label(result.heard) + '. '}
            {result.missed.length > 0 && 'Missed ' + label(result.missed) + '. '}
            {result.added.length > 0 && 'Extra ' + label(result.added) + '. '}
            {guess.length === 0 && 'You chose plain 7.'}</p>
        </div>
        <div className="dc-review" ref={review}>
          <button className="ear-text-button" disabled={loading} onClick={() => play([notes(guess, target).full, notes(target.answer, target).full])}>▶ Your answer → target</button>
          <button className="ear-primary" disabled={loading} onClick={advance}>{index + 1 === round.length ? 'See results' : 'Play next'}</button>
        </div>
      </>}
    </div> : <div className="dc-practice" ref={practice}>
      <h2>Round complete</h2>
      <div className="ear-score">{score} / {round.length}</div>
      {multi && <p>Partial credit counts the colors you heard divided by all distinct colors in your answer and the target.</p>}
      {missed.length > 0 && <button className="ear-primary" onClick={() => start(shuffled(missed))}>Practice missed questions ({missed.length})</button>}
      <button className="ear-primary ear-secondary" onClick={() => start(questions(settings))}>New round</button>
    </div>}
    {mode === 'Practice' && result && !correct && target.answer.map(c => <p key={c}>{c} · {tones[c].hint}</p>)}
  </>
}
