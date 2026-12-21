import { samples } from '../data/samples'
import { phraseTiming } from '../transcription/player'
import { isSecondary, phrase, questions, targetIndex, type Cadence, type Color, type Settings } from './dominantVoicings'

const rate = 22050
const piano = Object.keys(samples).filter(key => key.startsWith('0:')).map(key => Number(key.slice(2)))
const names: Record<Color, string> = {
  '♭9': 'flat9', '9': '9', '♯9': 'sharp9', '♯11': 'sharp11', '♭13': 'flat13', '13': '13',
}

function nearest(note: number) {
  return piano.reduce((a, b) => Math.abs(note - b) < Math.abs(note - a) ? b : a)
}

async function load(path: string, signal: AbortSignal) {
  const response = await fetch(path, { signal })
  if (!response.ok) throw new Error('Could not load audio.')
  const data = await response.arrayBuffer()
  // Both bundled banks are mono PCM WAVs with a standard 44-byte header.
  const header = new DataView(data)
  if (header.getUint16(20, true) !== 1 || header.getUint16(22, true) !== 1 ||
      header.getUint32(24, true) !== rate || header.getUint16(34, true) !== 16 ||
      header.getUint32(40, true) !== data.byteLength - 44) throw new Error('Unexpected audio format.')
  return new Int16Array(data, 44)
}

function renderChord(notes: number[], seconds: number, spacing: number, bank: Map<number, Int16Array>) {
  const output = new Int16Array(Math.round(rate * seconds))
  const voices = notes.map((note, i) => {
    const source = nearest(note)
    return { offset: Math.round(i * spacing * rate), wave: bank.get(source)!, speed: 2 ** ((note - source) / 12) }
  })
  const gain = 0.88 / Math.sqrt(notes.length)
  for (let i = 0; i < output.length; i++) {
    let sum = 0
    for (const { wave, speed, offset } of voices) {
      if (i < offset) continue
      const pos = (i - offset) * speed
      const k = Math.floor(pos)
      if (k + 1 < wave.length) sum += wave[k] + (wave[k + 1] - wave[k]) * (pos - k)
    }
    const fade = Math.min(1, i / (rate * 0.006), (output.length - i) / (rate * 0.08))
    output[i] = Math.max(-32768, Math.min(32767, sum * gain * fade))
  }
  return output
}

export type Cue = { start: number; reveal: number; root: number; cadence: Cadence; answer: Color[] }

// Bake the gaps and speech into the audio itself. A locked phone can suspend page timers.
export async function buildTrack(settings: Settings, signal: AbortSignal) {
  const items = Array.from({ length: 15 }, () => questions(settings)).flat().map(q => ({
    ...q, chords: phrase(q.answer, q),
    words: q.answer.length ? q.answer.map(c => names[c]) : ['plain'],
  }))
  const pitches = new Set(items.flatMap(q => q.chords.flat().map(nearest)))
  const words = new Set(items.flatMap(q => q.words))
  const bank = new Map<number, Int16Array<ArrayBuffer>>()
  const voice = new Map<string, Int16Array<ArrayBuffer>>()
  await Promise.all([
    ...Array.from(pitches, async n => bank.set(n, await load(samples['0:' + n], signal))),
    ...Array.from(words, async w => voice.set(w, await load(import.meta.env.BASE_URL + 'audio/dominant/' + w + '.wav', signal))),
  ])
  signal.throwIfAborted()
  const cues: Cue[] = []
  const parts: Int16Array<ArrayBuffer>[] = []
  let frames = 0
  function append(part: Int16Array<ArrayBuffer>) {
    parts.push(part)
    frames += part.length
  }
  const silence = new Int16Array(3 * rate)
  const gap = new Int16Array(Math.round(1.15 * rate))
  const betweenWords = new Int16Array(Math.round(0.14 * rate))
  for (const item of items) {
    const start = frames / rate
    const arpeggiate = settings.arpeggio ? [targetIndex(item.cadence)] : []
    for (const { notes, duration, spacing } of phraseTiming(item.chords, arpeggiate, isSecondary(item.cadence))) {
      append(renderChord(notes, duration, spacing, bank))
    }
    append(silence)
    cues.push({ start, reveal: frames / rate, root: item.root, cadence: item.cadence, answer: item.answer })
    item.words.forEach((word, i) => {
      if (i) append(betweenWords)
      append(voice.get(word)!)
    })
    append(gap)
  }
  // Reuse the bank's PCM format and update both RIFF length fields.
  const header = new DataView(bank.values().next().value!.buffer.slice(0, 44))
  header.setUint32(4, frames * 2 + 36, true)
  header.setUint32(40, frames * 2, true)
  return { cues, audio: new Blob([header, ...parts], { type: 'audio/wav' }) }
}
