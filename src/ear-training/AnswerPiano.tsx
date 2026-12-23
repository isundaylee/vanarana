import Piano from '../Piano'
import { KEYS, noteName } from '../transcription/model'
import { tones, type Color } from './dominantVoicings'

type Props = {
  pitches: number[]
  onPlay: (pitch: number) => void
  highlight?: number
  label?: string
  spell?: (pitch: number) => { name: string; degree: string }
  dominant?: { root: number; answer: Color[] }
}

export default function AnswerPiano({ pitches, onPlay, label = 'Target voicing', dominant, spell, highlight }: Props) {
  const notes = [...new Set(pitches)].sort((a, b) => a - b).map(pitch => {
    const step = dominant && (pitch - dominant.root + 12) % 12
    const color = dominant?.answer.find(c => tones[c].step === step)
    const spelling = spell?.(pitch)
    const degree = spelling?.degree ?? color ?? (step === 0 ? '1' : step === 4 ? '3' : step === 10 ? '♭7' : '•')
    const name = spelling?.name ?? (dominant && step !== undefined
      ? noteName(step, dominant.root, color ? tones[color].family - 8 : step === 10 ? 6 : step === 4 ? 2 : 0)
      : KEYS[pitch % 12])
    // A written C-flat belongs to the octave above its sounding B, and vice versa for B-sharp.
    const octave = Math.floor(pitch / 12) - 1 + (name.startsWith('Cb') ? 1 : name.startsWith('B#') ? -1 : 0)
    return { pitch, degree, row: color || pitch === highlight ? 0 : 1, color, name: name.replaceAll('b', '♭').replaceAll('#', '♯') + octave }
  })
  if (!notes.length) return null
  return <figure className="answer-piano">
    <figcaption>
      <strong>{label}</strong>
      {notes.map(note => <span key={note.pitch} className={note.color || note.pitch === highlight ? 'answer-color' : undefined}>
        {note.name}{note.color && ' (' + note.color + ')'}
      </span>)}
    </figcaption>
    <Piano notes={notes} onPlay={onPlay} />
  </figure>
}
