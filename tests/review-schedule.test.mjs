import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { initialMilestones } from '../src/ear-training/milestones.ts'
import { dayKey } from '../src/ear-training/practiceCalendarData.ts'
import { pendingReviews, reviewSchedule } from '../src/ear-training/reviewSchedule.ts'
import { trackProgress } from '../src/ear-training/trackProgress.ts'
import { Results } from '../src/ear-training/results/useResults.ts'
import PracticePlan from '../src/ear-training/PracticePlan.tsx'

const quizId = 'chromatic-solfege'
const date = (day, hour = 12) => new Date(2025, 2, day, hour)
const key = day => dayKey(date(day))

function round(day, correct = 8, { hour = 12, randomKey = true, pool = ['b2', 'b3'], ...options } = {}) {
  return Array.from({ length: 8 }, (_, i) => ({
    quizId, sessionId: day + '/' + hour, questionIndex: i, timestamp: new Date(+date(day, hour) + i * 1000).toISOString(),
    correct: i < correct, responseTimeMs: 1500, replayCount: 0,
    data: { settings: { pool, randomKey, instrument: 'Piano' }, expected: 'b2', response: i < correct ? 'b2' : 'b3' },
    ...options,
  }))
}

const schedule = (rows, day, state) => reviewSchedule(rows.flat(), state, key(day)).filter(r => r.track === quizId)
const first = (...args) => schedule(...args)[0]

test('only due cold checks extend the interval on distinct calendar days up to sixty days', () => {
  const rows = []
  assert.equal(first(rows, 1).due, false)
  for (const [day, interval] of [[1, 1], [2, 3], [5, 7], [12, 14], [26, 30], [56, 60], [116, 60]]) {
    rows.unshift(round(day, 8, { hour: 22 }), round(day))
    const result = first(rows, day)
    assert.equal(result.due, false)
    assert.equal(result.dueOn, key(day + interval))
    assert.equal(result.last.repeats, 1)
    assert.ok(first(rows, day + interval).due)
  }
})

test('premature practice, retries, partial or mismatched rounds cannot stand in for a cold check', () => {
  const baseline = [round(1), round(2), round(3)]
  assert.equal(first(baseline, 3).dueOn, key(5))
  for (const warmup of [round(5, 8, { hour: 10, randomKey: false }), round(5, 8, { hour: 10, retryOf: 'x' }),
    round(5, 8, { hour: 10 }).slice(0, 4)]) {
    assert.ok(first([...baseline, warmup], 5).due)
    const warmed = first([...baseline, warmup, round(5)], 5)
    assert.equal(warmed.last.kind, 'Warmed')
    assert.equal(warmed.dueOn, key(6))
  }
  assert.equal(first([round(1, 8, { hour: 23 }), round(2, 8, { hour: 1 })], 2).last.kind, 'Warmed')
})

test('accuracy lapses reset to tomorrow, hesitant checks step back and repeated errors include corrections', () => {
  const base = [round(1), round(2), round(5)]
  assert.equal(first([...base, round(12, 6)], 12).dueOn, key(13))
  for (const options of [{ responseTimeMs: 9000 }, { replayCount: 2 }, { premature: true }]) {
    assert.equal(first([...base, round(12, 8, options)], 12).dueOn, key(15))
  }
  const corrected = round(2)
  corrected[0].firstJudgment = { response: 'b3', correct: false, responseTimeMs: 1300, premature: false }
  const result = first([round(1), corrected, round(5, 7)], 5)
  assert.match(result.confusion, /Ra → .*Me/)
  assert.equal(result.dueOn, key(6))
  assert.equal(first([round(1, 6), round(1, 6, { hour: 16 })], 1).confusion, undefined)
})

test('maintenance starts after completion, leaves the old benchmark unchanged and excludes pre-promotion setups', () => {
  const state = { revision: 1, completed: { [quizId]: [{ id: 'ra-me', at: date(3).toISOString() }] } }
  const rows = [round(1), round(2, 8, { pool: ['b2', '2', 'b3', '3'] })]
  const [maintenance, active] = schedule(rows, 4, state)
  assert.equal(maintenance.maintenance, true)
  assert.equal(maintenance.dueOn, key(4))
  assert.equal(maintenance.last, undefined)
  assert.equal(active.milestone, 'seconds-thirds')
  assert.equal(active.last, undefined)
  rows.push(round(4, 3))
  assert.equal(first(rows, 4, state).last.correct, 3)
  assert.equal(first(rows, 4, state).dueOn, key(5))
  assert.equal(trackProgress(rows.flat(), state).get(quizId).steps[0].score.accuracy, 100)
})

test('queue due adds fresh setups once and skips equivalent queued links', () => {
  const due = first([round(1)], 2)
  const pending = pendingReviews([due, due, first([round(1)], 1)], [])
  assert.deepEqual(pending, [{ title: due.name, href: due.href }])
  assert.deepEqual(pendingReviews([due], [{ href: due.href + '&instrument=Piano' }]), [])
  assert.deepEqual(pendingReviews([due], [{ href: due.href.replace('randomKey=1', 'randomKey=0') }]), [])
  assert.deepEqual(pendingReviews([due], [{ href: '#quizzes/ear-training/bass-inversions?practice=degree' }]), pending)
  const history = { results: round(1), imports: [], milestones: initialMilestones }
  const html = renderToStaticMarkup(createElement(Results.Provider, { value: { history } }, createElement(PracticePlan)))
  assert.match(html, /Spaced review · 1 due/)
  assert.match(html, /Queue due · 1/)
  assert.ok(html.includes(due.href.replaceAll('&', '&amp;')))
})

test('due batches prioritize the oldest check per track and defer maintenance on ties', () => {
  const milestones = { revision: 1, completed: { [quizId]: [{ id: 'ra-me', at: date(2, 8).toISOString() }] } }
  const results = round(2, 8, { pool: ['b2', '2', 'b3', '3'] })
  const [active, maintenance] = schedule(results, 3, milestones)
  assert.equal(active.maintenance, false)
  assert.equal(maintenance.maintenance, true)
  assert.equal(active.dueOn, maintenance.dueOn)
  assert.deepEqual(pendingReviews([maintenance, active], []), [{ href: active.href, title: active.name }])
  assert.deepEqual(pendingReviews([{ ...active, dueOn: key(4) }, maintenance], []),
    [{ href: maintenance.href, title: maintenance.name }])
  const warmup = { href: '#quizzes/ear-training/chromatic-solfege?practice=b2,2' }
  assert.deepEqual(pendingReviews([active, maintenance], [warmup]), [])
  const history = { results, imports: [], milestones }
  const html = renderToStaticMarkup(createElement(Results.Provider, { value: { history } }, createElement(PracticePlan)))
  assert.match(html, /Spaced review · 2 due/)
  assert.match(html, /Queue due · 1/)
  assert.ok(html.includes('Queue deferred review of ' + maintenance.name))
})

test('coach CLI reads the same schedule without queue writes', async t => {
  const server = createServer((req, res) => {
    assert.equal(req.method, 'GET')
    assert.equal(req.url, '/api/quiz-results')
    res.end(JSON.stringify({ results: round(1), milestones: initialMilestones }))
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const child = spawn(process.execPath, ['.agents/skills/ear-practice-coach/scripts/reviews.mjs',
    '--json', '--origin', 'http://127.0.0.1:' + server.address().port])
  let output = ''
  let error = ''
  child.stdout.on('data', chunk => { output += chunk })
  child.stderr.on('data', chunk => { error += chunk })
  const [status] = await once(child, 'close')
  assert.equal(status, 0, error)
  const review = JSON.parse(output).find(r => r.track === quizId)
  assert.equal(review.dueOn, key(2))
  assert.equal(review.href, 'https://vanarana.ljh.me/' + first([round(1)], 2).href)
})
