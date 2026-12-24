import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { installAudioMock } from './audio-mock.mjs'
import Dictation from '../src/ear-training/Dictation.tsx'
import { QueueContext } from '../src/ear-training/practiceQueueClient.ts'
import { resultSchema } from '../src/ear-training/results/schema.ts'
import { Results } from '../src/ear-training/results/useResults.ts'
import { dictationData, dictationSettings, isHarmony, isRhythm, line, tasks } from '../src/ear-training/dictationSchema.ts'
import { choices, grade, playDrill, round } from '../src/ear-training/dictationDrills.ts'

const setup = { task: 'bass', length: 4, instrument: 'Piano', randomKey: false, vary: false }

test('dictation grades both voices separately, preserves repeated tones and identifies contour', () => {
  const phrase = [[48, 52, 55], [48, 52, 57], [48, 53, 57], [47, 50, 55]]
  assert.deepEqual(line('motion', 0, phrase), ['same', 'same', 'down'])
  assert.deepEqual(line('motion', 0, [[48, 52, 55], [36, 52, 55], [48, 52, 55]]), ['down', 'up'])
  assert.deepEqual(line('outer', 0, phrase), ['1', '1', '7', '6', '6', '5'])
  assert.deepEqual(line('contour', 0, [[60], [59], [59], [62]]), ['down', 'same', 'up'])
  for (const task of tasks) {
    for (const length of [2, 3, 4]) {
      const settings = { ...setup, task, length, vary: isHarmony(task), randomKey: !isRhythm(task) }
      const prompts = round(settings)
      assert.equal(prompts.length, 8)
      if (settings.randomKey) assert.equal(new Set(prompts.map(q => q.question.key)).size, 8)
      for (const prompt of prompts) {
        const response = [...prompt.expected]
        const correct = grade(prompt, response)
        assert.equal(correct.score, 1)
        assert.deepEqual(dictationData.parse(correct.data), correct.data)
        const expected = response.at(-1)
        response[response.length - 1] = choices(task).find(v => v !== expected)
        const { score, data } = grade(prompt, response)
        assert.equal(score, (response.length - 1) / response.length)
        assert.deepEqual(data.errors, [{ position: response.length, expected, response: response.at(-1) }])
        assert.deepEqual(dictationData.parse(data), data)
        assert.equal(dictationData.safeParse({ ...data, errors: [] }).success, false)
        assert.equal(dictationData.safeParse({ ...data, response: response.slice(1) }).success, false)
      }
    }
  }
  assert.equal(dictationSettings.safeParse({ ...setup, task: 'rhythm', randomKey: true }).success, false)
  assert.equal(dictationSettings.safeParse({ ...setup, task: 'contour', vary: true }).success, false)
})

test('rhythm uses metronome subdivisions, rest and closing beat without instrument notes', async () => {
  const prompt = round({ ...setup, task: 'rhythm' })[0]
  const calls = []
  await playDrill({
    playPhrase: async notes => assert.deepEqual(notes, []),
    startMetronome: (...args) => calls.push(args),
  }, { ...prompt, expected: ['1', '0', '2', '4'] })
  assert.equal(calls.length, 1)
  const [tempo, duration, , pattern] = calls[0]
  assert.equal(tempo, 60)
  assert.ok(duration > 4)
  assert.deepEqual(pattern.filter(e => e.accent).map(e => e.quarter), [0, 1, 2, 3, 4])
  assert.deepEqual(pattern.filter(e => !e.accent).map(e => e.quarter), [.5, 2.25, 2.75, 3.125, 3.375, 3.625, 3.875])
})

test('dictation keyboard entry, feedback, editing, reset and Explore share one unchanged prompt', async t => {
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.example' })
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
  const saved = []
  let completed = 0
  const active = { id: 'abc', href: '#quizzes/ear-training/dictation?practice=outer&length=2', title: 'Two chords' }
  const queue = { items: [active], active, busy: false, finish: () => completed++ }
  const press = key => act(async () => window.dispatchEvent(new window.KeyboardEvent('keydown', { key })))
  const find = selector => document.querySelector(selector)
  const cells = () => [...document.querySelectorAll('.dictation-sequence button')]
  await act(async () => root.render(React.createElement(Results.Provider, { value: { save: row => saved.push(row) } },
    React.createElement(QueueContext.Provider, { value: queue },
      React.createElement(Dictation, { initial: { ...setup, length: 2, task: 'outer' } })))))
  assert.equal(cells().length, 4)
  await act(async () => find('.first-judgment input').click())
  await press('1')
  assert.equal(find('.dictation-sequence strong').textContent, '–')
  await press(' ')
  await press('1')
  await press('Enter')
  assert.equal(saved.length, 0)
  await press('1')
  await press('1')
  await press('1')
  await act(async () => cells()[1].click())
  await press('2')
  await press('Enter')
  assert.equal(saved.length, 0)
  assert.equal(find('.ear-feedback'), null)
  await press(' ')
  await press('Enter')
  assert.deepEqual(saved[0].firstJudgment.response, saved[0].data.response)
  assert.equal(saved[0].replayCount, 1)
  resultSchema.parse(saved[0])
  assert.deepEqual(saved[0].data.response, ['1', '2', '1', '1'])
  assert.equal(saved[0].quizId, 'dictation')
  assert.ok(find('.ear-feedback'))
  assert.equal(document.querySelectorAll('.dictation-sequence .miss').length, saved[0].data.errors.length)
  await press('Backspace')
  assert.equal(saved[1].undoOf, saved[0].id)
  assert.equal(find('.ear-feedback'), null)
  for (const degree of saved[0].data.expected) await press(degree)
  await press('Enter')
  assert.equal(saved[2].score, 1)
  assert.deepEqual(saved[2].data.question, saved[0].data.question)
  await press('Enter')
  assert.match(find('.ear-meta').textContent, /Question 2/)
  await press('e')
  assert.ok(find('.answer-piano'))
  await press(' ')
  await press('Enter')
  assert.equal(saved.length, 3)
  await press('p')
  assert.match(find('.ear-meta').textContent, /Question 2/)
  for (let i = 1; i < 8; i++) {
    for (const token of ['1', '1', '1', '1', 'Enter', 'Enter']) await press(token)
    assert.equal(completed, 0)
    await press('Enter')
  }
  assert.equal(completed, 1)
  assert.ok(find('.queued-next'))
})

test('attack placement includes anticipations and uses a two-click count-in followed by an eighth-note grid', async () => {
  const prompts = round({ ...setup, task: 'attacks' })
  assert.ok(prompts.some(({ expected }) => expected.some((v, i) => v === 'off' && expected[i + 1] === 'rest')))
  const prompt = { ...prompts[0], expected: ['on', 'off', 'both', 'rest'] }
  const calls = []
  await playDrill({
    playPhrase: async notes => assert.deepEqual(notes, []),
    startMetronome: (...args) => calls.push(args),
  }, prompt)
  const [tempo, duration, , pattern] = calls[0]
  assert.equal(tempo, 60)
  assert.ok(duration > 6)
  assert.deepEqual(pattern.filter(e => e.accent).map(e => e.quarter), [0, 1, 2, 3, 4, 5, 6])
  assert.deepEqual(pattern.filter(e => !e.accent).map(e => e.quarter), [2, 3.5, 4, 4.5])
  const answer = grade(prompt, ['on', 'on', 'both', 'rest'])
  assert.equal(answer.score, .75)
  assert.deepEqual(answer.data.errors, [{ position: 2, expected: 'off', response: 'on' }])
  assert.equal(dictationData.safeParse({ ...answer.data, response: ['1', 'on', 'both', 'rest'] }).success, false)
})
