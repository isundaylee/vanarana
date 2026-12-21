import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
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
  assert.deepEqual(await (await fetch(url)).json(), { results: [answer, second], imports: [legacy] })
  assert.deepEqual(await (await fetch(url + '?quizId=dominant-colors')).json(), { results: [], imports: [] })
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
