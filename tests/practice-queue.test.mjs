import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { quizApi } from '../quiz-results.mjs'
import { practiceTracks } from '../src/ear-training/practicePlanData.ts'

async function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'practice-queue-'))
  const server = createServer()
  let api = quizApi(directory, server)
  server.on('request', (req, res) => api(req, res))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => {
    server.close()
    rmSync(directory, { recursive: true, force: true })
  })
  const url = 'http://127.0.0.1:' + server.address().port + '/api/quiz-results'
  return {
    url,
    restart: () => { api = quizApi(directory) },
    get: async (path = '/queue') => (await fetch(url + path)).json(),
    post: (value, headers = {}) => fetch(url + '/queue', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(value),
    }),
  }
}

test('same-origin WebSocket subscribers see one signal per saved queue change', { timeout: 5000 }, async t => {
  const { url, get, post } = await fixture(t)
  const endpoint = url.replace('http:', 'ws:') + '/queue/events'
  const invalid = new WebSocket(endpoint, { origin: 'https://elsewhere.example' })
  await once(invalid, 'error')
  const clients = Array.from({ length: 2 }, () => new WebSocket(endpoint, { origin: new URL(url).origin }))
  t.after(() => clients.forEach(client => client.terminate()))
  await Promise.all(clients.map(client => once(client, 'open')))
  const signals = []
  clients[0].on('message', data => signals.push(data.toString()))
  const change = async payload => {
    const received = Promise.all(clients.map(client => once(client, 'message')))
    const response = await post(payload)
    assert.equal(response.status, 200)
    await received
    const saved = await get()
    assert.deepEqual(saved, await response.json())
    return saved.items
  }
  const item = { title: 'Pitch order', href: '#quizzes/ear-training/voice-separation?practice=order' }
  const [first, second] = await change({ action: 'append', items: [item, item] })
  await change({ action: 'complete', id: first.id })
  assert.equal((await post({ action: 'complete', id: first.id })).status, 200)
  assert.equal((await post({ action: 'append', items: [] })).status, 400)
  await change({ action: 'remove', id: second.id })
  const pong = once(clients[0], 'pong')
  clients[0].ping()
  await pong
  assert.deepEqual(signals, ['changed', 'changed', 'changed'])
})

test('queue keeps simultaneous batches, including repeated setups, across restarts and independent completions', async t => {
  const { restart, get, post } = await fixture(t)
  assert.deepEqual(await get(), { items: [] })
  const items = practiceTracks.flatMap(track => track.drills)
    .filter(d => !d.href.includes('mode=explore')).map(({ name, href }) => ({ title: name, href }))
  const batch = { action: 'append', items }
  for (const response of await Promise.all([post(batch), post(batch)])) assert.equal(response.status, 200)
  restart()
  const saved = (await get()).items
  assert.deepEqual(saved.map(({ title, href }) => ({ title, href })), items.concat(items))
  assert.equal(new Set(saved.map(item => item.id)).size, saved.length)
  for (const [index, action] of ['complete', 'remove'].entries()) {
    for (let i = 0; i < 2; i++) {
      const response = await post({ action, id: saved[index].id })
      assert.deepEqual(await response.json(), { items: saved.slice(index + 1) })
    }
  }
  restart()
  assert.deepEqual(await get(), { items: saved.slice(2) })
  assert.deepEqual(await get(''), { results: [], imports: [], favorites: [] })
})

test('queue rejects invalid batches atomically and accepts only graded internal practice links', async t => {
  const { post, get } = await fixture(t)
  const valid = { title: 'Pitch order', href: '#quizzes/ear-training/voice-separation?practice=order' }
  const batch = { action: 'append', items: [valid] }
  assert.equal((await post(batch, { 'Sec-Fetch-Site': 'cross-site' })).status, 403)
  for (const change of [
    { title: '  ' }, { title: 'a'.repeat(201) }, { id: 'custom' },
    { href: 'https://example.com/' + valid.href }, { href: 'javascript:alert(1)' },
    { href: valid.href + '&mode=explore' }, { href: valid.href + '&practice=wide' },
    { href: '#quizzes/ear-training/my-mistakes?practice=Piano' },
    { href: '#quizzes/ear-training/chord-quality?practice=m7,m7' },
  ]) {
    assert.equal((await post({ action: 'append', items: [valid, { ...valid, ...change }] })).status, 400)
  }
  assert.equal((await post({ action: 'remove', id: '' })).status, 400)
  assert.deepEqual(await get(), { items: [] })
})
