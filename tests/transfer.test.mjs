import assert from 'node:assert/strict'
import { test } from 'node:test'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { JSDOM } from 'jsdom'
import { installAudioMock } from './audio-mock.mjs'
import { transferPool, transferRound, transferSources } from '../src/ear-training/transfer.ts'
import { bass, defaultContext } from '../src/ear-training/mistakes.ts'
import { readPractice } from '../src/ear-training/practiceLinks.ts'
import { mistakeAnswer } from '../src/ear-training/results/answers.ts'
import { resultSchema } from '../src/ear-training/results/schema.ts'
import { Results } from '../src/ear-training/results/useResults.ts'
import { initialMilestones } from '../src/ear-training/milestones.ts'
import { QueueContext } from '../src/ear-training/practiceQueueClient.ts'
import MistakeQuiz from '../src/ear-training/MistakeQuiz.tsx'

function chart(id, bars) {
  return { id, name: 'Source ' + id, sourceKey: 11,
    timing: { version: 1, title: 'Song', duration: bars.length * 2 + 1, end: bars.length * 2,
      bars: bars.map((_, i) => ({ id: id + i, start: i * 2, beats: [i * 2 + .4, i * 2 + .8, i * 2 + 1.2] })) },
    bars: bars.map((bar, i) => ({ id: id + i, chords: [], ...bar })) }
}

test('transfer takes explicit references independently of mistakes and preserves every learner entry', () => {
  const a = chart('a', [
    { referenceText: '1/3 .', chords: [{ id: 'x', root: 0, quality: 'major', bass: 4 }] },
    { referenceText: '2m7 5/7', keyOffset: 2, chords: [{ id: 'y', unknown: true }], gradeOverrides: [{ slot: 1 }] },
    { referenceText: '1', repeatOf: 1 }, {}, { referenceText: '6m' },
  ])
  const charts = [a, chart('b', [{ referenceText: '1' }]), { ...a, id: 'untimed', timing: undefined }]
  const copy = structuredClone(charts)
  const library = transferSources(charts)
  assert.equal(library.length, 2)
  assert.equal(transferPool(library, [], [], false).pool.length, 0)
  const selection = transferPool(library, ['a'], [], false)
  assert.deepEqual(selection.pool.map(t => [t.bar, t.slot, t.key, t.clip.target, t.clip.end]),
    [[1, 1, 11, 0, .8], [2, 2, 1, 2.8, 4], [5, 1, 1, 8, 10]])
  for (const group of ['Different bass', 'Root pairs']) {
    const round = transferRound(selection, group)
    assert.equal(new Set(round.map(q => q.item.bar)).size, 3)
    for (const q of round) {
      assert.equal(q.target, q.item.reference)
      assert.ok(q.options.includes(q.target))
      const key = group === 'Different bass' ? bass : chord => chord.root
      assert.notEqual(key(q.item.entry), key(q.target))
    }
  }
  assert.deepEqual(charts, copy)
})

test('unseen excludes already graded recordings across tasks, review uses only those targets', () => {
  const library = transferSources([chart('a', Array.from({ length: 12 }, () => ({ referenceText: '1' })))])
  const rows = ['Transfer', 'Recordings', 'Piano'].map((mode, i) => ({ quizId: 'my-mistakes',
    data: { settings: { mode }, question: { source: library[0].targets[i] } } }))
  const fresh = transferPool(library, ['a'], rows, false)
  assert.equal(fresh.pool.length, 10)
  assert.equal(transferRound(fresh, 'Different bass').length, 8)
  const review = transferPool(library, ['a'], rows, true)
  assert.deepEqual(review.pool.map(t => t.bar), [1, 2])
  const [q] = transferRound(review, 'Different bass')
  const settings = { mode: 'Transfer', sources: ['a'], reviewSeen: true, group: 'Different bass', focus: '', padding: defaultContext }
  const result = { version: 1, id: 'a'.repeat(32), sessionId: 'b'.repeat(32), questionIndex: 0,
    correct: true, timestamp: new Date().toISOString(), replayCount: 0, responseTimeMs: 1000,
    ...mistakeAnswer(settings, q, q.target) }
  assert.ok(resultSchema.parse(result))
  settings.sources = ['b']
  assert.equal(resultSchema.safeParse(result).success, false)
  settings.sources = ['a']
  delete result.data.question.clip
  assert.equal(resultSchema.safeParse(result).success, false)
})

test('Transfer works without misses, asks for source confirmation, and finishes the selected queue item only after grading', async t => {
  t.mock.method(Math, 'random', () => .75)
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.example/' })
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true, requestAnimationFrame: () => 0 })
  const library = { version: 1, charts: [chart('a', [{ referenceText: '1/3' }]), chart('b', [{ referenceText: '2m' }])] }
  const audio = installAudioMock(window, { fetch: async url => url === '/api/transcriptions'
    ? Response.json(library, { headers: { ETag: '"1"' } })
    : new Response(new ArrayBuffer(16)) })
  globalThis.AudioContext = window.AudioContext
  const get = selector => document.querySelector(selector)
  const click = selector => act(async () => get(selector).click())
  const root = createRoot(get('#root'))
  const history = { results: [], imports: [], milestones: initialMilestones }
  const queue = { items: [], busy: false, append: item => queue.items.push({ ...item, id: '1' }), finish: t.mock.fn() }
  const render = initial => act(async () => root.render(
    h(Results.Provider, { value: { history, save: item => history.results.push(item) } },
      h(QueueContext.Provider, { value: queue }, h(MistakeQuiz, { key: initial ? 'active' : 'setup', initial })))))
  try {
    await render()
    await click('.mistake-modes button:last-child')
    assert.equal(get('.transfer-sources input').checked, false)
    assert.equal(get('.quiz-activity .ear-primary').disabled, true)
    await click('.transfer-sources input')
    await click('[aria-label="Transfer task"] button')
    await click('.quiz-activity .ear-secondary')
    queue.active = queue.items[0]
    const { settings } = readPractice('my-mistakes', queue.active.href.split('?')[1])
    assert.deepEqual(settings.sources, ['a'])
    assert.equal(settings.group, 'Different bass')
    await render(settings)
    assert.equal(get('.transfer-sources input').checked, true)
    await click('.quiz-activity .ear-primary')
    assert.equal(audio.sources.length, 0)
    await click('.ear-play')
    assert.equal(audio.fetches.at(-1).url, '/api/transcriptions/a/audio')
    await click('.ear-answer')
    assert.equal(history.results.length, 1)
    assert.ok(resultSchema.parse(history.results[0]))
    assert.doesNotMatch(get('.ear-feedback').textContent, /Earlier transcription/)
    assert.match(get('.ear-feedback').textContent, /Reference 1\/3/)
    assert.equal(queue.finish.mock.callCount(), 0)
    await click('.quiz-activity [aria-keyshortcuts="Enter"]')
    assert.equal(queue.finish.mock.callCount(), 1)
    assert.ok(audio.fetches.every(f => !f.init?.method))
  } finally {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
  }
})
