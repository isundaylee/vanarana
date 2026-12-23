import { setupKey } from './planOrder'
import { curriculum, initialMilestones, milestonesFor } from './milestones'
import type { QuizResult } from './results/schema'
import { describeSetup } from './results/setups'

export const stages = ['Learning', 'Developing', 'Reliable', 'Fluent', 'Retained']
const roundSize = 8
const windowSize = 8
const breakMs = 8 * 60 * 60 * 1000

function summarize(rows: QuizResult[]) {
  const times = rows.map(row => row.responseTimeMs).sort((a, b) => a - b)
  const mid = times.length / 2
  return {
    correct: rows.filter(row => row.correct).length,
    median: (times[mid - 1] + times[mid]) / 2000,
    replays: rows.reduce((total, row) => total + row.replayCount, 0),
  }
}

type Metrics = ReturnType<typeof summarize>

function fluent(metrics: Metrics, count: number) {
  return metrics.correct >= 7 * count && metrics.median <= 5 && metrics.replays <= 4 * count
}

function stage(metrics: Metrics, count: number, delayed?: Metrics) {
  if (metrics.correct < 6 * count) return 0
  if (count < 2 || metrics.correct < 7 * count) return 1
  if (!fluent(metrics, count)) return 2
  return delayed && fluent(delayed, 1) ? 4 : 3
}

// All graded activity on the track breaks a rest, even a warm-up or retry.
function afterBreak(results: QuizResult[]) {
  const last = new Map<string, number>()
  const rested = new Set<QuizResult>()
  for (const row of [...results].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))) {
    const time = Date.parse(row.timestamp)
    const previous = last.get(row.quizId)
    if (previous !== undefined && time - previous >= breakMs) rested.add(row)
    last.set(row.quizId, time)
  }
  return rested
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
  const rested = afterBreak(results)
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
    rows.sort((a, b) => a.questionIndex - b.questionIndex)
    const times = rows.map(row => Date.parse(row.timestamp))
    return [{ rows, id, skill: skillName(rows[0], setup.title), setup, ...summarize(rows),
      start: Math.min(...times), end: Math.max(...times), rested: rested.has(rows[0]) }]
  }).sort((a, b) => b.end - a.end)

  return new Map(curriculum.map(({ id }) => {
    const steps = milestonesFor(id, state).map(step => {
      const key = setupKey(step.href)
      // Exclude practice before promotion and freeze the completed benchmark.
      const matching = step.status === 'Upcoming' ? [] : complete.filter(round =>
        round.id === id && round.setup.key === key && round.start > step.start && round.end <= step.end)
      const rounds = matching.slice(0, windowSize)
      const latest = rounds[0]
      if (!latest) return { ...step, score: undefined }
      const rows = rounds.flatMap(round => round.rows)
      const metrics = summarize(rows)
      const delayed = rounds.find((round, i) => round.rested && matching[i + 1])
      const recent = rounds.slice(0, windowSize / 2).reduce((sum, r) => sum + r.correct, 0)
      const earlier = metrics.correct - recent
      const trend = rounds.length < windowSize ? '' : recent > earlier ? '↑' : recent < earlier ? '↓' : '→'
      return { ...step, score: { ...metrics, rounds, rows, delayed, recent, earlier,
        skill: latest.skill, setup: latest.setup, stage: stage(metrics, rounds.length, delayed), trend,
        accuracy: Math.round(100 * metrics.correct / rows.length) } }
    })
    const current = steps.find(step => step.status === 'Active') ?? steps[steps.length - 1]
    return [id, { steps, current }]
  }))
}
