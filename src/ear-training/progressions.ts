import type { Instrument } from '../data/samples'
import { KEYS, noteName } from '../transcription/model'
import { phraseTiming } from '../transcription/player'
import { degrees, destinations, homeCadence, isMinor, localCadence } from './dominantVoicings'
import { renderTrack } from './listeningTrack'
import { shuffled } from './shuffle'

export const arrivals = ['I', ...destinations] as const
export type Arrival = typeof arrivals[number]
export const approaches = { pair: 'ii–V', dominant: 'V only', mixed: 'Mixed' }
export type Settings = {
  pool: Arrival[]
  approach: keyof typeof approaches
  key: number | 'random'
  predict: boolean
  vary: boolean
}
export type Question = { home: number; answer: Arrival; pair: boolean; voicing: number }

export const groups: Record<string, Arrival[]> = {
  'All destinations': [...arrivals],
  'Major destinations': ['I', 'IV', 'V'],
  'Two minor destinations': ['ii', 'vi'],
  'Minor destinations': ['ii', 'iii', 'vi'],
}

export function questions({ pool, approach, key, vary }: Settings): Question[] {
  if (new Set(pool).size < 2) throw new Error('Choose at least two destinations.')
  const answers: Arrival[] = []
  while (answers.length < 8) answers.push(...shuffled(pool))
  const keys = shuffled(KEYS.map((_, i) => i))
  const pairs = shuffled([true, false, true, false, true, false, true, false])
  const shapes = shuffled([0, 1, 2, 3, 0, 1, 2, 3])
  return shuffled(answers.slice(0, 8)).map((answer, i) => ({
    answer, home: key === 'random' ? keys[i] : key,
    pair: approach === 'mixed' ? pairs[i] : approach === 'pair',
    voicing: vary ? shapes[i] : 0,
  }))
}

export function example({ home, answer, pair, voicing }: Question) {
  const step = degrees[answer]
  const letter = arrivals.indexOf(answer)
  const name = (offset: number, letters: number) => noteName((step + offset) % 12, home, letter + letters)
  const minor = isMinor(answer)
  const root = (home + step + 7) % 12
  const local = localCadence(root, voicing, minor ? 'm7' : 'maj7').slice(pair ? 0 : 1)
  const tonic = homeCadence(home)
  const full = [...tonic, ...local].map(c => c.pitches)
  const arrival = full.at(-1)!
  const leading = 59 + (home + step) % 12
  const suffix = answer === 'I' ? '' : '/' + answer
  return {
    full, arrival, prompt: full.slice(0, -1),
    bass: full.map(chord => [chord[0]]),
    guide: [[leading], [leading + 1]],
    motion: name(11, 6) + ' → ' + name(0, 0),
    homeNames: tonic.map(c => noteName((c.pitches[0] - home) % 12, home) + c.suffix),
    names: [name(2, 1) + (minor ? 'ø7' : 'm7'), name(7, 4) + '7', name(0, 0) + local.at(-1)!.suffix].slice(pair ? 0 : 1),
    functions: [(minor ? 'iiø' : 'ii') + suffix, 'V7' + suffix, answer].slice(pair ? 0 : 1),
  }
}

export function buildProgressionTrack(settings: Settings, signal: AbortSignal, instrument: Instrument) {
  // Keep the longer prompt, answer and replay mix comparable in size to Dominant Colors.
  const items = Array.from({ length: 8 }, () => questions(settings)).flat().map(cue => {
    const { full, prompt, arrival } = example(cue)
    return {
      cue, prompt: phraseTiming(settings.predict ? prompt : full),
      resolution: settings.predict ? phraseTiming([arrival]) : undefined,
      words: ['progressions/' + cue.answer],
      replay: phraseTiming(full),
    }
  })
  return renderTrack(items, signal, instrument)
}
