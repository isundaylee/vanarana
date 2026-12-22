import { substitution } from './results/answers'
import { KEYS, noteName } from '../transcription/model'
import { phraseTiming } from '../transcription/player'
import type { Instrument } from '../data/samples'
import * as bass from './bass'
import * as quality from './chordQuality'
import { renderTrack } from './listeningTrack'
import type { SavedSettings } from './results/setups'
import type { Answer, QuizResult } from './results/schema'

export type Settings = SavedSettings<'chord-quality'> | SavedSettings<'bass-inversions'>
export type Row = Extract<QuizResult, { quizId: 'chord-quality' | 'bass-inversions' }>
type QuestionFor<Id extends Row['quizId']> = Pick<Extract<Row, { quizId: Id }>['data'], 'settings' | 'question' | 'expected'>
type BassPrompt = QuestionFor<'bass-inversions'>
type QualityPrompt = QuestionFor<'chord-quality'>
export type Prompt = QualityPrompt | BassPrompt

function isBass(p: Prompt): p is BassPrompt {
  return 'key' in p.question
}

export function bassPrompt(settings: SavedSettings<'bass-inversions'>, q: bass.Question): Prompt {
  const { pitches, answer, ...question } = q
  const phrase = settings.task === 'degree' ? [quality.voicing('major', q.key, 0, 0), pitches] : [pitches]
  return { settings, expected: answer as BassPrompt['expected'], question: { ...question, phrase } }
}

export function round(settings: Settings): Prompt[] {
  if ('pool' in settings) return quality.questions(settings).map(({ pitches, answer, ...question }) =>
    ({ settings, expected: answer, question: { ...question, phrase: [pitches] } }))
  return bass.questions(settings).map(q => bassPrompt(settings, q))
}

export function options(s: Settings) {
  return 'pool' in s ? s.pool : bass.choices(s)
}

export function label(s: Settings, choice: string) {
  return 'pool' in s ? quality.labels[choice as quality.Quality] : bass.labels[choice]
}

// Change just the quality, bass role or scale degree for side-by-side comparisons.
export function compare(prompt: Prompt, choice: string, transpose = 0): Prompt {
  if (!isBass(prompt)) {
    const { question: q, settings } = prompt
    const expected = choice as quality.Quality
    const root = (q.root + transpose) % 12
    const inversion = q.inversion % quality.chordTones(expected).length
    const phrase = [quality.voicing(expected, root, q.variation, inversion)]
    return { settings, expected, question: { root, variation: q.variation, inversion, phrase } }
  }
  const { question: q, settings } = prompt
  const degree = settings.task === 'degree' ? Number(choice) - 1 : bass.major.indexOf((q.root - q.key + 12) % 12)
  const inversion = settings.task === 'degree' ? q.inversion : bass.roles.indexOf(choice)
  return bassPrompt(settings, bass.makeQuestion(settings, degree, (q.key + transpose) % 12, q.variation, inversion))
}

export function keepBass(prompt: Prompt, choice: string): Prompt {
  if (!isBass(prompt) || prompt.settings.task !== 'inversion') return compare(prompt, choice)
  const { question: q, settings } = prompt
  const degree = bass.major.indexOf((q.phrase.at(-1)![0] - q.key + 12) % 12)
  const inversion = bass.roles.indexOf(choice)
  const root = (degree + 7 - inversion * 2) % 7
  return bassPrompt(settings, bass.makeQuestion(settings, root, q.key, q.variation, inversion))
}

export function grade(prompt: Prompt, response: string): Answer {
  const score = Number(prompt.expected === response)
  const name = label(prompt.settings, prompt.expected)
  if (isBass(prompt)) {
    const { settings, question, expected } = prompt
    return { quizId: 'bass-inversions', score, tags: [settings.task === 'degree' ? 'Bass degree' : 'Inversion', name],
      data: { settings, question, ...substitution(expected, response as BassPrompt['expected']) } }
  }
  const { settings, question, expected } = prompt
  return { quizId: 'chord-quality', score, tags: [name],
    data: { settings, question, ...substitution(expected, response as quality.Quality) } }
}

export function chordName(q: BassPrompt['question']) {
  const suffix = q.quality === 'major' ? '' : q.quality === 'minor' ? 'm' : q.quality === 'dim' ? 'dim' : quality.labels[q.quality]
  return noteName((q.root - q.key + 12) % 12, q.key) + suffix
}

export function hint({ settings, question: q }: Prompt) {
  if ('key' in q && 'task' in settings) return settings.task === 'degree' ? KEYS[q.key] + ' major' : 'Chord · ' + chordName(q)
  return 'Root · ' + KEYS[q.root]
}

const positions = ['Root position', 'First inversion', 'Second inversion', 'Third inversion', 'Fourth inversion']

function intervalName(tone: number, chord: quality.Quality) {
  if (tone === 9 && chord === 'dim7') return '𝄫7'
  return ['1', '♭2', '2', '♭3', '3', '4', '♭5', '5', '♯5', '6', '♭7', '7'][tone] ?? '9'
}

export function pianoNote(prompt: Prompt, pitch: number) {
  const { root } = prompt.question
  const chord = isBass(prompt) ? prompt.question.quality : prompt.expected
  const step = (pitch - root + 12) % 12
  const tone = quality.chordTones(chord).find(t => t % 12 === step) ?? step
  const degree = intervalName(tone, chord)
  const name = isBass(prompt) ? noteName((pitch - prompt.question.key + 12) % 12, prompt.question.key)
    : noteName(step, root, Number(degree.slice(-1)) - 1)
  return { name, degree }
}

export function analysis(prompt: Prompt) {
  if (isBass(prompt)) {
    const q = prompt.question
    const step = (q.phrase.at(-1)![0] - q.key + 12) % 12
    const note = noteName(step, q.key)
    const chord = chordName(q) + (q.inversion ? '/' + note : '')
    const degree = bass.labels[bass.major.indexOf(step) + 1]
    const role = bass.labels[bass.roles[q.inversion]].toLowerCase()
    return chord + ' · ' + positions[q.inversion] + '. ' + note + ' is the ' + role + ' of the chord and ' + degree + ' in ' + KEYS[q.key] + ' major.'
  }
  const formula = quality.chordTones(prompt.expected).map(t => intervalName(t, prompt.expected))
  return formula.join('  ·  ') + (prompt.settings.inversions ? ' — ' + positions[prompt.question.inversion] : '')
}

export function buildTrack(s: Settings, signal: AbortSignal, instrument: Instrument) {
  const items = Array.from({ length: 8 }, () => round(s)).flat().map(cue => {
    // A screen-off listener needs a root reference for ambiguous inversions.
    const { root, phrase } = cue.question
    const giveRoot = 'task' in s ? s.task === 'inversion' : s.inversions
    const prompt = phraseTiming(giveRoot ? [[48 + root], ...phrase] : phrase)
    const prefix = 'task' in s && s.task === 'degree' ? 'degree' : ''
    return { cue, prompt, words: ['harmony/' + prefix + cue.expected], replay: prompt }
  })
  return renderTrack(items, signal, instrument)
}
