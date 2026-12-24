import { useLayoutEffect, useRef, useState } from 'react'
import * as chromatic from './chromatic'
import { ChromaticScale, DegreePool } from './ChromaticScale'
import * as voices from './voices'
import { guidedPhrase, voiceName, voicePitch, voicePrompt } from './voicePractice'
import * as bass from './bass'
import * as quality from './chordQuality'
import { bassPrompt, buildTrack, compare, grade, hint, isChromatic, isVoice, keepBass, label, options, playPrompt, round, withLevel, type Prompt, type Row, type Settings } from './harmony'
import HarmonyPrompt, { Breakdown } from './HarmonyPrompt'
import ListeningMix from './ListeningMix'
import { ModePicker, RoundProgress, RoundResults, type Mode } from './PracticeControls'
import QuizPage from './QuizPage'
import { useInstrument } from './useInstrument'
import { usePlayback, useRound } from './usePractice'

export default function HarmonyQuiz({ quizId, initial, explore }: { quizId: Row['quizId']; initial?: Settings; explore?: boolean }) {
  const { instrument, instrumentSelect } = useInstrument(initial?.instrument)
  const [mode, setMode] = useState<Mode>(initial && !explore ? 'Practice' : 'Explore')
  const [settings, setSettings] = useState<Settings>(initial ?? (quizId === 'chord-quality'
    ? { instrument, pool: quality.lessons[0].pool, randomRoot: false, inversions: false, vary: false }
    : quizId === 'chromatic-solfege' ? { instrument, pool: chromatic.lessons[0].pool, randomKey: false }
    : quizId === 'voice-separation' ? { instrument, stage: 'wide', balance: 0, randomKey: false }
    : { instrument, ...bass.lessons[0].settings }))
  const solfege = 'pool' in settings && 'randomKey' in settings
  const qualityQuiz = 'randomRoot' in settings
  const separation = 'balance' in settings
  const title = solfege ? 'Chromatic Solfège' : qualityQuiz ? 'Chord Quality' : separation ? 'Voice Separation' : 'Bass & Inversions'
  const lessons = solfege ? chromatic.lessons : qualityQuiz ? quality.lessons : separation
    ? voices.stages.map((stage, i) => ({ name: (i + 1) + ' · ' + voices.titles[stage] })) : bass.lessons
  const lesson = solfege ? chromatic.lessonIndex(settings) : qualityQuiz ? quality.lessons.findIndex(l => l.pool.join() === settings.pool.join())
    : separation ? voices.stages.indexOf(settings.stage) : bass.lessonIndex(settings)
  function selectLesson(i: number) {
    if (solfege) setSettings({ ...settings, pool: chromatic.lessons[i].pool })
    else if (qualityQuiz) setSettings({ ...settings, pool: quality.lessons[i].pool })
    else if (separation) setSettings({ ...settings, stage: voices.stages[i], balance: voices.stages[i] === 'order' ? 0 : settings.balance })
    else {
      const { task, stage, sevenths } = bass.lessons[i].settings
      setSettings({ ...settings, task, stage, sevenths, vary: stage === 'solo' ? false : settings.vary,
        boost: stage === 'solo' ? undefined : settings.boost })
    }
  }
  const setup = <>
    <div className="dc-fields">
      <label>Lesson<select value={lesson} onChange={e => selectLesson(Number(e.target.value))}>
        {lesson < 0 && <option value={-1} disabled>Custom</option>}
        {lessons.map((l, i) => <option value={i} key={l.name}>{l.name}</option>)}
      </select></label>
      {separation && settings.stage !== 'order' && <label className="bass-level">
        Voice balance <strong>{settings.balance ? (settings.balance > 0 ? '+' : '') + settings.balance + ' dB' : 'Equal'}</strong>
        <input type="range" aria-label="Voice balance" min="-12" max="12" value={settings.balance}
          aria-valuetext={settings.balance + ' dB'}
          onInput={e => setSettings({ ...settings, balance: Number(e.currentTarget.value) })} />
        <span>Move right to bring out the {settings.stage === 'change' ? 'moving' : 'requested'} voice or left to make it quieter. Center for equal levels.</span>
      </label>}
      {'task' in settings && settings.stage !== 'solo' && <label className="bass-level">
        Bass boost <strong>{settings.boost ? '+' + settings.boost + ' dB' : 'Off'}</strong>
        <input type="range" aria-label="Bass boost" min="0" max="12" step="1" value={settings.boost ?? 0}
          aria-valuetext={(settings.boost ?? 0) + ' dB'}
          onInput={e => setSettings({ ...settings, boost: Number(e.currentTarget.value) || undefined })} />
        <span>{mode === 'Listen' ? 'Updates the mix.' : 'Applies on the next play.'} Reduce toward 0 as the bass gets easier to hear.</span>
      </label>}
    </div>
    <details className="dc-options">
      <summary>Configuration</summary>
      <div className="dc-fields">
        {instrumentSelect}
        {solfege && <>
          <label>Home key<select value={settings.grouped ? 'grouped' : settings.randomKey ? 'random' : 'fixed'}
            onChange={event => setSettings({ ...settings, randomKey: event.target.value !== 'fixed', grouped: event.target.value === 'grouped' || undefined })}>
            <option value="fixed">C major</option>
            <option value="grouped">Change every 4 questions</option>
            <option value="random">Change every question</option>
          </select></label>
          <label>Tonic reference<select value={settings.cadence ? 'cadence' : 'tonic'}
            onChange={event => setSettings({ ...settings, cadence: event.target.value === 'cadence' || undefined })}>
            <option value="tonic">Tonic chord</option>
            <option value="cadence">IV–V7–I cadence</option>
          </select></label>
        </>}
      </div>
      <div className="dc-checks">
        {qualityQuiz ? <>
          <label><input type="checkbox" checked={settings.randomRoot} onChange={() => setSettings({ ...settings, randomRoot: !settings.randomRoot })} />Random roots</label>
          <label><input type="checkbox" checked={settings.inversions} onChange={() => setSettings({ ...settings, inversions: !settings.inversions })} />Include inversions</label>
        </> : !solfege && <label><input type="checkbox" checked={settings.randomKey} onChange={() => setSettings({ ...settings, randomKey: !settings.randomKey })} />Random major keys</label>}
        {!solfege && !separation && (qualityQuiz || settings.stage !== 'solo') && <label><input type="checkbox" checked={settings.vary} onChange={() => setSettings({ ...settings, vary: !settings.vary })} />Vary voicings</label>}
      </div>
      {solfege && <DegreePool pool={settings.pool} change={pool => setSettings({ ...settings, pool })} />}
      {qualityQuiz && <>
        <p>Choose two to eight qualities.</p>
        <div className="mistake-groups">{quality.qualities.map(q => {
          const active = settings.pool.includes(q)
          return <button key={q} aria-pressed={active} disabled={settings.pool.length === (active ? 2 : 8)}
            onClick={() => setSettings({ ...settings, pool: active ? settings.pool.filter(x => x !== q) : [...settings.pool, q] })}>
            {quality.labels[q]}</button>
        })}</div>
      </>}
    </details>
  </>
  return <QuizPage title={title} summary={(lessons[lesson]?.name ?? 'Custom') + ' · ' + instrument}
    controls={<ModePicker mode={mode} onChange={setMode} />} setup={setup}>
    {mode === 'Listen' && <ListeningMix title={title} settings={settings} build={buildTrack} instrument={instrument}
      label={hint} answer={cue => label(settings, cue.expected)}>
      {separation && settings.stage === 'order' ? 'Place the single note in the chord.' :
        separation ? (settings.stage === 'change' ? 'Identify the moving voice.' : 'Listen for the spoken voice cue, then sing its scale degree.')
        : solfege ? chromatic.directions(settings)
        : qualityQuiz ? (settings.inversions ? 'Hear the root, then name the chord quality.' : 'Name the chord quality.') : settings.task === 'degree' ? bass.directions(settings) :
        'Hear the root, then name the chord tone in the bass.'} Hear the answer after three seconds, then {separation && settings.stage === 'order' ? 'the notes from low to high' : 'the replay'}.
    </ListeningMix>}
    <Session initialSetup={settings === initial && instrument === initial.instrument}
      key={JSON.stringify([{ ...settings, boost: undefined, balance: undefined }, instrument])} mode={mode} settings={{ ...settings, instrument }} />
  </QuizPage>
}

function Session({ initialSetup, settings, mode }: { initialSetup: boolean; settings: Settings; mode: Mode }) {
  const audio = usePlayback(settings.instrument, mode)
  const ordering = 'balance' in settings && settings.stage === 'order'
  const session = useRound<Prompt, string>(() => round(settings), (p, answer) => Number(p.expected === answer), {
    initialSetup,
    mode, loading: ordering && audio.loading,
    onResetAnswer: audio.stop,
    // The three-note reveal lasts 0.9 + 0.9 + 1.4 seconds.
    delayMs: ordering ? 3500 : undefined,
    onAdvance(next) {
      if (next) void ask(next)
      else audio.stop()
    },
  })
  const { index, heard, guess, target } = session
  const boost = 'task' in settings ? settings.boost : 'balance' in settings ? settings.balance : undefined
  const heardBoost = useRef<number | undefined>(undefined)
  const [includeCue, setIncludeCue] = useState(true)
  const [fixedBass, setFixedBass] = useState(false)
  const [demo, setDemo] = useState(() => {
    const example = round(settings)[0]
    if (ordering) return example
    if ('pool' in settings) return compare(example, settings.pool[0])
    const key = 'key' in example.question ? example.question.key : 0
    if ('balance' in settings) return voicePrompt(settings, voices.makeQuestion(settings, key, 0, settings.stage === 'major' ? '1' : undefined))
    return bassPrompt(settings, bass.makeQuestion(settings, 0, key, 0, 0))
  })
  const practice = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (mode === 'Practice' && (heard || index)) practice.current?.scrollIntoView?.({ block: 'nearest' })
  }, [mode, heard, index, guess])

  function play(p: Prompt) {
    return audio.play(player => playPrompt(player, withLevel(p, boost)))
  }
  function demonstrate(p: Prompt) {
    setDemo(p)
    void play(p)
  }
  async function ask(p: Prompt) {
    if (await play(p)) {
      heardBoost.current = boost
      session.played()
    }
  }
  function restart(order?: Prompt[]) {
    audio.stop()
    session.start(order)
  }

  if (mode === 'Listen') return null
  if (mode === 'Explore' && isChromatic(demo)) return <ChromaticScale prompt={demo} audio={audio} />
  if (mode === 'Explore') return <>
    {'balance' in settings && isVoice(demo) ? <>
      <h2>{voices.titles[settings.stage]}</h2>
      {ordering && <>
        <p>Choose a note to hear the same chord followed by that note alone. Replay low to high to check its position.</p>
        <div className="mistake-groups">
          {demo.question.phrase[0].map((note, voice) =>
            <button key={voice} disabled={audio.loading} aria-pressed={demo.question.voice === voice}
              aria-keyshortcuts={String(voice + 1)}
              onClick={() => demonstrate({ ...demo, question: { ...demo.question, voice, phrase: [demo.question.phrase[0], [note]] },
                expected: String(voice + 1) })}>{voice + 1} · {voiceName(demo, voice)}</button>)}
        </div>
      </>}
      {!ordering && <p>{settings.stage === 'change' ? 'Follow one voice at a time between the two chords.' :
        'Choose a voice and sing it through the returning chord. Turn off the cue to try each voice by ear. Focus buttons always play at equal levels.'}</p>}
      {!ordering && settings.stage !== 'change' && <>
        <div className="dc-checks">
          <label><input type="checkbox" checked={includeCue} onChange={e => setIncludeCue(e.target.checked)} />Include isolated note between chords</label>
        </div>
        <div className="mistake-groups" aria-label="Focus voice">
          {demo.question.phrase[1].map((note, voice) =>
            <button key={voice} disabled={audio.loading} aria-pressed={demo.question.voice === voice}
              aria-keyshortcuts={String(voice + 1)}
              onClick={() => {
                const selected = { ...demo, question: { ...demo.question, voice }, expected: voicePitch(demo, note).degree }
                setDemo(selected)
                void audio.play(player => player.playPhrase(includeCue ? guidedPhrase(selected) : [selected.question.phrase[1]]))
              }}>{voice + 1} · Focus on {voiceName(demo, voice).toLowerCase()}</button>)}
        </div>
      </>}
    </> : !('balance' in settings) && <>
      <h2>{'pool' in settings ? 'Compare chord qualities' : settings.task === 'degree' ? 'Follow the bass in the key' : fixedBass ? 'One bass note, different chords' : 'Move the bass under one chord'}</h2>
      <p>{'pool' in settings ? 'Choose a quality and listen for which notes change over the same root.' :
        settings.task === 'degree' ? bass.directions(settings) :
          fixedBass ? 'Keep singing the same bass note while you change its role in the chord.' :
            'Choose a chord tone to put it on the bottom. The chord keeps the same notes.'}</p>
      {'task' in settings && settings.task === 'inversion' && <div className="dc-checks">
        <label><input type="checkbox" checked={fixedBass} onChange={() => setFixedBass(!fixedBass)} />Keep the bass note fixed</label>
      </div>}
      <div className="mistake-groups">{options(settings).map(choice =>
        <button key={choice} disabled={audio.loading} aria-pressed={demo.expected === choice}
          onClick={() => demonstrate(fixedBass ? keepBass(demo, choice) : compare(demo, choice))}>{label(settings, choice)}</button>)}</div>
    </>}
    <div className="ear-player ear-player-row">
      <button className="ear-play" disabled={audio.loading} aria-keyshortcuts="Space" onClick={() => play(demo)}>
        {!ordering && isVoice(demo) && demo.settings.stage !== 'change' ? 'Tonic + chord' : 'Play'}
      </button>
      <span>{hint(demo)}</span>
    </div>
    {audio.error && <p role="alert">{audio.error}</p>}
    <Breakdown prompt={withLevel(demo, boost)} audio={audio} />
    <button className="ear-text-button" disabled={audio.loading} onClick={() => {
      setFixedBass(false)
      demonstrate(round(settings)[0])
    }}>Another example</button>
  </>
  return <div ref={practice} className="dc-practice">
    {!target ? <RoundResults session={session} restart={restart}>
      <ul className="round-misses">{session.round.map((p, i) => p.expected !== session.answers[i] &&
        <li key={i}>{hint(p)} · {label(settings, p.expected)}<span>Heard as {label(settings, session.answers[i])}</span></li>)}</ul>
    </RoundResults> : <>
      <RoundProgress session={session} loading={audio.loading} restart={() => restart()} />
      <HarmonyPrompt prompt={withLevel(target, boost)} audio={audio} heard={heard} guess={guess} listen={() => ask(target)}
        reset={session.resetAnswer} replayLocked={session.replayLocked}
        submit={(choice, reveal) => session.submit(choice, grade(withLevel(target, heardBoost.current), choice), reveal)} last={index + 1 === session.round.length} next={session.advance} />
    </>}
  </div>
}
