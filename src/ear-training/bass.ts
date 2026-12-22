import { voicing, type Quality } from './chordQuality.ts'
import { shuffled } from './shuffle.ts'

export type Settings = {
  task: 'degree' | 'inversion'; randomKey: boolean; sevenths: boolean; vary: boolean
  stage?: 'solo' | 'pair' | 'octave' | 'line'
  boost?: number
}
export type Question = {
  key: number; root: number; quality: Quality; pitches: number[]; variation: number; inversion: number; answer: string
}

export const lessons: { name: string; settings: Settings }[] = [
  { name: 'Triad inversions', settings: { task: 'inversion', randomKey: false, sevenths: false, vary: false } },
  { name: 'Seventh chord inversions', settings: { task: 'inversion', randomKey: false, sevenths: true, vary: false } },
  { name: '1 · Bass alone', settings: { task: 'degree', stage: 'solo', randomKey: false, sevenths: false, vary: false } },
  { name: '2 · Bass + one note', settings: { task: 'degree', stage: 'pair', randomKey: false, sevenths: false, vary: false } },
  { name: '3 · Bass an octave lower', settings: { task: 'degree', stage: 'octave', randomKey: false, sevenths: false, vary: false } },
  { name: '4 · Bass in triads', settings: { task: 'degree', randomKey: false, sevenths: false, vary: false } },
  { name: '5 · Moving bass lines', settings: { task: 'degree', stage: 'line', randomKey: false, sevenths: false, vary: false } },
  { name: 'Bass degrees in sevenths', settings: { task: 'degree', randomKey: false, sevenths: true, vary: false } },
]

export function lessonIndex(s: Settings) {
  return lessons.findIndex(({ settings: l }) => l.task === s.task && l.sevenths === s.sevenths && l.stage === s.stage)
}

export function directions(s: Settings) {
  switch (s.stage) {
    case 'solo': return 'Hear the tonic chord, then sing the single note in solfège.'
    case 'pair': return 'Hear the tonic chord, then sing the lower of the two notes.'
    case 'octave': return 'Hear the tonic chord, then sing the bass under the two higher notes.'
    case 'line': return 'Follow the bass through four chords. Name the final bass degree.'
    default: return 'Hear the tonic chord, then sing the lowest note of the second chord.'
  }
}

export const major = [0, 2, 4, 5, 7, 9, 11]
const triads: Quality[] = ['major', 'minor', 'minor', 'major', 'major', 'minor', 'dim']
const sevenths: Quality[] = ['maj7', 'm7', 'm7', 'maj7', '7', 'm7', 'm7b5']
export const roles = ['root', 'third', 'fifth', 'seventh']
export const solfege = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Ti']
export const labels: Record<string, string> = {
  ...Object.fromEntries(solfege.map((name, i) => [i + 1, (i + 1) + ' · ' + name])),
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

// Start on I and lead into the target with a short diatonic progression.
// Keep the same lead-in when the learner compares different final notes.
export function phrase(s: Settings, q: Question, leadIn?: number[][]): number[][] {
  const { key, pitches } = q
  if (s.task === 'inversion') return [pitches]
  const tonic = voicing('major', key, 0, 0)
  switch (s.stage) {
    case 'solo': return [tonic, [pitches[0]]]
    case 'pair': return [tonic, pitches.slice(0, 2)]
    case 'octave': {
      const [bottom, ...upper] = pitches
      return [tonic, [36 + bottom % 12, ...upper]]
    }
    case 'line': {
      if (leadIn) return [...leadIn, pitches]
      // I–IV–V, I–vi–ii, I–V–vi, I–iii–IV. Keep the final bass moving.
      const paths = [[3, 4], [5, 1], [4, 5], [2, 3]].filter(([, last]) => last !== Number(q.answer) - 1)
      const middle = shuffled(paths)[0].map(d => voicing(triads[d], (key + major[d]) % 12, 0, 0))
      return [tonic, ...middle, pitches]
    }
    default: return [tonic, pitches]
  }
}
