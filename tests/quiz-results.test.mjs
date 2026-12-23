import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { quizApi } from '../quiz-results.mjs'

const answer = {
  version: 1, id: '1'.repeat(32), sessionId: '2'.repeat(32), questionIndex: 0,
  timestamp: new Date().toISOString(), quizId: 'chord-progressions', score: 0, correct: false,
  tags: ['Major'], replayCount: 2, responseTimeMs: 1000,
  data: {
    question: { home: 3, pair: true, voicing: 1, phrase: [[60, 64, 67]] },
    settings: { pool: ['I', 'V'], approach: 'pair', key: 'random', vary: true, instrument: 'Piano', predict: true },
    expected: 'I', response: 'V', errors: [{ type: 'substitution', expected: 'I', response: 'V' }],
  },
}

const undo = {
  id: 'c'.repeat(32), undoOf: answer.id, quizId: answer.quizId,
  sessionId: answer.sessionId, questionIndex: answer.questionIndex,
}
const replacement = { ...answer, id: 'd'.repeat(32), score: 1, correct: true,
  data: { ...answer.data, response: 'I', errors: [] } }

test('undo targets one answer, survives restart and blocks late retries in either arrival order', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'undo-quiz-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  let api = quizApi(directory)
  const server = createServer((req, res) => api(req, res))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/api/quiz-results'
  const post = async row => (await fetch(url + ('undoOf' in row ? '/undo' : ''), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(row),
  })).status
  const rows = async () => (await (await fetch(url)).json()).results
  const sibling = { ...answer, id: 'e'.repeat(32), questionIndex: 1 }
  assert.equal(await post(answer), 201)
  assert.equal(await post(sibling), 201)
  assert.equal(await post({ ...undo, quizId: '../escape' }), 400)
  assert.equal(await post({ ...undo, questionIndex: 1 }), 409)
  assert.deepEqual(await rows(), [answer, sibling])
  assert.equal(await post(undo), 200)
  assert.deepEqual(await rows(), [sibling])
  assert.equal(await post({ ...undo, questionIndex: 1 }), 409)
  api = quizApi(directory)
  assert.equal(await post(answer), 200)
  assert.equal(await post(replacement), 201)
  assert.equal(await post(undo), 200)
  assert.deepEqual(await rows(), [replacement, sibling])
  const sessionId = 'f'.repeat(32)
  assert.equal(await post({ ...undo, sessionId }), 200)
  api = quizApi(directory)
  assert.equal(await post({ ...answer, sessionId }), 200)
  assert.deepEqual(await rows(), [replacement, sibling])
})

test('offline undo survives reload and delays its replacement until cancellation is confirmed', async t => {
  const { JSDOM } = await import('jsdom')
  const { Outbox, merge } = await import('../src/ear-training/results/client.ts')
  const { window } = new JSDOM('', { url: 'https://test.example' })
  globalThis.window = window
  t.after(() => { window.close(); delete globalThis.window })
  const first = new Outbox()
  first.add(answer)
  first.add(undo)
  first.add(replacement)
  const second = new Outbox()
  const pending = second.restore()
  assert.deepEqual(merge({ results: [answer], imports: [] }, pending).results, [replacement])
  const mock = t.mock.method(globalThis, 'fetch', async () => { throw Error('offline') })
  await second.flush()
  assert.equal(mock.mock.callCount(), 1)
  assert.equal(mock.mock.calls[0].arguments[0], '/api/quiz-results/undo')
  const waiting = Promise.withResolvers()
  mock.mock.mockImplementation(async url => url.endsWith('/undo') ? waiting.promise : new Response())
  const retry = second.flush()
  await second.flush()
  assert.equal(mock.mock.callCount(), 2)
  waiting.resolve(new Response())
  await retry
  assert.equal(mock.mock.callCount(), 3)
  assert.deepEqual(JSON.parse(mock.mock.calls[2].arguments[1].body), replacement)
  assert.deepEqual(new Outbox().restore(), [])
})

test('session files survive restart, accept concurrent answers and reject conflicting retries', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'quiz-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  async function start() {
    const server = createServer(quizApi(directory))
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    t.after(() => server.close())
    return 'http://127.0.0.1:' + server.address().port + '/api/quiz-results'
  }
  let url = await start()
  const post = async (value, path = '') => (await fetch(url + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value),
  })).status
  const second = { ...answer, id: '3'.repeat(32), questionIndex: 1 }
  assert.deepEqual(await Promise.all([post(second), post(answer)]), [201, 201])
  assert.equal(await post(answer), 200)
  assert.equal(await post({ ...answer, replayCount: 3 }), 409)
  assert.equal(await post({ ...answer, sessionId: '../escape' }), 400)
  assert.equal(await post({ ...answer, data: {} }), 400)
  const legacy = { id: '4'.repeat(32), history: { tag: { correct: 1, attempts: 2 } } }
  assert.equal(await post(legacy, '/legacy'), 201)
  assert.equal(await post(legacy, '/legacy'), 200)
  url = await start()
  assert.deepEqual(await (await fetch(url)).json(), { results: [answer, second], imports: [legacy], milestones: { revision: 0, completed: {} } })
  assert.deepEqual(await (await fetch(url + '?quizId=dominant-colors')).json(), { results: [], imports: [], milestones: { revision: 0, completed: {} } })
})

test('UTC session folders survive midnight, offline uploads, retries and restarts', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'dated-quiz-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  let api = quizApi(directory)
  const server = createServer((req, res) => api(req, res))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/api/quiz-results'
  const post = async row => (await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(row),
  })).status
  const first = { ...answer, timestamp: '2026-12-31T23:59:59Z', questionIndex: 1 }
  const late = { ...answer, timestamp: '2026-12-30T21:00:00Z', id: 'a'.repeat(32) }
  const next = { ...answer, timestamp: '2027-01-01T00:00:01Z', id: 'b'.repeat(32), questionIndex: 2 }
  const other = { ...next, sessionId: 'd'.repeat(32), id: 'e'.repeat(32), questionIndex: 0 }
  const folder = join(directory, answer.quizId)
  const read = (...parts) => JSON.parse(readFileSync(join(folder, ...parts), 'utf8'))
  assert.equal(await post(first), 201)
  assert.deepEqual(readdirSync(folder), ['2026'])
  assert.equal(await post(next), 201)
  api = quizApi(directory)
  assert.equal(await post(late), 201)
  assert.equal(await post(next), 200)
  assert.equal(await post({ ...late, timestamp: '2026-01-01T00:00:00Z' }), 409)
  assert.equal(await post(other), 201)
  assert.deepEqual(read('2026', '12', '31', answer.sessionId + '.json'), [late, first, next])
  assert.deepEqual(read('2027', '01', '01', other.sessionId + '.json'), [other])
  assert.deepEqual(read('cross-date.json'), {
    [answer.sessionId]: { day: '2026-12-31', first: '2026-12-30', last: '2027-01-01' },
  })
  api = quizApi(directory)
  const { results } = await (await fetch(url + '?quizId=' + answer.quizId)).json()
  assert.deepEqual(results.filter(r => r.sessionId === answer.sessionId), [late, first, next])
  assert.deepEqual(results.filter(r => r.sessionId !== answer.sessionId), [other])
})

test('offline answers and old totals survive reload, retry and merge only once', async t => {
  const { JSDOM } = await import('jsdom')
  const { Outbox, merge, empty } = await import('../src/ear-training/results/client.ts')
  const { window } = new JSDOM('', { url: 'https://test.example' })
  globalThis.window = window
  t.after(() => { window.close(); delete globalThis.window })
  const original = JSON.stringify({ Piano: { correct: 2, attempts: 4 } })
  window.localStorage.setItem('vanarana.mistakes.v1', original)
  const first = new Outbox()
  first.restore()
  first.add(answer)
  const network = t.mock.method(globalThis, 'fetch', async () => { throw Error('offline') })
  await first.flush()
  const second = new Outbox()
  const pending = second.restore()
  assert.equal(pending.length, 2)
  const history = merge(merge(empty, pending), pending)
  assert.deepEqual(history.results, [answer])
  assert.equal(history.imports.length, 1)
  network.mock.mockImplementation(async () => new Response(null, { status: 201 }))
  await second.flush()
  assert.deepEqual(new Outbox().restore(), [])
  assert.equal(window.localStorage.getItem('vanarana.mistakes.v1'), original)
})

test('partial credit preserves individual errors, the actual voicing and directional confusions', async () => {
  const { colorAnswer } = await import('../src/ear-training/results/answers.ts')
  const { resultSchema } = await import('../src/ear-training/results/schema.ts')
  const { labels } = await import('../src/ear-training/results/analytics.ts')
  const settings = { pool: ['9', '13', '♭13'], plain: true, combine: true, randomRoot: true,
    vary: true, arpeggio: true, context: 'mixed', quality: 'both', destinations: ['vi'] }
  const q = { answer: ['9', '13'], voicing: 2, cadence: 'vi', root: 5 }
  const row = resultSchema.parse({ ...answer, ...colorAnswer(settings, 'Strings', q, ['9', '♭13']) })
  assert.equal(row.score, 1 / 3)
  assert.deepEqual(row.data.errors, { missed: ['13'], added: ['♭13'] })
  assert.equal(row.data.question.phrase.length, 7)
  assert.deepEqual(labels(row), ['13 + 9', '9 + ♭13'])
})

test('progress details group matching answers and queue the original exercise settings', async t => {
  const { JSDOM } = await import('jsdom')
  const { default: React, act } = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { installAudioMock } = await import('./audio-mock.mjs')
  const { default: QuizHub } = await import('../src/QuizHub.tsx')
  const { Results } = await import('../src/ear-training/results/useResults.ts')
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://example.test/#quizzes' })
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true })
  const { readPractice } = await import('../src/ear-training/practiceLinks.ts')
  const items = []
  const audio = installAudioMock(window, { fetch: async (url, init) => {
    assert.equal(url, '/api/quiz-results/queue')
    if (init.method === 'POST') {
      const change = JSON.parse(init.body)
      assert.equal(change.action, 'append')
      items.push(...change.items)
    }
    return Response.json({ items })
  } })
  const root = createRoot(document.getElementById('root'))
  t.after(async () => {
    await act(async () => root.unmount())
    audio.restore()
    window.close()
    delete globalThis.window
    delete globalThis.document
  })
  const settings = { ...answer.data.settings, pool: ['ii', 'vi'], approach: 'dominant', key: 'random' }
  const results = Array.from({ length: 8 }, (_, questionIndex) => ({
    ...(questionIndex < 2 ? answer : replacement), id: String(questionIndex), questionIndex,
    data: { ...answer.data, settings, expected: 'ii', response: questionIndex < 2 ? 'vi' : 'ii' },
  }))
  results.push({ ...answer, id: 'retry', sessionId: 'retry', retryOf: answer.id })
  for (const [score, band] of [[4, '0'], [5, '60'], [6, '75'], [7, '85'], [8, '100']]) {
    const rows = results.slice(0, 8).map(row => ({ ...row, correct: row.questionIndex < score }))
    const value = { history: { results: rows, imports: [] } }
    await act(async () => root.render(React.createElement(Results.Provider, { value }, React.createElement(QuizHub))))
    const segment = window.document.querySelector('.progress-toggle[aria-label^="Chord Progressions"] [data-status="Active"]')
    assert.equal(segment.dataset.accuracy, band)
  }
  const value = { history: { results, imports: [] } }
  await act(async () => root.render(React.createElement(Results.Provider, { value }, React.createElement(QuizHub))))
  const find = selector => document.querySelector(selector)
  const click = selector => act(async () => find(selector).click())
  assert.equal(find('.recent-rounds').open, false)
  assert.equal(find('.progress-breakdown'), null)
  await click('.progress-toggle[aria-label^="Chord Progressions"]')
  assert.match(find('.progress-breakdown').textContent, /ii → vi 2×/)
  assert.match(find('.progress-breakdown').textContent, /ii 6\/8 · 75%/)
  await click('.progress-queue button')
  assert.equal(items.length, 1)
  const [path, query] = items[0].href.split('?')
  assert.equal(path, '#quizzes/ear-training/chord-progressions')
  assert.deepEqual(readPractice(answer.quizId, query).settings, settings)
  assert.match(find('.progress-queue').textContent, /1 queued/)
  await click('.progress-toggle[aria-label^="Chord Progressions"]')
  assert.equal(find('.progress-breakdown'), null)
})

test('practice URLs preserve quiz settings without embedding recorded questions', async () => {
  const { practiceQuery, readPractice } = await import('../src/ear-training/practiceLinks.ts')
  for (const [quizId, settings] of [
    ['dominant-colors', { instrument: 'Strings', pool: ['♭9', '9', '♯9', '♯11', '♭13', '13'], plain: true,
      combine: true, randomRoot: true, vary: true, arpeggio: true, context: 'secondary', quality: 'minor', destinations: ['vi', 'ii'] }],
    ['chord-progressions', answer.data.settings],
    ['my-mistakes', { mode: 'Recordings', group: 'Chord quality', focus: '7 ♯9 & +', padding: { leadIn: 2, release: 0.5 } }],
  ]) {
    const query = practiceQuery({ ...answer, quizId, data: { ...answer.data, settings } })
    assert.deepEqual(readPractice(quizId, query), { quizId, settings })
    assert.doesNotMatch(query, /phrase|expected|response|sessionId/)
  }
  for (const query of ['practice=7', 'practice=9', 'practice=7,unknown', 'practice=b9,9&vary=2',
    'practice=7,9&context=secondary&quality=major&destinations=vi', 'practice=7,9&practice=9']) {
    assert.equal(readPractice('dominant-colors', query), undefined)
  }
  assert.equal(readPractice('chord-progressions', 'practice=ii,ii'), undefined)
  assert.equal(readPractice('my-mistakes', 'practice=Piano&leadIn=-1'), undefined)
})

test('direct progressions identify two triads and survive setup restarts', async () => {
  const { practiceQuery, readPractice } = await import('../src/ear-training/practiceLinks.ts')
  const { resultSchema } = await import('../src/ear-training/results/schema.ts')
  const { quizId } = answer
  const query = 'practice=I,IV,V&approach=direct'
  const setup = readPractice(quizId, query)
  assert.equal(setup.settings.predict, false)
  assert.equal(readPractice(quizId, query + '&predict=1'), undefined)
  const question = { home: 0, pair: false, direct: true, voicing: 0, phrase: [[48,52,55], [48,52,55]] }
  const row = { ...answer, data: { ...answer.data, settings: setup.settings, question } }
  assert.deepEqual(resultSchema.parse(row), row)
  assert.deepEqual(readPractice(quizId, practiceQuery(row)), setup)
  for (const change of [{ pair: true }, { direct: false }, { phrase: [[48,52,55]] }]) {
    assert.equal(resultSchema.safeParse({ ...row, data: { ...row.data, question: { ...question, ...change } } }).success, false)
  }
})

test('harmony settings round-trip through links, variation, grading and persistent history', async t => {
  const { readPractice, practiceQuery } = await import('../src/ear-training/practiceLinks.ts')
  const { round, compare, grade, options, pianoNote, keepBass } = await import('../src/ear-training/harmony.ts')
  const directory = mkdtempSync(join(tmpdir(), 'harmony-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const server = createServer(quizApi(directory))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/api/quiz-results'
  assert.equal(readPractice('chord-quality', '?practice=m7,m7'), undefined)
  assert.equal(readPractice('bass-inversions', '?practice=inversion&randomKey=yes'), undefined)
  for (const invalid of ['degree&boost=13', 'degree&stage=unknown', 'inversion&stage=line', 'degree&stage=pair&sevenths=1']) {
    assert.equal(readPractice('bass-inversions', '?practice=' + invalid), undefined)
  }
  for (const invalid of ['unknown', 'order&balance=1', 'major&balance=13', 'change&balance=-13']) {
    assert.equal(readPractice('voice-separation', '?practice=' + invalid), undefined)
  }
  const configs = [
    ['chord-quality', '?practice=maj7,m7b5,m6,mMaj9&randomRoot=1&inversions=1'],
    ['bass-inversions', '?practice=degree&sevenths=1&randomKey=1'],
    ['bass-inversions', '?practice=degree&stage=pair&boost=6'],
    ['bass-inversions', '?practice=degree&stage=line&boost=12'],
    ['bass-inversions', '?practice=degree&stage=octave'],
    ['voice-separation', '?practice=order&randomKey=1'],
    ['voice-separation', '?practice=wide'],
    ['voice-separation', '?practice=major&balance=6'],
    ['voice-separation', '?practice=minor&balance=-6'],
    ['voice-separation', '?practice=embedded&randomKey=1'],
    ['voice-separation', '?practice=change&balance=3'],
    ['bass-inversions', '?practice=inversion'],
  ]
  for (const [index, [quizId, query]] of configs.entries()) {
    const setup = readPractice(quizId, query + (quizId === 'voice-separation' ? '' : '&vary=1') + '&instrument=Strings')
    const prompt = round(setup.settings)[0]
    for (const choice of options(setup.settings)) {
      if (setup.settings.task === 'inversion') {
        const fixed = keepBass(prompt, choice)
        assert.equal(fixed.question.phrase[0][0], prompt.question.phrase[0][0])
        assert.equal(fixed.expected, choice)
      }
      const altered = compare(prompt, choice, 2)
      assert.equal(altered.expected, choice)
      assert.equal(grade(altered, choice).score, 1)
      assert.equal(grade(prompt, choice).score, Number(choice === prompt.expected))
    }
    const id = (index + 1).toString(16).repeat(32)
    const result = { ...answer, id, sessionId: id, ...grade(prompt, prompt.expected), correct: true }
    assert.deepEqual(readPractice(quizId, practiceQuery(result)), setup)
    assert.equal((await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(result) })).status, 201)
    const history = await (await fetch(url + '?quizId=' + quizId)).json()
    assert.deepEqual(history.results.find(r => r.id === id), result)
  }
  assert.deepEqual(pianoNote({ expected: 'maj7', question: { root: 7 } }, 66), { name: 'F#', degree: '7' })
  assert.equal(pianoNote({ expected: 'root', settings: { task: 'inversion' }, question: { root: 11, key: 6, quality: 'major' } }, 59).name, 'Cb')
})

test('chromatic solfège preserves the exact degree spelling, phrase and setup in saved history', async t => {
  const { makeQuestion } = await import('../src/ear-training/chromatic.ts')
  const { resultSchema, chromaticSettings } = await import('../src/ear-training/results/schema.ts')
  const { labels } = await import('../src/ear-training/results/analytics.ts')
  const { describeSetup } = await import('../src/ear-training/results/setups.ts')
  const { expected, ...question } = makeQuestion(3, 'b2')
  const settings = { instrument: 'Strings', randomKey: true, pool: ['b2', '2'] }
  const response = '2'
  const errors = [{ type: 'substitution', expected, response }]
  const row = { ...answer, quizId: 'chromatic-solfege', tags: ['Ra'], data: { question, settings, expected, response, errors } }
  assert.deepEqual(labels(row), ['♭2 · Ra', '2 · Re'])
  const setup = describeSetup(row)
  assert.equal(setup.title, 'Ra vs Re')
  assert.equal(setup.key, describeSetup({ quizId: row.quizId, settings: { ...settings, pool: ['2', 'b2'] } }).key)
  assert.notEqual(setup.key, describeSetup({ quizId: row.quizId, settings: { ...settings, pool: ['s1', '2'] } }).key)
  for (const pool of [['b2', 's1'], ['1'], ['b1', '1'], ['2', '2']]) {
    assert.equal(chromaticSettings.safeParse({ ...settings, pool }).success, false)
  }
  for (const change of [
    { expected: 's1' }, { response: '3' }, { settings: { ...settings, randomKey: false } },
    { question: { ...question, phrase: makeQuestion(3, '2').phrase } },
    { question: { ...question, phrase: [question.phrase[0]] } },
    { question: { ...question, phrase: [[60], question.phrase[1]] } },
  ]) {
    assert.equal(resultSchema.safeParse({ ...row, data: { ...row.data, ...change } }).success, false)
  }

  const directory = mkdtempSync(join(tmpdir(), 'chromatic-quiz-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const server = createServer(quizApi(directory))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/api/quiz-results'
  const post = value => fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value),
  })
  assert.equal((await post(row)).status, 201)
  for (const query of ['', '?quizId=' + row.quizId]) {
    assert.deepEqual((await (await fetch(url + query)).json()).results, [row])
  }
})
