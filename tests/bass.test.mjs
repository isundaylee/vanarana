import assert from 'node:assert/strict'
import { test } from 'node:test'
import { choices, labels, lessons, questions } from '../src/ear-training/bass.ts'
import { voicing } from '../src/ear-training/chordQuality.ts'

test('bass lessons start with triad inversions and cover both tasks and chord sizes', () => {
  assert.deepEqual(lessons[0].settings, { task: 'inversion', randomKey: false, vary: false, sevenths: false })
  assert.equal(new Set(lessons.map(({ settings }) => settings.task + settings.sevenths)).size, 4)
  for (const { settings } of lessons) {
    const expected = settings.task === 'degree' ? ['1', '2', '3', '4', '5', '6', '7']
      : settings.sevenths ? ['root', 'third', 'fifth', 'seventh'] : ['root', 'third', 'fifth']
    assert.deepEqual(choices(settings), expected)
    assert.ok(expected.every(answer => labels[answer]))
  }
})

test('bass answers agree with the lowest sounding pitch and every chord belongs to its major key', () => {
  const scale = [0, 2, 4, 5, 7, 9, 11]
  const roles = ['root', 'third', 'fifth', 'seventh']
  for (const { settings } of lessons) for (const randomKey of [false, true]) for (const vary of [false, true]) {
    const round = questions({ ...settings, randomKey, vary })
    const size = settings.sevenths ? 4 : 3
    assert.equal(round.length, 8)
    assert.equal(new Set(round.map(q => q.key)).size, randomKey ? 8 : 1)
    assert.equal(new Set(round.map(q => q.variation)).size, vary ? 4 : 1)
    assert.equal(new Set(round.map(q => [q.key, q.root, q.inversion].join())).size, 8)
    const counts = choices(settings).map(answer => round.filter(q => q.answer === answer).length)
    assert.ok(Math.min(...counts) > 0 && Math.max(...counts) - Math.min(...counts) <= 1)
    for (const q of round) {
      if (!randomKey) assert.equal(q.key, 0)
      if (!vary) assert.equal(q.variation, 0)
      assert.deepEqual(q.pitches, voicing(q.quality, q.root, q.variation, q.inversion))
      const degree = pitch => scale.indexOf((pitch - q.key + 12) % 12)
      const root = degree(q.root)
      assert.ok(root >= 0)
      const chord = Array.from({ length: size }, (_, i) => (root + i * 2) % 7)
      assert.deepEqual(new Set(q.pitches.map(degree)), new Set(chord))
      const bass = degree(Math.min(...q.pitches))
      assert.equal(chord[q.inversion], bass)
      assert.equal(q.answer, settings.task === 'degree' ? String(bass + 1) : roles[chord.indexOf(bass)])
    }
  }
})
