import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chordTones, labels, lessons, qualities, questions, voicing } from '../src/ear-training/chordQuality.ts'

const expected = {
  major: [0, 4, 7], minor: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8],
  maj7: [0, 4, 7, 11], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], m7b5: [0, 3, 6, 10],
  dim7: [0, 3, 6, 9], mMaj7: [0, 3, 7, 11], m6: [0, 3, 7, 9],
  '7sus4': [0, 5, 7, 10], sus4: [0, 5, 7], sus2: [0, 2, 7], add9: [0, 4, 7, 14],
  maj9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14], 9: [0, 4, 7, 10, 14], mMaj9: [0, 3, 7, 11, 14],
}

test('quality lessons cover every chord and use distinct answer labels', () => {
  assert.deepEqual(lessons[0].pool, ['major', 'minor', 'dim', 'aug'])
  assert.deepEqual(lessons[1].pool, ['maj7', '7', 'm7'])
  assert.deepEqual(new Set(lessons.flatMap(l => l.pool)), new Set(qualities))
  assert.deepEqual(new Set(Object.keys(expected)), new Set(qualities))
  assert.equal(new Set(qualities.map(q => labels[q])).size, qualities.length)
  for (const q of qualities) assert.deepEqual(chordTones(q), expected[q])
})

test('each inversion and spacing preserves exact chord membership and the intended bass', () => {
  for (const quality of qualities) {
    const tones = expected[quality]
    for (let root = 0; root < 12; root++) {
      const pcs = tones.map(n => (root + n) % 12).sort((a, b) => a - b)
      for (let inversion = 0; inversion < tones.length; inversion++) {
        const shapes = new Set()
        for (let variation = 0; variation < 4; variation++) {
          const notes = voicing(quality, root, variation, inversion)
          assert.ok(notes[0] >= 36 && notes.at(-1) <= 77)
          assert.deepEqual(notes, [...notes].sort((a, b) => a - b))
          assert.equal(notes[0] % 12, (root + tones[inversion]) % 12)
          assert.deepEqual(notes.map(n => n % 12).sort((a, b) => a - b), pcs)
          shapes.add(notes.join())
        }
        assert.equal(shapes.size, 4)
      }
    }
  }
  assert.deepEqual(voicing('major', 0, 0, 4), voicing('major', 0, 0, 1))
})

test('rounds balance qualities, roots, bass positions and variations, including custom pools', () => {
  function balanced(values, options) {
    assert.ok(values.every(value => options.includes(value)))
    const counts = options.map(option => values.filter(v => v === option).length)
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1)
  }
  for (const pool of [...lessons.map(l => l.pool), ['major', '7', 'maj9'], qualities]) {
    const round = questions({ pool, randomRoot: true, vary: true, inversions: true })
    assert.equal(round.length, 8)
    balanced(round.map(q => q.answer), pool)
    balanced(round.map(q => q.variation), [0, 1, 2, 3])
    assert.equal(new Set(round.map(q => q.root)).size, 8)
    for (const size of [3, 4, 5]) {
      const matching = round.filter(q => expected[q.answer].length === size)
      balanced(matching.map(q => q.inversion), Array.from({ length: size }, (_, i) => i))
    }
    for (const q of round) assert.deepEqual(q.pitches, voicing(q.answer, q.root, q.variation, q.inversion))
  }
  const fixed = questions({ pool: lessons[0].pool, randomRoot: false, vary: false, inversions: false })
  for (const q of fixed) assert.deepEqual(q.pitches, expected[q.answer].map(n => 48 + n))
  for (const pool of [[], ['7'], ['7', '7']]) assert.throws(() => questions({ pool }), /two chord qualities/)
})
