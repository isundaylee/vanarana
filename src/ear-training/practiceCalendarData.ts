import { practiceTracks } from './practicePlanData'
import type { QuizResult } from './results/schema'

export function dayKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function practiceWeek(results: QuizResult[], today: Date) {
  // Use local calendar arithmetic so DST changes don't skip or repeat dates.
  const days = Array.from({ length: 7 }, (_, index) =>
    dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + index, 12)))
  const tracks = practiceTracks.map(({ id, title }) => ({ id, title, counts: days.map(() => 0) }))
  const countsByTrack = new Map(tracks.map(track => [track.id, track.counts]))
  for (const result of results) {
    if (result.retryOf || result.quizId === 'my-mistakes') continue
    const counts = countsByTrack.get(result.quizId)
    const index = days.indexOf(dayKey(new Date(result.timestamp)))
    if (counts && index >= 0) counts[index]++
  }
  return { days, tracks }
}
