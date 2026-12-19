import test from 'node:test'
import assert from 'node:assert/strict'
import { keyReviews } from '../.agents/skills/import-transcription/scripts/key-review.mjs'

const major = root => ({ root, third: 4 })
const minor = root => ({ root, third: 3 })
const ab = 8
const b = 11
const passage = [[major(4), major(6)], [minor(3), minor(8)], [minor(1)]]

test('flags repeated parallel minor passages in their relative major, merging overlapping evidence', () => {
  const bars = [...passage, [major(3)], [major(ab)], ...passage]
  assert.deepEqual(keyReviews(bars, bars.map(() => ab)), [
    { from: 1, to: 3, active: ab, candidate: b },
    { from: 6, to: 8, active: ab, candidate: b },
  ])
  assert.deepEqual(keyReviews(bars, [b, b, b, ab, ab, b, b, b]), [])
})

test('does not combine evidence across ungraded bars or key changes', () => {
  const [first, second] = passage
  assert.deepEqual(keyReviews([first, null, second], [ab, ab, ab]), [])
  assert.deepEqual(keyReviews([first, second], [ab, b]), [])
})

test('isolated borrowing, holds and repeated attacks do not establish a new key', () => {
  const bars = [[major(ab)], [major(4), major(4)], [], [major(4)], [major(3)]]
  assert.deepEqual(keyReviews(bars, bars.map(() => ab)), [])
})
