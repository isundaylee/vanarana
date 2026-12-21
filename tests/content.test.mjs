import { cadences, destinations, homeKey, targetIndex, targetRoot, colors, grade, lessons, notes, phrase, questions, resolution, toggle, tones } from '../src/ear-training/dominantVoicings.ts'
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
  const fixed = { context: 'isolated', quality: 'major', randomRoot: false, vary: false }
  for (const lesson of lessons) {
    const round = questions({ ...lesson, ...fixed, context: lesson.context ? 'tonic' : 'isolated' })
    assert.equal(round.length, 8)
    for (const q of round) {
      assert.equal(q.root, 0)
      assert.equal(q.voicing, 0)
      assert.ok(lesson.plain || q.answer.length)
      assert.ok(lesson.combine || q.answer.length <= 1)
      assert.ok(q.answer.every(c => lesson.pool.includes(c)))
      assert.equal(new Set(q.answer.map(c => tones[c].family)).size, q.answer.length)
    }
  }
  const round = questions({ ...lessons[0], ...fixed, randomRoot: true, vary: true })
  assert.equal(new Set(round.map(q => q.root)).size, 8)
  assert.deepEqual(round.map(q => q.voicing).sort(), [0,0,1,1,2,2,3,3])
  assert.equal(round.filter(q => !q.answer.length).length, 4)
})

test('dominant comparisons retain guide tones and cadence across roots and voicings', () => {
  for (let root = 0; root < 12; root++) {
    const variants = new Set()
    for (let voicing = 0; voicing < 4; voicing++) {
      const q = { root, voicing, cadence: 'I' }
      const { base } = notes([], q)
      variants.add(base.join())
      const intervals = ns => ns.map(n => (n - root) % 12).sort((a, b) => a - b)
      assert.deepEqual(intervals(base), [0, 4, 10])
      colors.forEach((color, i) => {
        const { full, extra } = notes([color], q)
        assert.deepEqual(intervals(extra), [[1],[2],[3],[6],[8],[9]][i])
        assert.deepEqual(full.filter(n => !extra.includes(n)), base)
        const [ii, v, tonic] = phrase([color], q)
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
      const q = { root, voicing, cadence: 'I' }
      const { base, extra } = notes(colors, q)
      assert.equal(base[0], 36 + root)
      assert.ok(extra.every(n => n >= 60 && n <= 74))
      assert.deepEqual(extra.map((pitch, i) => resolution(colors[i], pitch) - pitch), [-1, -2, 1, 1, -1, 1])
      assert.equal(extra[2] - extra[0], 2)
      assert.equal(extra[5] - extra[4], 1)
      if (voicing === 0) assert.ok(Math.min(...extra) > base[2])
      if (voicing === 3) assert.ok(Math.min(...extra) < base[2])
      for (const chord of phrase(['♭9', '♯11', '13'], q)) {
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

test('secondary cadences establish home and resolve through the selected destination in every key', () => {
  const settings = { context: 'secondary', quality: 'both', destinations, pool: ['♭9'], plain: true }
  const steps = { ii: 2, iii: 4, IV: 5, V: 7, vi: 9 }
  const intervals = chord => chord.map(n => (n - chord[0]) % 12).sort((a, b) => a - b)
  for (let home = 0; home < 12; home++) {
    for (const cadence of destinations) {
      for (let voicing = 0; voicing < 4; voicing++) {
        const root = targetRoot(settings, cadence, home)
        const q = { cadence, root, voicing }
        assert.equal(homeKey(q), home)
        const chords = phrase(['♭9'], q)
        const [homeII, homeV, tonic, connector, ii, dominant, arrival] = chords
        const minor = ['ii', 'iii', 'vi'].includes(cadence)
        assert.equal(chords.length, 7)
        assert.equal(targetIndex(cadence), 5)
        assert.deepEqual(chords.slice(0, 3).map(c => c[0] % 12), [(home + 2) % 12, (home + 7) % 12, home])
        assert.deepEqual(intervals(homeII), [0, 3, 7, 10])
        assert.deepEqual(intervals(homeV), [0, 4, 7, 10])
        assert.deepEqual(intervals(tonic), [0, 4, 7, 11])
        const [step, third, last] = { ii: [9,3,10], iii: [5,4,11], IV: [0,4,9], V: [4,3,10], vi: [5,4,11] }[cadence]
        assert.equal(connector[0] % 12, (home + step) % 12)
        assert.deepEqual(intervals(connector), [0, third, 7, last])
        assert.equal(ii[0] % 12, (home + steps[cadence] + 2) % 12)
        assert.deepEqual(intervals(ii), [0, 3, minor ? 6 : 7, 10])
        assert.deepEqual(dominant, notes(['♭9'], q).full)
        assert.equal(root, (home + steps[cadence] + 7) % 12)
        assert.equal(arrival[0] % 12, (home + steps[cadence]) % 12)
        assert.deepEqual(intervals(arrival), [0, minor ? 3 : 4, 7, cadence === 'IV' ? 11 : 10])
        assert.ok(chords.every(c => c[1] - c[0] >= 10))
      }
    }
  }
  assert.deepEqual(cadences({ ...settings, quality: 'minor' }), ['ii', 'iii', 'vi'])
  assert.deepEqual(cadences({ ...settings, quality: 'major' }), ['IV', 'V'])
  const mixed = questions({ ...settings, context: 'mixed' })
  assert.deepEqual(new Set(mixed.map(q => q.cadence)), new Set(['I', 'i', 'isolated', ...destinations]))
  assert.ok(mixed.every(q => homeKey(q) === 0))
  assert.equal(new Set(questions({ ...settings, randomRoot: true }).map(homeKey)).size, 8)
})
