import { DURATION_SECONDS } from '../transcription/player'
import AnswerPiano from './AnswerPiano'
import type { SavedSettings } from './results/setups'
import QuizPage from './QuizPage'
import { progressionAnswer } from './results/answers'
import { ModePicker, RoundProgress, RoundResults, type Mode } from './PracticeControls'
import { useLayoutEffect, useRef, useState } from 'react'
import type { Instrument } from '../data/samples'
import { KEYS } from '../transcription/model'
import ListeningMix from './ListeningMix'
import { approaches, arrivals, buildProgressionTrack, example, groups, questions, type Arrival, type Question, type Settings } from './progressions'
import { shuffled } from './shuffle'
import { useInstrument } from './useInstrument'
import { usePlayback, useRound } from './usePractice'

const defaults: Settings = { pool: [...arrivals], approach: 'pair', key: 0, predict: true, vary: false }

export default function ChordProgressions({ initial }: { initial?: SavedSettings<'chord-progressions'> }) {
  const { instrument, instrumentSelect } = useInstrument(initial?.instrument)
  const [mode, setMode] = useState<Mode>(initial ? 'Practice' : 'Explore')
  const [settings, setSettings] = useState<Settings>(initial ?? defaults)
  const { pool, approach, key, predict, vary } = settings
  const group = Object.keys(groups).find(name => groups[name].join() === pool.join())
  const update = (changes: Partial<Settings>) => setSettings({ ...settings, ...changes })

  const homeSelect = <label>Home key<select value={key} onChange={e => update({ key: e.target.value === 'random' ? 'random' : Number(e.target.value) })}>
    {KEYS.map((name, i) => <option key={name} value={i}>{name} major</option>)}
    <option value="random">Random keys</option>
  </select></label>

  return <QuizPage title="Chord Progressions"
    summary={approaches[approach] + ' · ' + instrument}
    controls={<ModePicker mode={mode} onChange={setMode} />}
    setup={<>
      <div className="dc-fields">
        {mode === 'Explore'
          ? homeSelect
          : <label>Exercise<select value={predict ? 'predict' : 'identify'} onChange={e => update({ predict: e.target.value === 'predict' })}>
            <option value="predict">Predict the destination</option><option value="identify">Identify the destination</option>
          </select></label>}
        <label>Approach<select value={approach} onChange={e => update({ approach: e.target.value as Settings['approach'] })}>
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
    </>}>
      {mode === 'Listen' && <ListeningMix title="Chord Progressions" settings={settings} instrument={instrument}
        build={buildProgressionTrack} label={q => KEYS[q.home] + ' major'} answer={q => q.answer + ' · ' + example(q).names.at(-1)}>
        {predict ? 'Sing the destination root in the three-second gap. Hear the resolution, then the spoken answer.' :
          'Name the final chord in the home key. You have three seconds before the spoken answer.'} The complete progression plays again after each answer.
      </ListeningMix>}
      <Session key={JSON.stringify(settings)} mode={mode} instrument={instrument} settings={settings} />
  </QuizPage>
}

function Analysis({ question }: { question: Question }) {
  const { names, functions, motion } = example(question)
  return <>
    <p className="dc-progression">{names.slice(0, -1).join(' → ')} → <strong>{names.at(-1)}</strong>
      <span className="dc-functions">{functions.join(' → ')}</span></p>
    <p>Sing the leading tone up a half step · {motion}</p>
  </>
}

function Session({ settings, mode, instrument }: { settings: Settings; mode: Mode; instrument: Instrument }) {
  const { pool, predict, approach } = settings
  const { play, stop, loading, error } = usePlayback(instrument, mode)
  const session = useRound<Question, Arrival>(() => questions(settings), (q, a) => Number(q.answer === a), {
    mode, loading, delayMs: DURATION_SECONDS * 1000,
    onAdvance(next) {
      if (next) void ask(next)
      else stop()
    },
  })
  const { round, index, answers, heard, target, guess } = session
  const [demo, setDemo] = useState<Question>(() => ({
    home: settings.key === 'random' ? round[0].home : settings.key,
    answer: pool.includes('vi') ? 'vi' : pool[0], pair: approach !== 'dominant', voicing: 0,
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
      <h2>Where does the {demo.pair ? 'ii–V' : 'V'} go?</h2>
      <p>First hear {homeNames.join(' → ')} establish {KEYS[demo.home]} major. Choose a destination and listen for its root.</p>
      <h3>Destination</h3>
      <div className="mistake-groups">
        {pool.map(a => <button key={a} disabled={loading} aria-pressed={demo.answer === a} onClick={() => demonstrate({ answer: a })}>{a}</button>)}
      </div>
      <Analysis question={demo} />
      <div className="ear-player ear-player-row">
        <button className="ear-play" disabled={loading} onClick={() => sound(full)}>{loading ? 'Loading…' : 'Play progression'}</button>
        <button className="ear-text-button" disabled={loading} onClick={() => sound(prompt)}>Stop before resolution</button>
      </div>
      <h3>Compare sounds</h3>
      <div className="dc-actions">
        <button disabled={loading} onClick={() => sound(bass)}>Bass only</button>
        <button disabled={loading} onClick={() => sound(guide)}>Leading tone</button>
        <button disabled={loading} onClick={() => sound([arrival, ...full.slice(0, 3)])}>Return home</button>
      </div>
      <p className="listening-tip">Stop before the last chord, sing its root, then check with the full progression. {demo.answer === 'I' ? 'I takes you straight home.' : 'Hear how ' + demo.answer + ' briefly sounds like home.'}</p>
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
    <h2>{predict ? 'Where will it resolve?' : 'Where did it resolve?'}</h2>
    <p>{predict ? 'Sing the root before you choose.' : 'Name the last chord in the home key.'}</p>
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
      <div role="status" className={'ear-feedback' + (guess !== target.answer ? ' missed' : '')}>
        <h3>{guess === target.answer ? '✓ Correct' : 'You chose ' + guess} · Destination {target.answer}</h3>
        <Analysis question={target} />
        <AnswerPiano pitches={arrival} label="Arrival voicing" />
      </div>
      <div className="dc-review">
        <button className="ear-text-button" disabled={loading} onClick={() => sound(full)}>▶ Full progression</button>
        <button aria-keyshortcuts="Enter" className="ear-primary" disabled={loading} onClick={session.advance}>{index + 1 === round.length ? 'See results' : 'Play next'}</button>
      </div>
    </>}
  </div>
}
