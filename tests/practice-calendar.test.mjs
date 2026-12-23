import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calendarDays, dayKey } from '../src/ear-training/practiceCalendarData.ts'

test('calendar starts on Sunday 52 weeks ago and stops at today in the 53rd week', () => {
  const today = new Date(2024, 2, 2, 22)
  const { days, total, activeDays } = calendarDays([], today)
  assert.equal(days.length, 53 * 7)
  assert.equal(days[0].key, '2023-02-26')
  assert.equal(days.at(-3).key, '2024-02-29')
  assert.deepEqual(days.at(-1), { key: '2024-03-02', count: 0, correct: 0, tracks: 0 })
  assert.equal(total, 0)
  assert.equal(activeDays, 0)
  assert.equal(dayKey(today), '2024-03-02')
  assert.equal(calendarDays([], new Date(2024, 2, 3)).days.length, 52 * 7 + 1)
})

test('calendar counts graded answers and distinct tracks by local day, excluding retries and out-of-range dates', () => {
  const today = new Date(2025, 0, 1, 19)
  const answer = (day, hour, quizId, correct) => ({
    timestamp: new Date(2025, 0, day, hour).toISOString(), quizId, correct,
  })
  const results = [
    answer(0, 23, 'chord-quality', true),
    answer(1, 0, 'chord-quality', false),
    answer(1, 1, 'chord-quality', true),
    answer(1, 2, 'bass-inversions', true),
    { ...answer(1, 3, 'dominant-colors', true), retryOf: 'original' },
    answer(2, 0, 'chord-progressions', true),
    answer(-400, 12, 'my-mistakes', false),
  ]
  const { days, activeDays, total } = calendarDays(results, today)
  assert.deepEqual(days.slice(-2), [
    { key: '2024-12-31', count: 1, correct: 1, tracks: 1 },
    { key: '2025-01-01', count: 3, correct: 2, tracks: 2 },
  ])
  assert.equal(activeDays, 2)
  assert.equal(total, 4)
})
