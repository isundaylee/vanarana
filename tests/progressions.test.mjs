import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { arrivals, buildProgressionTrack, example, lessonFor, lessons, questions } from '../src/ear-training/progressions.ts'

const settings = { pool: arrivals, key: 'random', vary: true, approach: 'mixed' }

test('short cadences share a home, stop on the dominant and resolve in all keys and shapes', () => {
  const cases = [
    ['I', 0, 'Dm7 G7 Cmaj7', 'B → C'],
    ['ii', 2, 'Eø7 A7 Dm7', 'C# → D'],
    ['iii', 4, 'F#ø7 B7 Em7', 'D# → E'],
    ['IV', 5, 'Gm7 C7 Fmaj7', 'E → F'],
    ['V', 7, 'Am7 D7 Gmaj7', 'F# → G'],
    ['vi', 9, 'Bø7 E7 Am7', 'G# → A'],
  ]
  for (let home = 0; home < 12; home++) {
    const intro = example({ home, answer: 'I', pair: true, voicing: 0 }).full.slice(0, 3)
    for (const [answer, step, names, motion] of cases) {
      for (let voicing = 0; voicing < 4; voicing++) {
        const q = { home, answer, voicing, pair: true }
        const { full, prompt, arrival, guide, bass, ...labels } = example(q)
        assert.deepEqual(full.slice(0, 3), intro)
        assert.deepEqual([...prompt, arrival], full)
        assert.deepEqual(example({ ...q, pair: false }).full, [...intro, ...full.slice(-2)])
        assert.deepEqual(bass.flat().map(n => (n - home) % 12), [2, 7, 0, (step + 2) % 12, (step + 7) % 12, step])
        const intervals = chord => chord.map(n => (n - chord[0]) % 12).sort((a,b) => a-b)
        const minor = answer === answer.toLowerCase()
        assert.deepEqual(intervals(full[3]), minor ? [0,3,6,10] : [0,3,7,10])
        assert.deepEqual(intervals(full[4]), [0,4,10])
        assert.deepEqual(intervals(arrival), minor ? [0,3,7,10] : [0,4,7,11])
        assert.equal(guide[0][0] + 1, guide[1][0])
        assert.equal(guide[1][0] % 12, arrival[0] % 12)
        if (!home) {
          assert.equal(labels.names.join(' '), names)
          assert.equal(labels.motion, motion)
        }
      }
    }
  }
})

test('rounds balance selected destinations and mix keys, voicings and approaches', () => {
  const round = questions({ ...settings, pool: ['ii', 'vi'] })
  assert.equal(round.length, 8)
  for (const key of ['answer', 'pair', 'voicing', 'home']) {
    const count = { answer: 2, pair: 2, voicing: 4, home: 8 }[key]
    assert.equal(new Set(round.map(q => q[key])).size, count)
    assert.equal(round.filter(q => q[key] === round[0][key]).length, 8 / count)
  }
})

test('listening mixes leave three seconds, resolve predictions, speak and replay', async t => {
  const read = path => readFileSync(new URL('../public' + path, import.meta.url))
  t.mock.method(globalThis, 'fetch', async path => new Response(read(path)))
  for (const predict of [true, false]) {
    const { audio, cues } = await buildProgressionTrack({ ...settings, predict }, new AbortController().signal, 'Piano')
    const offset = seconds => 44 + 2 * Math.round(22050 * seconds)
    const slice = async (a, b) => Buffer.from(await audio.slice(a, b).arrayBuffer())
    for (const cue of cues.slice(0, 8)) {
      const reveal = offset(cue.reveal)
      const beats = (cue.pair ? 6 : 5) - Number(predict)
      assert.equal(reveal, offset(cue.start + (beats - 1) * 0.9 + 1.4 + 3))
      assert.ok((await slice(reveal - 3 * 44100, reveal)).every(n => !n))
      const voice = read('/audio/progressions/' + cue.answer + '.wav').subarray(44)
      const start = reveal + (predict ? 1.4 * 44100 : 0)
      if (predict) assert.ok((await slice(reveal, start)).some(Boolean))
      assert.deepEqual(await slice(start, start + voice.length), voice)
      const replay = start + voice.length
      assert.deepEqual(await slice(replay, replay + 20000), await slice(offset(cue.start), offset(cue.start) + 20000))
    }
  }
})

test('direct destinations use two diatonic triads with an audible root in each key', () => {
  const degrees = [0, 2, 4, 5, 7, 9]
  const syllables = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La']
  for (let home = 0; home < 12; home++) {
    for (let voicing = 0; voicing < 4; voicing++) {
      for (const [i, answer] of arrivals.entries()) {
        const { full, arrival, motion, bass, functions } = example({ home, answer, voicing, pair: false, direct: true })
        assert.deepEqual(functions, ['I', answer])
        assert.equal(motion, 'Do → ' + syllables[i])
        assert.equal(full.length, 2)
        assert.deepEqual(bass.flat().map(n => n % 12), [home, (home + degrees[i]) % 12])
        const intervals = chord => chord.map(n => (n - chord[0]) % 12).sort((a,b) => a-b)
        assert.deepEqual(intervals(full[0]), [0, 4, 7])
        assert.deepEqual(intervals(arrival), [0, answer.toLowerCase() === answer ? 3 : 4, 7])
      }
    }
  }
})

test('progression presets round-trip as practice links and retain the original prediction setup', async () => {
  const { practiceQuery, readPractice } = await import('../src/ear-training/practiceLinks.ts')
  const { progressionAnswer } = await import('../src/ear-training/results/answers.ts')
  assert.deepEqual(lessons[0].settings.pool, ['I', 'IV', 'V'])
  assert.equal(lessons[0].settings.approach, 'direct')
  assert.equal(lessonFor({ pool: arrivals, approach: 'pair', key: 0, predict: true, vary: false }).id, 'predict-pair')
  for (const { id, settings } of lessons) {
    const round = questions(settings)
    assert.equal(round.length, 8)
    for (const q of round) {
      assert.equal(!!q.direct, settings.approach === 'direct')
      if (q.direct) {
        assert.equal(q.pair, false)
        assert.equal(settings.predict, false)
      }
      const result = progressionAnswer(settings, 'Strings', q, q.answer)
      const setup = readPractice(result.quizId, practiceQuery(result))
      assert.equal(lessonFor(setup.settings).id, id)
      assert.equal(setup.settings.instrument, 'Strings')
    }
  }
})
