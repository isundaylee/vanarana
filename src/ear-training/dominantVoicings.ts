import { shuffled } from './shuffle'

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

export type Settings = {
  pool: Color[]
  plain: boolean
  combine: boolean
  root: number
  randomRoot: boolean
  vary: boolean
  context: boolean
}
export type Question = { answer: Color[]; root: number; voicing: number }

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
  const { pool, plain, combine, root, randomRoot, vary } = settings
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
  return shuffled(round.slice(0, 8)).map((answer, i) => ({
    answer, root: randomRoot ? roots[i] : root, voicing: vary ? voicings[i % 4] : 0,
  }))
}

// Place a pitch class in the octave starting at floor.
function atOrAbove(pitch: number, floor: number) {
  return floor + ((pitch - floor) % 12 + 12) % 12
}

export function notes(selection: Color[], { root, voicing }: Question) {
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

export function phrase(selection: Color[], question: Question, context: boolean) {
  const { full, base } = notes(selection, question)
  if (!context) return [full]
  // Connect the guide tones by half step or common tone, independently of the bass.
  const [bass, ...guides] = base
  const third = guides.find(n => (n - bass) % 12 === 4)!
  const seventh = guides.find(n => n !== third)!
  const ii = [atOrAbove(bass + 7, 36), third + 1, seventh, atOrAbove(bass + 2, 60)]
  const tonicBass = atOrAbove(bass + 5, 36)
  // G♭7 → C♭maj7 would otherwise put the tonic third just above B2.
  const tonicThird = seventh - 1
  const tonic = [tonicBass, third, tonicThird < tonicBass + 10 ? tonicThird + 12 : tonicThird, atOrAbove(bass, 60)]
  return [ii.sort((a, b) => a - b), full, tonic.sort((a, b) => a - b)]
}

export function grade(answer: Color[], guess: Color[]) {
  const heard = answer.filter(c => guess.includes(c))
  const missed = answer.filter(c => !guess.includes(c))
  const added = guess.filter(c => !answer.includes(c))
  const score = missed.length || added.length ? heard.length / (answer.length + added.length) : 1
  return { heard, missed, added, score }
}
