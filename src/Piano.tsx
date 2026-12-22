import type { CSSProperties } from 'react'
import type { VoicedNote } from './music'

const rowColors = ['#c95f45', '#397e70', '#725da8', '#c18a2f', '#36749b']
const whitePitchClasses = new Set([0, 2, 4, 5, 7, 9, 11])

export default function Piano({ notes }: { notes: VoicedNote[] }) {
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
    const key = <div key={pitch} data-pitch={pitch} style={style}
      className={`piano-key ${white ? 'white-key' : 'black-key'}${note ? ' pressed' : ''}`}>
      <span>{note?.degree}</span>
    </div>
    if (white) whites.push(key)
    else blacks.push(key)
  }
  return <div className="piano-scroll">
    <div className="piano" style={{ width: whiteCount * 20 }}>
      <div className="white-keys">{whites}</div>
      {blacks}
    </div>
  </div>
}
