import QuizPage from './QuizPage'
import { colorAnswer } from './results/answers'
import { ModePicker, RoundProgress, RoundResults, type Mode } from './PracticeControls'
import { Results } from './results/useResults'
import type { QuizResult } from './results/schema'
import { useContext, useMemo, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { Instrument } from '../data/samples'
import { useInstrument } from './useInstrument'
import DominantListen from './DominantListen'
import { usePlayback, useRound } from './usePractice'
import { KEYS, noteName } from '../transcription/model'
import { shuffled } from './shuffle'
import { cadences, contexts, destinations, homeKey, progression, isMinor, isSecondary, resolutions, targetIndex, targetRoot, usesHome, colors, grade, lessons, notes, phrase, questions, resolution, toggle, tones, type Color, type Question, type Settings } from './dominantVoicings'

const defaults: Settings = { pool: ['9'], plain: true, combine: false, randomRoot: false, vary: false, arpeggio: false, context: 'isolated', quality: 'both', destinations: [...destinations] }

function previousSetups(results: QuizResult[], favorites: string[]) {
  const sessionsBySetup = new Map<string, Set<string>>()
  const starred = new Set(favorites)
  const setups = []
  for (const result of results.filter(r => r.quizId === 'dominant-colors')
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))) {
    if (result.retryOf) continue
    const { instrument, ...settings } = result.data.settings
    const { pool, plain, combine, randomRoot, vary, arpeggio, context, quality } = settings
    const options = cadences(settings)
    if (!options.length || (pool.length === 1 && !plain)) continue
    const key = JSON.stringify([instrument, [...pool].sort(), plain, combine, randomRoot, vary,
      arpeggio, context, [...options].sort()])
    const previous = sessionsBySetup.get(key)
    if (previous) {
      previous.add(result.sessionId)
      continue
    }
    const sessions = new Set([result.sessionId])
    sessionsBySetup.set(key, sessions)

    // Results store the colors, not the lesson index. Prefer the contextual lesson for ii–V–I.
    const matches = lessons.filter(l => l.plain === plain && l.pool.length === pool.length
      && l.pool.every(c => pool.includes(c)))
    const preset = matches.find(l => !!l.context === (context === 'tonic')) ?? matches.find(l => !l.context)
    const lesson = preset ? lessons.indexOf(preset) : -1
    const title = lessons[lesson]?.name ?? [...(plain ? ['Plain 7'] : []), ...pool].join(', ')
    const detail = [instrument, randomRoot && (usesHome(context) ? 'Random keys' : 'Random roots'),
      vary && 'Varied voicings', combine && 'Combine colors', arpeggio && 'Arpeggio',
      context !== 'isolated' && resolutions[quality],
      usesHome(context) && options.filter(isSecondary).map(d => 'V/' + d).join(', ')]
    setups.push({ key, sessions, favorite: starred.has(key), instrument, settings, lesson, title, detail: detail.filter(Boolean).join(' · ') })
  }
  return setups.sort((a, b) => Number(b.favorite) - Number(a.favorite))
}

function label(selection: Color[]) {
  return selection.length ? selection.join(' + ') : 'Plain 7'
}

export default function DominantColors() {
  const { instrument, instrumentSelect, changeInstrument } = useInstrument()
  const { history, favorites, changeFavorite, savingFavorite, favoriteError } = useContext(Results)
  const [limit, setLimit] = useState(3)
  const [mode, setMode] = useState<Mode>('Explore')
  const setups = useMemo(() => mode === 'Explore' ? previousSetups(history.results, favorites) : [], [history.results, favorites, mode])
  const visible = Math.max(limit, setups.filter(s => s.favorite).length)
  const [settings, setSettings] = useState(defaults)
  const [lesson, setLesson] = useState(0)
  const [selection, setSelection] = useState<Color[]>([settings.pool[0]])
  const [restart, setRestart] = useState(0)

  function configure(next: Settings, index: number) {
    // Retain the other resolution family's selections when switching filters.
    if (!cadences({ ...next, context: 'secondary' }).length) {
      next = { ...next, destinations: [...next.destinations, ...destinations.filter(d => isMinor(d) === (next.quality === 'minor'))] }
    }
    setSettings(next)
    setLesson(index)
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

  return <QuizPage title="Dominant Colors"
    summary={(lessons[lesson]?.name ?? 'Custom colors') + ' · ' + instrument}
    controls={<ModePicker mode={mode} onChange={setMode} />}
    shortcut={setups.length > 0 && <section className="dc-previous">
      <h3>Previous setups</h3>
      {favoriteError && <p role="alert">{favoriteError}</p>}
      {setups.slice(0, visible).map(setup => <div className="dc-setup-row" key={setup.key}>
        <button className="dc-restart" onClick={() => {
          configure(setup.settings, setup.lesson)
          changeInstrument(setup.instrument)
          setSelection([setup.settings.pool[0]])
          setRestart(n => n + 1)
          setMode('Practice')
        }}>
          <strong>{setup.title} · {contexts[setup.settings.context]}</strong>
          <span>{setup.detail}</span>
          <span>{setup.sessions.size} {setup.sessions.size === 1 ? 'round' : 'rounds'}</span>
        </button>
        <button className="dc-favorite" aria-pressed={setup.favorite} disabled={savingFavorite}
          aria-label={`Favorite ${setup.title} · ${contexts[setup.settings.context]} · ${setup.detail}`}
          title={setup.favorite ? 'Remove from favorites' : 'Add to favorites'}
          onClick={() => changeFavorite(setup.key, !setup.favorite)}>
          <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor"
            strokeWidth="1.7" strokeLinejoin="round" fill={setup.favorite ? 'currentColor' : 'none'}>
            <path d="M12 2 15 8.5 22 9.4 17 14.3 18.2 21.4 12 18 5.8 21.4 7 14.3 2 9.4 9 8.5Z" />
          </svg>
        </button>
      </div>)}
      {setups.length > visible && <button className="ear-text-button" onClick={() => setLimit(visible + 5)}>Show older setups</button>}
    </section>}
    setup={<>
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
      </div>
      <details className="dc-options">
        <summary>Configuration</summary>
        <div className="dc-fields">
          <label>Context<select value={settings.context} onChange={e => update({ context: e.target.value as Settings['context'] })}>
            {Object.entries(contexts).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
          </select></label>
          {instrumentSelect}
        </div>
        <h3>Available colors</h3>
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
    </>}>
      {mode === 'Listen' && <DominantListen instrument={instrument} settings={settings} />}
      <Session instrument={instrument} key={JSON.stringify([restart, settings])} settings={settings} mode={mode} selection={selection} setSelection={setSelection} />
  </QuizPage>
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
  const session = useRound<Question, Color[]>(() => questions(settings), (q, a) => grade(q.answer, a).score)
  const { round, index, heard, target, guess } = session
  const [draft, setDraft] = useState<Color[] | null>(null)
  const { play: perform, stop, loading, error } = usePlayback(instrument, mode)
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

  function playTarget(choice: Color[], q: Question, action: 'listen' | 'question' = 'listen') {
    return play(phrase(choice, q), action, [targetIndex(q.cadence)], isSecondary(q.cadence))
  }

  async function play(chords: number[][], action: 'listen' | 'question' | 'layer' = 'listen', targets = chords.map((_, i) => i), fixedPulse = false) {
    const played = await perform(player => action === 'layer'
      ? player.playOverChord(base, extra)
      : player.playPhrase(chords, settings.arpeggio ? targets : [], fixedPulse))
    if (action === 'question' && played) session.played()
  }

  function start(order?: Question[]) {
    stop()
    session.start(order)
    setDraft(null)
  }

  function advance() {
    const next = session.advance()
    setDraft(null)
    if (next) void playTarget(next.answer, next, 'question')
    else stop()
  }

  function submit(choice: Color[]) {
    const { score: credit } = grade(target.answer, choice)
    session.record(index, colorAnswer(settings, instrument, target, choice))
    session.submit(choice)
    if (credit < 1) void play([notes(choice, target).full, notes(target.answer, target).full])
  }

  if (mode === 'Listen') return null
  return <>
    {error && <p className="ear-error" role="alert">{error}</p>}
    {mode === 'Explore' ? <>
      <h2>{KEYS[root]}7{selection.length > 0 && <span className="chord-color"> {label(selection)}</span>}</h2>
      {cadence !== 'isolated' && <Progression example={example} />}
      {options.length > 1 && <>
        <h3>Resolution</h3>
        <div className="mistake-groups">
          {options.map((c, i) => <button key={c} aria-pressed={i === position} disabled={loading} onClick={() => {
            stop()
            setPosition(i)
          }}>{c === 'isolated' ? 'Isolated' : c === 'I' ? 'Major (V/I)' : c === 'i' ? 'Minor (V/i)' : 'V/' + c}</button>)}
        </div>
      </>}
      <h3>Chord colors</h3>
      <p>{multi ? 'Layer one color from each family.' : 'Select a color to hear it. Select it again to remove it.'}</p>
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
      <h3>Compare sounds</h3>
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
      {selection.length > 0 && <div className="listening-tip">
        {selection.map(c => <p key={c}><strong>{c}</strong> · {tones[c].hint}</p>)}
        <p>Play the base, sing the color, then check it with “Color only”.</p>
      </div>}
    </> : target ? <div className="dc-practice" ref={practice}>
      <RoundProgress session={session} loading={loading} restart={() => start()} />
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
      <RoundResults session={session} restart={start}>
        {multi && <p>Partial credit counts the colors you heard divided by all distinct colors in your answer and the target.</p>}
      </RoundResults>
    </div>}
    {mode === 'Practice' && result && !correct && target.answer.map(c => <p key={c}>{c} · {tones[c].hint}</p>)}
  </>
}
