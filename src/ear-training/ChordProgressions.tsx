import QueuedNext from './QueuedNext'
import { DURATION_SECONDS } from '../transcription/player'
import AnswerPiano from './AnswerPiano'
import type { SavedSettings } from './results/setups'
import PreviousSetups from './PreviousSetups'
import QuizPage from './QuizPage'
import { progressionAnswer } from './results/answers'
import { ModePicker, ResetAnswerButton, RoundProgress, RoundResults, type Mode } from './PracticeControls'
import { useLayoutEffect, useRef, useState } from 'react'
import type { Instrument } from '../data/samples'
import { KEYS } from '../transcription/model'
import ListeningMix from './ListeningMix'
import { approaches, arrivals, buildProgressionTrack, example, groups, lessonFor, lessons, questions, type Arrival, type Question, type Settings } from './progressions'
import { shuffled } from './shuffle'
import { useInstrument } from './useInstrument'
import { usePlayback, useRound } from './usePractice'

export default function ChordProgressions({ initial }: { initial?: SavedSettings<'chord-progressions'> }) {
  const { instrument, instrumentSelect, changeInstrument } = useInstrument(initial?.instrument)
  const [mode, setMode] = useState<Mode>(initial ? 'Practice' : 'Explore')
  const [settings, setSettings] = useState<Settings>(initial ?? lessons[0].settings)
  const [generation, setGeneration] = useState(0)
  const lesson = lessonFor(settings)
  const { pool, approach, key, predict, vary } = settings
  const group = Object.keys(groups).find(name => groups[name].join() === pool.join())
  const update = (changes: Partial<Settings>) => setSettings({ ...settings, ...changes })

  const homeSelect = <label>Home key<select value={key} onChange={e => update({ key: e.target.value === 'random' ? 'random' : Number(e.target.value) })}>
    {KEYS.map((name, i) => <option key={name} value={i}>{name} major</option>)}
    <option value="random">Random keys</option>
  </select></label>

  return <QuizPage title="Chord Progressions"
    summary={(lesson?.name ?? approaches[approach]) + ' · ' + instrument}
    controls={<ModePicker mode={mode} onChange={setMode} />}
    setup={<>
      <div className="dc-fields">
        <label>Lesson<select aria-label="Lesson" value={lesson?.id ?? ''}
          onChange={e => setSettings(lessons.find(l => l.id === e.target.value)!.settings)}>
          {!lesson && <option disabled value="">Custom</option>}
          {lessons.map(({ id, name }, i) => <option key={id} value={id}>{i + 1} · {name}</option>)}
        </select></label>
        {mode === 'Explore'
          ? homeSelect
          : <label>Exercise<select aria-label="Exercise" value={predict ? 'predict' : 'identify'} onChange={e => {
            const predict = e.target.value === 'predict'
            update({ predict, approach: predict && approach === 'direct' ? 'pair' : approach })
          }}>
            <option value="predict">Predict the destination</option><option value="identify">Identify the destination</option>
          </select></label>}
        <label>Approach<select aria-label="Approach" value={approach} onChange={e => {
          const next = e.target.value as Settings['approach']
          update({ approach: next, predict: next === 'direct' ? false : predict })
        }}>
          {Object.entries(approaches).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select></label>
        {instrumentSelect}
      </div>
      <details className="dc-options">
        <summary>Destinations & voicings</summary>
        <div className={mode === 'Explore' ? 'dc-fields' : 'dc-context'}>
          {mode !== 'Explore' && homeSelect}
          <label>Destinations<select value={group ?? ''} onChange={e => update({ pool: groups[e.target.value] })}>
            {!group && <option disabled value="">Custom</option>}
            {Object.keys(groups).map(name => <option key={name}>{name}</option>)}
          </select></label>
        </div>
        <p>Choose two or more destinations. Changing settings starts a fresh {mode === 'Listen' ? 'mix' : 'round'}.</p>
        <div className="mistake-groups">
          {arrivals.map(a => <button key={a} aria-pressed={pool.includes(a)} disabled={pool.includes(a) && pool.length === 2}
            onClick={() => update({ pool: arrivals.filter(d => a === d ? !pool.includes(d) : pool.includes(d)) })}>{a}</button>)}
        </div>
        <div className="dc-checks"><label><input type="checkbox" checked={vary} onChange={() => update({ vary: !vary })} />Vary voicings</label></div>
      </details>
      {mode === 'Explore' && <PreviousSetups filter="chord-progressions" start={row => {
        if (row.quizId !== 'chord-progressions') return
        setSettings(row.data.settings)
        changeInstrument(row.data.settings.instrument)
        setGeneration(g => g + 1)
        setMode('Practice')
      }} />}
    </>}>
      {mode === 'Listen' && <ListeningMix title="Chord Progressions" settings={settings} instrument={instrument}
        build={buildProgressionTrack} label={q => KEYS[q.home] + ' major'} answer={q => q.answer + ' · ' + example(q).names.at(-1)}>
        {predict ? 'Sing the destination root in the three-second gap. Hear the resolution, then the spoken answer.' :
          'Name the final chord in the home key. You have three seconds before the spoken answer.'} The complete progression plays again after each answer.
      </ListeningMix>}
      <Session initialSetup={settings === initial && instrument === initial.instrument && !generation}
        key={JSON.stringify([settings, instrument, generation])} mode={mode} instrument={instrument} settings={settings} />
  </QuizPage>
}

function Analysis({ question }: { question: Question }) {
  const { names, functions, motion } = example(question)
  return <>
    <p className="dc-progression">{names.slice(0, -1).join(' → ')} → <strong>{names.at(-1)}</strong>
      <span className="dc-functions">{functions.join(' → ')}</span></p>
    <p>{question.direct ? 'Sing the roots' : 'Sing the leading tone up a half step'} · {motion}</p>
  </>
}

function Session({ initialSetup, settings, mode, instrument }: { initialSetup: boolean; settings: Settings; mode: Mode; instrument: Instrument }) {
  const { pool, predict, approach } = settings
  const { play, stop, loading, error } = usePlayback(instrument, mode)
  const session = useRound<Question, Arrival>(() => questions(settings), (q, a) => Number(q.answer === a), {
    initialSetup,
    mode, loading, delayMs: DURATION_SECONDS * 1000,
    onResetAnswer: stop,
    onAdvance(next) {
      if (next) void ask(next)
      else stop()
    },
  })
  const { round, index, answers, heard, target, guess } = session
  const [demo, setDemo] = useState<Question>(() => ({
    home: settings.key === 'random' ? round[0].home : settings.key,
    ...(approach === 'direct' && { direct: true }),
    answer: pool.includes('vi') ? 'vi' : pool[0], pair: approach === 'pair' || approach === 'mixed', voicing: 0,
  }))
  const practice = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (mode === 'Practice' && (heard || index)) practice.current?.scrollIntoView?.({ block: 'nearest' })
  }, [mode, heard, index, guess])

  const sound = (phrase: number[][]) => play(player => player.playPhrase(phrase))
  function demonstrate(change: Partial<Question>) {
    const next = { ...demo, ...change }
    setDemo(next)
    void sound(example(next).full)
  }

  async function ask(q: Question) {
    const { prompt, full } = example(q)
    if (await sound(predict ? prompt : full)) session.played()
  }

  function restart(order?: Question[]) {
    stop()
    session.start(order)
  }

  if (mode === 'Listen') return null
  const alert = error && <p role="alert" className="ear-error">{error}</p>
  if (mode === 'Explore') {
    const { homeNames, full, prompt, guide, bass, arrival } = example(demo)
    return <>
      {alert}
      {demo.direct ? <>
        <h2>From home to which chord?</h2>
        <p>Hear {KEYS[demo.home]} major as home. Sing Do, then follow the bass to the root of the second chord.</p>
      </> : <>
        <h2>Where does the {demo.pair ? 'ii–V' : 'V'} go?</h2>
        <p>First hear {homeNames.join(' → ')} establish {KEYS[demo.home]} major. Choose a destination and listen for its root.</p>
      </>}
      <h3>Destination</h3>
      <div className="mistake-groups">
        {pool.map((a, i) => <button key={a} aria-keyshortcuts={String(i + 1)} disabled={loading} aria-pressed={demo.answer === a} onClick={() => demonstrate({ answer: a })}>{a}</button>)}
      </div>
      <Analysis question={demo} />
      <div className="ear-player ear-player-row">
        <button className="ear-play" aria-keyshortcuts="Space" disabled={loading} onClick={() => sound(full)}>{loading ? 'Loading…' : 'Play progression'}</button>
        <button className="ear-text-button" disabled={loading} onClick={() => sound(prompt)}>{demo.direct ? 'Home only' : 'Stop before resolution'}</button>
      </div>
      <h3>Compare sounds</h3>
      <div className="dc-actions">
        <button disabled={loading} onClick={() => sound(bass)}>Bass only</button>
        {!demo.direct && <button disabled={loading} onClick={() => sound(guide)}>Leading tone</button>}
        <button disabled={loading} onClick={() => sound([arrival, ...full.slice(0, homeNames.length)])}>Return home</button>
      </div>
      {demo.direct ? <p className="listening-tip">Try singing the second root while the first chord is still ringing in your mind. Check it with Bass only.</p> :
        <p className="listening-tip">Stop before the last chord, sing its root, then check with the full progression. {demo.answer === 'I' ? 'I takes you straight home.' : 'Hear how ' + demo.answer + ' briefly sounds like home.'}</p>}
      {settings.key === 'random' && <button className="ear-text-button" disabled={loading}
        onClick={() => demonstrate({ home: shuffled(KEYS.map((_, i) => i).filter(i => i !== demo.home))[0] })}>Change key</button>}
      {approach === 'mixed' && <button className="ear-text-button" disabled={loading}
        onClick={() => demonstrate({ pair: !demo.pair })}>Try {demo.pair ? 'V only' : 'ii–V'}</button>}
      {settings.vary && <button className="ear-text-button" disabled={loading}
        onClick={() => demonstrate({ voicing: (demo.voicing + 1) % 4 })}>Change voicing</button>}
    </>
  }

  if (!target) {
    const confusions = new Map<string, number>()
    answers.forEach((a, i) => {
      if (a === round[i].answer) return
      const label = round[i].answer + ' heard as ' + a
      confusions.set(label, (confusions.get(label) ?? 0) + 1)
    })
    return <div ref={practice} className="dc-practice">
      <RoundResults session={session} restart={restart}>
        {session.queueComplete && <QueuedNext />}
        {!!confusions.size && <>
          <h3>Common confusions</h3>
          <ul className="round-misses">{[...confusions].map(([label, count]) =>
            <li key={label}>{label}<span>{count}×</span></li>)}</ul>
        </>}
      </RoundResults>
    </div>
  }

  const { arrival, full } = example(target)
  return <div ref={practice} className="dc-practice">
    {alert}
    <RoundProgress session={session} loading={loading} restart={() => restart()} />
    <h2>{target.direct ? 'Which chord followed I?' : predict ? 'Where will it resolve?' : 'Where did it resolve?'}</h2>
    <p>{target.direct ? 'The first chord is home. Name the second chord relative to it.' : predict ? 'Sing the root before you choose.' : 'Name the last chord in the home key.'}</p>
    <div className="ear-player ear-player-row">
      <button aria-keyshortcuts="Space" className="ear-play" disabled={loading} onClick={() => ask(target)}>{loading ? 'Loading…' : heard ? 'Replay' : 'Play'}</button>
      <span>Home · {KEYS[target.home]} major</span>
    </div>
    <div className="ear-answers piano-colors">
      {pool.map((a, i) => {
        const state = !guess ? '' : a === target.answer ? 'correct' : a === guess ? 'wrong' : ''
        return <button key={a} aria-keyshortcuts={String(i + 1)} className={'ear-answer ' + state} disabled={!heard || loading || !!guess} onClick={() => {
          session.record(index, progressionAnswer(settings, instrument, target, a))
          session.submit(a)
          void sound([arrival])
        }}><strong>{a}</strong>{state && <span>{state === 'correct' ? '✓' : '✗'}</span>}</button>
      })}
    </div>
    {guess && <>
      <ResetAnswerButton reset={session.resetAnswer} />
      <div role="status" className={'ear-feedback' + (guess !== target.answer ? ' missed' : '')}>
        <h3>{guess === target.answer ? '✓ Correct' : 'You chose ' + guess} · Destination {target.answer}</h3>
        <Analysis question={target} />
        <AnswerPiano pitches={arrival} label="Arrival voicing" />
      </div>
      <div className="dc-review">
        <button className="ear-text-button" disabled={loading} onClick={() => sound(full)}>▶ Full progression</button>
        {target.direct && guess !== target.answer && <button className="ear-text-button" disabled={loading}
          onClick={() => sound(example({ ...target, answer: guess }).full)}>Hear your choice · {guess}</button>}
        <button aria-keyshortcuts="Enter" className="ear-primary" disabled={loading} onClick={session.advance}>{index + 1 === round.length ? 'See results' : 'Play next'}</button>
      </div>
    </>}
  </div>
}
