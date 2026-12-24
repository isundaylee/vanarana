import { dictationSettings } from './dictationSchema.ts'
import { cadences, destinations } from './dominantVoicings.ts'
import { defaultContext } from './mistakes.ts'
import { chromaticSettings, voiceSettings, bassSettings, qualitySettings, colorSettings, mistakeSettings, progressionSettings, type QuizResult } from './results/schema.ts'

type MistakeSetup = Extract<QuizResult, {quizId: 'my-mistakes'}>['data']['settings']

export function transferQuery({ group, sources, reviewSeen, padding }: MistakeSetup) {
  const params = new URLSearchParams({ practice: 'Transfer', group,
    leadIn: String(padding.leadIn), release: String(padding.release) })
  if (sources?.length) params.set('sources', sources.join(','))
  if (reviewSeen !== undefined) params.set('reviewSeen', reviewSeen ? '1' : '0')
  return '?' + params.toString()
}

/** Hash query parameters are local to a quiz and don't affect other routes. */
export function practiceQuery(result: QuizResult) {
  const params = new URLSearchParams()
  if (result.quizId === 'my-mistakes') {
    const { mode, group, focus, padding } = result.data.settings
    if (mode === 'Transfer') return transferQuery(result.data.settings)
    params.set('practice', mode)
    params.set('group', group)
    if (focus) params.set('focus', focus)
    params.set('leadIn', String(padding.leadIn))
    params.set('release', String(padding.release))
  } else if (result.quizId === 'dictation') {
    const { task, length, instrument, randomKey, vary } = result.data.settings
    params.set('practice', task)
    params.set('length', String(length))
    params.set('instrument', instrument)
    if (randomKey) params.set('randomKey', '1')
    if (vary) params.set('vary', '1')
  } else if (result.quizId === 'chromatic-solfege') {
    const { pool, randomKey, instrument, grouped, cadence } = result.data.settings
    if (grouped) params.set('grouped', '1')
    if (cadence) params.set('cadence', '1')
    params.set('practice', pool.join(','))
    if (randomKey) params.set('randomKey', '1')
    params.set('instrument', instrument)
  } else if (result.quizId === 'voice-separation') {
    const { stage, balance, randomKey, instrument } = result.data.settings
    params.set('practice', stage)
    if (balance) params.set('balance', String(balance))
    if (randomKey) params.set('randomKey', '1')
    params.set('instrument', instrument)
  } else {
    const { instrument, vary } = result.data.settings
    if (result.quizId === 'dominant-colors') {
      const { pool, plain, combine, randomRoot, context, quality, destinations, arpeggio } = result.data.settings
      const colors = pool.map(c => c.replace('♭', 'b').replace('♯', 's'))
      params.set('practice', [...(plain ? ['7'] : []), ...colors].join(','))
      if (combine) params.set('combine', '1')
      if (randomRoot) params.set('randomRoot', '1')
      if (arpeggio) params.set('arpeggio', '1')
      params.set('context', context)
      params.set('quality', quality)
      params.set('destinations', destinations.join(','))
    } else if (result.quizId === 'chord-quality') {
      const { pool, randomRoot, inversions } = result.data.settings
      params.set('practice', pool.join(','))
      if (randomRoot) params.set('randomRoot', '1')
      if (inversions) params.set('inversions', '1')
    } else if (result.quizId === 'bass-inversions') {
      const { task, randomKey, sevenths, stage, boost } = result.data.settings
      params.set('practice', task)
      if (stage) params.set('stage', stage)
      if (boost) params.set('boost', String(boost))
      if (randomKey) params.set('randomKey', '1')
      if (sevenths) params.set('sevenths', '1')
    } else {
      const { pool, approach, key, predict } = result.data.settings
      params.set('practice', pool.join(','))
      params.set('approach', approach)
      params.set('key', String(key))
      params.set('predict', predict ? '1' : '0')
    }
    if (vary) params.set('vary', '1')
    params.set('instrument', instrument)
  }
  return '?' + params.toString()
}

export function readPractice(quizId: string, query: string) {
  const params = new URLSearchParams(query)
  const practice = params.get('practice')
  if (!practice || params.size !== new Set(params.keys()).size) return
  params.delete('practice')
  const options = Object.fromEntries(params)
  if (quizId === 'my-mistakes') {
    const { leadIn, release, sources, reviewSeen, ...rest } = options
    if (practice !== 'Transfer' && (sources !== undefined || reviewSeen !== undefined)) return
    if (practice === 'Transfer' && (rest.focus || (rest.group !== undefined &&
      !['Root pairs', 'Different bass'].includes(rest.group)))) return
    if (reviewSeen !== undefined && !/^[01]$/.test(reviewSeen)) return
    const ids = sources?.split(',')
    if (ids && new Set(ids).size !== ids.length) return
    const parsed = mistakeSettings.strict().safeParse({
      group: 'Root pairs', focus: '', ...rest, mode: practice,
      ...(ids && { sources: ids }), ...(reviewSeen !== undefined && { reviewSeen: reviewSeen === '1' }),
      padding: { leadIn: Number(leadIn ?? defaultContext.leadIn), release: Number(release ?? defaultContext.release) },
    })
    if (parsed.success && parsed.data.padding.leadIn <= 10 && parsed.data.padding.release <= 10)
      return { quizId, settings: parsed.data } as const
    return
  }
  const choices = practice.split(',')
  if (new Set(choices).size !== choices.length) return
  const flag = (value = '0') => value === '1' ? true : value === '0' ? false : value
  const { instrument = 'Piano', vary, ...rest } = options
  if (quizId === 'dictation') {
    const { length = '4', randomKey, mode, ...other } = rest
    if (!/^[234]$/.test(length) || (mode !== undefined && mode !== 'explore') || 'task' in other) return
    const parsed = dictationSettings.strict().safeParse({ ...other, instrument, task: practice,
      length: Number(length), randomKey: flag(randomKey), vary: flag(vary) })
    if (parsed.success) return { quizId, settings: parsed.data, ...(mode === 'explore' && { explore: true }) } as const
    return
  }
  if (quizId === 'chromatic-solfege') {
    const { randomKey, mode, cadence, grouped, ...other } = rest
    if (vary !== undefined || (mode !== undefined && mode !== 'explore')) return
    const parsed = chromaticSettings.strict().safeParse({ ...other, instrument, pool: choices, randomKey: flag(randomKey),
      ...(grouped !== undefined && { grouped: flag(grouped) }), ...(cadence !== undefined && { cadence: flag(cadence) }) })
    if (parsed.success) return { quizId, settings: parsed.data, ...(mode === 'explore' && { explore: true }) } as const
    return
  }
  if (quizId === 'voice-separation') {
    const { randomKey, balance = '0', mode, ...other } = rest
    if (mode !== undefined && mode !== 'explore') return
    if (vary !== undefined || !/^-?(?:[0-9]|1[0-2])$/.test(balance)) return
    const parsed = voiceSettings.strict().safeParse({ ...other, instrument, stage: practice,
      randomKey: flag(randomKey), balance: Number(balance) })
    if (parsed.success) return { quizId, settings: parsed.data, ...(mode === 'explore' && { explore: true }) } as const
    return
  }
  if (quizId === 'chord-quality') {
    const { randomRoot, inversions, ...other } = rest
    const parsed = qualitySettings.strict().safeParse({ ...other, instrument, pool: choices,
      vary: flag(vary), randomRoot: flag(randomRoot), inversions: flag(inversions) })
    if (parsed.success) return { quizId, settings: parsed.data } as const
  }
  if (quizId === 'bass-inversions') {
    const { randomKey, sevenths, boost, ...other } = rest
    if (boost !== undefined && !/^([0-9]|1[0-2])$/.test(boost)) return
    const parsed = bassSettings.strict().safeParse({ ...other, instrument, task: practice,
      ...(Number(boost) ? { boost: Number(boost) } : {}),
      vary: flag(vary), randomKey: flag(randomKey), sevenths: flag(sevenths) })
    if (parsed.success) return { quizId, settings: parsed.data } as const
  }
  if (quizId === 'dominant-colors') {
    const { combine, randomRoot, arpeggio, destinations: targets, ...other } = rest
    const pool = choices.filter(c => c !== '7').map(c => c.replace(/^b/, '♭').replace(/^s/, '♯'))
    const parsed = colorSettings.strict().safeParse({
      context: 'isolated', quality: 'both', ...other, instrument, pool, plain: choices.includes('7'),
      vary: flag(vary), combine: flag(combine), randomRoot: flag(randomRoot), arpeggio: flag(arpeggio),
      destinations: targets?.split(',') ?? destinations,
    })
    if (!parsed.success || choices.length < 2 || new Set(pool).size !== pool.length) return
    const settings = parsed.data
    if (new Set(settings.destinations).size !== settings.destinations.length || !cadences({ ...settings, context: 'secondary' }).length) return
    return { quizId, settings } as const
  }
  if (quizId === 'chord-progressions') {
    const { predict, key = '0', ...other } = rest
    const parsed = progressionSettings.strict().safeParse({
      approach: 'pair', ...other, instrument, pool: choices, vary: flag(vary),
      predict: flag(predict ?? (other.approach === 'direct' ? '0' : '1')), key: key === 'random' ? key : Number(key),
    })
    if (parsed.success) return { quizId, settings: parsed.data } as const
  }
}
