import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseBarText } from '../src/transcription/model.ts'
import { cadence, clipWindow, mistakes, makeRound, rankedPairs, voicing } from '../src/ear-training/mistakes.ts'

const bar = (text, referenceText, extra) => ({ chords: parseBarText(text), referenceText, ...extra })
const chart = { id: 'a', name: 'Song', sourceKey: 11 }

test('mistakes use grades without modifying blanks, unknowns, reviews or held chords', () => {
  const bars = [bar('', '1'), bar('?', '1'), bar('1', '1maj7'), bar('1 2 3', '4 5'),
    bar('1', '4', {gradeOverrides: [{slot:1, answer:'1', reference:'4', level:'minor'}]}),
    bar('4', '2m7'), bar('.', '.'), bar('.', '1', {keyOffset:2}), bar('1', undefined)]
  const before = structuredClone(bars)
  const items = mistakes([{ ...chart, bars }])
  assert.deepEqual(bars,before)
  assert.deepEqual(items.map(i=>[i.bar,i.pair,i.key]), [[6,'2 ↔ 4',11],[8,'1 ↔ b3',1]])
  assert.equal(makeRound(items,'Recordings',{}).length,0)
  const round = makeRound(items,'Piano',{})
  assert.equal(new Set(round.map(q=>q.key)).size,12)
  assert.ok(round.every(q=>q.options.includes(q.target)))
})

test('recordings use the reference, beat anchors and bounded context', () => {
  const timing = {bars:[{start:0,beats:[.4,.8,1.2]}],end:2,duration:2.3}
  const items = mistakes([{...chart,bars:[bar('1 4','1 2m7')],timing}])
  assert.deepEqual(clipWindow(items[0].clip),{start:0,target:.8,end:2,stop:2.3})
  const [q] = makeRound(items,'Recordings',{})
  assert.equal(q.target,q.item.reference)
  assert.equal(q.key,11)
  assert.deepEqual(rankedPairs([...items,...items]),[{pair:'2 ↔ 4',songs:1,count:2}])
})

test('piano preserves slash bass, common tones and distinctive extensions', () => {
  const [a,b] = parseBarText('4/6 2m9/6')
  assert.deepEqual(voicing(a,0,60),[45,65,69,60])
  assert.deepEqual(voicing(b,0,60),[45,62,65,69,60,64])
})

test('lead-in and release adjust independently without moving the target', () => {
  const passage = { target: 6, end: 8, duration: 12 }
  assert.deepEqual(clipWindow(passage), { start: 4.5, target: 6, end: 8, stop: 8.9 })
  assert.deepEqual(clipWindow(passage, { leadIn: 4, release: 0 }), { start: 2, target: 6, end: 8, stop: 8 })
  assert.deepEqual(clipWindow(passage, { leadIn: 0, release: 3 }), { start: 6, target: 6, end: 8, stop: 11 })
  assert.deepEqual(clipWindow(passage, { leadIn: 10, release: 10 }), { start: 0, target: 6, end: 8, stop: 12 })
})

test('piano lead-in establishes all major keys with a resolving dominant seventh', () => {
  for (let key = 0; key < 12; key++) {
    const chords = cadence(key)
    const [, dominant, home] = chords
    assert.deepEqual(chords.map(notes => notes.map(n => (n - key) % 12)), [
      [5, 0, 5, 9, 0], [7, 2, 5, 7, 11], [0, 0, 4, 7, 0],
    ])
    assert.equal(home[2], dominant[2] - 1)
    assert.equal(home.at(-1), dominant.at(-1) + 1)
  }
})
