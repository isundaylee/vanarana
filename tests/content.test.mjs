import { phrase, pianoQuizzes, questions } from '../src/ear-training/pianoQuizzes.ts'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import test from 'node:test'
import { chordShapes, families, getChordFamily, getTopNote } from '../src/data/chords.ts'
import { samples } from '../src/data/samples.ts'
import { studies } from '../src/ear-training/studies.ts'
import { sequences } from '../src/ear-training/sequences.ts'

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

test('every Picardy Thirds question has its own arrangement and none are orphaned', () => {
  assert.deepEqual(studies.map(item => String(item.id)).sort(), Object.keys(sequences).sort())
})

test('instrument manifest matches the bundled recordings', () => {
  const files = readdirSync(new URL('../public/audio/instruments/', import.meta.url))
  const paths = files.filter(name => name.endsWith('.wav')).map(name => '/audio/instruments/' + name)
  assert.deepEqual(Object.values(samples).sort(), paths.sort())
})

test('piano rounds balance answers and vary the key and voicing', () => {
  for (const quiz of Object.values(pianoQuizzes)) {
    const round = questions(quiz)
    const progression = quiz.resolution.length > 0
    assert.equal(round.length, progression ? 20 : 8)
    assert.equal(new Set(round.map(q => q.shift)).size, progression ? 12 : 8)
    assert.equal(new Set(round.map(q => q.shift + '/' + q.voicing)).size, round.length)
    const counts = quiz.choices.map(choice => round.filter(q => q.label === choice.label).length)
    assert.deepEqual(counts.sort(), progression ? [6, 7, 7] : Array(8).fill(1))
    assert.equal(new Set(round.map(q => q.voicing)).size, 4)
    assert.equal(new Set(round.map(q => q.label + '/' + q.voicing)).size, progression ? 12 : 8)
  }
})

test('piano comparisons preserve bass, chord tones and shared resolution in every context', () => {
  const pitchClasses = [
    [[2, 7, 11], [2, 5, 9, 11], [2, 6, 9, 11]],
    [[0, 4, 7, 10], [0, 2, 4, 7, 10], [0, 1, 4, 7, 10], [0, 3, 4, 7, 10],
      [0, 4, 6, 7, 10], [0, 4, 7, 8, 10], [0, 1, 4, 8, 10], [0, 3, 4, 8, 10]],
  ]
  const quizzes = [pianoQuizzes['5-over-7-vs-7m7b5'], pianoQuizzes['dominant-colors']]
  quizzes.forEach((quiz, index) => {
    for (let shift = -6; shift <= 5; shift++) {
      const classes = notes => [...new Set(notes.map(note => (note - shift) % 12))].sort((a, b) => a - b)
      quiz.choices.forEach((choice, i) => {
        const openings = new Set()
        for (let voicing = 0; voicing < 4; voicing++) {
          const context = { shift, voicing }
          const [first, ...ending] = phrase(quiz, choice, context)
          openings.add(first.join())
          assert.equal((Math.min(...first) - shift) % 12, index === 0 ? 11 : 0)
          assert.deepEqual(classes(first), pitchClasses[index][i], choice.label)
          assert.deepEqual(ending.map(classes), index === 0 ? [[2, 4, 8, 11], [0, 4, 9]] : [])
          assert.deepEqual(ending, phrase(quiz, quiz.choices[0], context).slice(1))
        }
        assert.equal(openings.size, 4)
      })
    }
  })
})
