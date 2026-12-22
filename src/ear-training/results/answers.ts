import type { Instrument } from '../../data/samples'
import type { Chord } from '../../transcription/model'
import { grade, isMinor, phrase, tones, type Color, type Settings, type Question } from '../dominantVoicings'
import { cadence, clipWindow, scoreKey, voicing, type Question as MistakeQuestion, type History as Totals } from '../mistakes'
import { example, type Arrival, type Question as Progression, type Settings as Setup } from '../progressions'
import type { Answer, QuizResult } from './schema'
import type { History } from './client'

export function colorAnswer(settings: Settings, instrument: Instrument, q: Question, response: Color[]): Answer {
  const { answer: expected, ...question } = q
  const { score, missed, added } = grade(expected, response)
  return {
    quizId: 'dominant-colors', score, tags: [q.cadence, ...expected.map(c => 'Family ' + tones[c].family)],
    data: { settings: { ...settings, instrument }, question: { ...question, phrase: phrase(expected, q) },
      expected, response, errors: { missed, added } },
  }
}

export function substitution<T>(expected: T, response: T) {
  return { expected, response, errors: expected === response ? [] : [{ type: 'substitution' as const, expected, response }] }
}

export function progressionAnswer(settings: Setup, instrument: Instrument, q: Progression, response: Arrival): Answer {
  const { answer: expected, ...question } = q
  return {
    quizId: 'chord-progressions', score: Number(expected === response),
    tags: [isMinor(expected) ? 'Minor' : 'Major', q.direct ? 'From tonic triad' : q.pair ? 'ii–V' : 'V only', expected],
    data: { settings: { ...settings, instrument }, question: { ...question, phrase: example(q).full },
      ...substitution(expected, response) },
  }
}

type MistakeSettings = Extract<QuizResult, { quizId: 'my-mistakes' }>['data']['settings']
export function mistakeAnswer(settings: MistakeSettings, q: MistakeQuestion, response: Chord): Answer {
  const { item: source, target, key, floor, options } = q
  const { mode, group, focus, padding } = settings
  const clip = mode === 'Recordings' && source.clip ? clipWindow(source.clip, padding) : undefined
  return {
    quizId: 'my-mistakes', score: Number(target === response), tags: focus ? [focus] : source.tags[group],
    data: { settings, question: { source, key, floor, options, clip, phrase: [...cadence(key), voicing(target, key, floor)] },
      ...substitution(target, response) },
  }
}

export function totals({ imports, results }: History): Totals {
  const history: Totals = Object.create(null)
  function add(key: string, attempts: number, correct: number) {
    const row = history[key] ??= { attempts: 0, correct: 0 }
    row.attempts += attempts
    row.correct += correct
  }
  for (const snapshot of imports) {
    for (const [key, row] of Object.entries(snapshot.history)) add(key, row.attempts, row.correct)
  }
  for (const r of results) {
    if (r.quizId !== 'my-mistakes') continue
    const { mode, group } = r.data.settings
    for (const tag of r.tags) add(scoreKey(mode, group, tag), 1, Number(r.correct))
  }
  return history
}
