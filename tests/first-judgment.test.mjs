import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { installAudioMock } from './audio-mock.mjs'
import FeatureApp from '../src/FeatureApp.tsx'
import { resultSchema } from '../src/ear-training/results/schema.ts'
import { cueOffset, judgmentTime, fluencySeconds } from '../src/ear-training/results/timing.ts'
import { firstSummary } from '../src/ear-training/results/analytics.ts'
import { completeRounds, fluent } from '../src/ear-training/trackProgress.ts'

test('first answer unlocks replay without grading or revealing the arrival, Enter confirms', async () => {
  const { window } = new JSDOM('<div id="root"></div>', {
    url: 'https://test.example/#quizzes/ear-training/chord-progressions?practice=ii,vi&approach=dominant&predict=1',
  })
  window.WebSocket = undefined
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) {
    Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const audio = installAudioMock(window)
  const root = createRoot(document.getElementById('root'))
  const find = selector => document.querySelector(selector)
  const press = key => act(async () => { window.dispatchEvent(new window.KeyboardEvent('keydown', { key })) })
  const posts = () => audio.fetches.filter(f => f.url === '/api/quiz-results' && f.init.method === 'POST')
    .map(f => JSON.parse(f.init.body))
  try {
    await act(async () => root.render(React.createElement(FeatureApp)))
    const optIn = find('.first-judgment input')
    assert.equal(optIn.checked, false)
    await act(async () => optIn.click())
    await press(' ')
    const initial = audio.sources.length
    assert.ok(initial > 0)
    assert.equal(find('.ear-play').disabled, true)
    await press(' ')
    await press('1')
    assert.equal(audio.sources.length, initial)
    assert.equal(find('.ear-play').disabled, false)
    assert.equal(find('.ear-answer.correct, .ear-feedback, .answer-piano'), null)
    assert.equal(posts().length, 0)
    await press('Backspace')
    assert.equal(find('.ear-play').disabled, true)
    await press('1')
    await press(' ')
    assert.equal(audio.sources.length, 2 * initial)
    await press('2')
    assert.equal(posts().length, 1)
    const result = resultSchema.parse(posts()[0])
    assert.equal(result.firstJudgment.response, 'ii')
    assert.equal(result.firstJudgment.correct, result.data.expected === 'ii')
    assert.equal(result.data.response, 'vi')
    assert.equal(result.replayCount, 1)
    assert.equal(result.cueOffsetMs, (result.data.question.phrase.length - 2) * 900)
    assert.equal(result.firstJudgment.premature, true)
    assert.ok(find('.ear-answer.correct'))
    await press('Backspace')
    assert.equal(find('.ear-answer.correct'), null)
    assert.match(find('.first-judgment').textContent, /First answer · ii/)
    assert.equal(find('.ear-reset-answer'), null)
    await press('Enter')
    assert.deepEqual(posts()[1].firstJudgment, result.firstJudgment)
    assert.equal(posts()[1].data.response, 'ii')
    await press('Enter')
    await press('2')
    assert.equal(posts().length, 2)
    await press('Enter')
    assert.equal(posts().length, 3)
    assert.equal(posts()[2].firstJudgment.response, posts()[2].data.response)
    assert.equal(posts()[2].replayCount, 0)
  } finally {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
  }
})

test('informative cues account for hidden arrivals, arpeggios and recordings', () => {
  const data = { settings: { predict: true }, question: { phrase: [[1], [2, 3, 4], [5]] } }
  const row = { quizId: 'chord-progressions', data }
  assert.equal(cueOffset(row), 900)
  assert.equal(fluencySeconds(row), 5)
  data.settings.predict = false
  assert.equal(cueOffset(row), 1800)
  assert.equal(fluencySeconds(row), 4)
  assert.deepEqual(judgmentTime({ ...row, responseTimeMs: 1750 }), { seconds: 0, premature: true })
  data.question.cadence = 'I'
  data.settings.arpeggio = true
  assert.equal(cueOffset({ quizId: 'dominant-colors', data }), 1340)
  data.question.clip = { start: 32.1, target: 33.6 }
  assert.equal(cueOffset({ quizId: 'my-mistakes', data }), 1500)
})

test('fluency requires independent answers, measures first decisions and omits premature times', () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({
    quizId: 'chromatic-solfege', sessionId: 'round', questionIndex: i, timestamp: new Date(i * 1000).toISOString(),
    correct: true, replayCount: Number(i < 3), responseTimeMs: 7000, cueOffsetMs: 900,
    firstJudgment: { correct: i > 1, responseTimeMs: i === 2 ? 700 : 2600, premature: i === 2 },
    data: { settings: { pool: ['b2', 'b3'], randomKey: true, instrument: 'Piano' } },
  }))
  const [round] = completeRounds(rows)
  assert.equal(round.median, 1.7)
  assert.equal(round.independentCorrect, 5)
  assert.equal(round.premature, 1)
  assert.equal(firstSummary(rows), 'First 6/8 · Final 8/8 · Replayed 3/8')
  assert.equal(fluent(round, 1), false)
  rows[0].firstJudgment.correct = true
  assert.equal(fluent(completeRounds(rows)[0], 1), true)
})
