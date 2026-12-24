import { voiceLabel } from '../voicePractice'
import { labels as qualityNames } from '../chordQuality'
import { labels as bassNames } from '../bass'
import { labels as degreeNames } from '../chromatic'
import { chordLabel, degreeName } from '../../transcription/model'
import { bass } from '../mistakes'
import type { Answer, QuizResult } from './schema'

export function labels(r: Answer) {
  if (r.quizId === 'dictation') {
    const { expected, response, settings } = r.data
    return [expected, response].map(line => settings.task === 'outer'
      ? line.slice(0, settings.length).join(' ') + ' / ' + line.slice(settings.length).join(' ')
      : line.map(x => x === '0' ? '–' : x).join(' '))
  }
  if (r.quizId === 'chromatic-solfege') return [degreeNames[r.data.expected], degreeNames[r.data.response]]
  if (r.quizId === 'voice-separation') return [r.data.expected, r.data.response].map(c => voiceLabel(r.data.settings, c))
  if (r.quizId === 'chord-quality') return [qualityNames[r.data.expected], qualityNames[r.data.response]]
  if (r.quizId === 'bass-inversions') return [bassNames[r.data.expected], bassNames[r.data.response]]
  if (r.quizId === 'dominant-colors') {
    return [r.data.expected, r.data.response].map(set => [...set].sort().join(' + ') || 'Plain 7')
  }
  if (r.quizId === 'my-mistakes') {
    return [r.data.expected, r.data.response].map(c => r.data.settings.group === 'Different bass'
      ? 'Bass ' + degreeName(bass(c)) : chordLabel(c, 'degrees', 0))
  }
  return [r.data.expected, r.data.response]
}

export function firstLabel(row: QuizResult) {
  if (!row.firstJudgment) return
  const { response } = row.firstJudgment
  if (row.quizId === 'my-mistakes') return String(response)
  return labels({ ...row, data: { ...row.data, response } } as QuizResult)[1]
}

export function firstSummary(rows: QuizResult[]) {
  const measured = rows.filter(row => row.firstJudgment)
  if (!measured.length) return
  const first = measured.filter(row => row.firstJudgment?.correct).length
  const final = measured.filter(row => row.correct).length
  const replayed = measured.filter(row => row.replayCount > 0).length
  return `First ${first}/${measured.length} · Final ${final}/${measured.length} · Replayed ${replayed}/${measured.length}`
}

export function groupBy(rows: QuizResult[], key: (r: QuizResult) => string) {
  const groups = new Map<string, QuizResult[]>()
  for (const row of rows) {
    const name = key(row)
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(row)
  }
  return [...groups].sort((a, b) => b[1].length - a[1].length)
}

export function summary(rows: QuizResult[]) {
  const accuracy = rows.filter(r => r.correct).length / rows.length
  const average = rows.reduce((sum, r) => sum + r.score, 0) / rows.length
  return rows.length + (rows.length === 1 ? ' answer' : ' answers') + ' · ' + Math.round(accuracy * 100) + '% correct'
    + (average > accuracy ? ' · ' + Math.round(average * 100) + '% points' : '')
}
