import { colors, grade, lessons, notes, phrase, questions, resolution, toggle, tones } from '../src/ear-training/dominantVoicings.ts'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import test from 'node:test'
import { chordShapes, families, getChordFamily, getTopNote } from '../src/data/chords.ts'
import { samples } from '../src/data/samples.ts'

test('catalog IDs are unique and all voicings can be placed in the chord grid', () => {
  const familyIds = new Set(families.map(family => family.id))
  assert.equal(familyIds.size, families.length)
  assert.equal(new Set(chordShapes.map(shape => shape.id)).size, chordShapes.length)
  for (const shape of chordShapes) {
    assert.ok(shape.id && familyIds.has(getChordFamily(shape.chord)), shape.id)
    assert.ok(shape.voicings.length, shape.id)
    for (const voicing of shape.voicings) assert.ok(getTopNote(voicing), shape.id)
  }
})

test('instrument manifest matches the bundled recordings', () => {
  const files = readdirSync(new URL('../public/audio/instruments/', import.meta.url))
  const paths = files.filter(name => name.endsWith('.wav')).map(name => '/audio/instruments/' + name)
  assert.deepEqual(Object.values(samples).sort(), paths.sort())
})

test('dominant lessons isolate contrasts and randomize difficulty independently', () => {
  const fixed = { root: 7, randomRoot: false, vary: false }
  for (const lesson of lessons) {
    const round = questions({ ...lesson, ...fixed })
    assert.equal(round.length, 8)
    for (const q of round) {
      assert.equal(q.root, 7)
      assert.equal(q.voicing, 0)
      assert.ok(lesson.plain || q.answer.length)
      assert.ok(lesson.combine || q.answer.length <= 1)
      assert.ok(q.answer.every(c => lesson.pool.includes(c)))
      assert.equal(new Set(q.answer.map(c => tones[c].family)).size, q.answer.length)
    }
  }
  const round = questions({ ...lessons[0], randomRoot: true, vary: true })
  assert.equal(new Set(round.map(q => q.root)).size, 8)
  assert.deepEqual(round.map(q => q.voicing).sort(), [0,0,1,1,2,2,3,3])
  assert.equal(round.filter(q => !q.answer.length).length, 4)
})

test('dominant comparisons retain guide tones and cadence across roots and voicings', () => {
  for (let root = 0; root < 12; root++) {
    const variants = new Set()
    for (let voicing = 0; voicing < 4; voicing++) {
      const q = { root, voicing }
      const { base } = notes([], q)
      variants.add(base.join())
      const intervals = ns => ns.map(n => (n - root) % 12).sort((a, b) => a - b)
      assert.deepEqual(intervals(base), [0, 4, 10])
      colors.forEach((color, i) => {
        const { full, extra } = notes([color], q)
        assert.deepEqual(intervals(extra), [[1],[2],[3],[6],[8],[9]][i])
        assert.deepEqual(full.filter(n => !extra.includes(n)), base)
        const [ii, v, tonic] = phrase([color], q, true)
        assert.deepEqual(intervals(ii), [2, 5, 7, 10])
        assert.deepEqual(v, full)
        assert.deepEqual(intervals(tonic), [0, 4, 5, 9])
      })
    }
    assert.equal(variants.size, 4)
  }
})

test('dominant lessons separate the bass, expose the color and resolve in the same register', () => {
  assert.deepEqual(notes(['♭9'], { root: 7, voicing: 0 }).full, [43, 53, 59, 68])
  for (let root = 0; root < 12; root++) {
    for (let voicing = 0; voicing < 4; voicing++) {
      const q = { root, voicing }
      const { base, extra } = notes(colors, q)
      assert.equal(base[0], 36 + root)
      assert.ok(extra.every(n => n >= 60 && n <= 74))
      assert.deepEqual(extra.map((pitch, i) => resolution(colors[i], pitch) - pitch), [-1, -2, 1, 1, -1, 1])
      assert.equal(extra[2] - extra[0], 2)
      assert.equal(extra[5] - extra[4], 1)
      if (voicing === 0) assert.ok(Math.min(...extra) > base[2])
      if (voicing === 3) assert.ok(Math.min(...extra) < base[2])
      for (const chord of phrase(['♭9', '♯11', '13'], q, true)) {
        assert.ok(chord[0] >= 36 && chord[0] <= 47)
        assert.ok(chord[1] - chord[0] >= 10, chord.join(', '))
        assert.ok(chord.slice(1).every(n => n >= 52 && n <= 76))
      }
    }
  }
})

test('combination answers replace siblings and give partial credit without rewarding extra guesses', () => {
  assert.deepEqual(toggle(['♭9', '13'], '♯9', true), ['13', '♯9'])
  assert.deepEqual(toggle(['13'], '13', true), [])
  assert.equal(grade([], []).score, 1)
  assert.equal(grade([], ['9']).score, 0)
  assert.equal(grade(['♭9', '♭13'], ['♭9']).score, 0.5)
  assert.equal(grade(['9'], ['9', '13']).score, 0.5)
  assert.equal(grade(['13', '9'], ['9', '13']).score, 1)
})
