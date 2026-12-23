import { setupKey } from './planOrder'
import { curriculum, initialMilestones, milestonesFor } from './milestones'
import type { QuizResult } from './results/schema'
import { describeSetup } from './results/setups'

export const stages = ['Learning', 'Developing', 'Reliable', 'Fluent', 'Retained']
const roundSize = 8
const breakMs = 8 * 60 * 60 * 1000

function summarizeRound(rows: QuizResult[]) {
  const times = rows.map(row => row.responseTimeMs).sort((a, b) => a - b)
  const mid = times.length / 2
  const timestamps = rows.map(row => Date.parse(row.timestamp))
  return {
    start: Math.min(...timestamps), end: Math.max(...timestamps),
    correct: rows.filter(row => row.correct).length,
    median: (times[mid - 1] + times[mid]) / 2000,
    replays: rows.reduce((total, row) => total + row.replayCount, 0),
  }
}

function stage(rounds: ReturnType<typeof summarizeRound>[]) {
  const [latest, previous] = rounds
  if (latest.correct < 6) return 0
  if (!previous || rounds.some(r => r.correct < 7)) return 1
  if (rounds.some(r => r.median > 5 || r.replays > 4)) return 2
  return latest.start - previous.end >= breakMs ? 4 : 3
}

function skillName(row: QuizResult, title: string) {
  if (row.quizId === 'chord-progressions') {
    const { pool, predict, vary } = row.data.settings
    return [predict ? 'Predict' : 'Identify', pool.join(', '), vary && 'Varied'].filter(Boolean).join(' · ')
  }
  if (row.quizId === 'chromatic-solfege') return title + (row.data.settings.randomKey ? ' · Random keys' : ' · C')
  if (row.quizId === 'dominant-colors' && row.data.settings.context === 'tonic') {
    const { plain, pool, quality } = row.data.settings
    const colors = [...(plain ? ['7'] : []), ...pool].join(', ')
    return colors + ' · ' + (quality === 'both' ? 'Major & minor' : quality)
  }
  return title
}

// Warm-ups remain in history but never replace a track's benchmark.
export function trackProgress(results: QuizResult[], state = initialMilestones) {
  const sessions = new Map<string, QuizResult[]>()
  for (const row of results) {
    if (row.retryOf || row.quizId === 'my-mistakes') continue
    const key = row.quizId + row.sessionId
    const rows = sessions.get(key) ?? []
    rows.push(row)
    sessions.set(key, rows)
  }
  const complete = [...sessions.values()].flatMap(rows => {
    if (rows.length !== roundSize || new Set(rows.map(r => r.questionIndex)).size !== roundSize) return []
    const id = rows[0].quizId
    if (id === 'my-mistakes') return []
    const setup = describeSetup(rows[0])
    if (!setup || rows.some(r => describeSetup(r)?.key !== setup.key)) return []
    return [{ rows, id, skill: skillName(rows[0], setup.title), setup, ...summarizeRound(rows) }]
  }).sort((a, b) => b.end - a.end)

  return new Map(curriculum.map(({ id }) => {
    const steps = milestonesFor(id, state).map(step => {
      const key = setupKey(step.href)
      // Exclude practice before promotion and freeze the completed benchmark.
      const rounds = step.status === 'Upcoming' ? [] : complete.filter(round =>
        round.id === id && round.setup.key === key && round.start > step.start && round.end <= step.end).slice(0, 2)
      const [latest, previous] = rounds
      if (!latest) return { ...step, score: undefined }
      const correct = latest.correct + (previous?.correct ?? 0)
      const trend = !previous ? '' : latest.correct > previous.correct ? '↑' : latest.correct < previous.correct ? '↓' : '→'
      return { ...step, score: { rounds, skill: latest.skill, setup: latest.setup, stage: stage(rounds), trend,
        accuracy: Math.round(100 * correct / (roundSize * rounds.length)) } }
    })
    const current = steps.find(step => step.status === 'Active') ?? steps[steps.length - 1]
    return [id, { steps, current }]
  }))
}
