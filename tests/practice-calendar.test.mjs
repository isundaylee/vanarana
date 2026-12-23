import assert from 'node:assert/strict'
import { test } from 'node:test'
import { practiceWeek, dayKey } from '../src/ear-training/practiceCalendarData.ts'
import { practiceTracks } from '../src/ear-training/practicePlanData.ts'

test('the past week ends today and includes all five tracks in practice plan order', () => {
  const today = new Date(2024, 2, 2, 22)
  const { days, tracks } = practiceWeek([], today)
  assert.deepEqual(days, [
    '2024-02-25', '2024-02-26', '2024-02-27', '2024-02-28', '2024-02-29', '2024-03-01', '2024-03-02',
  ])
  assert.equal(tracks.length, 5)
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
