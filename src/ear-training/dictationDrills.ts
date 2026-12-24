import * as bass from './bass'
import { voicing } from './chordQuality'
import { isHarmony, line, mistakes, taskNames, type Settings, type Task } from './dictationSchema'
import { shuffled } from './shuffle'
import type { ChordPlayer } from '../transcription/player'

export type Prompt = {
  settings: Settings
  question: { key: number; phrase: number[][] }
  expected: string[]
}

export const choices = (task: Task) => task === 'rhythm' ? ['1', '2', '3', '4', '0']
  : task === 'contour' ? ['down', 'same', 'up'] : bass.major.map((_, i) => String(i + 1))

const directions: Record<string, string> = { down: '↓ Down', same: '→ Same', up: '↑ Up' }
export function label(task: Task, token: string) {
  if (task === 'rhythm') return token === '0' ? 'Rest' : token
  return task === 'contour' ? directions[token] : bass.solfege[Number(token) - 1]
}

export const instructions = {
  bass: 'After the tonic chord, sing the lowest note of each chord. Enter its degree.',
  top: 'After the tonic chord, follow the highest note of each chord. Enter its degree.',
  outer: 'Skip the tonic cue. Enter the whole bass line first, then the top line.',
  melody: 'Hear the tonic chord, then enter the scale degrees of the single notes.',
  contour: 'Start on Do. For each new pitch, compare it with the previous one.',
  rhythm: 'Count the lower clicks between high clicks. Choose Rest if you hear none. The last high click ends the exercise.',
}

export function round(settings: Settings): Prompt[] {
  const { task, length, randomKey, vary } = settings
  if (task === 'rhythm') {
    // Include rests without ever presenting a completely empty drill.
    const counts = choices('rhythm')
    return shuffled(Array.from({ length: 8 }, (_, i) => ({
      settings, question: { key: 0, phrase: [] },
      expected: shuffled([counts[i % counts.length], ...shuffled(counts.slice(0, 4)).slice(0, length - 1)]),
    })))
  }
  // Stack independent columns of the existing eight-question bass degree
  // drill. Each position covers all seven degrees across the round.
  const drill: bass.Settings = { task: 'degree', randomKey, vary, sevenths: false }
  const columns = Array.from({ length }, () => bass.questions(drill))
  return columns[0].map(({ key }, i) => {
    const cue = task === 'contour' ? [60 + key] : voicing('major', key, 0, 0)
    const targets = columns.map(column => {
      const { answer, variation, inversion } = column[i]
      const index = Number(answer) - 1
      return isHarmony(task) ? bass.makeQuestion(drill, index, key, variation, inversion).pitches
        : [60 + key + bass.major[index] - (index > 3 ? 12 : 0)]
    })
    const phrase = [cue, ...targets]
    return { settings, question: { key, phrase }, expected: line(task, key, phrase) }
  })
}

export function grade(prompt: Prompt, response: string[]) {
  const errors = mistakes(prompt.expected, response)
  const score = (prompt.expected.length - errors.length) / prompt.expected.length
  return { quizId: 'dictation' as const, score, tags: [taskNames[prompt.settings.task]],
    data: { ...prompt, response, errors } }
}

export const beatMs = 1000

export async function playDrill(player: ChordPlayer, prompt: Prompt) {
  const { expected, question, settings } = prompt
  await player.playPhrase(question.phrase)
  if (settings.task !== 'rhythm') return
  // Use the chart metronome's two clicks. Center subdivisions between
  // beat boundaries so the first click never masks the beat marker.
  const pattern = expected.flatMap((token, beat) => [
    { quarter: beat, accent: true },
    ...Array.from({ length: Number(token) }, (_, i) => ({
      quarter: beat + (i + .5) / Number(token), accent: false,
    })),
  ])
  pattern.push({ quarter: expected.length, accent: true })
  player.startMetronome(60000 / beatMs, expected.length * beatMs / 1000 + .1, undefined, pattern)
}
