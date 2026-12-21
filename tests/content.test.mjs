import { colors, notes, questions } from '../src/ear-training/dominantVoicings.ts'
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

test('dominant rounds use all eight colors and varied roots and voicings', () => {
  const round = questions()
  assert.equal(round.length, 8)
  assert.equal(new Set(round.map(q => q.shift)).size, 8)
  assert.deepEqual(round.map(q => q.label).sort(), colors.map(c => c.label).sort())
  assert.deepEqual(round.map(q => q.voicing).sort(), [0,0,1,1,2,2,3,3])
})

test('dominant comparisons preserve bass and chord tones in every context', () => {
  const pitchClasses = [
    [0, 4, 7, 10], [0, 2, 4, 7, 10], [0, 1, 4, 7, 10], [0, 3, 4, 7, 10],
    [0, 4, 6, 7, 10], [0, 4, 7, 8, 10], [0, 1, 4, 8, 10], [0, 3, 4, 8, 10],
  ]
  for (let shift = -6; shift <= 5; shift++) {
    colors.forEach((choice, i) => {
      const variants = new Set()
      for (let voicing = 0; voicing < 4; voicing++) {
        const chord = notes(choice, { shift, voicing })
        variants.add(chord.join())
        assert.equal((Math.min(...chord) - shift) % 12, 0)
        const classes = [...new Set(chord.map(note => (note - shift) % 12))].sort((a, b) => a - b)
        assert.deepEqual(classes, pitchClasses[i], choice.label)
      }
      assert.equal(variants.size, 4)
    })
  }
})
