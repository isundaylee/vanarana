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

// Keep the guide tones fixed when comparing colors. Higher shells bury the extensions.
const shells = [[0, 4, 10], [0, 10, 16], [0, 4, 22], [0, 16, 22]]
export function notes(selection: Color[], { root, voicing }: Question) {
  const bass = 48 + (root >= 6 ? root - 12 : root)
  const base = shells[voicing].map(n => bass + n)
  const extra = selection.map(c => bass + 12 + tones[c].step)
  return { base, extra, full: [...base, ...extra].sort((a, b) => a - b) }
}

export function phrase(selection: Color[], question: Question, context: boolean) {
  const { full, base } = notes(selection, question)
  if (!context) return [full]
  // For C7, approach from Gm7 and resolve to Fmaj7.
  const transpose = (chord: number[]) => chord.map(n => base[0] + n)
  return [transpose([-5, 5, 10, 14]), full, transpose([5, 9, 12, 16])]
}

export function grade(answer: Color[], guess: Color[]) {
  const heard = answer.filter(c => guess.includes(c))
  const missed = answer.filter(c => !guess.includes(c))
  const added = guess.filter(c => !answer.includes(c))
  const score = missed.length || added.length ? heard.length / (answer.length + added.length) : 1
  return { heard, missed, added, score }
}
