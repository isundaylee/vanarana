import { isRhythm, taskNames } from '../dictationSchema'
import { titles } from '../voices'
import * as bass from '../bass'
import * as chromatic from '../chromatic'
import { labels } from '../chordQuality'
import { KEYS } from '../../transcription/model'
import { cadences, contexts, isSecondary, lessons, resolutions, usesHome, type Settings } from '../dominantVoicings'
import { approaches } from '../progressions'
import type { readPractice } from '../practiceLinks'
import type { QuizResult } from './schema'

export type SavedSettings<Id extends QuizResult['quizId']> = Extract<QuizResult, { quizId: Id }>['data']['settings']

// Results store the colors, not the lesson index.
export function lessonFor({ plain, pool, context }: Settings) {
  const matches = lessons.filter(l => l.plain === plain && l.pool.length === pool.length
    && l.pool.every(c => pool.includes(c)))
  const preset = matches.find(l => !!l.context === (context === 'tonic')) ?? matches.find(l => !l.context)
  return preset ? lessons.indexOf(preset) : -1
}

function settingsOf<T>(source: { settings: T } | { data: { settings: T } }) {
  return 'settings' in source ? source.settings : source.data.settings
}

export function describeSetup(result: QuizResult | NonNullable<ReturnType<typeof readPractice>>) {
  if (result.quizId === 'my-mistakes') {
    const { mode, group, focus, padding, sources, reviewSeen } = settingsOf(result)
    if (mode === 'Transfer') return {
      key: JSON.stringify([result.quizId, mode, group, [...(sources ?? [])].sort(), !!reviewSeen, padding.leadIn, padding.release]),
      title: group === 'Different bass' ? 'Transfer · Bass' : 'Transfer · Harmony',
      detail: [reviewSeen ? 'Review' : 'Unseen', (sources?.length ?? 0) + ' selected',
        padding.leadIn + 's before', padding.release + 's after'].join(' · '),
    }
    const timing = mode === 'Recordings' ? [padding.leadIn, padding.release] : []
    return {
      key: JSON.stringify([result.quizId, mode, group, focus, ...timing]),
      title: group + (focus ? ' · ' + focus : ''),
      detail: timing.length ? `${mode} · ${padding.leadIn}s before · ${padding.release}s after` : mode,
    }
  }
  if (result.quizId === 'voice-separation') {
    const { stage, randomKey, balance, instrument } = settingsOf(result)
    return {
      key: JSON.stringify([result.quizId, stage, randomKey, balance, instrument]),
      title: titles[stage],
      detail: [instrument, randomKey ? 'Random keys' : 'C major',
        balance ? (balance > 0 ? '+' : '') + balance + ' dB target' : 'Equal levels'].join(' · '),
    }
  }
  if (result.quizId === 'dictation') {
    const { task, length, instrument, randomKey, vary } = settingsOf(result)
    return {
      key: JSON.stringify([result.quizId, task, length, isRhythm(task) ? null : instrument, randomKey, vary]),
      title: taskNames[task] + ' · ' + length + (isRhythm(task) ? ' beats' : ' steps'),
      detail: isRhythm(task) ? 'Metronome · 60 BPM' :
        [instrument, randomKey ? 'Random keys' : 'C major', vary && 'Varied voicings'].filter(Boolean).join(' · '),
    }
  }
  if (result.quizId === 'chromatic-solfege') {
    const { pool, instrument, randomKey, grouped, cadence } = settingsOf(result)
    const assistance = grouped || cadence ? [!!grouped, !!cadence] : []
    return {
      key: JSON.stringify([result.quizId, instrument, [...pool].sort(), randomKey, ...assistance]),
      title: chromatic.lessons[chromatic.lessonIndex({ pool })]?.name ?? pool.map(d => chromatic.syllables[d]).join(' · '),
      detail: [instrument, grouped ? 'Four per key' : randomKey ? 'Random keys' : 'C major',
        cadence && 'IV–V7–I'].filter(Boolean).join(' · '),
    }
  }
  if (result.quizId === 'chord-quality') {
    const { pool, instrument, randomRoot, inversions, vary } = settingsOf(result)
    return {
      key: JSON.stringify([result.quizId, instrument, [...pool].sort(), randomRoot, inversions, vary]),
      title: pool.map(q => labels[q]).join(' · '),
      detail: [instrument, randomRoot ? 'Random roots' : 'C root', inversions && 'Inversions', vary && 'Varied voicings'].filter(Boolean).join(' · '),
    }
  }
  if (result.quizId === 'bass-inversions') {
    const { task, instrument, randomKey, sevenths, vary, stage, boost } = settingsOf(result)
    const extra = stage || boost ? [stage ?? '', boost ?? 0] : []
    return {
      key: JSON.stringify([result.quizId, instrument, task, randomKey, sevenths, vary, ...extra]),
      title: stage ? bass.lessons[bass.lessonIndex(settingsOf(result))].name : (task === 'degree' ? 'Bass degree' : 'Inversion') + (sevenths ? ' · Sevenths' : ' · Triads'),
      detail: [instrument, randomKey ? 'Random keys' : 'C major', vary && 'Varied voicings', boost && '+' + boost + ' dB bass'].filter(Boolean).join(' · '),
    }
  }
  if (result.quizId === 'chord-progressions') {
    const { instrument, pool, approach, predict, vary, key } = settingsOf(result)
    if (new Set(pool).size < 2) return
    return {
      key: JSON.stringify([result.quizId, instrument, [...pool].sort(), approach, predict, vary, key]),
      title: (predict ? 'Predict' : 'Identify') + ' · ' + approaches[approach],
      detail: [instrument, key === 'random' ? 'Random keys' : KEYS[key] + ' major', pool.join(', '),
        vary && 'Varied voicings'].filter(Boolean).join(' · '),
    }
  }
  const settings = settingsOf(result)
  const { instrument, pool, plain, combine, randomRoot, vary, arpeggio, context, quality } = settings
  const options = cadences(settings)
  if (!options.length || (pool.length === 1 && !plain)) return
  const key = JSON.stringify([instrument, [...pool].sort(), plain, combine, randomRoot, vary,
    arpeggio, context, [...options].sort()])
  const title = lessons[lessonFor(settings)]?.name ?? [...(plain ? ['Plain 7'] : []), ...pool].join(', ')
  const detail = [instrument, randomRoot && (usesHome(context) ? 'Random keys' : 'Random roots'),
    vary && 'Varied voicings', combine && 'Combine colors', arpeggio && 'Arpeggio',
    context !== 'isolated' && resolutions[quality],
    usesHome(context) && options.filter(isSecondary).map(d => 'V/' + d).join(', ')]
  return { key, title: title + ' · ' + contexts[context], detail: detail.filter(Boolean).join(' · ') }
}
