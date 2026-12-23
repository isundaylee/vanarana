import type { QuizResult } from './results/schema'

export function dayKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function calendarDays(results: QuizResult[], today: Date) {
  // Use local calendar arithmetic so DST changes don't skip or repeat dates.
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12)
  const previousDays = 52 * 7 + today.getDay()
  cursor.setDate(cursor.getDate() - previousDays)
  const entries = new Map<string, { count: number; correct: number; tracks: Set<string> }>()
  for (let i = 0; i <= previousDays; i++) {
    entries.set(dayKey(cursor), { count: 0, correct: 0, tracks: new Set() })
    cursor.setDate(cursor.getDate() + 1)
  }

  let total = 0
  let activeDays = 0
  for (const result of results) {
    if (result.retryOf) continue
    const entry = entries.get(dayKey(new Date(result.timestamp)))
    if (!entry) continue
    if (!entry.count) activeDays++
    entry.count++
    if (result.correct) entry.correct++
    entry.tracks.add(result.quizId)
    total++
  }
  const days = Array.from(entries, ([key, { count, correct, tracks }]) =>
    ({ key, count, correct, tracks: tracks.size }))
  return { days, activeDays, total }
}
