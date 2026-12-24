import { curriculum, initialMilestones, milestonesFor } from './milestones'
import { setupKey } from './planOrder'
import { dayKey } from './practiceCalendarData'
import { firstLabel, labels } from './results/analytics'
import type { QuizResult } from './results/schema'
import { completeRounds, fluent } from './trackProgress'

const intervals = [1, 3, 7, 14, 30, 60]
type Round = ReturnType<typeof completeRounds>[number]

function after(day: string, days: number) {
  const date = new Date(day + 'T12:00')
  date.setDate(date.getDate() + days)
  return dayKey(date)
}

function errors(round: Round) {
  const pairs = new Set<string>()
  for (const row of round.rows) {
    if (!row.correct) pairs.add(labels(row).join(' → '))
    // A corrected answer still tells us what was hard on first hearing.
    if (row.firstJudgment && !row.firstJudgment.correct) {
      pairs.add(labels(row)[0] + ' → ' + firstLabel(row))
    }
  }
  return pairs
}

// Replay the first completed check on each local date, oldest first. Early
// practice can expose a weakness but cannot replace a later retention check.
function schedule(rounds: Round[], completed: number | undefined) {
  let level = 0
  let dueOn = completed === undefined ? undefined : after(dayKey(new Date(completed)), 1)
  let reason = completed === undefined ? 'First round' : 'First maintenance check'
  const recent: Set<string>[] = []
  let confusion: string | undefined
  let last: { day: string, correct: number, kind: string, repeats: number } | undefined

  for (const round of rounds) {
    const day = dayKey(new Date(round.end))
    if (last?.day === day) {
      last.repeats++
      continue
    }
    const misses = errors(round)
    confusion = [...misses].find(pair => recent.some(previous => previous.has(pair)))
    recent.push(misses)
    if (recent.length > 2) recent.shift()
    const kind = !dueOn ? 'Baseline' : round.rested ? 'Cold' : 'Warmed'
    last = { day, correct: round.correct, kind, repeats: 0 }

    if (confusion || round.correct < 7) {
      level = 0
      reason = confusion ? 'Repeated mix-up' : 'Below 7/8'
    } else if (!dueOn) {
      reason = 'Check after a break'
    } else if (!round.rested) {
      if (day >= dueOn) {
        dueOn = after(day, 1)
        reason = 'Try before warming up'
      }
      continue
    } else if (!fluent(round, 1)) {
      level = Math.max(0, level - 1)
      reason = round.replays > 4 ? 'More than four replays' : round.independentCorrect < 6
        ? 'Fewer than six independent answers' : `Median above ${round.fluencySeconds} seconds`
      const earlier = after(day, intervals[level])
      if (day < dueOn && earlier > dueOn) continue
    } else if (day < dueOn) {
      continue
    } else {
      level = Math.min(intervals.length - 1, level + 1)
      reason = intervals[level] + '-day interval'
    }
    dueOn = after(day, intervals[level])
  }
  return { dueOn, last, reason, confusion }
}

function byDueDate(a: { dueOn?: string, maintenance: boolean }, b: { dueOn?: string, maintenance: boolean }) {
  return (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999') || Number(a.maintenance) - Number(b.maintenance)
}

export function reviewSchedule(results: QuizResult[], state = initialMilestones, today = dayKey(new Date())) {
  const rounds = completeRounds(results).reverse()
  return curriculum.flatMap(({ id, title }) => milestonesFor(id, state).flatMap(step => {
    if (step.status === 'Upcoming') return []
    // Only post-completion practice is maintenance. Never rewrite the score
    // earned while this was the primary target, or carry over its interval.
    const completed = step.status === 'Completed' ? step.end : undefined
    const key = setupKey(step.href)
    const matching = rounds.filter(round => round.id === id && round.setup.key === key
      && round.start > (completed ?? step.start) && dayKey(new Date(round.end)) <= today)
    const check = schedule(matching, completed)
    return [{ track: id, title, milestone: step.id, name: step.name, href: step.href,
      maintenance: completed !== undefined, ...check, due: !!check.dueOn && check.dueOn <= today }]
  })).sort(byDueDate)
}

export type Review = ReturnType<typeof reviewSchedule>[number]

// A warm-up also breaks the track's rest. Reserve a single spot for its
// earliest due check, preferring the active target when dates match.
export function pendingReviews(reviews: Review[], items: { href: string }[]) {
  const occupied = new Set(items.map(({ href }) => href.split('?')[0].split('/').at(-1)))
  const due = reviews.filter(review => review.due).sort(byDueDate)
  return due.flatMap(({ track, href, name }) => {
    if (occupied.has(track)) return []
    occupied.add(track)
    return [{ href, title: name }]
  })
}
