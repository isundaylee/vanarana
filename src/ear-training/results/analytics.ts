import { voiceLabel } from '../voicePractice'
import { labels as qualityNames } from '../chordQuality'
import { labels as bassNames } from '../bass'
import { labels as degreeNames } from '../chromatic'
import { chordLabel, degreeName } from '../../transcription/model'
import { bass } from '../mistakes'
import { shuffled } from '../shuffle'
import type { Answer, QuizResult } from './schema'

export function labels(r: Answer) {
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

// Newest first. Revisit weaker targets first, then take another example from
// each group before repeating one target. Recent successful retries count too.
export function adaptive(rows: QuizResult[]) {
  const groups = groupBy(rows, r => r.quizId + '/' + labels(r)[0])
  const buckets = groups.map(([, attempts]) => ({
    mastery: attempts.slice(0, 10).reduce((sum, r) => sum + r.score, 0) / (Math.min(attempts.length, 10) + 2),
    misses: shuffled(attempts.filter(r => !r.correct)),
  })).sort((a, b) => a.mastery - b.mastery)
  const practice: QuizResult[] = []
  while (practice.length < 8) {
    const before = practice.length
    for (const bucket of buckets) {
      if (bucket.misses.length) practice.push(bucket.misses.pop()!)
      if (practice.length === 8) break
    }
    if (before === practice.length) break
  }
  return practice
}
