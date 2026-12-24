import { shuffled } from './shuffle.ts'
import { cadence } from './mistakes.ts'

export const degrees = [
  '1', 's1', 'b2', '2', 's2', 'b3', '3', '4', 's4', 'b5', '5', 's5', 'b6', '6', 's6', 'b7', '7',
] as const
export type Degree = typeof degrees[number]
export type Settings = { instrument: 'Piano' | 'Strings'; pool: Degree[]; randomKey: boolean; grouped?: boolean; cadence?: boolean }
export type Question = { key: number; expected: Degree; phrase: number[][] }

export const syllables: Record<Degree, string> = {
  1: 'Do', s1: 'Di', b2: 'Ra', 2: 'Re', s2: 'Ri', b3: 'Me', 3: 'Mi', 4: 'Fa', s4: 'Fi',
  b5: 'Se', 5: 'Sol', s5: 'Si', b6: 'Le', 6: 'La', s6: 'Li', b7: 'Te', 7: 'Ti',
}
export const semitones: Record<Degree, number> = {
  1: 0, s1: 1, b2: 1, 2: 2, s2: 3, b3: 3, 3: 4, 4: 5, s4: 6,
  b5: 6, 5: 7, s5: 8, b6: 8, 6: 9, s6: 10, b7: 10, 7: 11,
}
export const labels = Object.fromEntries(degrees.map(d =>
  [d, d.replace('s', '♯').replace('b', '♭') + ' · ' + syllables[d]])) as Record<Degree, string>

export const ascending: Degree[] = ['1', 's1', '2', 's2', '3', '4', 's4', '5', 's5', '6', 's6', '7', '1']
export const descending: Degree[] = ['1', '7', 'b7', '6', 'b6', '5', 'b5', '4', '3', 'b3', '2', 'b2', '1']

export const lessons: { name: string; pool: Degree[] }[] = [
  { name: 'Ra vs Re', pool: ['b2', '2'] },
  { name: 'Me vs Mi', pool: ['b3', '3'] },
  { name: 'Seconds and thirds', pool: ['b2', '2', 'b3', '3'] },
  { name: 'Le vs La', pool: ['b6', '6'] },
  { name: 'Te vs Ti', pool: ['b7', '7'] },
  { name: 'Sixths and sevenths', pool: ['b6', '6', 'b7', '7'] },
  { name: 'Se vs Sol', pool: ['b5', '5'] },
  { name: 'Fa vs Fi', pool: ['4', 's4'] },
  { name: 'Do vs Di', pool: ['1', 's1'] },
  { name: 'Re vs Ri', pool: ['2', 's2'] },
  { name: 'Sol vs Si', pool: ['5', 's5'] },
  { name: 'La vs Li', pool: ['6', 's6'] },
  { name: 'Five chromatic tones', pool: ['b2', 'b3', 's4', 'b6', 'b7'] },
  { name: 'All 12 · mixed', pool: ['1', 'b2', '2', 'b3', '3', '4', 's4', '5', 'b6', '6', 'b7', '7'] },
  { name: 'All 12 · raised', pool: ascending.slice(0, -1) },
  { name: 'All 12 · lowered', pool: descending.slice(1).reverse() },
  { name: 'Do check · Do, Mi, Sol', pool: ['1', '3', '5'] },
]

// A single pitch against a tonic cannot distinguish Di from Ra, etc.
export function validPool(pool: readonly string[]): pool is Degree[] {
  return pool.length >= 2 && pool.length <= 12
    && pool.every(d => Object.hasOwn(semitones, d))
    && new Set(pool.map(d => semitones[d as Degree])).size === pool.length
}

export function lessonIndex({ pool }: Pick<Settings, 'pool'>) {
  return lessons.findIndex(l => l.pool.length === pool.length && l.pool.every(d => pool.includes(d)))
}

export function directions({ cadence, grouped }: Settings) {
  const reference = cadence ? 'the IV–V7–I cadence' : 'the tonic chord'
  return 'Hear ' + reference + ', then sing the single note relative to Do.' +
    (grouped ? ' Keep the same Do for four questions at a time.' : '')
}

export function makeQuestion(key: number, expected: Degree, withCadence = false): Question {
  const reference = withCadence ? cadence(key) : [[48 + key, 52 + key, 55 + key]]
  return { key, expected, phrase: [...reference, [60 + key + semitones[expected]]] }
}

export function scale(key: number, direction: 'ascending' | 'descending'): number[][] {
  return ascending.map((_, i) => [60 + key + (direction === 'ascending' ? i : 12 - i)])
}

export function questions({ pool, randomKey, grouped, cadence }: Settings, previousKey?: number): Question[] {
  if (!validPool(pool)) throw Error('Choose two to twelve distinct pitches.')
  if (grouped && !randomKey) throw Error('Key groups require random keys.')
  const keys = shuffled(Array.from({ length: 12 }, (_, i) => i).filter(key => key !== previousKey))
  const answers: Degree[] = []
  const cycle = shuffled(pool)
  while (answers.length < 8) answers.push(...(grouped ? cycle : shuffled(pool)))
  const order = grouped ? [...shuffled(answers.slice(0, 4)), ...shuffled(answers.slice(4, 8))] : shuffled(answers.slice(0, 8))
  return order.map((degree, i) => makeQuestion(randomKey ? keys[grouped ? Math.floor(i / 4) : i] : 0, degree, cadence))
}

export function generate({ pool, randomKey, cadence }: Settings, previous?: Degree): Question {
  if (!validPool(pool)) throw Error('Choose two to twelve distinct pitches.')
  const choices = pool.filter(d => d !== previous)
  return makeQuestion(randomKey ? Math.floor(Math.random() * 12) : 0, shuffled(choices)[0], cadence)
}
