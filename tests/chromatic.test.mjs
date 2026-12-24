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

const grouped = { instrument: 'Piano', randomKey: true, grouped: true, cadence: true, pool: ['1', '3', '5'] }

test('tonal center drills keep four questions in each key and preserve the reference during comparisons', async () => {
  const { chromaticSettings, resultSchema } = await import('../src/ear-training/results/schema.ts')
  const { grade, compare, round } = await import('../src/ear-training/harmony.ts')
  const { cadence } = await import('../src/ear-training/mistakes.ts')
  const { cueOffset } = await import('../src/ear-training/results/timing.ts')
  assert.match(lessons[lessonIndex(grouped)].name, /Do check/)
  assert.equal(chromaticSettings.safeParse({ ...grouped, randomKey: false }).success, false)
  const prompts = round(grouped)
  assert.notEqual(prompts[0].question.key, prompts[4].question.key)
  for (const start of [0, 4]) {
    const group = prompts.slice(start, start + 4)
    assert.equal(new Set(group.map(p => p.question.key)).size, 1)
    assert.deepEqual(new Set(group.map(p => p.expected)), new Set(grouped.pool))
  }
  for (const prompt of prompts) {
    const { key, phrase } = prompt.question
    assert.deepEqual(phrase.slice(0, -1), cadence(key))
    assert.deepEqual(compare(prompt, '1').question.phrase, [...cadence(key), [60 + key]])
    const answer = grade(prompt, prompt.expected)
    assert.equal(cueOffset(answer), 2700)
    const row = { ...answer, id: 'a'.repeat(32), sessionId: 'b'.repeat(32), version: 1, questionIndex: 0,
      timestamp: new Date().toISOString(), correct: true, replayCount: 0, responseTimeMs: 3000 }
    assert.deepEqual(resultSchema.parse(row), row)
    const invalid = { ...prompt.question, phrase: [phrase[2], phrase[3]] }
    assert.equal(resultSchema.safeParse({ ...row, data: { ...row.data, question: invalid } }).success, false)
  }
})

test('chromatic listening keeps the cadence and changes Do at every four-question boundary', async t => {
  const { readFileSync } = await import('node:fs')
  const { buildTrack } = await import('../src/ear-training/harmony.ts')
  t.mock.method(globalThis, 'fetch', async path => new Response(readFileSync(new URL('../public' + path, import.meta.url))))
  const { cues } = await buildTrack(grouped, new AbortController().signal, 'Piano')
  assert.equal(cues.length, 64)
  for (const [i, cue] of cues.entries()) {
    if (i) assert.equal(cue.question.key === cues[i - 1].question.key, i % 4 !== 0)
    assert.equal(cue.question.phrase.length, 4)
    assert.ok(Math.abs(cue.reveal - cue.start - 7.1) < .001)
  }
})

test('Explore uses the selected cadence for comparisons and lets the learner check Do', async t => {
  const { JSDOM } = await import('jsdom')
  const { default: React, act } = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { installAudioMock } = await import('./audio-mock.mjs')
  const { default: HarmonyQuiz } = await import('../src/ear-training/HarmonyQuiz.tsx')
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.example/' })
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true })
  const audio = installAudioMock(window)
  const root = createRoot(document.getElementById('root'))
  t.after(async () => {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
    delete globalThis.window
    delete globalThis.document
  })
  await act(async () => root.render(React.createElement(HarmonyQuiz, { quizId: 'chromatic-solfege', initial: grouped, explore: true })))
  const find = selector => document.querySelector(selector)
  assert.equal(find('.ear-play').textContent, 'Cadence + note')
  await act(async () => find('.quiz-activity [aria-keyshortcuts="2"]').click())
  assert.equal(audio.sources.length, 16)
  assert.match(find('.answer-piano figcaption').textContent, /Mi/)
  const check = [...document.querySelectorAll('.ear-player button')].find(b => b.textContent === 'Check Do')
  await act(async () => check.click())
  assert.equal(audio.sources.length, 32)
  assert.match(find('.answer-piano figcaption').textContent, /Mi/)
  const home = find('option[value="grouped"]').parentElement
  await act(async () => {
    home.value = 'fixed'
    home.dispatchEvent(new window.Event('change', { bubbles: true }))
  })
  assert.equal(find('.ear-player span').textContent, 'C major')
  assert.equal(find('.ear-play').textContent, 'Cadence + note')
})
