import { major } from './bass.ts'
import { voicing } from './chordQuality.ts'
import { shuffled } from './shuffle.ts'

export const stages = ['wide', 'major', 'minor', 'embedded', 'change', 'order'] as const
export type Stage = typeof stages[number]
export const titles: Record<Stage, string> = {
  order: 'Pitch order in a triad',
  wide: 'Thirds and fourths',
  major: 'Major seconds',
  minor: 'Minor seconds',
  embedded: 'Seconds inside chords',
  change: 'Which voice moved?',
}

export type Settings = { stage: Stage; randomKey: boolean; balance: number }
export type Question = { key: number; voice: number; phrase: number[][]; answer: string }

const degrees = major.map((_, i) => String(i + 1))
export function choices({ stage }: Settings): string[] {
  if (stage === 'order') return ['1', '2', '3']
  if (stage === 'change') return ['1', '2', '3', '4']
  if (stage === 'minor') return ['1', '3', '4', '7']
  return [...degrees]
}

// Zero-based diatonic offsets can cross the tonic in either direction.
function step(n: number) {
  return major[(n % 7 + 7) % 7] + 12 * Math.floor(n / 7)
}

function pitches(key: number, offsets: number[], high: boolean) {
  const bottom = (high ? 60 : 48) + (key + step(offsets[0]) + 12) % 12
  return offsets.map(n => bottom + step(n) - step(offsets[0]))
}

function motion(key: number, voice: number, high: boolean): Question {
  const root = Math.floor(Math.random() * 7)
  const stack = [root, root + 2, root + 4, root + 6]
  const before = pitches(key, stack, high)
  const after = [...before]
  // Moving into the seventh chord keeps the outer notes inside the octave.
  const direction = voice === 0 ? 1 : voice === 3 ? -1 : Math.random() < .5 ? 1 : -1
  const n = stack[voice]
  after[voice] += step(n + direction) - step(n)
  return { key, voice, phrase: Math.random() < .5 ? [before, after] : [after, before], answer: String(voice + 1) }
}

function secondAnswers(stage: 'major' | 'minor', voice: number) {
  const gap = stage === 'major' ? 2 : 1
  return degrees.filter((_, i) => step(i - voice + 1) - step(i - voice) === gap)
}

function make({ stage }: Settings, key: number, voice: number, answer: string | undefined, high: boolean): Question {
  if (stage === 'order') {
    // Vary inversion independently of the probe so no chord role gives away its rank.
    const bottom = Math.floor(Math.random() * 7)
    const shape = shuffled([[0, 2, 4], [0, 2, 5], [0, 3, 5]])[0]
    const chord = pitches(key, shape.map(n => n + bottom), high)
    const position = answer ? Number(answer) - 1 : voice
    return { key, voice: position, phrase: [chord, [chord[position]]], answer: String(position + 1) }
  }
  if (stage === 'change') return motion(key, answer ? Number(answer) - 1 : voice, high)
  const seconds = stage === 'major' || stage === 'minor'
  const options = seconds ? secondAnswers(stage, voice) : degrees
  const target = answer ?? shuffled(options)[0]
  // Reversing a confusion can put a requested degree on the other side of the interval.
  if (seconds && !options.includes(target)) voice = 1 - voice
  const degree = Number(target) - 1
  let shape: number[]
  if (stage === 'embedded') {
    // Invert a diatonic seventh chord so the target touches the only second.
    const pair = voice === 0 ? 0 : voice === 3 ? 2 : Math.random() < .5 ? voice : voice - 1
    shape = [0, 2, 4, 6].map((n, i) => i > pair ? n - 1 : n)
  } else if (stage === 'wide') {
    // Exclude the augmented fourth Fa–Ti.
    const fourth = degree - 3 * voice
    shape = [0, step(fourth + 3) - step(fourth) === 5 && Math.random() < .5 ? 3 : 2]
  } else {
    shape = [0, 1]
  }
  const notes = pitches(key, shape.map(n => degree + n - shape[voice]), high)
  return { key, voice, phrase: [voicing('major', key, 0, 0), notes], answer: target }
}

export function makeQuestion(settings: Settings, key: number, voice: number, answer?: string): Question {
  return make(settings, key, voice, answer, Math.random() < .5)
}

export function questions(settings: Settings): Question[] {
  const { stage } = settings
  const count = stage === 'change' || stage === 'embedded' ? 4 : 2
  const keys = shuffled(Array.from({ length: 12 }, (_, i) => i))
  const registers = shuffled([true, false, true, false])
  let answers = shuffled(degrees)
  if (stage === 'order') {
    const ranks = shuffled(choices(settings))
    answers = [...ranks, ...ranks, ...ranks.slice(0, 2)]
  } else if (stage === 'minor') {
    answers = [0, 1].flatMap(v => {
      const pair = secondAnswers('minor', v)
      return [...pair, ...pair]
    })
  } else if (stage === 'major') {
    // Mi and Ti can only be upper notes. Do and Fa can only be lower notes.
    const [a, b, c] = shuffled(['2', '5', '6'])
    answers = ['1', '4', a, b, '3', '7', c, a]
  } else if (stage === 'change') {
    answers = ['1', '1', '2', '2', '3', '3', '4', '4']
  } else {
    answers.push(answers[0])
  }
  return shuffled(answers.map((answer, i) => {
    const key = settings.randomKey ? keys[i] : 0
    const voice = Math.floor(i * count / 8)
    const high = stage === 'minor' ? (i % 4 < 2) : stage === 'change' ? i % 2 === 0 : registers[i % 4]
    return make(settings, key, voice, answer, high)
  }))
}
