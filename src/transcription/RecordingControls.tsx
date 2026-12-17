import { useImperativeHandle, useState, type ReactNode, type Ref } from 'react'
import type { Chart } from './model'
import type { SequenceState } from './sequencer'
import { moveAnchor } from './synchronized'

interface Props {
  ref: Ref<{ cycleMix: () => void }>
  metronome: ReactNode
  chart: Chart
  selected: number
  playback: SequenceState
  togglePlayback: () => void
  seek: (position: number, paused: boolean) => void
  mix: (recording: number, piano: number) => void
  save: (chart: Chart) => void
}

function clock(seconds: number) {
  const tenths = Math.floor(seconds * 10)
  return Math.floor(tenths / 600) + ':' + ((tenths % 600) / 10).toFixed(1).padStart(4, '0')
}

export default function RecordingControls({ ref, metronome, chart, selected, playback, togglePlayback, seek, mix, save }: Props) {
  const map = chart.timing!
  const anchor = map.bars[selected]
  const position = playback.position ?? anchor?.start ?? 0
  const [levels, setLevels] = useState([{ volume: 75, muted: false }, { volume: 100, muted: false }])
  const [invalidBar, setInvalidBar] = useState<string>()
  const [scrub, setScrub] = useState<number | null>(null)
  function change(index: number, volume: number, muted: boolean) {
    applyMix(levels.map((value, i) => i === index ? { volume, muted } : value))
  }
  function applyMix(next: typeof levels) {
    setLevels(next)
    const values = next.map(value => value.muted ? 0 : value.volume / 100)
    mix(values[0], values[1])
  }
  useImperativeHandle(ref, () => ({
    cycleMix() {
      const [recording, chords] = levels
      // Both (or neither) → recording → chords → both.
      applyMix([
        { ...recording, muted: !recording.muted && chords.muted },
        { ...chords, muted: recording.muted === chords.muted },
      ])
    },
  }))
  function commitSeek(value: number) {
    setScrub(null)
    seek(value, !playback.playing || !!playback.paused)
  }
  return <section className="tx-sync" aria-label="Synchronized recording">
    <div className="tx-sync-heading">
      <strong>{map.url ? <a href={map.url} target="_blank" rel="noreferrer">{map.title}</a> : map.title}</strong>
      <span>{clock(scrub ?? position)} / {clock(map.duration)}</span>
    </div>
    <div className="tx-seek">
      <button className="tx-pause" title="Pause or resume (Space)" disabled={!playback.playing || playback.audioReady === false} onClick={togglePlayback}>
        {playback.paused ? 'Resume' : 'Pause'}
      </button>
      <input type="range" aria-label="Recording position" min={0} max={map.duration} step="0.01"
        value={scrub ?? position} onChange={event => {
          const value = Number(event.target.value)
          if (scrub === null) commitSeek(value)
          else setScrub(value)
        }}
        onPointerDown={() => setScrub(position)} onPointerUp={event => commitSeek(Number(event.currentTarget.value))}
        onPointerCancel={() => setScrub(null)} />
      {metronome}
    </div>
    <div className="tx-mix" title="Press ` to cycle recording, chords, and both">
      {['Recording', 'Chords'].map((name, i) => {
        const { volume, muted } = levels[i]
        return <div key={name}>
          <button title={(muted ? 'Unmute ' : 'Mute ') + name.toLowerCase()} aria-pressed={muted} aria-label={'Mute ' + name.toLowerCase()} onClick={() => change(i, volume, !muted)}>
            <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 9h4l5-4v14l-5-4H3z" />
              <path d={muted ? 'M16 9l6 6m0-6-6 6' : 'M16 8q4 4 0 8M19 5q7 7 0 14'} />
            </svg>
            {name} {muted ? 'off' : volume + '%'}
          </button>
          <input type="range" min={0} max={100} value={volume} aria-label={name + ' volume'}
            onChange={event => change(i, Number(event.target.value), false)} />
        </div>
      })}
    </div>
    {playback.playing ? <p aria-live="polite">
      {playback.paused ? 'Paused' : playback.audioReady === false ? 'Preparing audio…' :
        playback.barIndex !== undefined ? `Playing bar ${playback.barIndex + 1} of ${chart.bars.length}` :
        position < map.bars[0].start ? 'Playing lead-in' : 'Playing ending'}
    </p> : anchor ? <form key={anchor.id + anchor.start} onSubmit={event => {
      event.preventDefault()
      try {
        save(moveAnchor(chart, selected, Number(new FormData(event.currentTarget).get('start'))))
        setInvalidBar(undefined)
      } catch { setInvalidBar(anchor.id) }
    }}>
      <label>Bar {selected + 1} downbeat (seconds)
        <input name="start" type="number" defaultValue={anchor.start} required min={0} step="any" onChange={() => setInvalidBar(undefined)} />
      </label>
      <button type="submit">Set downbeat</button>
      {invalidBar === anchor.id && <span role="alert">Keep this downbeat between the neighboring bar boundaries.</span>}
    </form> : <p>Recording sets the tempo. Select a bar to adjust its downbeat. Transposition affects only the synthesized parts.</p>}
  </section>
}
