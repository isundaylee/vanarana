import { z } from 'zod'
import { major } from './bass.ts'

export const tasks = ['motion', 'bass', 'top', 'outer', 'melody', 'contour', 'rhythm', 'attacks'] as const
export const taskNames = {
  bass: 'Bass line', top: 'Top line', outer: 'Both outer voices',
  melody: 'Melody degrees', contour: 'Melodic contour', rhythm: 'Beat subdivisions',
  motion: 'Bass motion', attacks: 'Onbeat and offbeat attacks',
}
export const dictationSettings = z.object({
  task: z.enum(tasks), length: z.union([z.literal(2), z.literal(3), z.literal(4)]),
  instrument: z.enum(['Piano', 'Strings']), randomKey: z.boolean(), vary: z.boolean(),
}).refine(s => (!s.vary || isHarmony(s.task)) && !(isRhythm(s.task) && s.randomKey))
export type Settings = z.infer<typeof dictationSettings>
export type Task = typeof tasks[number]
export function isHarmony(task: Task) {
  return task === 'bass' || task === 'top' || task === 'outer' || task === 'motion'
}

export function isRhythm(task: Task) {
  return task === 'rhythm' || task === 'attacks'
}

export function degree(key: number, pitch: number) {
  return String(major.indexOf((pitch - key + 12) % 12) + 1)
}

export function line(task: Task, key: number, phrase: number[][]) {
  const notes = phrase.slice(1)
  if (task === 'contour' || task === 'motion') return notes.map(([pitch], i) =>
    pitch === phrase[i][0] ? 'same' : pitch > phrase[i][0] ? 'up' : 'down')
  const low = notes.map(chord => degree(key, chord[0]))
  const high = notes.map(chord => degree(key, chord.at(-1)!))
  return task === 'outer' ? [...low, ...high] : task === 'top' ? high : low
}

export function mistakes(expected: string[], response: string[]) {
  return expected.flatMap((value, i) => value === response[i] ? [] :
    [{ position: i + 1, expected: value, response: response[i] }])
}

const token = z.string().max(4)
export const dictationData = z.object({
  settings: dictationSettings,
  question: z.object({ key: z.int().min(0).max(11), phrase: z.array(z.array(z.int().min(0).max(127)).min(1).max(3)).max(5) }),
  expected: token.array().max(8), response: token.array().max(8),
  errors: z.array(z.object({ position: z.int().positive(), expected: token, response: token })).max(8),
}).refine(({ settings: s, question: { key, phrase }, expected, response, errors }) => {
  const n = s.length * (s.task === 'outer' ? 2 : 1)
  if (expected.length !== n || response.length !== n || (!s.randomKey && key)) return false
  const valid = s.task === 'rhythm' ? /^[0-4]$/ : s.task === 'attacks' ? /^(on|off|both|rest)$/
    : s.task === 'contour' || s.task === 'motion' ? /^(up|down|same)$/ : /^[1-7]$/
  if (![...expected, ...response].every(v => valid.test(v))) return false
  const missed = mistakes(expected, response)
  if (missed.length !== errors.length || missed.some((e, i) => e.position !== errors[i].position ||
    e.expected !== errors[i].expected || e.response !== errors[i].response)) return false
  if (isRhythm(s.task)) return !phrase.length && expected.some(v => v !== '0' && v !== 'rest')
  if (phrase.length !== s.length + 1 || phrase.some((chord, i) =>
    chord.length !== (isHarmony(s.task) || (!i && s.task === 'melody') ? 3 : 1) ||
    chord.some((pitch, j) => degree(key, pitch) === '0' || (j > 0 && pitch <= chord[j - 1])))) return false
  return degree(key, phrase[0][0]) === '1' && line(s.task, key, phrase).every((value, i) => value === expected[i])
})
