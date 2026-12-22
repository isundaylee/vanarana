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

test('the five bass lessons preserve the target degree through the progression', async () => {
  const { round, compare, analysis, pianoNote } = await import('../src/ear-training/harmony.ts')
  const levels = lessons.filter(l => l.settings.task === 'degree' && !l.settings.sevenths)
  assert.deepEqual(levels.map(l => l.settings.stage), ['solo', 'pair', 'octave', undefined, 'line'])
  for (const { settings } of levels) {
    for (const p of round({ ...settings, randomKey: true, instrument: 'Piano' })) {
      const { phrase, key, root, quality, inversion } = p.question
      const target = phrase.at(-1)
      const full = voicing(quality, root, 0, inversion)
      assert.deepEqual(phrase[0], voicing('major', key, 0, 0))
      assert.equal(phrase.length, settings.stage === 'line' ? 4 : 2)
      assert.equal(pianoNote(p, target[0]).degree, p.expected)
      if (settings.stage === 'solo') assert.deepEqual(target, full.slice(0, 1))
      else if (settings.stage === 'pair') assert.deepEqual(target, full.slice(0, 2))
      else if (settings.stage === 'octave') assert.deepEqual(target, [full[0] - 12, ...full.slice(1)])
      else assert.deepEqual(target, full)
      if (settings.stage === 'line') {
        assert.equal(analysis(p).split('→').length, 4)
        for (let i = 1; i < phrase.length; i++) assert.notEqual(phrase[i][0] % 12, phrase[i - 1][0] % 12)
      }
      const alt = compare(p, p.expected === '1' ? '2' : '1')
      assert.deepEqual(alt.question.phrase.slice(0, -1), phrase.slice(0, -1))
      assert.notEqual(alt.question.phrase.at(-1)[0], target[0])
    }
  }
})

test('feedback distinguishes a matching upper voice from a note outside the chord', async () => {
  const { upperVoice } = await import('../src/ear-training/harmony.ts')
  const p = { settings: { task: 'degree' }, expected: '6', question: { key: 0, phrase: [[48,52,55], [57,60,65]] } }
  assert.equal(upperVoice(p, '4'), 'top note')
  assert.equal(upperVoice(p, '1'), 'inner voice')
  assert.equal(upperVoice(p, '6'), undefined)
  assert.equal(upperVoice(p, '2'), undefined)
})

test('moving bass listening mix replays the same boosted progression after its spoken answer', async t => {
  const { readFileSync } = await import('node:fs')
  const { buildTrack } = await import('../src/ear-training/harmony.ts')
  const read = path => readFileSync(new URL('../public' + path, import.meta.url))
  t.mock.method(globalThis, 'fetch', async path => new Response(read(path)))
  const { settings } = lessons.find(l => l.settings.stage === 'line')
  const { audio, cues } = await buildTrack({ ...settings, boost: 6, instrument: 'Piano' }, new AbortController().signal, 'Piano')
  const first = cues[0]
  const word = read('/audio/harmony/degree' + first.expected + '.wav').subarray(44)
  const bytesPerSecond = 44100
  const length = Math.round(4.1 * bytesPerSecond)
  const reveal = 44 + Math.round(first.reveal * bytesPerSecond)
  assert.equal(reveal, 44 + length + 3 * bytesPerSecond)
  const bytes = async (start, size) => Buffer.from(await audio.slice(start, start + size).arrayBuffer())
  assert.deepEqual(await bytes(reveal, word.length), word)
  assert.deepEqual(await bytes(44, length), await bytes(reveal + word.length, length))
})
