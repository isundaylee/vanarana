import { readPractice } from './practiceLinks'
import { practiceTracks } from './practicePlanData'
import type { QuizResult } from './results/schema'
import { describeSetup } from './results/setups'

// Share setup identity with history. Explore links don't record answers.
const keys = new Map(practiceTracks.flatMap(track => track.drills.map(drill => {
  const setup = readPractice(track.id, drill.href.split('?')[1])
  const key = setup && !('explore' in setup) ? describeSetup(setup)?.key : undefined
  return [drill.href, key] as const
})))

export function orderedTracks(results: QuizResult[]) {
  const latest = new Map<string, number>()
  for (const result of results) {
    if (result.retryOf || result.quizId === 'my-mistakes') continue
    const key = describeSetup(result)?.key
    if (key) latest.set(key, Math.max(latest.get(key) ?? 0, Date.parse(result.timestamp)))
  }

  return practiceTracks.map(track => {
    const recent = track.drills.flatMap(drill => {
      const key = keys.get(drill.href)
      const time = key && latest.get(key)
      return time ? [{ drill, time }] : []
    }).sort((a, b) => b.time - a.time).slice(0, 3).map(item => item.drill)
    const remaining = track.drills.filter(drill => !recent.includes(drill))
    const drills = [...recent, ...remaining].map(drill => ({ ...drill, recent: recent.includes(drill) }))
    return { ...track, drills }
  })
}
