import { isHarmony, isRhythm } from '../src/ear-training/dictationSchema.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { practiceWeek, dayKey } from '../src/ear-training/practiceCalendarData.ts'
import { practiceTracks } from '../src/ear-training/practicePlanData.ts'
import { trackProgress, stages } from '../src/ear-training/trackProgress.ts'

test('the past week ends today and includes all seven tracks in practice plan order', () => {
  const today = new Date(2024, 2, 2, 22)
  const { days, tracks } = practiceWeek([], today)
  assert.deepEqual(days, [
    '2024-02-25', '2024-02-26', '2024-02-27', '2024-02-28', '2024-02-29', '2024-03-01', '2024-03-02',
  ])
  assert.equal(tracks.length, 7)
  assert.deepEqual(tracks, practiceTracks.map(({ id, title }) => ({ id, title, counts: Array(7).fill(0) })))
  assert.equal(dayKey(today), '2024-03-02')
})

test('practice counts use local days and exclude retries, My Mistakes and dates outside the week', () => {
  const today = new Date(2025, 0, 1, 19)
  const answer = (day, hour, quizId, correct) => ({
    timestamp: new Date(2025, 0, day, hour).toISOString(), quizId, correct,
  })
  const results = [
    answer(-5, 0, 'chord-quality', false),
    answer(0, 23, 'chord-quality', true),
    answer(1, 0, 'chord-quality', false),
    answer(1, 1, 'chord-quality', true),
    answer(1, 2, 'bass-inversions', true),
    { ...answer(1, 3, 'dominant-colors', true), retryOf: 'original' },
    answer(1, 3, 'my-mistakes', false),
    answer(2, 0, 'chord-progressions', true),
    answer(-6, 23, 'voice-separation', false),
  ]
  const { tracks } = practiceWeek(results, today)
  assert.deepEqual(tracks.find(t => t.id === 'chord-quality').counts, [1, 0, 0, 0, 0, 1, 2])
  assert.deepEqual(tracks.find(t => t.id === 'bass-inversions').counts, [0, 0, 0, 0, 0, 0, 1])
  assert.equal(tracks.flatMap(t => t.counts).reduce((sum, count) => sum + count), 5)
})


function round(hour, score, options = {}) {
  return Array.from({ length: 8 }, (_, questionIndex) => ({
    quizId: 'chromatic-solfege', sessionId: String(hour), questionIndex,
    timestamp: new Date(Math.round(hour * 3600000) + questionIndex * 1000).toISOString(),
    correct: questionIndex < score, replayCount: 0, responseTimeMs: 2400,
    data: { settings: { pool: ['b2', 'b3'], randomKey: true, instrument: 'Piano' } },
    ...options,
  }))
}

const progress = (...rounds) => trackProgress(rounds.flat()).get('chromatic-solfege').current.score

test('progress uses all available matching rounds until eight, irrespective of input order', () => {
  const other = round(3, 8, { data: { settings: { pool: ['b2', 'b3'], randomKey: false, instrument: 'Piano' } } })
  const incomplete = round(5, 8).slice(0, 6)
  const retry = round(6, 8, { retryOf: 'original' })
  assert.equal(progress(incomplete, retry), undefined)
  const result = progress(round(4, 7), other, incomplete, retry, round(1, 8), round(2, 5))
  assert.equal(result.accuracy, 83)
  assert.equal(result.trend, '')
  assert.equal(stages[result.stage], 'Developing')
  assert.deepEqual(result.rounds.map(r => r.correct), [7, 5, 8])
  assert.equal(progress(other), undefined)
  assert.deepEqual(progress(round(2, 5), other), progress(round(2, 5)))
  assert.equal(progress(round(2, 8), other).trend, '')
  assert.equal(progress(round(1, 8), round(2, 7)).trend, '')
})

test('progress needs repeat accuracy, fluency and a delayed check for retention', () => {
  const first = round(1, 7)
  assert.equal(stages[progress(round(1, 5)).stage], 'Learning')
  assert.equal(stages[progress(first).stage], 'Developing')
  assert.equal(stages[progress(first, round(12, 8, { replayCount: 2 })).stage], 'Reliable')
  assert.equal(stages[progress(first, round(12, 8, { responseTimeMs: 8000 })).stage], 'Reliable')
  assert.equal(stages[progress(first, round(2, 7)).stage], 'Fluent')
  const result = progress(first, round(25, 7))
  assert.equal(result.trend, '')
  assert.equal(result.rounds[0].median, 2.4)
  assert.equal(stages[result.stage], 'Retained')
})

test('queue counts match equivalent plan links while distinguishing difficulty and explore mode', async () => {
  const { queuedCounts } = await import('../src/ear-training/planOrder.ts')
  const href = '#quizzes/ear-training/chromatic-solfege?practice=b2,2'
  const count = queuedCounts([{ href }, { href: href + '&instrument=Piano' }, { href: href + '&randomKey=1' }])
  assert.equal(count(href), 2)
  assert.equal(count(href + '&randomKey=1'), 1)
  assert.equal(count(href + '&mode=explore'), 0)
})

test('coach transitions isolate warm-ups, preserve old checks and never promote on scores', async () => {
  const { changeMilestone, initialMilestones, milestonesFor } = await import('../src/ear-training/milestones.ts')
  const track = 'chromatic-solfege'
  const transition = (state, milestone, hour, action = 'advance') => changeMilestone(state,
    { track, action, revision: state.revision, milestone }, new Date(hour * 3600000).toISOString())
  const next = { data: { settings: { instrument: 'Piano', pool: ['b2', '2', 'b3', '3'], randomKey: true } } }
  const history = [...round(1, 8), ...round(2, 8), ...round(3, 8, next)]
  const read = state => trackProgress(history, state).get(track)
  assert.equal(read(initialMilestones).current.id, 'ra-me')
  const promoted = transition(initialMilestones, 'ra-me', 4)
  assert.equal(read(promoted).current.id, 'seconds-thirds')
  assert.equal(read(promoted).current.score, undefined)
  history.push(...round(5, 0), ...round(6, 6, next))
  assert.equal(read(promoted).steps[0].score.accuracy, 100)
  assert.equal(read(promoted).current.score.accuracy, 75)
  assert.equal(read(promoted).current.score.trend, '')
  assert.equal(transition(promoted, 'all-twelve', 7), undefined)
  assert.equal(read(transition(promoted, 'ra-me', 7, 'undo')).current.id, 'ra-me')
  let state = promoted
  for (const step of milestonesFor(track, promoted).slice(1)) state = transition(state, step.id, 8 + step.index)
  assert.ok(read(state).steps.every(step => step.status === 'Completed'))
  assert.equal(transition(state, 'all-twelve', 15), undefined)
})

test('each milestone has a distinct graded setup and one initial active target', async () => {
  const { curriculum, milestonesFor } = await import('../src/ear-training/milestones.ts')
  const { setupKey } = await import('../src/ear-training/planOrder.ts')
  for (const { id, steps } of curriculum) {
    assert.equal(milestonesFor(id).filter(step => step.status === 'Active').length, 1)
    assert.equal(new Set(steps.map(step => step.id)).size, steps.length)
    const keys = steps.map(step => setupKey(step.href))
    assert.ok(keys.every(Boolean), id)
    assert.equal(new Set(keys).size, steps.length, id)
  }
})

test('milestones change keys or roots, vary available voicings and use no volume assistance', async () => {
  const { curriculum } = await import('../src/ear-training/milestones.ts')
  const { readPractice } = await import('../src/ear-training/practiceLinks.ts')
  for (const { id, steps } of curriculum) {
    for (const { href } of steps) {
      const { settings } = readPractice(id, href.split('?')[1])
      if (id === 'chord-progressions') assert.equal(settings.key, 'random', href)
      else if (id === 'dominant-colors' || id === 'chord-quality') assert.equal(settings.randomRoot, true, href)
      else if (id !== 'dictation' || !isRhythm(settings.task)) assert.equal(settings.randomKey, true, href)
      const pitchedChords = id === 'dictation' ? isHarmony(settings.task) :
        id !== 'chromatic-solfege' && id !== 'voice-separation'
      if (pitchedChords) assert.equal(settings.vary, true, href)
      assert.equal(settings.boost ?? 0, 0, href)
      assert.equal(settings.balance ?? 0, 0, href)
    }
  }
})

test('fixed keys or fixed spacing cannot contribute to the progression milestone', () => {
  const quizId = 'chord-progressions'
  const check = (hour, key, vary) => round(hour, 8, { quizId, data: { settings: {
    pool: ['ii', 'vi'], instrument: 'Piano', approach: 'dominant', predict: true, key, vary,
  } } })
  const rows = [...check(1, 0, true), ...check(2, 'random', false), ...check(3, 'random', true)]
  const week = practiceWeek(rows, new Date(3 * 3600000))
  assert.equal(week.tracks.find(track => track.id === quizId).counts.reduce((sum, n) => sum + n), 24)
  const score = trackProgress(rows).get(quizId).current.score
  assert.equal(score.rows.length, 8)
  assert.ok(score.rows.every(row => row.sessionId === '3'))
})

test('eight-round window compares two groups of four and drops older scores', () => {
  const scores = [0, 4, 5, 6, 7, 8, 8, 8, 7]
  const result = progress(...scores.map((score, i) => round(i, score, { replayCount: i === 0 ? 10 : 1 })))
  assert.equal(result.rows.length, 64)
  assert.equal(result.correct, 53)
  assert.equal(result.accuracy, 83)
  assert.equal(result.replays, 64)
  assert.equal(result.earlier, 22)
  assert.equal(result.recent, 31)
  assert.equal(result.trend, '↑')
  assert.equal(progress(...scores.slice(1).reverse().map((n, i) => round(i, n))).trend, '↓')
  assert.equal(progress(...Array.from({ length: 8 }, (_, i) => round(i, 7))).trend, '→')
  assert.equal(progress(...Array.from({ length: 7 }, (_, i) => round(i, 7))).trend, '')
})

test('response time pools individual answers and retention picks the latest cold check', () => {
  const first = round(0, 8, { responseTimeMs: 1000 })
  const later = round(24, 8, { responseTimeMs: 3000 })
  const latest = round(48, 7, { responseTimeMs: 5000 })
  for (const group of [first, later]) group[7].responseTimeMs = 6000
  for (let i = 0; i < 3; i++) latest[i].responseTimeMs = 1000
  const score = progress(first, later, latest, round(49, 8, { responseTimeMs: 3000 }))
  assert.equal(score.median, 3)
  assert.equal(progress(first, later).median, 3)
  assert.equal(score.delayed.correct, 7)
  assert.equal(score.delayed.rows[0].sessionId, '48')
  const warmup = round(47, 8, { data: { settings: { pool: ['b2', 'b3'], randomKey: false, instrument: 'Piano' } } })
  assert.equal(progress(first, warmup, latest).delayed, undefined)
  assert.equal(progress(first, later, warmup, latest).delayed.correct, 8)
  const midnight = new Date(2025, 0, 2).getTime() / 3600000
  assert.equal(progress(round(midnight, 8), round(midnight + 12, 8)).delayed, undefined)
  assert.equal(progress(round(midnight - 8, 8), round(midnight, 8)).delayed, undefined)
  assert.equal(progress(round(midnight - 8, 8), round(midnight + 7 / 3600, 8)).delayed.correct, 8)
})
