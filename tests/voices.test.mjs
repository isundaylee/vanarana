import assert from 'node:assert/strict'
import { test } from 'node:test'
import { choices, makeQuestion, questions, stages, titles } from '../src/ear-training/voices.ts'

const scale = [0, 2, 4, 5, 7, 9, 11]
const width = stage => stage === 'order' ? 3 : stage === 'embedded' || stage === 'change' ? 4 : 2

function check(stage, q) {
  const { key, voice, phrase, answer } = q
  const [first, notes] = phrase
  const degree = n => scale.indexOf((n - key) % 12) + 1
  assert.equal(phrase.length, 2)
  assert.equal(stage === 'order' ? first.length : notes.length, width(stage))
  assert.ok(voice >= 0 && voice < width(stage))
  for (const chord of phrase) {
    assert.equal(new Set(chord.map(degree)).size, chord.length)
    assert.ok(chord.every((n, i) => degree(n) > 0 && (!i || n > chord[i - 1])))
  }
  if (stage === 'order') {
    assert.deepEqual(notes, [first[voice]])
    assert.equal(answer, String(voice + 1))
    return
  }
  if (stage === 'change') {
    assert.equal(first.length, 4)
    assert.deepEqual(notes.map((n, i) => n !== first[i] ? i : -1).filter(i => i >= 0), [voice])
    assert.ok([1, 2].includes(Math.abs(notes[voice] - first[voice])))
    assert.equal(answer, String(voice + 1))
    return
  }
  assert.deepEqual(first.map(degree), [1, 3, 5])
  assert.equal(answer, String(degree(notes[voice])))
  const gaps = notes.slice(1).map((n, i) => n - notes[i])
  if (stage === 'wide') assert.ok([3, 4, 5].includes(gaps[0]))
  if (stage === 'major') assert.equal(gaps[0], 2)
  if (stage === 'minor') assert.equal(gaps[0], 1)
  if (stage === 'embedded') {
    assert.equal(gaps.filter(gap => gap <= 2).length, 1)
    assert.ok(gaps[voice - 1] <= 2 || gaps[voice] <= 2)
  }
}

test('voice rounds balance every target position and degree across fixed and random keys', () => {
  for (const stage of stages) for (const randomKey of [true, false]) {
    const settings = { stage, randomKey, balance: 0 }
    assert.ok(titles[stage])
    for (let repeat = 0; repeat < 10; repeat++) {
      const round = questions(settings)
      assert.equal(round.length, 8)
      assert.equal(new Set(round.map(q => q.key)).size, randomKey ? 8 : 1)
      for (const q of round) {
        if (!randomKey) assert.equal(q.key, 0)
        check(stage, q)
      }
      for (let i = 0; i < width(stage); i++) {
        assert.ok(Math.abs(round.filter(q => q.voice === i).length - 8 / width(stage)) < 1)
      }
      const counts = choices(settings).map(a => round.filter(q => q.answer === a).length)
      assert.ok(Math.min(...counts) >= 1 && Math.max(...counts) - Math.min(...counts) <= 1)
    }
  }
})

test('voice comparisons can realize every available answer and retain compatible positions', () => {
  for (const stage of stages) for (let key = 0; key < 12; key++) {
    const settings = { stage, randomKey: true, balance: -6 }
    for (let voice = 0; voice < width(stage); voice++) {
      const sample = makeQuestion(settings, key, voice)
      assert.equal(sample.voice, voice)
      check(stage, sample)
      for (const answer of choices(settings)) {
        const q = makeQuestion(settings, key, voice, answer)
        assert.equal(q.answer, answer)
        assert.equal(q.key, key)
        if (stage !== 'change' && answer === sample.answer) assert.equal(q.voice, voice)
        check(stage, q)
      }
    }
  }
})

test('voice balance affects only the requested voice relative to the others and leaves tonic unchanged', async () => {
  const { phraseTiming } = await import('../src/transcription/player.ts')
  const { isolate, voiceBoost } = await import('../src/ear-training/voicePractice.ts')
  for (const stage of stages) {
    for (const balance of [-6, 0, 6]) {
      const settings = { stage, balance, randomKey: true }
      for (const question of questions(settings)) {
        const { voice, phrase, answer } = question
        const p = { settings, question, expected: answer }
        if (stage === 'order') {
          assert.equal(voiceBoost(p), undefined)
          assert.deepEqual(isolate(p, answer), phrase.slice(1))
          continue
        }
        const chords = stage === 'change' ? phrase : phrase.slice(1)
        assert.deepEqual(isolate(p, answer), chords.map(notes => [notes[voice]]))
        phraseTiming(phrase, [], false, voiceBoost(p)).forEach(({ levels }, i) => {
          if (!balance || (!i && stage !== 'change')) return assert.equal(levels, undefined)
          assert.ok(Math.abs(levels[voice] / levels[(voice + 1) % levels.length] - 10 ** (balance / 20)) < 1e-9)
          assert.ok(Math.abs(levels.reduce((a, b) => a + b) - levels.length) < 1e-9)
        })
      }
    }
  }
})

test('voice listening mix gives a target cue before the tonic and the degree after the pause', async t => {
  const { readFileSync } = await import('node:fs')
  const { buildTrack } = await import('../src/ear-training/harmony.ts')
  const read = path => readFileSync(new URL('../public' + path, import.meta.url))
  t.mock.method(globalThis, 'fetch', async path => new Response(read(path)))
  const { audio, cues } = await buildTrack({ stage: 'major', balance: 6, randomKey: false, instrument: 'Piano' }, new AbortController().signal, 'Piano')
  const first = cues[0]
  for (const [seconds, name] of [[0, first.question.voice ? 'upper' : 'lower'], [first.reveal, 'degree' + first.expected]]) {
    const word = read('/audio/harmony/' + name + '.wav').subarray(44)
    const start = 44 + Math.round(seconds * 44100)
    assert.deepEqual(Buffer.from(await audio.slice(start, start + word.length).arrayBuffer()), word)
  }
})

test('pitch order uses the exact isolated note and rejects mismatched saved prompts', async () => {
  const { readPractice } = await import('../src/ear-training/practiceLinks.ts')
  const { gradeVoice, ascending, voiceHint, voicePrompt } = await import('../src/ear-training/voicePractice.ts')
  const { resultSchema } = await import('../src/ear-training/results/schema.ts')
  assert.equal(readPractice('voice-separation', '?practice=order&balance=6'), undefined)
  const { settings } = readPractice('voice-separation', '?practice=order')
  for (const q of questions(settings)) {
    const p = voicePrompt(settings, q)
    assert.equal(voiceHint(p), 'Chord → single note')
    assert.deepEqual(ascending(p), q.phrase[0].map(n => [n]))
    const row = { ...gradeVoice(p, q.answer), version: 1, id: 'a'.repeat(32), sessionId: 'b'.repeat(32),
      timestamp: new Date().toISOString(), correct: true, questionIndex: 0, replayCount: 0, responseTimeMs: 2000 }
    assert.ok(resultSchema.safeParse(row).success)
    row.data.question.phrase[1][0] += 12
    assert.equal(resultSchema.safeParse(row).success, false)
  }
})

test('pitch order Listen speaks the rank after the probe, followed by all three notes ascending', async t => {
  const { readFileSync } = await import('node:fs')
  const { buildTrack } = await import('../src/ear-training/harmony.ts')
  const read = path => readFileSync(new URL('../public' + path, import.meta.url))
  t.mock.method(globalThis, 'fetch', async path => new Response(read(path)))
  const { audio, cues } = await buildTrack({ stage: 'order', balance: 0, randomKey: false, instrument: 'Piano' }, new AbortController().signal, 'Piano')
  const words = ['lowest', 'middle', 'highest']
  for (const [i, cue] of cues.slice(0, 8).entries()) {
    const word = read('/audio/harmony/' + words[cue.question.voice] + '.wav').subarray(44)
    const reveal = 44 + Math.round(cue.reveal * 44100)
    assert.deepEqual(Buffer.from(await audio.slice(reveal, reveal + word.length).arrayBuffer()), word)
    assert.ok(Math.abs(cue.reveal - cue.start - 5.3) < .001)
    assert.ok(Math.abs(cues[i + 1].start - cue.reveal - word.length / 44100 - 3.2 - 1.15) < .001)
  }
})
