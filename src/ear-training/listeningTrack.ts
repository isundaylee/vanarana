import { sampleBank, type Instrument, type Sample } from '../data/samples'
import { phraseTiming } from '../transcription/player'

type Phrase = ReturnType<typeof phraseTiming>
export type Timing = { start: number; reveal: number }
export type ListeningItem<T> = {
  cue: T
  prompt: Phrase
  resolution?: Phrase
  instruction?: string
  words: string[]
  replay?: Phrase
}

const rate = 22050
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

function renderChord({ notes, duration: seconds, spacing, levels }: Phrase[number], bank: Map<Sample, Int16Array>, nearest: (note: number) => Sample) {
  const output = new Int16Array(Math.round(rate * seconds))
  const voices = notes.map((note, i) => {
    const source = nearest(note)
    return { offset: Math.round(i * spacing * rate), wave: bank.get(source)!, gain: source.gain * (levels?.[i] ?? 1), speed: 2 ** ((note - source.midi) / 12) }
  })
  const gain = 0.88 / Math.sqrt(notes.length)
  for (let i = 0; i < output.length; i++) {
    let sum = 0
    for (const { wave, speed, offset, gain: level } of voices) {
      if (i < offset) continue
      const pos = (i - offset) * speed
      const k = Math.floor(pos)
      if (k + 1 < wave.length) sum += level * (wave[k] + (wave[k + 1] - wave[k]) * (pos - k))
    }
    const fade = Math.min(1, i / (rate * 0.006), (output.length - i) / (rate * 0.08))
    output[i] = Math.max(-32768, Math.min(32767, sum * gain * fade))
  }
  return output
}


// Bake the gaps and speech into the audio itself. A locked phone can suspend page timers.
export async function renderTrack<T>(items: ListeningItem<T>[], signal: AbortSignal, instrument: Instrument) {
  const { nearest } = sampleBank(instrument)
  const pitches = new Set(items.flatMap(item =>
    [...item.prompt, ...item.resolution ?? [], ...item.replay ?? []].flatMap(chord => chord.notes.map(nearest))))
  const words = new Set(items.flatMap(q => q.instruction ? [q.instruction, ...q.words] : q.words))
  const bank = new Map<Sample, Int16Array<ArrayBuffer>>()
  const voice = new Map<string, Int16Array<ArrayBuffer>>()
  await Promise.all([
    ...Array.from(pitches, async sample => bank.set(sample, await load(sample.path, signal))),
    ...Array.from(words, async w => voice.set(w, await load(import.meta.env.BASE_URL + 'audio/' + w + '.wav', signal))),
  ])
  signal.throwIfAborted()
  const cues: (Timing & T)[] = []
  const parts: Int16Array<ArrayBuffer>[] = []
  let frames = 0
  function append(part: Int16Array<ArrayBuffer>) {
    parts.push(part)
    frames += part.length
  }
  const silence = new Int16Array(3 * rate)
  const gap = new Int16Array(Math.round(1.15 * rate))
  const betweenWords = new Int16Array(Math.round(0.14 * rate))
  function play(phrase: Phrase = []) {
    for (const chord of phrase) append(renderChord(chord, bank, nearest))
  }
  for (const item of items) {
    const start = frames / rate
    if (item.instruction) {
      append(voice.get(item.instruction)!)
      append(betweenWords)
    }
    play(item.prompt)
    append(silence)
    cues.push({ ...item.cue, start, reveal: frames / rate })
    play(item.resolution)
    item.words.forEach((word, i) => {
      if (i) append(betweenWords)
      append(voice.get(word)!)
    })
    play(item.replay)
    append(gap)
  }
  // Reuse the bank's PCM format and update both RIFF length fields.
  const header = new DataView(bank.values().next().value!.buffer.slice(0, 44))
  header.setUint32(4, frames * 2 + 36, true)
  header.setUint32(40, frames * 2, true)
  return { cues, audio: new Blob([header, ...parts], { type: 'audio/wav' }) }
}
