import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createChart, parseBarText, barText } from '../src/transcription/model.ts'
import { mergeLibrary } from '../src/transcription/merge.ts'

test('merge independent fields, keys, answers, new charts and deletions by stable ID', () => {
  const a = createChart('A'), b = createChart('B')
  const local = structuredClone(a), remote = structuredClone(a)
  local.bars[0].chords = parseBarText('5')
  remote.bars[0].referenceText = '5sus4'
  remote.bars[0].keyOffset = 3
  remote.bars[1].chords = parseBarText('2m')
  const { charts, conflicts } = mergeLibrary([a, b], [local, b, createChart('C')], [remote, createChart('D')])
  assert.deepEqual(conflicts, [])
  assert.deepEqual(charts.map(c => c.name), ['A', 'D', 'C'])
  assert.deepEqual(charts[0].bars[0], { ...remote.bars[0], chords: local.bars[0].chords })
  assert.equal(barText(charts[0].bars[1]), '2m')
})

test('ignore regenerated chord IDs and resolve only competing edits', () => {
  const a = createChart('A')
  const local = structuredClone(a), remote = structuredClone(a)
  for (const c of [local, remote]) c.bars[0].chords = parseBarText('5/7')
  local.bars[1].chords = parseBarText('2m')
  remote.bars[1].chords = parseBarText('4')
  remote.bars[1].referenceText = '1'
  const { charts, conflicts } = mergeLibrary([a], [local], [remote], ['remote'])
  assert.deepEqual(conflicts, [{ label: 'A · Bar 2 · chords', local: '2m', remote: '4' }])
  assert.deepEqual(charts[0].bars[1], remote.bars[1])
  assert.deepEqual(mergeLibrary([a], [local], [remote], ['local']).charts[0].bars[1], { ...local.bars[1], referenceText: '1' })
})

test('deleting a chart conflicts with editing it and can be resolved either way', () => {
  const a = createChart('A')
  const edited = { ...a, name: 'New' }
  assert.equal(mergeLibrary([a], [], [edited]).conflicts.length, 1)
  assert.deepEqual(mergeLibrary([a], [], [edited], ['remote']).charts, [edited])
  assert.deepEqual(mergeLibrary([a], [edited], [], ['remote']).charts, [])
})
