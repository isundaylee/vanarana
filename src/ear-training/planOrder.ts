import { milestonesFor, initialMilestones } from './milestones'
import { readPractice } from './practiceLinks'
import { practiceTracks } from './practicePlanData'
import type { QuizResult } from './results/schema'
import { describeSetup } from './results/setups'

// Share setup identity with history. Explore links don't record answers.
export function setupKey(href: string) {
  const [path, query] = href.split('?')
  const setup = readPractice(path.split('/').at(-1)!, query)
  return setup && !('explore' in setup) ? describeSetup(setup)?.key : undefined
}

const keys = new Map(practiceTracks.flatMap(track => track.drills.map(drill =>
  [drill.href, setupKey(drill.href)] as const)))

export function queuedCounts(items: { href: string }[]) {
  const counts = new Map<string, number>()
  for (const { href } of items) {
    const key = keys.get(href) ?? setupKey(href)
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return (href: string) => {
    const key = keys.get(href) ?? setupKey(href)
    return key ? counts.get(key) ?? 0 : 0
  }
}

export function orderedTracks(results: QuizResult[], state = initialMilestones) {
  const latest = new Map<string, number>()
  for (const result of results) {
    if (result.retryOf || result.quizId === 'my-mistakes') continue
    const key = describeSetup(result)?.key
    if (key) latest.set(key, Math.max(latest.get(key) ?? 0, Date.parse(result.timestamp)))
  }

  return practiceTracks.map(track => {
    const steps = milestonesFor(track.id, state)
    const recent = track.drills.flatMap(drill => {
      const key = keys.get(drill.href)
      const time = key && latest.get(key)
      return time ? [{ drill, time }] : []
    }).sort((a, b) => b.time - a.time).slice(0, 3).map(item => item.drill)
    const remaining = track.drills.filter(drill => !recent.includes(drill))
    const drills = [...recent, ...remaining].map(drill => ({ ...drill, step: steps.find(s => s.id === drill.milestone), recent: recent.includes(drill) }))
    return { ...track, drills }
  })
}
