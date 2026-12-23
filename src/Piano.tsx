import type { CSSProperties } from 'react'
import { midiNoteName, type VoicedNote } from './music'

const rowColors = ['#c95f45', '#397e70', '#725da8', '#c18a2f', '#36749b']
const whitePitchClasses = new Set([0, 2, 4, 5, 7, 9, 11])

type Props = {
  notes: (VoicedNote & { name?: string })[]
  onPlay?: (pitch: number) => void
}

export default function Piano({ notes, onPlay }: Props) {
  if (!notes.length) return null
  const pressed = new Map(notes.map(note => [note.pitch, note]))
  const firstOctave = Math.floor(Math.min(...pressed.keys()) / 12)
  const lastOctave = Math.floor(Math.max(...pressed.keys()) / 12)
  const whiteCount = (lastOctave - firstOctave + 1) * 7
  const whites = []
  const blacks = []
  for (let pitch = firstOctave * 12; pitch < (lastOctave + 1) * 12; pitch++) {
    const note = pressed.get(pitch)
    const white = whitePitchClasses.has(pitch % 12)
    const style = {
      ...(!white && { left: (whites.length - 0.3) * 100 / whiteCount + '%', width: 60 / whiteCount + '%' }),
      ...(note && { '--note-color': rowColors[note.row % rowColors.length] }),
    } as CSSProperties
    const className = `piano-key ${white ? 'white-key' : 'black-key'}${note ? ' pressed' : ''}`
    const name = note?.name ?? midiNoteName(pitch).replace('b', '♭')
    const key = onPlay ? <button type="button" key={pitch} data-pitch={pitch} style={style} className={className}
      title={name} aria-label={`Play ${name}${note ? ' · ' + note.degree : ''}`}
      tabIndex={pitch === notes[0].pitch ? 0 : -1}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        const next = pitch + (event.key === 'ArrowRight' ? 1 : -1)
        event.currentTarget.closest('.piano')?.querySelector<HTMLButtonElement>(`[data-pitch="${next}"]`)?.focus()
      }}
      onClick={event => {
        // Leave keyboard focus on the key, but release it after a pointer
        // click so Space and Enter continue to control the quiz.
        if (event.detail) event.currentTarget.blur()
        onPlay(pitch)
      }}>
      <span>{note?.degree}</span>
    </button> : <div key={pitch} data-pitch={pitch} style={style} className={className}>
      <span>{note?.degree}</span>
    </div>
    if (white) whites.push(key)
    else blacks.push(key)
  }
  return <div className="piano-scroll">
    <div className="piano" style={{ width: whiteCount * (onPlay ? 40 : 20) }}>
      <div className="white-keys">{whites}</div>
      {blacks}
    </div>
  </div>
}
