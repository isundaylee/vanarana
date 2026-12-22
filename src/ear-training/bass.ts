import { voicing, type Quality } from './chordQuality.ts'
import { shuffled } from './shuffle.ts'

export type Settings = { task: 'degree' | 'inversion'; randomKey: boolean; sevenths: boolean; vary: boolean }
export type Question = {
  key: number; root: number; quality: Quality; pitches: number[]; variation: number; inversion: number; answer: string
}

export const lessons: { name: string; settings: Settings }[] = [
  { name: 'Triad inversions', settings: { task: 'inversion', randomKey: false, sevenths: false, vary: false } },
  { name: 'Seventh chord inversions', settings: { task: 'inversion', randomKey: false, sevenths: true, vary: false } },
  { name: 'Bass degrees in triads', settings: { task: 'degree', randomKey: false, sevenths: false, vary: false } },
  { name: 'Bass degrees in sevenths', settings: { task: 'degree', randomKey: false, sevenths: true, vary: false } },
]

export const major = [0, 2, 4, 5, 7, 9, 11]
const triads: Quality[] = ['major', 'minor', 'minor', 'major', 'major', 'minor', 'dim']
const sevenths: Quality[] = ['maj7', 'm7', 'm7', 'maj7', '7', 'm7', 'm7b5']
export const roles = ['root', 'third', 'fifth', 'seventh']
export const labels: Record<string, string> = {
  1: '1 · Do', 2: '2 · Re', 3: '3 · Mi', 4: '4 · Fa', 5: '5 · Sol', 6: '6 · La', 7: '7 · Ti',
  root: 'Root', third: 'Third', fifth: 'Fifth', seventh: 'Seventh',
}

export function choices(settings: Settings): string[] {
  return settings.task === 'degree' ? major.map((_, i) => String(i + 1)) : roles.slice(0, settings.sevenths ? 4 : 3)
}

export function questions(settings: Settings): Question[] {
  const keys = shuffled(Array.from({ length: 12 }, (_, i) => i))
  const variations = shuffled([0, 1, 2, 3, 0, 1, 2, 3])
  const positions = settings.sevenths ? [0, 1, 2, 3] : [0, 1, 2]
  const inversions: number[] = []
  while (inversions.length < 8) inversions.push(...shuffled(positions))

  // Cover every degree once, then repeat one with a different bass role.
  const degrees = shuffled(major.map((_, i) => i))
  degrees.push(degrees[inversions.findIndex(position => position !== inversions[7])])
  return shuffled(degrees.map((degree, i) => {
    const key = settings.randomKey ? keys[i] : 0
    const variation = settings.vary ? variations[i] : 0
    const inversion = inversions[i]
    return makeQuestion(settings, degree, key, variation, inversion)
  }))
}

export function makeQuestion(settings: Settings, degree: number, key: number, variation: number, inversion: number): Question {
  const qualities = settings.sevenths ? sevenths : triads
  // Stacking diatonic thirds advances two scale steps per inversion.
  const rootDegree = settings.task === 'degree' ? (degree + 7 - 2 * inversion) % 7 : degree
  const root = (key + major[rootDegree]) % 12
  const quality = qualities[rootDegree]
  const answer = settings.task === 'degree' ? String(degree + 1) : roles[inversion]
  return { key, root, quality, pitches: voicing(quality, root, variation, inversion), variation, inversion, answer }
}
