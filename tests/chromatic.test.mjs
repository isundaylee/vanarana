import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ascending, descending, degrees, generate, labels, lessonIndex, lessons, makeQuestion, questions, scale, semitones, syllables, validPool } from '../src/ear-training/chromatic.ts'

test('chromatic lessons contrast each alteration with its natural and never pair enharmonic equivalents', () => {
  assert.deepEqual(lessons[0].pool, ['b2', '2'])
  assert.deepEqual(lessons[1].pool, ['b3', '3'])
  for (const [index, { pool }] of lessons.entries()) {
    assert.ok(validPool(pool))
    assert.equal(lessonIndex({ pool: [...pool].reverse() }), index)
  }
  for (const degree of degrees.filter(d => d.length === 2)) {
    assert.ok(lessons.some(({ pool }) => pool.length === 2 && pool.includes(degree) && pool.includes(degree[1])))
  }
  for (const pool of [[], ['1'], ['1', '1'], ['1', '8'], ['2', 'constructor'], ['2', 'b2', 's1'],
    ['b3', 's2'], ['s4', 'b5'], ['s5', 'b6'], ['s6', 'b7']]) {
    assert.equal(validPool(pool), false)
    assert.throws(() => questions({ pool }))
  }
  assert.equal(labels.s4, '♯4 · Fi')
  assert.equal(labels.b3, '♭3 · Me')
  assert.equal(lessonIndex({ pool: ['1', '5'] }), -1)
})

test('ascending and descending scales use conventional syllables and sound one semitone at a time', () => {
  assert.equal(ascending.map(d => syllables[d]).join(' '), 'Do Di Re Ri Mi Fa Fi Sol Si La Li Ti Do')
  assert.equal(descending.map(d => syllables[d]).join(' '), 'Do Ti Te La Le Sol Se Fa Mi Me Re Ra Do')
  for (const key of [0, 5, 11]) {
    const up = Array.from({ length: 13 }, (_, i) => [60 + key + i])
    assert.deepEqual(scale(key, 'ascending'), up)
    assert.deepEqual(scale(key, 'descending'), up.reverse())
    for (const degree of degrees) {
      const offset = ascending.includes(degree) ? ascending.indexOf(degree) : 12 - descending.indexOf(degree)
      assert.deepEqual(makeQuestion(key, degree).phrase, [[48 + key, 52 + key, 55 + key], [60 + key + offset]])
    }
  }
})

test('rounds sample a balanced pool with a tonic reference in fixed or changing keys', () => {
  for (const { pool } of lessons) for (const randomKey of [false, true]) {
    const setup = { pool, randomKey, instrument: 'Piano' }
    const round = questions(setup)
    assert.equal(round.length, 8)
    assert.equal(new Set(round.map(q => q.key)).size, randomKey ? 8 : 1)
    for (const q of round) {
      assert.ok(pool.includes(q.expected))
      assert.ok(randomKey ? q.key >= 0 && q.key < 12 : q.key === 0)
      assert.equal(q.phrase[1][0] - q.phrase[0][0], 12 + semitones[q.expected])
    }
    const counts = pool.map(d => round.filter(q => q.expected === d).length)
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1)
    assert.notEqual(generate(setup, pool[0]).expected, pool[0])
  }
})
