import type { Instrument } from '../data/samples'
import { KEYS, noteName } from '../transcription/model'
import { solfege } from './bass'
import { voicing as triad } from './chordQuality'
import { phraseTiming } from '../transcription/player'
import { degrees, destinations, homeCadence, isMinor, localCadence } from './dominantVoicings'
import { renderTrack } from './listeningTrack'
import { shuffled } from './shuffle'

export const arrivals = ['I', ...destinations] as const
export type Arrival = typeof arrivals[number]
export const approaches = { direct: 'From tonic triad', pair: 'ii–V', dominant: 'V only', mixed: 'Mixed' }
export type Settings = {
  pool: Arrival[]
  approach: keyof typeof approaches
  key: number | 'random'
  predict: boolean
  vary: boolean
}
export type Question = { home: number; answer: Arrival; pair: boolean; direct?: boolean; voicing: number }

export const groups: Record<string, Arrival[]> = {
  'All destinations': [...arrivals],
  'Major destinations': ['I', 'IV', 'V'],
  'Major destinations + vi': ['I', 'IV', 'V', 'vi'],
  'Two minor destinations': ['ii', 'vi'],
  'Minor destinations': ['ii', 'iii', 'vi'],
}

const direct: Settings = { pool: groups['Major destinations'], approach: 'direct', key: 0, predict: false, vary: false }
const secondary: Settings = { ...direct, pool: [...arrivals], approach: 'pair', predict: true }
export const lessons: { id: string; name: string; settings: Settings }[] = [
  { id: 'primary', name: 'I, IV and V', settings: direct },
  { id: 'add-vi', name: 'Add vi', settings: { ...direct, pool: groups['Major destinations + vi'] } },
  { id: 'minor', name: 'Minor triads in major', settings: { ...direct, pool: groups['Minor destinations'] } },
  { id: 'triads', name: 'Six destinations', settings: { ...direct, pool: [...arrivals] } },
  { id: 'transpose', name: 'Triads in random keys', settings: { ...direct, pool: [...arrivals], key: 'random' } },
  { id: 'dominants', name: 'Identify after V7', settings: { ...secondary, approach: 'dominant', predict: false } },
  { id: 'identify-pair', name: 'Identify after ii–V', settings: { ...secondary, predict: false } },
  { id: 'predict-pair', name: 'Predict after ii–V', settings: secondary },
  { id: 'mixed', name: 'Predict in random keys', settings: { ...secondary, approach: 'mixed', key: 'random', vary: true } },
]

export function lessonFor({ pool, approach, key, predict, vary }: Settings) {
  return lessons.find(({ settings: s }) => s.pool.join() === pool.join() && s.approach === approach &&
    s.key === key && s.predict === predict && s.vary === vary)
}

export function questions({ pool, approach, key, vary }: Settings): Question[] {
  if (new Set(pool).size < 2) throw new Error('Choose at least two destinations.')
  const answers: Arrival[] = []
  while (answers.length < 8) answers.push(...shuffled(pool))
  const keys = shuffled(KEYS.map((_, i) => i))
  const pairs = shuffled([true, false, true, false, true, false, true, false])
  const shapes = shuffled([0, 1, 2, 3, 0, 1, 2, 3])
  return shuffled(answers.slice(0, 8)).map((answer, i) => ({
    ...(approach === 'direct' && { direct: true }),
    answer, home: key === 'random' ? keys[i] : key,
    pair: approach === 'mixed' ? pairs[i] : approach === 'pair',
    voicing: vary ? shapes[i] : 0,
  }))
}

export function example({ home, answer, pair, voicing, direct }: Question) {
  const step = degrees[answer]
  const letter = arrivals.indexOf(answer)
  const name = (offset: number, letters: number) => noteName((step + offset) % 12, home, letter + letters)
  const minor = isMinor(answer)
  if (direct) {
    const tonic = triad('major', home, voicing, 0)
    const arrival = triad(minor ? 'minor' : 'major', (home + step) % 12, voicing, 0)
    const full = [tonic, arrival]
    const bass = full.map(chord => [chord[0]])
    return {
      full, arrival, prompt: [tonic], bass, guide: bass,
      motion: 'Do → ' + solfege[letter], homeNames: [KEYS[home]],
      names: [KEYS[home], name(0, 0) + (minor ? 'm' : '')], functions: ['I', answer],
    }
  }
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
