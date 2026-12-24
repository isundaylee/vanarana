import { useEffect, useRef, useState } from 'react'
import { KEYS } from '../transcription/model'
import { phraseTiming } from '../transcription/player'
import { ascending, descending, degrees, labels, makeQuestion, scale, semitones, syllables, type Degree } from './chromatic'
import { pianoNote, type ChromaticPrompt } from './harmony'
import type { usePlayback } from './usePractice'
import AnswerPiano from './AnswerPiano'
import './chromatic.css'

export function DegreePool({ pool, change }: { pool: Degree[]; change: (pool: Degree[]) => void }) {
  return <>
    <p>Choose at least two pitches. Selecting Di replaces Ra because they sound the same.</p>
    <div className="mistake-groups" aria-label="Scale degrees">{degrees.map(d => {
      const active = pool.includes(d)
      return <button key={d} aria-pressed={active} disabled={active && pool.length === 2}
        onClick={() => change(degrees.filter(t => t === d ? !active : pool.includes(t) && semitones[t] !== semitones[d]))}>
        {labels[d]}
      </button>
    })}</div>
  </>
}

type Direction = 'ascending' | 'descending'

export function ChromaticScale({ prompt, audio }: { prompt: ChromaticPrompt; audio: ReturnType<typeof usePlayback> }) {
  const [key, setKey] = useState(prompt.question.key)
  const [degree, setDegree] = useState(prompt.expected)
  const [playing, setPlaying] = useState<{ direction: Direction; index: number }>()
  const timers = useRef<number[]>([])
  const { pool, randomKey, cadence } = prompt.settings
  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach(id => window.clearTimeout(id))
  }, [])

  function stop() {
    timers.current.splice(0).forEach(id => window.clearTimeout(id))
    setPlaying(undefined)
    audio.stop()
  }

  async function playScale(direction: Direction) {
    stop()
    const notes = scale(key, direction)
    if (!await audio.play(player => player.playPhrase(notes))) return
    let elapsed = 0
    phraseTiming(notes).forEach(({ duration }, index) => {
      timers.current.push(window.setTimeout(() => setPlaying({ direction, index }), elapsed))
      elapsed += duration * 1000
    })
    timers.current.push(window.setTimeout(() => setPlaying(undefined), elapsed))
  }

  function compare(choice: Degree) {
    stop()
    setDegree(choice)
    void audio.play(player => player.playPhrase(makeQuestion(key, choice, cadence).phrase))
  }

  const { expected, ...question } = makeQuestion(key, degree, cadence)
  return <>
    <h2>Chromatic scale in {KEYS[key]}</h2>
    <p>Sing along, or tap a syllable to hear it alone. The raised and lowered names share the same pitches.</p>
    {(['ascending', 'descending'] as const).map(direction => {
      const notes = scale(key, direction)
      return <div className="chromatic-scale" key={direction}>
        <button className="ear-text-button" disabled={audio.loading}
          onClick={() => playing?.direction === direction ? stop() : playScale(direction)}>
          {playing?.direction === direction ? 'Stop' : 'Play'} {direction}
        </button>
        <div className="mistake-groups" role="group" aria-label={direction}>
          {(direction === 'ascending' ? ascending : descending).map((d, i) =>
            <button key={i} disabled={audio.loading} aria-current={playing?.direction === direction && playing.index === i}
              onClick={() => {
                stop()
                void audio.play(player => player.play(notes[i]))
              }}>{syllables[d]}<small>{labels[d].split(' ')[0]}</small></button>)}
        </div>
      </div>
    })}
    <h3>Compare with the tonic</h3>
    <div className="mistake-groups">{pool.map((choice, i) =>
      <button key={choice} disabled={audio.loading} aria-pressed={degree === choice}
        aria-keyshortcuts={'1234567890-='[i]} onClick={() => compare(choice)}>{labels[choice]}</button>)}</div>
    <div className="ear-player ear-player-row">
      <button className="ear-play" disabled={audio.loading} aria-keyshortcuts="Space" onClick={() => compare(degree)}>{cadence ? 'Cadence' : 'Tonic'} + note</button>
      <button className="ear-text-button" disabled={audio.loading} onClick={() => {
        stop()
        void audio.play(player => player.playPhrase(makeQuestion(key, '1', cadence).phrase))
      }}>Check Do</button>
      <span>{KEYS[key]} major</span>
      {randomKey && <button className="ear-text-button" disabled={audio.loading} onClick={() => {
        stop()
        setKey((key + 1 + Math.floor(Math.random() * 11)) % 12)
      }}>Change key</button>}
    </div>
    {audio.error && <p role="alert">{audio.error}</p>}
    <AnswerPiano onPlay={pitch => { stop(); void audio.playNote(pitch) }}
      label={labels[degree]} pitches={question.phrase.at(-1)!} spell={pitch => pianoNote({ ...prompt, expected, question }, pitch)} />
  </>
}
