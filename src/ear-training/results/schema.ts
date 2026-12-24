import { dictationData } from '../dictationSchema.ts'
import { z } from 'zod'
import { validQuality, type Quality } from '../../transcription/qualities.ts'
import { choices, stages } from '../voices.ts'
import { major } from '../bass.ts'
import { qualities } from '../chordQuality.ts'
import { degrees, semitones, validPool } from '../chromatic.ts'
import { cadence } from '../mistakes.ts'

const qualityName = z.enum(qualities)
const id = z.string().regex(/^[a-f0-9]{32}$/)
const count = z.int().nonnegative()
const key = count.max(11)
const instrument = z.enum(['Piano', 'Strings'])
const phrase = z.array(z.array(count.max(127)).min(1).max(24)).min(1).max(16)
const strings = z.array(z.string().max(256)).max(64)
const colors = z.array(z.enum(['♭9', '9', '♯9', '♯11', '♭13', '13'])).max(6)
const destination = z.enum(['ii', 'iii', 'IV', 'V', 'vi'])
const resolution = z.union([destination, z.literal('I')])
const chord = z.object({
  id: z.string(), root: key, quality: z.custom<Quality>(validQuality), bass: key.optional(),
  rootSpelling: z.string().optional(), bassSpelling: z.string().optional(),
})
const seconds = z.number().nonnegative()
const group = z.enum(['Root pairs', 'Same bass', 'Different bass', 'Chord quality', 'Shared notes'])
const source = z.object({
  chart: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/), name: z.string(), bar: count.positive(),
  slot: count.positive(), key, entry: chord, reference: chord, tags: z.record(group, strings),
  clip: z.object({ target: seconds, end: seconds, duration: seconds }).optional(),
})
const common = {
  version: z.literal(1), id, sessionId: id, timestamp: z.iso.datetime(), questionIndex: count,
  score: z.number().min(0).max(1), correct: z.boolean(), tags: strings,
  replayCount: count, responseTimeMs: count, retryOf: id.optional(),
  cueOffsetMs: count.optional(), premature: z.boolean().optional(),
  firstJudgment: z.object({
    response: z.union([z.string().max(256), strings]), correct: z.boolean(),
    responseTimeMs: count, premature: z.boolean(),
  }).optional(),
}
const substitution = <T extends z.ZodType>(value: T) => z.object({
  expected: value, response: value,
  errors: z.array(z.object({ type: z.literal('substitution'), expected: value, response: value })).max(1),
})
export const colorSettings = z.object({
  instrument, pool: colors.min(1), plain: z.boolean(), combine: z.boolean(), randomRoot: z.boolean(),
  vary: z.boolean(), arpeggio: z.boolean(), context: z.enum(['isolated', 'tonic', 'secondary', 'mixed']),
  quality: z.enum(['both', 'major', 'minor']), destinations: z.array(destination),
})
export const voiceSettings = z.object({
  instrument, stage: z.enum(stages), randomKey: z.boolean(), balance: z.int().min(-12).max(12),
}).refine(s => s.stage !== 'order' || s.balance === 0)
const voiceData = substitution(z.string().regex(/^[1-7]$/)).extend({
  settings: voiceSettings,
  question: z.object({ key, voice: count.max(3), phrase: phrase.length(2) }),
}).refine(({ settings, question, expected, response }) => {
  const { voice, key, phrase: [first, last] } = question
  if (!first || !last || !choices(settings).includes(response) || !choices(settings).includes(expected)) return false
  if (settings.stage === 'order') return first.length === 3 && first[0] < first[1] && first[1] < first[2]
    && last.length === 1 && last[0] === first[voice] && expected === String(voice + 1)
  const change = settings.stage === 'change'
  const size = change || settings.stage === 'embedded' ? 4 : 2
  if (voice >= size || last.length !== size || first.length !== (change ? 4 : 3)) return false
  if (change) return expected === String(voice + 1) && first.every((n, i) => (n !== last[i]) === (i === voice))
  return major[Number(expected) - 1] === (last[voice] - key + 12) % 12
})
const degree = z.enum(degrees)
export const chromaticSettings = z.object({
  instrument, pool: z.array(degree).refine(validPool), randomKey: z.boolean(),
  grouped: z.boolean().optional(), cadence: z.boolean().optional(),
}).refine(s => !s.grouped || s.randomKey)
const chromaticData = substitution(degree).extend({
  settings: chromaticSettings,
  question: z.object({ key, phrase: phrase.max(4) }),
}).refine(({ settings, question, expected, response }) => {
  const { key, phrase } = question
  const target = phrase.at(-1)
  if (!settings.pool.includes(expected) || !settings.pool.includes(response) || (!settings.randomKey && key !== 0)
    || target?.length !== 1 || (target[0] - key + 12) % 12 !== semitones[expected]) return false
  if (settings.cadence) return phrase.length === 4 && cadence(key).every((chord, i) =>
    phrase[i].length === chord.length && chord.every((pitch, j) => phrase[i][j] === pitch))
  return phrase.length === 2 && phrase[0].length === 3 && [0, 4, 7].every((step, i) => (phrase[0][i] - key + 12) % 12 === step)
})
export const qualitySettings = z.object({
  instrument, pool: z.array(qualityName).min(2).max(8).refine(p => new Set(p).size === p.length),
  randomRoot: z.boolean(), vary: z.boolean(), inversions: z.boolean(),
})
export const bassSettings = z.object({
  instrument, task: z.enum(['degree', 'inversion']), randomKey: z.boolean(), sevenths: z.boolean(), vary: z.boolean(),
  stage: z.enum(['solo', 'pair', 'octave', 'line']).optional(), boost: count.max(12).optional(),
}).refine(s => !s.stage || (s.task === 'degree' && !s.sevenths &&
  (s.stage !== 'solo' || (!s.boost && !s.vary))))
const bassAnswer = z.enum(['1', '2', '3', '4', '5', '6', '7', 'root', 'third', 'fifth', 'seventh'])
const harmony = z.object({ root: key, variation: count.max(3), inversion: count.max(4), phrase: phrase.max(2) })
export const progressionSettings = z.object({
  instrument, pool: z.array(resolution).min(2), approach: z.enum(['direct', 'pair', 'dominant', 'mixed']),
  key: z.union([key, z.literal('random')]), predict: z.boolean(), vary: z.boolean(),
}).refine(s => s.approach !== 'direct' || !s.predict)
export const mistakeSettings = z.object({
  mode: z.enum(['Piano', 'Recordings', 'Transfer']), group, focus: z.string(),
  sources: z.array(source.shape.chart).max(256).optional(), reviewSeen: z.boolean().optional(),
  padding: z.object({ leadIn: seconds, release: seconds }),
})

export const resultSchema = z.discriminatedUnion('quizId', [
  z.object({ ...common, quizId: z.literal('dominant-colors'), data: z.object({
    settings: colorSettings,
    question: z.object({ root: key, cadence: z.union([resolution, z.literal('i'), z.literal('isolated')]), voicing: count.max(3), phrase }),
    expected: colors, response: colors, errors: z.object({ missed: colors, added: colors }),
  }) }),
  z.object({ ...common, quizId: z.literal('dictation'), data: dictationData }),
  z.object({ ...common, quizId: z.literal('voice-separation'), data: voiceData }),
  z.object({ ...common, quizId: z.literal('chromatic-solfege'), data: chromaticData }),
  z.object({ ...common, quizId: z.literal('chord-quality'), data: substitution(qualityName).extend({
    settings: qualitySettings, question: harmony.extend({ phrase: phrase.length(1) }),
  }).refine(d => d.settings.pool.includes(d.expected) && d.settings.pool.includes(d.response)) }),
  z.object({ ...common, quizId: z.literal('bass-inversions'), data: substitution(bassAnswer).extend({
    settings: bassSettings, question: harmony.extend({ key, quality: qualityName, inversion: count.max(3), phrase: phrase.max(4) }),
  }).refine(({ settings, question, expected, response }) => {
    const degree = settings.task === 'degree'
    const choices = degree ? ['1', '2', '3', '4', '5', '6', '7'] : ['root', 'third', 'fifth', 'seventh'].slice(0, settings.sevenths ? 4 : 3)
    const length = settings.stage === 'line' ? 4 : degree ? 2 : 1
    const size = settings.stage === 'solo' ? 1 : settings.stage === 'pair' ? 2 : settings.sevenths ? 4 : 3
    return question.phrase.length === length && question.phrase.at(-1)?.length === size &&
      choices.includes(expected) && choices.includes(response)
  }) }),
  z.object({ ...common, quizId: z.literal('chord-progressions'), data: substitution(resolution).extend({
    settings: progressionSettings,
    question: z.object({ home: key, pair: z.boolean(), direct: z.boolean().optional(), voicing: count.max(3), phrase }),
  }).refine(({ settings, question, expected, response }) => {
    if (settings.approach !== 'direct') return !question.direct
    return question.direct && !question.pair && question.phrase.length === 2 &&
      question.phrase.every(chord => chord.length === 3) && settings.pool.includes(expected) && settings.pool.includes(response)
  }) }),
  z.object({ ...common, quizId: z.literal('my-mistakes'), data: substitution(chord).extend({
    settings: mistakeSettings,
    question: z.object({
      source, key, floor: count.max(127), options: z.array(chord).length(2), phrase,
      clip: z.object({ start: seconds, target: seconds, end: seconds, stop: seconds }).optional(),
    }),
  }).refine(({ settings, question, expected }) => {
    if (settings.mode !== 'Transfer') return settings.sources === undefined && settings.reviewSeen === undefined
    const { source, clip } = question
    return (settings.group === 'Different bass' || settings.group === 'Root pairs') && !settings.focus
      && !!settings.sources?.includes(source.chart) && !!source.clip && !!clip
      && clip.target === source.clip.target && clip.end === source.clip.end
      && expected.root === source.reference.root && expected.quality === source.reference.quality
      && expected.bass === source.reference.bass
  }) }),
]).refine(r => r.correct === (r.score === 1) && (r.quizId !== 'dictation' || r.correct === !r.data.errors.length))

export type QuizResult = z.infer<typeof resultSchema>
export const undoSchema = z.object({
  id, undoOf: id, quizId: z.enum(resultSchema.options.map(option => option.shape.quizId.value)),
  sessionId: id, questionIndex: count,
})
export type Undo = z.infer<typeof undoSchema>
export type Answer = Pick<QuizResult, 'score' | 'tags'> & (
  { [K in QuizResult['quizId']]: Pick<Extract<QuizResult, { quizId: K }>, 'quizId' | 'data'> }[QuizResult['quizId']]
)

export const legacySchema = z.object({
  id, history: z.record(z.string().max(256), z.object({ attempts: count, correct: count }).refine(s => s.correct <= s.attempts)),
})
export type Legacy = z.infer<typeof legacySchema>
