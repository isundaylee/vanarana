import { shuffled } from './shuffle.ts'

export const colors = ['♭9', '9', '♯9', '♯11', '♭13', '13'] as const
export type Color = typeof colors[number]
export const tones = {
  '♭9': { step: 1, landing: 0, family: 9, hint: 'Sing the root, then slide up a half step.' },
  '9': { step: 2, landing: 0, family: 9, hint: 'Sing a whole step above the root. Hear the space between the ninth and the major third.' },
  '♯9': { step: 3, landing: 4, family: 9, hint: 'Listen for a minor third rubbing against the chord’s major third.' },
  '♯11': { step: 6, landing: 7, family: 11, hint: 'Sing the fifth, then lower it a half step to find the sharp eleventh.' },
  '♭13': { step: 8, landing: 7, family: 13, hint: 'Sing a half step above the fifth. Compare it with the natural thirteenth.' },
  '13': { step: 9, landing: 10, family: 13, hint: 'Sing the minor seventh, then drop a half step to the thirteenth.' },
}

export const contexts = { isolated: 'Isolated chord', tonic: 'ii–V–I', secondary: 'Secondary dominants', mixed: 'Mixed contexts' }
export const destinations = ['ii', 'iii', 'IV', 'V', 'vi'] as const
export type Destination = typeof destinations[number]
export type Cadence = 'isolated' | 'I' | 'i' | Destination
export const resolutions = { both: 'Major & minor', major: 'Major', minor: 'Minor' }
export const degrees = { I: 0, i: 0, ii: 2, iii: 4, IV: 5, V: 7, vi: 9 }
export function isMinor(degree: Cadence) {
  return degree === 'i' || degree === 'ii' || degree === 'iii' || degree === 'vi'
}

export type Settings = {
  pool: Color[]
  plain: boolean
  combine: boolean
  randomRoot: boolean
  vary: boolean
  arpeggio: boolean
  context: keyof typeof contexts
  quality: keyof typeof resolutions
  destinations: Destination[]
}
export type Question = { answer: Color[]; root: number; voicing: number; cadence: Cadence }

export function usesHome(context: Settings['context']) {
  return context === 'secondary' || context === 'mixed'
}

export function cadences({ context, quality, destinations }: Settings): Cadence[] {
  if (context === 'isolated') return ['isolated']
  const choices: Cadence[] = context === 'secondary' ? [] : ['I', 'i']
  if (context === 'mixed') choices.push('isolated')
  if (usesHome(context)) choices.push(...destinations)
  return choices.filter(c => c === 'isolated' || quality === 'both' || isMinor(c) === (quality === 'minor'))
}

export function targetRoot(settings: Settings, cadence: Cadence, key: number) {
  if (!usesHome(settings.context)) return key
  return (key + (cadence === 'isolated' ? 0 : degrees[cadence]) + 7) % 12
}

export function homeKey({ root, cadence }: Question) {
  return (root + 5 + 12 - (cadence === 'isolated' ? 0 : degrees[cadence])) % 12
}

export function isSecondary(c: Cadence): c is Destination {
  return c !== 'isolated' && c !== 'I' && c !== 'i'
}

export function targetIndex(cadence: Cadence) {
  return cadence === 'isolated' ? 0 : isSecondary(cadence) ? 5 : 1
}

export const lessons: { name: string; pool: Color[]; plain: boolean; combine?: boolean; context?: boolean }[] = [
  { name: 'Meet the ninth', pool: ['9'], plain: true },
  { name: 'Flat vs natural ninth', pool: ['♭9', '9'], plain: false },
  { name: 'Sharp vs natural ninth', pool: ['♯9', '9'], plain: false },
  { name: 'All ninths', pool: ['♭9', '9', '♯9'], plain: false },
  { name: 'Meet the thirteenth', pool: ['13'], plain: true },
  { name: 'Flat vs natural thirteenth', pool: ['♭13', '13'], plain: false },
  { name: 'Sharp eleventh', pool: ['♯11'], plain: true },
  { name: 'All single colors', pool: [...colors], plain: true },
  { name: 'Combinations', pool: [...colors], plain: false, combine: true },
  { name: 'In a ii–V–I', pool: [...colors], plain: true, context: true },
]

export function toggle(selection: Color[], color: Color, combine: boolean): Color[] {
  if (selection.includes(color)) return selection.filter(c => c !== color)
  return combine ? [...selection.filter(c => tones[c].family !== tones[color].family), color] : [color]
}

export function questions(settings: Settings): Question[] {
  const { pool, plain, combine, randomRoot, vary } = settings
  if (!pool.length) throw new Error('Choose at least one color.')
  const choices: Color[][] = plain ? [[]] : []
  for (const color of pool) {
    const additions = combine ? choices.filter(set => set.length && set.every(c => tones[c].family !== tones[color].family)) : []
    choices.push([color], ...additions.map(set => [...set, color]))
  }
  const roots = shuffled(Array.from({ length: 12 }, (_, i) => i))
  const voicings = shuffled([0, 1, 2, 3])
  const round: Color[][] = []
  while (round.length < 8) round.push(...shuffled(choices))
  const sequence = shuffled(cadences(settings))
  return shuffled(round.slice(0, 8)).map((answer, i) => {
    const cadence = sequence[i % sequence.length]
    return { answer, cadence, root: targetRoot(settings, cadence, randomRoot ? roots[i] : 0), voicing: vary ? voicings[i % 4] : 0 }
  })
}

// Place a pitch class in the octave starting at floor.
function atOrAbove(pitch: number, floor: number) {
  return floor + ((pitch - floor) % 12 + 12) % 12
}

export function notes(selection: Color[], { root, voicing }: Pick<Question, 'root' | 'voicing'>) {
  const bass = 36 + root
  // Invert the tritone around middle C. The lower voice is E3–A3,
  // leaving at least a minor seventh between it and the bass.
  const low = 52 + root % 6
  const high = low + 6
  const shells = [[low, high], [high, low + 12], [low, high + 12], [low + 12, high + 12]]
  const base = [bass, ...shells[voicing]]
  // Teach the color on top. In varied shapes it can sit between or below the guides.
  const floor = voicing === 0 ? Math.max(60, high + 1) : 60
  const extra = selection.map(c => {
    const { step, family } = tones[c]
    // Keep neighboring alterations in the same register for direct comparison.
    const first = family === 9 ? 1 : family === 13 ? 8 : 6
    return atOrAbove(root + first, floor) + (step - first)
  })
  return { base, extra, full: [...base, ...extra].sort((a, b) => a - b) }
}

export function resolution(color: Color, pitch: number) {
  return pitch + tones[color].landing - tones[color].step
}

// Keep the accompanying chords out of the low register, even when the bass wraps.
const qualities = { m7: [3, 7, 10], '7': [4, 7, 10], maj7: [4, 7, 11], '6': [4, 7, 9] }

// Beat four connects the home cadence to the local ii–V–I.
const connectors: Record<Destination, [number, keyof typeof qualities]> = {
  ii: [9, 'm7'],   // vi shares three notes with the home tonic.
  iii: [5, 'maj7'], // IVmaj7 raises its root a semitone to become the local iiø7.
  IV: [0, '6'],    // Hold the tonic and move its seventh down to the sixth.
  V: [4, 'm7'],    // iii–vi–II7–V7 moves in descending fifths.
  vi: [5, 'maj7'], // IV continues the circle of fifths into the relative minor.
}

function backing(root: number, suffix: keyof typeof qualities) {
  const upper = qualities[suffix].map(step => atOrAbove(root + step, Math.max(52, 46 + root))).sort((a, b) => a - b)
  return { pitches: [36 + root, ...upper], suffix, target: false }
}

export function homeCadence(home: number) {
  return [
    backing((home + 2) % 12, 'm7'),
    backing((home + 7) % 12, '7'),
    backing(home, 'maj7'),
  ]
}

// A tonicized V can land on a major seventh or carry on as the home dominant.
export function localCadence(root: number, voicing: number, quality: 'm7' | 'maj7' | '7', selection: Color[] = []) {
  const { full, base } = notes(selection, { root, voicing })
  const target = { pitches: full, suffix: '7', target: true }
  const minor = quality === 'm7'
  // Connect the guide tones by half step or common tone, independently of the bass.
  const [bass, ...guides] = base
  const third = guides.find(n => (n - bass) % 12 === 4)!
  const seventh = guides.find(n => n !== third)!
  const ii = [atOrAbove(bass + 7, 36), third + 1, seventh, atOrAbove(bass + (minor ? 1 : 2), 60)]
  const arrival = atOrAbove(bass + 5, 36)
  const upper = [third - (minor || quality === '7' ? 1 : 0), seventh - (minor ? 2 : 1), atOrAbove(bass, 60)]
  const destination = [arrival, ...upper.map(n => n < Math.max(52, arrival + 10) ? n + 12 : n)]
  return [
    { pitches: ii.sort((a, b) => a - b), suffix: minor ? 'ø7' : 'm7', target: false },
    target,
    { pitches: destination.sort((a, b) => a - b), suffix: quality, target: false },
  ]
}

export function progression(selection: Color[], question: Question) {
  const { root, voicing, cadence } = question
  if (cadence === 'isolated') return [{ pitches: notes(selection, question).full, suffix: '7', target: true }]
  const local = localCadence(root, voicing, isMinor(cadence) ? 'm7' : cadence === 'V' ? '7' : 'maj7', selection)
  if (!isSecondary(cadence)) return local

  const home = homeKey(question)
  const [step, quality] = connectors[cadence]
  return [
    ...homeCadence(home),
    backing((home + step) % 12, quality),
    ...local,
  ]
}

export function phrase(selection: Color[], question: Question) {
  return progression(selection, question).map(chord => chord.pitches)
}

export function grade(answer: Color[], guess: Color[]) {
  const heard = answer.filter(c => guess.includes(c))
  const missed = answer.filter(c => !guess.includes(c))
  const added = guess.filter(c => !answer.includes(c))
  const score = missed.length || added.length ? heard.length / (answer.length + added.length) : 1
  return { heard, missed, added, score }
}
