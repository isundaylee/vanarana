import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { JSDOM as DOM } from 'jsdom'
import { installAudioMock } from './audio-mock.mjs'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import FeatureApp from '../src/FeatureApp.tsx'

// Keep integration tests off the network. Push tests inject a socket below.
class JSDOM extends DOM {
  constructor(...args) {
    super(...args)
    this.window.WebSocket = undefined
  }
}

function checkVoicing(pitches, index = -1) {
  const piano = [...document.querySelectorAll('.answer-piano')].at(index)
  const keys = [...piano.querySelectorAll('.piano-key.pressed')]
  assert.deepEqual(keys.map(key => Number(key.dataset.pitch)).sort((a, b) => a - b), [...new Set(pitches)].sort((a, b) => a - b))
}

function press(key, options = {}, target = window) {
  return act(async () => {
    target.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }))
  })
}

async function changePage(action) {
  await act(async () => {
    const changed = new Promise(resolve => window.addEventListener('hashchange', resolve, { once: true }))
    action()
    await changed
  })
}

test('feature navigation and quiz DOM interactions preserve the chords feature', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://test.example/#ear-training', pretendToBeVisual: true })
  const { window } = dom
  for (const name of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLMediaElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  let midiRequests = 0
  window.navigator.requestMIDIAccess = async () => { midiRequests++; return { inputs: new Map(), addEventListener() {}, removeEventListener() {} } }
  Object.defineProperty(window, 'isSecureContext', { value: true })
  window.confirm = () => true
  const audioMock = installAudioMock(window)
  const root = createRoot(document.getElementById('root'))
  const click = async element => act(async () => element.click())
  const navigate = async hash => act(async () => {
    window.location.hash = hash
    window.dispatchEvent(new window.HashChangeEvent('hashchange'))
  })
  try {
    await act(async () => root.render(React.createElement(React.StrictMode, null, React.createElement(FeatureApp))))
    assert.equal(midiRequests, 0)
    assert.equal(audioMock.contexts.length, 0)
    assert.deepEqual([...document.querySelectorAll('.quiz-card')].map(a => a.hash),
      ['#quizzes/ear-training/my-mistakes', '#quizzes/ear-training/dominant-colors', '#quizzes/ear-training/chord-progressions',
        '#quizzes/ear-training/chord-quality', '#quizzes/ear-training/bass-inversions', '#quizzes/ear-training/voice-separation',
        '#quizzes/ear-training/chromatic-solfege'])
    assert.equal(document.querySelector('.feature-nav a[aria-current]').textContent, 'Quizzes')
    await navigate('#quizzes/ear-training/picardy-thirds')
    assert.ok(document.querySelector('.quiz-hub'))
    await navigate('#transcription')
    assert.ok(document.querySelector('.transcription'))
    assert.equal(document.querySelector('.feature-nav a[aria-current]').textContent, 'Transcription')
    await navigate('#chords')
    assert.equal(midiRequests, 1)
    const filter = [...document.querySelectorAll('.filter-options button')].find(element => element.textContent === 'Major')
    await click(filter)
    const content = document.querySelector('.content')
    await navigate('#quizzes/ear-training/dominant-colors')
    assert.equal(document.querySelector('.quiz-breadcrumb a').getAttribute('href'), '#quizzes')
    const toggle = document.querySelector('.setup-toggle')
    const setup = document.getElementById(toggle.getAttribute('aria-controls'))
    assert.equal(toggle.getAttribute('aria-expanded'), 'false')
    await click(toggle)
    assert.equal(toggle.getAttribute('aria-expanded'), 'true')
    assert.equal(setup.querySelector(':scope > .dc-fields label').firstChild.textContent, 'Lesson')
    const config = setup.querySelector('.dc-options')
    assert.equal(config.open, false)
    assert.equal(config.querySelector('summary').textContent, 'Configuration')
    await click(config.querySelector('summary'))
    assert.equal(config.open, true)
    assert.deepEqual([...config.querySelectorAll('.dc-fields label')].map(label => label.firstChild.textContent), ['Context', 'Instrument'])
    await click(setup.querySelector('.setup-done'))
    assert.equal(toggle.getAttribute('aria-expanded'), 'false')
    assert.equal(document.activeElement, toggle)
    await navigate('#chords')
    assert.equal(document.querySelector('.content'), content)
    assert.ok(filter.classList.contains('active'))
    await navigate('#quizzes/unknown-category/unknown-quiz')
    assert.ok(document.querySelector('.quiz-hub'))
    const css = readFileSync(new URL('../src/ear-training/ear-training.css', import.meta.url), 'utf8')
    assert.equal(/(^|\n)(body|:root|button|h1|h2|\*)\s*\{/.test(css), false)
  } finally {
    await act(async () => root.unmount())
    audioMock.restore()
    dom.window.close()
  }
})

test('piano quizzes grade once, allow comparison, review misses and stop on navigation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const advanceClock = () => act(async () => t.mock.timers.tick(800))
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://test.example/#quizzes' })
  const { window } = dom
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const audio = installAudioMock(window)
  const root = createRoot(document.getElementById('root'))
  const click = async selector => act(async () => { document.querySelector(selector).click() })
  const open = async id => act(async () => {
    window.location.hash = document.querySelector(`a[href$="/${id}"]`).hash
    window.dispatchEvent(new window.HashChangeEvent('hashchange'))
  })
  try {
    await act(async () => root.render(React.createElement(FeatureApp)))
    await open('dominant-colors')
    await click('.dc-actions button:last-child')
    assert.deepEqual(audio.sources.map(s => s.starts[0].when), [0, 0, 0, 0.9])
    await click('.mistake-modes button:nth-child(2)')
    assert.equal(document.querySelector('.ear-answer').disabled, true)
    await press('1')
    await press(' ', { repeat: true })
    await press(' ', { ctrlKey: true })
    await press(' ', {}, document.querySelector('.dc-fields select'))
    assert.equal(audio.sources.length, 4)
    assert.equal(document.querySelector('.ear-feedback'), null)
    await press(' ')
    const played = audio.sources.length
    assert.ok(played > 4)
    await press(' ')
    assert.equal(audio.sources.length, 2 * played - 4)
    for (let i = 0; i < 8; i++) {
      await press('1')
      const score = document.querySelector('.ear-meta').textContent
      await click('.ear-answer:last-child')
      assert.equal(document.querySelector('.ear-meta').textContent, score)
      const miss = document.querySelector('.ear-feedback.missed')
      await advanceClock()
      if (miss) {
        assert.equal(document.querySelector('.ear-meta').textContent, score)
        await press('Enter', { repeat: true })
        assert.equal(document.querySelector('.ear-meta').textContent, score)
        await press('Enter', {}, document.querySelector('.ear-answer'))
      }
    }
    assert.equal(document.querySelector('.ear-score').textContent, '4 / 8')
    await click('.ear-primary')
    assert.equal(document.querySelector('.ear-meta span').textContent, 'Question 1 / 4')
    await click('.ear-play')
    await act(async () => {
      window.location.hash = '#quizzes'
      window.dispatchEvent(new window.HashChangeEvent('hashchange'))
    })
    assert.equal(audio.contexts[0].state, 'closed')
    assert.ok(audio.sources.every(source => source.stopped))
    const originalRandom = Math.random
    try {
      Math.random = () => 0.999
      await open('dominant-colors')
      await click('.mistake-modes button:nth-child(2)')
      await click('.ear-play')
      for (let i = 0; i < 8; i++) {
        const button = document.querySelector(i % 2 ? '.ear-answer:last-child' : '.ear-answer')
        assert.equal(document.querySelector('.answer-piano'), null)
        await act(async () => button.click())
        checkVoicing(i % 2 ? [36, 52, 58, 62] : [36, 52, 58])
        assert.ok(button.classList.contains('correct'))
        assert.equal(button.disabled, true)
        assert.equal(document.querySelector('.ear-primary'), null)
        await advanceClock()
      }
      assert.equal(document.querySelector('.ear-score').textContent, '8 / 8')
      await press('Enter')
      assert.equal(document.querySelector('.ear-meta span').textContent, 'Question 1 / 8')
      assert.equal(document.querySelector('.ear-answer').disabled, true)
      const lesson = document.querySelector('.dc-fields select')
      await act(async () => {
        lesson.value = '8'
        lesson.dispatchEvent(new window.Event('change', { bubbles: true }))
      })
      await click('.ear-play')
      await press('1')
      await press('6')
      await click('.mistake-modes button:first-child')
      await click('.mistake-modes button:nth-child(2)')
      assert.equal(document.querySelectorAll('.ear-answer[aria-pressed=true]').length, 2)
      await press('Enter')
      await advanceClock()
      assert.match(document.querySelector('.ear-meta').textContent, /0.5 points/)
      assert.match(document.querySelector('.ear-feedback').textContent, /Extra 13/)
      assert.deepEqual(audio.sources.slice(-9).map(s => s.starts[0].when), [0,0,0,0,0,0.9,0.9,0.9,0.9])
    } finally {
      Math.random = originalRandom
    }
  } finally {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
  }
})

test('Dominant Colors remembers the instrument and lets learners replay the same question with strings', async () => {
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.example/#quizzes/ear-training/dominant-colors' })
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const audio = installAudioMock(window)
  const root = createRoot(document.getElementById('root'))
  const render = key => act(async () => root.render(React.createElement(FeatureApp, { key })))
  const click = selector => act(async () => document.querySelector(selector).click())
  const instrument = () => document.querySelector('.dc-options .dc-fields label:last-child select')
  try {
    await render(1)
    assert.equal(instrument().value, 'Piano')
    await click('.mistake-modes button:nth-child(2)')
    await click('.ear-play')
    const piano = audio.fetches.filter(f => !f.url.startsWith('/api/quiz-results'))
    assert.ok(piano.length && piano.every(f => f.url.includes('/0-')))
    const count = audio.fetches.length
    await act(async () => {
      instrument().value = 'Strings'
      instrument().dispatchEvent(new window.Event('change', { bubbles: true }))
    })
    assert.equal(document.querySelector('.ear-play').textContent, 'Replay')
    assert.equal(document.querySelector('.ear-answer').disabled, false)
    await click('.ear-play')
    const strings = audio.fetches.slice(count)
    assert.ok(strings.some(f => f.url.endsWith('/42-38.wav')))
    assert.ok(strings.some(f => f.url.endsWith('/48-58.wav')))
    assert.ok(strings.every(f => /\/(42|48)-/.test(f.url)))
    await render(2)
    assert.equal(instrument().value, 'Strings')
  } finally {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
  }
})

test('Previous setups uses shared graded answers and starts fresh rounds', async () => {
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.example/#quizzes/ear-training/dominant-colors' })
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const results = []
  const favorites = new Set()
  let offline = false
  const audio = installAudioMock(window, { fetch: async (url, init) => {
    if (url === '/api/quiz-results/favorite') {
      if (offline) throw Error('offline')
      const { key, favorite } = JSON.parse(init.body)
      if (favorite) favorites.add(key)
      else favorites.delete(key)
      return Response.json([...favorites])
    }
    if (url !== '/api/quiz-results') return new Response(new ArrayBuffer(16))
    if (init.method === 'POST') results.push(JSON.parse(init.body))
    return Response.json({ results, imports: [], favorites: [...favorites] })
  } })
  const root = createRoot(document.getElementById('root'))
  const find = selector => document.querySelector(selector)
  const click = selector => act(async () => find(selector).click())
  const select = (selector, value) => act(async () => {
    find(selector).value = value
    find(selector).dispatchEvent(new window.Event('change', { bubbles: true }))
  })
  const render = key => act(async () => root.render(React.createElement(FeatureApp, { key })))
  try {
    await render(1)
    assert.equal(find('.dc-restart'), null)
    await select('.dc-fields select', '8')
    await click('.dc-checks input')
    await click('.mistake-modes button:nth-child(2)')
    await click('.dc-checks label:nth-child(2) input')
    await select('.dc-options .dc-fields select', 'secondary')
    await select('.dc-context select', 'arpeggio')
    await select('.dc-context label:last-child select', 'minor')
    await click('.ear-play')
    await click('.ear-answer')
    assert.equal(find('.answer-piano'), null)
    await click('.ear-primary')
    checkVoicing(results[0].data.question.phrase[5])
    await click('.mistake-modes button:first-child')
    await click('.dc-restart')
    assert.equal(find('.ear-feedback'), null)
    assert.equal(find('.ear-answer').disabled, true)
    window.localStorage.clear()
    await render(2)
    await select('.dc-fields select', '3')
    assert.match(find('.dc-restart').textContent, /Combinations · Secondary dominants/)
    await click('.dc-restart')
    assert.equal(find('.dc-fields select').value, '8')
    assert.equal(find('.dc-options .dc-fields select').value, 'secondary')
    assert.deepEqual([...document.querySelectorAll('.dc-checks input')].map(i => i.checked), [true, true, true])
    assert.equal(find('.dc-context select').value, 'arpeggio')
    assert.equal(find('.dc-context label:last-child select').value, 'minor')
    assert.match(find('.ear-meta').textContent, /Question 1 \/ 8/)
    assert.equal(find('.ear-feedback'), null)

    // An ungraded custom setup does not change history.
    for (const index of [3, 5, 7]) await click(`.dc-options button:nth-child(${index})`)
    await click('.mistake-modes button:first-child')
    assert.equal(document.querySelectorAll('.dc-restart').length, 1)
    assert.match(find('.dc-restart').textContent, /Combinations/)
    await select('.dc-options .dc-fields label:last-child select', 'Strings')
    await click('.mistake-modes button:nth-child(2)')
    await click('.ear-play')
    await click('.ear-answer')
    await click('.ear-primary')
    assert.equal(results.length, 2)
    const older = { ...results[0], timestamp: '2020-01-01T00:00:00.000Z' }
    results.push({ ...older, id: 'a'.repeat(32), questionIndex: 1 })
    results.push({ ...older, id: 'b'.repeat(32), sessionId: 'c'.repeat(32),
      data: { ...older.data, settings: { ...older.data.settings, pool: [...older.data.settings.pool].reverse() } } })
    results.push({ ...older, id: 'd'.repeat(32), sessionId: 'e'.repeat(32), retryOf: older.id })
    window.localStorage.clear()
    await render(3)
    assert.equal(document.querySelectorAll('.dc-restart').length, 2)
    assert.match(find('.dc-restart').textContent, /Strings.*1 round$/)
    assert.match(find('.dc-setup-row:last-child .dc-restart').textContent, /Piano.*2 rounds$/)
    await click('.dc-setup-row:last-child .dc-favorite')
    assert.match(find('.dc-restart').textContent, /Piano/)
    assert.equal(find('.dc-favorite').getAttribute('aria-pressed'), 'true')
    window.localStorage.clear()
    await render(4)
    assert.match(find('.dc-restart').textContent, /Piano/)
    offline = true
    await click('.dc-favorite')
    assert.ok(find('.dc-previous [role=alert]'))
    assert.equal(find('.dc-favorite').getAttribute('aria-pressed'), 'true')
    offline = false
    await click('.dc-favorite')
    assert.equal(find('.dc-previous [role=alert]'), null)
    assert.match(find('.dc-restart').textContent, /Strings/)
    assert.equal(favorites.size, 0)
    await click('.dc-restart')
    assert.equal(find('.dc-options .dc-fields label:last-child select').value, 'Strings')
    assert.equal(find('.dc-fields select').value, '-1')
    assert.deepEqual([...document.querySelectorAll('.ear-answer strong')].map(el => el.textContent), ['♭9', '♯9', '♭13'])
    await click('.mistake-modes button:first-child')
    await click('.dc-setup-row:last-child .dc-restart')
    assert.equal(find('.dc-fields select').value, '8')
    assert.equal(find('.dc-options .dc-fields label:last-child select').value, 'Piano')
    await changePage(() => { window.location.hash = '#quizzes' })
    assert.equal(document.querySelectorAll('.quiz-history .dc-restart').length, 2)
    await click('.dc-setup-row:last-child .dc-favorite')
    assert.match(find('.dc-restart').textContent, /Dominant Colors.*Piano.*2 rounds/)
    await select('.quiz-history select', 'chord-progressions')
    assert.equal(find('.dc-previous'), null)
    await select('.quiz-history select', '')
    await changePage(() => find('.dc-restart').click())
    assert.equal(find('.dc-fields select').value, '8')
    assert.match(find('.ear-meta').textContent, /Question 1 \/ 8/)
    await click('.mistake-modes button:first-child')
    assert.equal(find('.dc-favorite').getAttribute('aria-pressed'), 'true')
    await changePage(() => { window.location.hash = '#quizzes' })
    await click('.history-round summary')
    assert.equal(find('.history-answers button'), null)
    await changePage(() => find('.history-round > button').click())
    assert.equal(find('.dc-options .dc-fields label:last-child select').value, 'Strings')
    assert.equal(find('.dc-fields select').value, '-1')
    assert.equal(find('.ear-feedback'), null)
    assert.equal(results.length, 5)
  } finally {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
  }
})

test('My Mistakes reads the library and submits each piano comparison only once', async t => {
  t.mock.method(Math, 'random', () => 0.75) // Reference is the second option and target.
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.example/#quizzes/ear-training/my-mistakes' })
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const chart = { id: 'song', name: 'Example', sourceKey: 0, bars: [
    { id: 'one', referenceText: '2m7', chords: [{ id: 'entry', root: 5, quality: 'major' }] },
  ] }
  const audio = installAudioMock(window, { fetch: async url => url === '/api/transcriptions'
    ? new Response(JSON.stringify({version: 1, charts: [chart]}), {headers: {ETag: '"v1"'}})
    : new Response(new ArrayBuffer(16)) })
  const root = createRoot(document.getElementById('root'))
  const click = async selector => act(async () => document.querySelector(selector).click())
  try {
    await act(async () => root.render(React.createElement(FeatureApp)))
    const activeMode = () => document.querySelector('.mistake-modes [aria-pressed=true]').textContent
    assert.equal(activeMode(), 'Piano')
    assert.equal(document.querySelector('.mistake-list strong').textContent, '2 ↔ 4')
    await click('.ear-primary')
    assert.ok(document.querySelector('.ear-answer').disabled)
    assert.equal(document.querySelector('.ear-feedback'), null)
    await click('.ear-play')
    await click('.ear-answer')
    await click('.ear-answer:last-child')
    assert.match(document.querySelector('.ear-feedback').textContent, /Earlier transcription 4 · Reference 2m7/)
    const posts = audio.fetches.filter(f => f.url === '/api/quiz-results' && f.init.method === 'POST')
    assert.equal(posts.length, 1)
    const { data } = JSON.parse(posts[0].init.body)
    checkVoicing(data.question.phrase.at(-1))
    assert.equal(data.question.source.entry.root, 5)
    assert.equal(data.question.source.reference.root, 2)
    assert.equal(data.response.root, 5)
    assert.equal(data.expected.root, 2)
    assert.match(document.querySelector('.ear-answer.wrong').textContent, /Your answer.*✗/)
    assert.match(document.querySelector('.ear-answer.correct').textContent, /✓/)
    await press('Enter')
    await press(' ')
    await press('2')
    assert.match(document.querySelector('.ear-answer.correct').textContent, /Your answer.*✓/)
    assert.equal(document.querySelector('.ear-answer.wrong'), null)
    assert.doesNotMatch(document.querySelector('.ear-answers').textContent, /✗/)
    t.mock.timers.enable({ apis: ['setTimeout'] })
    await press('Enter')
    for (let i = 2; i < 12; i++) {
      assert.equal(document.querySelector('.ear-answer').disabled, false)
      await press('2')
      await act(async () => t.mock.timers.tick(750))
    }
    t.mock.timers.reset()
    assert.match(document.querySelector('.ear-primary').textContent, /Retry missed/)
    await press('Enter')
    assert.equal(document.querySelector('.ear-meta span').textContent, 'Question 1 / 12')
    assert.equal(document.querySelector('.ear-feedback'), null)
    assert.deepEqual(audio.fetches.filter(f => f.url === '/api/transcriptions').map(f => f.init.method ?? 'GET'), ['GET'])
    await changePage(() => { window.location.hash = '#quizzes' })
    await changePage(() => document.querySelector('.history-round > button').click())
    assert.match(document.querySelector('.ear-meta').textContent, /Question 1 \/ 12/)
    assert.match(document.querySelector('.quiz-caption').textContent, /Piano · Root pairs/)
    chart.timing = { version: 1, title: 'Example', duration: 4, end: 3, bars: [{id: 'one', start: 1}] }
    await changePage(() => { window.location.hash = '#quizzes/ear-training/my-mistakes' })
    assert.equal(activeMode(), 'Recordings')
    await click('.mistake-modes button:first-child')
    assert.equal(activeMode(), 'Piano')
    chart.bars[0].referenceText = '5/7'
    chart.bars[0].chords = [{ id: 'entry', root: 11, quality: 'half-diminished' }]
    await act(async () => {
      window.location.hash = '#quizzes/ear-training/5-over-7-vs-7m7b5'
      window.dispatchEvent(new window.HashChangeEvent('hashchange'))
    })
    assert.equal(activeMode(), 'Recordings')
    assert.match(document.querySelector('.mistake-groups [aria-pressed=true]').textContent, /Same bass/)
    assert.match(document.querySelector('.ear-primary').textContent, /Bass 7/)
  } finally {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
  }
})

test('Listen waits one second after the last edit and cancels pending mixes on exit', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.example/#quizzes/ear-training/dominant-colors' })
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  window.HTMLMediaElement.prototype.pause = window.HTMLMediaElement.prototype.load = () => {}
  const builds = new Set()
  t.mock.method(globalThis, 'fetch', (url, { signal }) => {
    if (url === '/api/quiz-results') return Promise.resolve(Response.json({ results: [], imports: [] }))
    if (url === '/api/quiz-results/queue') return Promise.resolve(Response.json({ items: [] }))
    builds.add(signal)
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  })
  const root = createRoot(document.getElementById('root'))
  const click = selector => act(async () => document.querySelector(selector).click())
  const wait = ms => act(async () => t.mock.timers.tick(ms))
  try {
    await act(async () => root.render(React.createElement(FeatureApp)))
    const mode = () => document.querySelector('.mistake-modes [aria-pressed=true]').textContent
    await press('p', {}, document.querySelector('.dc-fields select'))
    await press('l', { ctrlKey: true })
    await press('p', { repeat: true })
    assert.equal(mode(), 'Explore')
    await press('p')
    assert.equal(mode(), 'Practice')
    await press('l', {}, document.activeElement)
    assert.equal(mode(), 'Listen')
    assert.equal(builds.size, 1)
    await click('.dc-checks input')
    assert.ok([...builds][0].aborted)
    await wait(750)
    await click('.dc-checks label:nth-child(2) input')
    await wait(999)
    assert.equal(builds.size, 1)
    await wait(1)
    assert.equal(builds.size, 2)
    await click('.dc-checks input')
    await press('e', {}, document.activeElement)
    assert.equal(mode(), 'Explore')
    await wait(1100)
    assert.equal(builds.size, 2)
  } finally {
    await act(async () => root.unmount())
    window.close()
  }
})

test('Chord Progressions withholds the arrival, reveals once, reviews misses and supports identification', async t => {
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.example/#quizzes/ear-training/chord-progressions' })
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const audio = installAudioMock(window)
  const root = createRoot(document.getElementById('root'))
  const find = selector => document.querySelector(selector)
  const click = selector => act(async () => find(selector).click())
  const select = (selector, value) => act(async () => {
    find(selector).value = value
    find(selector).dispatchEvent(new window.Event('change', { bubbles: true }))
  })
  const playCount = async selector => {
    const before = audio.sources.length
    await click(selector)
    return new Set(audio.sources.slice(before).map(s => s.starts[0].when)).size
  }
  try {
    await act(async () => root.render(React.createElement(FeatureApp)))
    const lesson = 'select[aria-label="Lesson"]'
    assert.equal(find(lesson).value, 'primary')
    await press('p')
    assert.equal(document.querySelectorAll('.ear-answer').length, 3)
    assert.equal(await playCount('.ear-play'), 2)
    await press('2')
    const saved = JSON.parse(audio.fetches.find(f => f.url === '/api/quiz-results' && f.init.method === 'POST').init.body)
    assert.equal(saved.data.response, 'IV')
    assert.equal(saved.data.question.direct, true)
    assert.deepEqual(saved.data.question.phrase.map(c => c.length), [3, 3])
    assert.ok(saved.tags.includes('From tonic triad'))
    checkVoicing(saved.data.question.phrase[1])
    await press('e')
    await select(lesson, 'predict-pair')
    assert.match(find('.dc-progression').textContent, /Bø7 → E7 → Am7/)
    assert.equal(await playCount('.dc-actions button:nth-child(2)'), 2)
    await click('.mistake-modes button:nth-child(2)')
    assert.ok(find('.ear-answer').disabled)
    t.mock.timers.enable({ apis: ['setTimeout'] })
    assert.equal(await playCount('.ear-play'), 5)
    for (let i = 0; i < 8; i++) {
      assert.equal(find('.dc-progression'), null)
      assert.equal(await playCount('.ear-answer'), 1)
      assert.ok(find('.dc-progression'))
      assert.ok(find('.ear-answer').disabled)
      const missed = find('.ear-feedback.missed')
      await act(async () => t.mock.timers.tick(1399))
      assert.ok(find('.ear-feedback'))
      await act(async () => t.mock.timers.tick(1))
      if (missed) {
        assert.ok(find('.ear-feedback.missed'))
        await press('Enter')
      }
      assert.equal(find('.ear-feedback'), null)
    }
    t.mock.timers.reset()
    assert.match(find('.dc-practice').textContent, /heard as I/)
    assert.match(find('.dc-practice .ear-primary').textContent, /Practice missed/)
    await press('Enter', { repeat: true })
    assert.ok(find('.ear-score'))
    await press('Enter')
    assert.equal(find('.ear-meta span').textContent, 'Question 1 / 8')
    await select('select[aria-label="Exercise"]', 'identify')
    assert.equal(await playCount('.ear-play'), 6)
    await select('select[aria-label="Approach"]', 'dominant')
    await select('.dc-context label:last-child select', 'Two minor destinations')
    assert.equal(document.querySelectorAll('.ear-answer').length, 2)
    assert.equal(await playCount('.ear-play'), 5)
    await press('1')
    await changePage(() => { window.location.hash = '#quizzes' })
    await changePage(() => find('.history-round > button').click())
    assert.equal(find('select[aria-label="Exercise"]').value, 'identify')
    assert.equal(find('select[aria-label="Approach"]').value, 'dominant')
    assert.equal(document.querySelectorAll('.ear-answer').length, 2)
    assert.match(find('.ear-meta').textContent, /Question 1 \/ 8/)
    await click('.ear-play')
    await click('.ear-answer')
    const posts = audio.fetches.filter(f => f.url === '/api/quiz-results' && f.init.method === 'POST')
    const [before, after] = posts.slice(-2).map(f => JSON.parse(f.init.body))
    checkVoicing(after.data.question.phrase.at(-1))
    assert.deepEqual(after.data.settings, before.data.settings)
    assert.notEqual(after.sessionId, before.sessionId)
    assert.equal(after.retryOf, undefined)
  } finally {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
  }
})

test('practice links start fresh rounds on direct load, reload and same-quiz navigation', async () => {
  const path = '#quizzes/ear-training/dominant-colors'
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.example/' + path + '?practice=7,b9,9&randomRoot=1&vary=1' })
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const audio = installAudioMock(window, { fetch: async () => Response.json({ results: [], imports: [] }) })
  const root = createRoot(document.getElementById('root'))
  const choices = () => [...document.querySelectorAll('.ear-answer strong')].map(b => b.textContent)
  try {
    for (const key of [1, 2]) {
      await act(async () => root.render(React.createElement(FeatureApp, { key })))
      assert.deepEqual(choices(), ['Plain 7', '♭9', '9'])
      assert.deepEqual([...document.querySelectorAll('.dc-checks input')].map(i => i.checked), [true, true, false])
      assert.equal(document.querySelector('.ear-meta span').textContent, 'Question 1 / 8')
      assert.ok(document.querySelector('.ear-answer').disabled)
    }
    await changePage(() => { window.location.hash = path + '?practice=b9,9,s9&context=tonic&quality=minor' })
    assert.deepEqual(choices(), ['♭9', '9', '♯9'])
    assert.equal(document.querySelector('.dc-options .dc-fields select').value, 'tonic')
    assert.equal(document.querySelector('.dc-context label:last-child select').value, 'minor')
    await changePage(() => { window.location.hash = path + '?practice=9,9' })
    assert.ok(document.querySelector('.quiz-sync[role=alert]'))
    assert.deepEqual(choices(), [])
    await changePage(() => { window.location.hash = path })
    assert.equal(document.querySelector('.quiz-sync[role=alert]'), null)
    assert.equal(document.querySelector('.mistake-modes [aria-pressed=true]').textContent, 'Explore')
    assert.ok(audio.fetches.every(f => ['/api/quiz-results', '/api/quiz-results/queue'].includes(f.url) && !f.init.method))
  } finally {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
  }
})

test('harmony rounds grade once, compare answers, replay the saved voicing and restart from history', async t => {
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.example/#quizzes' })
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const audio = installAudioMock(window)
  const root = createRoot(document.getElementById('root'))
  const find = selector => document.querySelector(selector)
  const posts = () => audio.fetches.filter(f => f.url === '/api/quiz-results' && f.init.method === 'POST').map(f => JSON.parse(f.init.body))
  try {
    await act(async () => root.render(React.createElement(FeatureApp)))
    await changePage(() => { window.location.hash = '#quizzes/ear-training/voice-separation?practice=embedded&mode=explore&balance=9' })
    const { ChordPlayer } = await import('../src/transcription/player.ts')
    const play = t.mock.method(ChordPlayer.prototype, 'playPhrase')
    const notes = [...document.querySelectorAll('.answer-piano .piano-key.pressed')].map(k => Number(k.dataset.pitch)).sort((a, b) => a - b)
    const focusButtons = document.querySelectorAll('[aria-label="Focus voice"] button')
    assert.equal(focusButtons.length, 4)
    for (let i = 0; i < 4; i++) {
      await press(String(i + 1))
      assert.equal(focusButtons[i].getAttribute('aria-pressed'), 'true')
      checkVoicing(notes)
      assert.deepEqual(play.mock.calls.at(-1).arguments, [[notes, [notes[i]], notes]])
    }
    await act(async () => find('.quiz-activity .dc-checks input').click())
    await press('2')
    assert.deepEqual(play.mock.calls.at(-1).arguments, [[notes]])
    play.mock.restore()
    assert.equal(posts().length, 0)
    for (const [path, choices, size] of [
      ['chord-quality?practice=maj7,7,m7&randomRoot=1&inversions=1', 3, 1],
      ['chromatic-solfege?practice=b2,2&randomKey=1', 2, 2],
      ['voice-separation?practice=major&balance=6', 7, 2],
      ['voice-separation?practice=minor', 4, 2],
      ['voice-separation?practice=embedded', 7, 2],
      ['voice-separation?practice=order', 3, 2],
      ['voice-separation?practice=change', 4, 2],
      ['bass-inversions?practice=inversion&sevenths=1', 4, 1],
      ['bass-inversions?practice=degree&stage=solo', 7, 2],
      ['bass-inversions?practice=degree&stage=line&boost=3', 7, 4],
      ['bass-inversions?practice=degree&randomKey=1', 7, 2],
    ]) {
      await changePage(() => { window.location.hash = '#quizzes/ear-training/' + path })
      if (path.startsWith('voice-separation?practice=major')) {
        await press('e')
        const example = find('.answer-piano').textContent
        const focus = () => find('.answer-piano .answer-color').textContent
        const lower = focus()
        await act(async () => [...document.querySelectorAll('button')].find(b => b.textContent.endsWith('Focus on upper')).click())
        assert.equal(find('.answer-piano').textContent, example)
        assert.notEqual(focus(), lower)
        await press('p')
      }
      assert.equal(document.querySelectorAll('.ear-answer').length, choices)
      assert.ok(find('.ear-answer').disabled)
      assert.equal(find('.answer-piano'), null)
      t.mock.timers.enable({ apis: ['setTimeout'] })
      if (size === 4) {
        await press(' ')
        const slider = find('.bass-level input')
        assert.equal(slider.value, '3')
        await act(async () => {
          Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(slider, '9')
          slider.dispatchEvent(new window.Event('input', { bubbles: true }))
        })
        assert.equal(find('.ear-play').textContent, 'Replay')
      }
      const before = posts().length
      await press(' ')
      for (let i = 0; i < 8; i++) {
        await press('1')
        const row = posts().at(-1)
        assert.equal(row.quizId, path.split('?')[0])
        assert.equal(row.data.question.phrase.length, size)
        if (size === 4) {
          assert.equal(row.data.settings.boost, 9)
          assert.equal(find('.dc-actions button').textContent, 'Bass line only')
        }
        if (path.includes('practice=change')) checkVoicing(row.data.question.phrase[0], 0)
        const ordering = row.data.settings.stage === 'order'
        checkVoicing(row.data.question.phrase.at(ordering ? 0 : -1))
        await press(String(choices))
        assert.equal(posts().length, before + i + 1)
        await act(async () => t.mock.timers.tick(ordering ? 3499 : 749))
        assert.ok(find('.ear-feedback'))
        await act(async () => t.mock.timers.tick(1))
        if (!row.correct) {
          assert.ok(find('.ear-feedback.missed'))
          await press('Enter')
        }
        assert.equal(find('.ear-feedback'), null)
        if (i < 7) assert.equal(find('.ear-answer').disabled, false)
      }
      t.mock.timers.reset()
      assert.ok(find('.ear-score'))
      await press('Enter')
      assert.equal(find('.ear-meta span').textContent, 'Question 1 / 8')
      await changePage(() => { window.location.hash = '#quizzes' })
      await changePage(() => find('.history-round > button').click())
      assert.equal(document.querySelectorAll('.ear-answer').length, choices)
      await changePage(() => { window.location.hash = '#quizzes' })
      await act(async () => find('.history-actions button').click())
      await press(' ')
      await press('1')
      const review = posts().at(-1)
      const original = posts().find(r => r.id === review.retryOf)
      assert.deepEqual(review.data.question, original.data.question)
      assert.equal(find('button[aria-keyshortcuts="Backspace"]'), null)
      checkVoicing(original.data.question.phrase.at(original.data.settings.stage === 'order' ? 0 : -1))
      await act(async () => find('.quiz-breadcrumb button').click())
    }
  } finally {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
  }
})

test('practice plan groups valid links and returns from each track without starting audio or recording answers', async () => {
  const { practiceTracks } = await import('../src/ear-training/practicePlanData.ts')
  const { readPractice } = await import('../src/ear-training/practiceLinks.ts')
  const plan = '#quizzes/practice-plan'
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.example/' + plan })
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const audio = installAudioMock(window, { fetch: async url => Response.json(url.endsWith('/queue') ? { items: [] } : { results: [], imports: [] }) })
  const root = createRoot(document.getElementById('root'))
  const find = selector => document.querySelector(selector)
  const follow = link => changePage(() => link.click())
  try {
    await act(async () => root.render(React.createElement(FeatureApp)))
    assert.equal(find('.feature-nav [aria-current]').textContent, 'Quizzes')
    const page = find('main.practice-plan')
    assert.ok(page)
    const ids = practiceTracks.map(t => t.id).sort()
    assert.deepEqual(ids, ['bass-inversions', 'chord-progressions', 'chord-quality', 'chromatic-solfege', 'dominant-colors', 'voice-separation'])
    assert.equal(page.querySelectorAll('.plan-track').length, ids.length)
    assert.equal(page.querySelectorAll('details').length, 0)
    assert.equal(page.querySelectorAll('.plan-drill').length, practiceTracks.flatMap(t => t.drills).length)

    const seen = new Set()
    for (const track of practiceTracks) {
      assert.equal(track.drills.filter(d => d.recommended).length, 1)
      for (const drill of track.drills) {
        const [path, query] = drill.href.split('?')
        assert.equal(path, '#quizzes/ear-training/' + track.id)
        const setup = readPractice(track.id, query)
        assert.equal(setup?.quizId, track.id, drill.href)
        assert.ok(!seen.has(drill.href), drill.href)
        seen.add(drill.href)
        const link = find(`.practice-plan a[href="${drill.href}"]`)
        assert.ok(link, drill.name)
        assert.equal(link.closest('[hidden]'), null)
        assert.equal(link.textContent.includes('Recommended'), drill.recommended)
        await follow(link)
        assert.equal(find('.quiz-sync[role=alert]'), null)
        assert.equal(find('.mistake-modes [aria-pressed=true]').textContent, setup.explore ? 'Explore' : 'Practice')
        if (!setup.explore) assert.equal(find('.ear-meta span').textContent, 'Question 1 / 8')
        await follow(find('.quiz-breadcrumb a[href="#quizzes/practice-plan"]'))
        assert.ok(find('main.practice-plan'))
      }
    }
    await follow(find('.practice-plan a[href="#quizzes"]'))
    await follow(find('.quiz-hub a[href="#quizzes/practice-plan"]'))
    assert.ok(find('main.practice-plan'))
    assert.equal(audio.sources.length, 0)
    assert.ok(audio.fetches.every(f => ['/api/quiz-results', '/api/quiz-results/queue'].includes(f.url) && !f.init.method))
  } finally {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
  }
})

test('practice plan promotes the last three distinct setups per track and keeps the remaining progression', async () => {
  const { orderedTracks } = await import('../src/ear-training/planOrder.ts')
  const { readPractice } = await import('../src/ear-training/practiceLinks.ts')
  const baseline = orderedTracks([])
  const track = baseline.find(t => t.id === 'chord-quality')
  const result = (index, seconds) => {
    const { settings } = readPractice(track.id, track.drills.at(index).href.split('?')[1])
    return { quizId: track.id, data: { settings }, timestamp: new Date(seconds * 1000).toISOString() }
  }
  const latest = result(-2, 5)
  latest.data.settings.pool.reverse()
  const sorted = orderedTracks([latest, result(-4, 1), result(-2, 2), result(-1, 4), result(-3, 3),
    { ...result(-5, 6), retryOf: 'previous' }])
  const drills = sorted.find(t => t.id === track.id).drills
  assert.deepEqual(drills.filter(d => d.recent).map(d => d.href), [-2, -1, -3].map(i => track.drills.at(i).href))
  assert.deepEqual(drills.slice(3), track.drills.slice(0, -3))
  assert.deepEqual(sorted.filter(t => t.id !== track.id), baseline.filter(t => t.id !== track.id))
})

test('reset answer clears only the current guess and cancels auto-advance across practice tracks', async t => {
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.example/#quizzes' })
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const chart = { id: 'song', name: 'Example', sourceKey: 0, bars: [
    { id: 'one', referenceText: '2m7', chords: [{ id: 'entry', root: 5, quality: 'major' }] },
  ] }
  const saved = new Map()
  const audio = installAudioMock(window, { fetch: async (url, init) => {
    if (url === '/api/transcriptions') return Response.json({ version: 1, charts: [chart] }, { headers: { ETag: '"v1"' } })
    if (url === '/api/quiz-results/undo') saved.delete(JSON.parse(init.body).undoOf)
    else if (url === '/api/quiz-results' && init.method === 'POST') {
      const row = JSON.parse(init.body)
      saved.set(row.id, row)
    } else if (url === '/api/quiz-results') return Response.json({ results: [...saved.values()], imports: [] })
    return new Response(new ArrayBuffer(16))
  } })
  const root = createRoot(document.getElementById('root'))
  const find = selector => document.querySelector(selector)
  const reset = () => find('button[aria-keyshortcuts="Backspace"]')
  const open = path => changePage(() => { window.location.hash = '#quizzes/ear-training/' + path })
  const tick = () => act(async () => t.mock.timers.tick(4000))
  try {
    await act(async () => root.render(React.createElement(FeatureApp)))
    for (const path of [
      'dominant-colors?practice=7,b13,13', 'chord-quality?practice=m7b5,dim7',
      'bass-inversions?practice=inversion', 'voice-separation?practice=order',
      'chord-progressions?practice=ii,iii,vi&approach=dominant&predict=1', 'my-mistakes?practice=Piano',
    ]) {
      await open(path)
      t.mock.timers.enable({ apis: ['setTimeout'] })
      const before = saved.size
      const initial = find('.ear-meta').textContent
      await press(' ')
      await press('1')
      const first = [...saved.values()].at(-1)
      assert.equal(first.quizId, path.split('?')[0])
      const correct = find('.ear-answer.correct').getAttribute('aria-keyshortcuts')
      assert.match(reset().textContent, /Reset answer/)
      await act(async () => reset().click())
      assert.equal(saved.size, before)
      assert.equal(find('.ear-feedback, .answer-piano, .ear-answer.correct'), null)
      assert.equal(find('.ear-answer').disabled, false)

      await press(correct === '1' ? '2' : '1')
      assert.ok(find('.ear-feedback.missed'))
      await press('Backspace')
      assert.equal(find('.ear-feedback'), null)
      assert.equal(saved.size, before)
      await press(correct)
      assert.match(find('.ear-meta').textContent, /1 (point|correct)/)
      await press('Backspace', { ctrlKey: true })
      await press('Backspace', { repeat: true })
      const select = find('.quiz-setup select')
      if (select) await press('Backspace', {}, select)
      assert.ok(find('.ear-answer.correct'))
      await press('Backspace', {}, find('.ear-answer'))
      await tick()
      assert.equal(reset(), null)
      assert.equal(find('.ear-meta').textContent, initial)
      assert.equal(saved.size, before)
      await press(correct)
      const replacement = [...saved.values()].at(-1)
      assert.equal(replacement.sessionId, first.sessionId)
      assert.equal(replacement.questionIndex, first.questionIndex)
      assert.deepEqual(replacement.data.question, first.data.question)
      assert.equal(replacement.correct, true)
      await tick()
      await press('Backspace')
      assert.match(find('.ear-meta').textContent, /Question 2 .*1 (point|correct)/)
      assert.equal(saved.size, before + 1)
      t.mock.timers.reset()
    }
    await open('dominant-colors?practice=b9,13&combine=1')
    const before = saved.size
    await press(' ')
    await press('1')
    await press('2')
    assert.equal(document.querySelectorAll('.ear-answer[aria-pressed=true]').length, 2)
    await press('Backspace')
    assert.equal(find('.ear-answer[aria-pressed=true]'), null)
    assert.equal(find('.ear-primary').disabled, true)
    assert.equal(saved.size, before)
  } finally {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
  }
})

test('weekly calendar filters history by track and local date, excluding retries only for a selected cell', async t => {
  const { round, grade } = await import('../src/ear-training/harmony.ts')
  const { readPractice } = await import('../src/ear-training/practiceLinks.ts')
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.example/#quizzes/history' })
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 3, 10, 12).getTime() })
  const quality = round(readPractice('chord-quality', 'practice=m7b5,dim7').settings)[0]
  const bass = round(readPractice('bass-inversions', 'practice=inversion').settings)[0]
  const answer = (id, day, prompt) => ({
    ...grade(prompt, prompt.expected), correct: true, version: 1, id: id.repeat(32), sessionId: id.repeat(32),
    timestamp: new Date(2026, 3, day, 23, 59).toISOString(), questionIndex: 0, replayCount: 0, responseTimeMs: 500,
  })
  const first = answer('a', 7, quality)
  const results = [first, answer('b', 8, quality), answer('c', 8, bass),
    { ...answer('d', 8, quality), retryOf: first.id }, { ...answer('e', 9, quality), retryOf: first.id }]
  const audio = installAudioMock(window, { fetch: async () => Response.json({ results, imports: [] }) })
  const root = createRoot(document.getElementById('root'))
  const find = selector => document.querySelector(selector)
  const cell = (day, track = 'chord-quality') => find(`.calendar-day[data-day="2026-04-0${day}"][data-track="${track}"]`)
  const selectDay = day => act(async () => cell(day).click())
  const rounds = () => document.querySelectorAll('.history-round').length
  const filter = () => find('select[aria-label="Filter quiz history"]')
  try {
    await act(async () => root.render(React.createElement(FeatureApp)))
    assert.equal(find('.quiz-card'), null)
    assert.equal(find('.play-queue').hash, '#quizzes/wait')
    assert.equal(find('.practice-calendar thead th:last-child').textContent, 'Latest progress')
    const tracks = ['dominant-colors', 'chord-quality', 'bass-inversions', 'voice-separation', 'chord-progressions', 'chromatic-solfege']
    const dates = Array.from({ length: 7 }, (_, i) => '2026-04-' + String(i + 4).padStart(2, '0'))
    assert.equal(document.querySelectorAll('.practice-calendar tbody tr').length, 6)
    for (const track of tracks) {
      const cells = document.querySelectorAll(`.calendar-day[data-track="${track}"]`)
      assert.deepEqual([...cells].map(button => button.dataset.day), dates)
    }
    assert.equal(rounds(), 5)
    assert.equal(cell(7).disabled, false)
    assert.equal(cell(9).disabled, true)
    assert.equal(cell(8, 'bass-inversions').disabled, false)
    await selectDay(8)
    assert.equal(cell(8).getAttribute('aria-pressed'), 'true')
    assert.equal(filter().value, 'chord-quality')
    assert.equal(rounds(), 1)
    assert.match(find('.history-round').textContent, /Chord Quality/)
    await selectDay(8)
    assert.equal(rounds(), 5)
    assert.equal(filter().value, '')
    assert.equal(find('.calendar-day[aria-pressed=true]'), null)

    await selectDay(7)
    await act(async () => {
      filter().value = 'bass-inversions'
      filter().dispatchEvent(new window.Event('change', { bubbles: true }))
    })
    assert.equal(find('.calendar-day[aria-pressed=true]'), null)
    assert.equal(cell(7).disabled, false)
    assert.equal(document.querySelectorAll('.calendar-day').length, 42)
    assert.equal(rounds(), 1)
    assert.match(find('.history-round').textContent, /Bass & Inversions/)
    await changePage(() => find('.quiz-breadcrumb a[href="#quizzes"]').click())
    assert.ok(find('.quiz-card'))
    assert.ok(find('.practice-calendar').compareDocumentPosition(find('.quiz-card')) & window.Node.DOCUMENT_POSITION_FOLLOWING)
    assert.equal(find('.play-queue').hash, '#quizzes/wait')
    assert.equal(document.querySelectorAll('.calendar-day').length, 42)
  } finally {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
  }
})

test('queued rounds wait for Enter on existing items and automatically open later additions', { timeout: 10000 }, async () => {
  const plan = '#quizzes/practice-plan'
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.example/' + plan, pretendToBeVisual: true })
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  let items = []
  let serial = 0
  const changes = []
  const completion = Promise.withResolvers()
  const audio = installAudioMock(window, { fetch: async (url, init) => {
    if (url === '/api/quiz-results/queue') {
      if (init.method === 'POST') {
        const change = JSON.parse(init.body)
        changes.push(change.action)
        if (change.action === 'complete') await completion.promise
        if (change.action === 'append') items.push({ ...change.items[0], id: String(++serial).padStart(32, '0') })
        else items = items.filter(i => i.id !== change.id)
      }
      return Response.json({ items })
    }
    if (url === '/api/quiz-results') return Response.json({ results: [], imports: [] })
    return new Response(new ArrayBuffer(16))
  } })
  const root = createRoot(document.getElementById('root'))
  const find = selector => document.querySelector(selector)
  const click = selector => act(async () => find(selector).click())
  const follow = selector => changePage(() => find(selector).click())
  try {
    await act(async () => root.render(React.createElement(FeatureApp)))
    for (const track of ['dominant-colors', 'chord-quality', 'chord-quality']) {
      await click(`[aria-labelledby="plan-${track}"] .queue-add`)
    }
    await changePage(() => { window.location.hash = '#quizzes/ear-training/bass-inversions?practice=inversion' })
    assert.equal(document.querySelectorAll('.quiz-sidebar .practice-queue li').length, 3)
    await click('.quiz-sidebar .queue-remove')
    assert.equal(items.length, 2)
    assert.equal(items[0].href, items[1].href)
    await follow('.queue-start')
    const first = window.location.hash
    assert.ok(find('.quiz-sidebar .quiz-setup'))
    assert.ok(find('.quiz-sidebar .practice-queue li[aria-current="step"]'))
    assert.equal(document.querySelectorAll('.quiz-sidebar .practice-queue li').length, 2)
    assert.equal(find('.quiz-sidebar .practice-queue li:first-child .queue-start'), null)
    assert.equal(find('.quiz-sidebar .practice-queue li:first-child .queue-remove'), null)
    await press(' ')
    items.push({ title: 'Added mid-round', href: items[0].href, id: 'b'.repeat(32) })
    await act(async () => window.dispatchEvent(new window.Event('focus')))
    assert.match(find('.quiz-sidebar .practice-queue').textContent, /Added mid-round/)
    await click('.quiz-sidebar .practice-queue li:last-child .queue-remove')
    assert.equal(find('.ear-answer').disabled, false)
    await press('1')
    await follow('.quiz-breadcrumb a[href="#quizzes/practice-plan"]')
    assert.equal(items.length, 2)
    await follow('.queue-start')
    assert.equal(window.location.hash, first)
    for (let round = 0; round < 2; round++) {
      await press(' ')
      for (let i = 0; i < 8; i++) {
        await press('1')
        assert.equal(items.length, 2 - round)
        await press('Enter')
      }
      if (!round) {
        assert.match(find('.quiz-activity').textContent, /Practice missed questions/)
        await press('Enter')
        assert.ok(find('.ear-score'), 'Enter waits for the queue update')
        await act(async () => completion.resolve())
        const next = find('.queued-next a').hash
        assert.notEqual(next, first)
        assert.equal(find('.quiz-activity [aria-keyshortcuts="Enter"]'), find('.queued-next a'))
        await changePage(() => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', cancelable: true })))
        assert.equal(window.location.hash, next)
        assert.equal(find('.ear-meta span').textContent, 'Question 1 / 8')
      }
      assert.equal(items.length, 1 - round)
    }
    assert.deepEqual(changes, ['append', 'append', 'append', 'remove', 'remove', 'complete', 'complete'])
    assert.equal(find('.queued-next a').hash, plan)
    assert.equal(find('.quiz-activity [aria-keyshortcuts="Enter"]'), null)
    const score = find('.ear-score')
    assert.ok(score)
    await press('Enter')
    await press('Enter')
    assert.equal(find('.ear-score'), score, 'Enter keeps the completed queue waiting for another exercise')
    assert.equal(find('.ear-meta'), null)
    items.push({ title: 'Added later', href: '#quizzes/ear-training/bass-inversions?practice=inversion', id: 'a'.repeat(32) })
    const launched = new Promise(resolve => window.addEventListener('hashchange', resolve, { once: true }))
    await act(async () => window.dispatchEvent(new window.Event('focus')))
    await act(async () => launched)
    assert.equal(window.location.hash, '#quizzes/queue/' + items[0].id)
    assert.equal(find('.ear-meta span').textContent, 'Question 1 / 8')
    await changePage(() => { window.location.hash = first })
    assert.match(find('.quiz-sync').textContent, /no longer queued/)
  } finally {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
  }
})

test('an empty plan can wait for a queue push, cancel, and open exactly the first new round', { timeout: 5000 }, async () => {
  const plan = '#quizzes/practice-plan'
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.example/' + plan, pretendToBeVisual: true })
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const sockets = []
  window.WebSocket = class {
    constructor(url) { this.url = String(url); sockets.push(this) }
    close() { this.closed = true }
  }
  const drill = { id: 'a'.repeat(32), href: '#quizzes/ear-training/bass-inversions?practice=inversion', title: 'Triad inversions' }
  let items = []
  const audio = installAudioMock(window, { fetch: async url =>
    Response.json(url.endsWith('/queue') ? { items } : { results: [], imports: [] }) })
  const root = createRoot(document.getElementById('root'))
  const find = selector => document.querySelector(selector)
  const follow = selector => changePage(() => find(selector).click())
  try {
    await act(async () => root.render(React.createElement(FeatureApp)))
    const socket = sockets[0]
    assert.equal(socket.url, 'wss://test.example/api/quiz-results/queue/events')
    await follow('.queue-wait')
    assert.equal(window.location.hash, '#quizzes/wait')
    assert.ok(find('.quiz-activity .queue-waiting[role=status]'))
    assert.equal(find('.practice-plan'), null)
    await follow('.queue-cancel')
    items = [drill]
    await act(async () => socket.onmessage({ data: 'changed' }))
    assert.equal(window.location.hash, plan)
    assert.ok(find('.queue-start'))
    items = []
    await act(async () => socket.onopen())
    await follow('.queue-wait')
    items = [drill, { ...drill, id: 'b'.repeat(32) }]
    const navigated = new Promise(resolve => window.addEventListener('hashchange', resolve, { once: true }))
    await act(async () => socket.onmessage({ data: 'changed' }))
    await act(async () => navigated)
    assert.equal(window.location.hash, '#quizzes/queue/' + drill.id)
    assert.ok(socket.closed)
    assert.equal(find('.ear-meta span').textContent, 'Question 1 / 8')
    assert.equal(find('.queue-wait'), null)
    assert.equal(audio.sources.length, 0)
    assert.ok(audio.fetches.every(f => !f.init.method))
  } finally {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
  }
})

test('chromatic Explore plays each direction, isolated syllables and all twelve keyboard choices', async () => {
  const { default: HarmonyQuiz } = await import('../src/ear-training/HarmonyQuiz.tsx')
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.example/' })
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const audio = installAudioMock(window)
  const root = createRoot(document.getElementById('root'))
  const find = selector => document.querySelector(selector)
  try {
    await act(async () => root.render(React.createElement(HarmonyQuiz, { quizId: 'chromatic-solfege' })))
    const [up, down] = document.querySelectorAll('.chromatic-scale')
    assert.match(up.textContent, /Di/)
    assert.match(down.textContent, /Ra/)
    for (const row of [up, down]) {
      await act(async () => row.querySelector('button').click())
      assert.equal(row.querySelectorAll('[role=group] button').length, 13)
    }
    assert.equal(audio.sources.length, 26)
    const rates = audio.sources.map(note => note.playbackRate.value)
    assert.deepEqual(rates.slice(0, 13), rates.slice(13).reverse())
    await act(async () => down.querySelector('[role=group] button:nth-child(12)').click())
    assert.equal(audio.sources.length, 27)
    const lesson = find('.dc-fields select')
    await act(async () => {
      lesson.selectedIndex = [...lesson.options].findIndex(o => o.textContent === 'All 12 · mixed')
      lesson.dispatchEvent(new window.Event('change', { bubbles: true }))
    })
    await press('p')
    await press(' ')
    for (const key of '1234567890-=') {
      await press(key)
      const choice = find(`.ear-answer[aria-keyshortcuts="${key}"]`)
      assert.ok(choice.matches('.correct, .wrong'))
      await press('Backspace')
    }
  } finally {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
  }
})
