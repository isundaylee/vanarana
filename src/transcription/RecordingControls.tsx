import { useImperativeHandle, useState, type ReactNode, type Ref } from 'react'
import type { Chart } from './model'
import type { SequenceState } from './sequencer'

interface Props {
  ref: Ref<{ toggleChords: () => void }>
  metronome: ReactNode
  chart: Chart
  startPosition: number
  playback: SequenceState
  transport: ReactNode
  seek: (position: number, paused: boolean) => void
  setBass: (enabled: boolean) => void
  setOctave: (enabled: boolean) => void
  setSpeed: (speed: number) => void
  mix: (recording: number, piano: number) => void
}

function clock(seconds: number) {
  const tenths = Math.floor(seconds * 10)
  return Math.floor(tenths / 600) + ':' + ((tenths % 600) / 10).toFixed(1).padStart(4, '0')
}

export default function RecordingControls({ ref, metronome, chart, startPosition, playback, transport, seek, setSpeed, setBass, setOctave, mix }: Props) {
  const map = chart.timing!
  const position = playback.position ?? startPosition
  const [levels, setLevels] = useState([{ volume: 75, muted: false }, { volume: 100, muted: false }])
  const [boosted, boost] = useState(false)
  const [raised, raise] = useState(false)
  const [scrub, setScrub] = useState<number | null>(null)
  const time = scrub ?? position
  function change(index: number, volume: number, muted: boolean) {
    applyMix(levels.map((value, i) => i === index ? { volume, muted } : value))
  }
  function applyMix(next: typeof levels) {
    setLevels(next)
    const values = next.map(value => value.muted ? 0 : value.volume / 100)
    mix(values[0], values[1])
  }
  useImperativeHandle(ref, () => ({
    toggleChords() {
      change(1, levels[1].volume, !levels[1].muted)
    },
  }))
  function commitSeek(value: number) {
    setScrub(null)
    seek(value, !playback.playing || !!playback.paused)
  }
  return <section className="tx-sync" aria-label="Synchronized recording">
    <div className="tx-seek">
      {transport}
      <input type="range" aria-label="Recording position" min={0} max={map.duration} step="0.01"
        value={scrub ?? position} onChange={event => {
          const value = Number(event.target.value)
          if (scrub === null) commitSeek(value)
          else setScrub(value)
        }}
        onPointerDown={() => setScrub(position)} onPointerUp={event => commitSeek(Number(event.currentTarget.value))}
        onPointerCancel={() => setScrub(null)} />
      <span>{clock(time)} / {clock(map.duration)}</span>
    </div>
    <div className="tx-recording-info">
      <strong>{map.url ? <a href={map.url} target="_blank" rel="noreferrer">{map.title} ↗</a> : map.title}</strong>
      <div className="tx-sync-heading">
        <button className="tx-toggle" aria-pressed={boosted} title="Boost bass in the recording"
          onClick={() => { boost(!boosted); setBass(!boosted) }}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 20V5m5 15V9m5 11v-5m5 5v-3M14 7l3.5-3.5L21 7m-3.5-3.5V12" /></svg>
          <span className="tx-sr-only">Bass boost</span>
        </button>
        <button className="tx-toggle" aria-pressed={raised} title="Raise the recording one octave at the selected speed"
          onClick={() => { raise(!raised); setOctave(!raised) }}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="7" cy="8" r="3.5" /><circle cx="7" cy="15.5" r="4" /><path d="M14 9l4-4 4 4m-4-4v14" /></svg>
          <span className="tx-sr-only">+1 octave</span>
        </button>
        {metronome}
        <select aria-label="Playback speed" title="Playback speed" defaultValue="1"
          onChange={event => setSpeed(Number(event.target.value))}>
          {[0.5, 0.75, 1].map(speed => <option key={speed} value={speed}>{speed}×</option>)}
        </select>
      </div>
    </div>
    <div className="tx-mix" title="Press ` to toggle chords">
      {['Recording', 'Chords'].map((name, i) => {
        const { volume, muted } = levels[i]
        return <div key={name}>
          <button title={(muted ? 'Unmute ' : 'Mute ') + name.toLowerCase()} aria-pressed={muted} aria-label={'Mute ' + name.toLowerCase()} onClick={() => change(i, volume, !muted)}>
            <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 9h4l5-4v14l-5-4H3z" />
              <path d={muted ? 'M16 9l6 6m0-6-6 6' : 'M16 8q4 4 0 8M19 5q7 7 0 14'} />
            </svg>
            {name}
          </button>
          <input type="range" min={0} max={100} value={volume} aria-label={name + ' volume'}
            onChange={event => change(i, Number(event.target.value), false)} />
          <span>{muted ? 'off' : volume + '%'}</span>
        </div>
      })}
    </div>
  </section>
}
