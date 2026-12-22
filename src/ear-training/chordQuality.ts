import { parseQuality, qualityDefinition } from '../transcription/qualities.ts'
import { shuffled } from './shuffle.ts'

export const qualities = [
  'major', 'minor', 'dim', 'aug', 'maj7', '7', 'm7', 'm7b5', 'dim7', 'mMaj7', 'm6',
  '7sus4', 'sus4', 'sus2', 'add9', 'maj9', 'm9', '9', 'mMaj9',
] as const
export type Quality = typeof qualities[number]
export const labels: Record<Quality, string> = {
  major: 'Major', minor: 'Minor', dim: 'Diminished', aug: 'Augmented',
  maj7: 'maj7', '7': '7', m7: 'm7', m7b5: 'm7♭5', dim7: 'dim7', mMaj7: 'm(maj7)', m6: 'm6',
  '7sus4': '7sus4', sus4: 'sus4', sus2: 'sus2', add9: 'add9',
  maj9: 'maj9', m9: 'm9', '9': '9', mMaj9: 'm(maj9)',
}

export const lessons: { name: string; pool: Quality[] }[] = [
  { name: 'Triads', pool: ['major', 'minor', 'dim', 'aug'] },
  { name: 'Common sevenths', pool: ['maj7', '7', 'm7'] },
  { name: 'Minor & diminished sevenths', pool: ['m7', 'm7b5', 'dim7'] },
  { name: 'Minor colors', pool: ['m7', 'mMaj7', 'm6'] },
  { name: 'Suspended & added tones', pool: ['7sus4', 'sus4', 'sus2', 'add9'] },
  { name: 'All sevenths', pool: ['maj7', '7', 'm7', 'm7b5', 'dim7', 'mMaj7', '7sus4'] },
  { name: 'Ninths', pool: ['maj9', 'm9', '9', 'mMaj9'] },
]

export type Settings = { pool: Quality[]; randomRoot: boolean; vary: boolean; inversions: boolean }
export type Question = { root: number; answer: Quality; variation: number; inversion: number; pitches: number[] }

const suffixes: Partial<Record<Quality, string>> = { major: '', minor: 'm', mMaj7: 'mM7', mMaj9: 'mM9' }

export function chordTones(quality: Quality): number[] {
  const id = parseQuality(suffixes[quality] ?? quality)
  if (!id) throw Error('Unknown chord quality.')
  return [...qualityDefinition(id).intervals]
}

export function voicing(quality: Quality, root: number, variation: number, inversion: number): number[] {
  const tones = chordTones(quality)
  // Comparing against a chord with fewer tones can wrap back to root position.
  const bass = tones[inversion % tones.length]
  const bottom = 48 + (root + bass) % 12
  // Keep the ninth above the seventh in root position. For inversions, stack
  // the other tones in the first octave above the chosen bass.
  const offsets = bass === 0 ? tones : tones.map(t => (t - bass + 24) % 12).sort((a, b) => a - b)
  const pitches = offsets.map(n => bottom + n)
  if (variation === 1 || variation === 3) pitches[0] -= 12
  if (variation === 2 || variation === 3) pitches[1] += 12
  return pitches.sort((a, b) => a - b)
}

export function questions({ pool, randomRoot, vary, inversions }: Settings): Question[] {
  const choices = [...new Set(pool)]
  if (choices.length < 2) throw Error('Choose at least two chord qualities.')
  const answers: Quality[] = []
  while (answers.length < 8) answers.push(...shuffled(choices))
  const roots = shuffled(Array.from({ length: 12 }, (_, i) => i))
  const variations = shuffled([0, 1, 2, 3, 0, 1, 2, 3])
  // Triads, sevenths and ninths can share a round but have different bass options.
  const remaining = new Map<number, number[]>()
  return shuffled(answers.slice(0, 8)).map((answer, i) => {
    const root = randomRoot ? roots[i] : 0
    const variation = vary ? variations[i] : 0
    let inversion = 0
    if (inversions) {
      const size = chordTones(answer).length
      const bag = remaining.get(size) ?? []
      if (!bag.length) bag.push(...shuffled(Array.from({ length: size }, (_, n) => n)))
      inversion = bag.pop()!
      remaining.set(size, bag)
    }
    return { root, answer, variation, inversion, pitches: voicing(answer, root, variation, inversion) }
  })
}
