import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { transcriptionApi } from '../library.mjs'
import { createChart, parseBarText, serializeCharts } from '../src/transcription/model.ts'
import { Autosave, loadLibrary } from '../src/transcription/library.ts'

test('library without sign-in persists across restarts and rejects stale or invalid snapshots', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'vanarana-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  async function start() {
    const server = createServer(transcriptionApi({ directory }))
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    t.after(() => server.close())
    return 'http://127.0.0.1:' + server.address().port + '/api/transcriptions'
  }
  let url = await start()
  const get = () => fetch(url)
  const put = (revision, body) => fetch(url, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': revision }, body,
  })
  const empty = await get()
  assert.equal(empty.status, 200)
  assert.equal(await empty.text(), serializeCharts([]))
  const tag = empty.headers.get('etag')
  assert.equal((await fetch(url, { headers: { 'If-None-Match': tag } })).status, 304)
  const first = createChart('One'), second = createChart('Two')
  const both = serializeCharts([first, second])
  const saved = await put(tag, both)
  assert.equal(saved.status, 204)
  assert.equal((await put(tag, both)).status, 204, 'retry after lost acknowledgement')
  assert.equal((await put(tag, serializeCharts([]))).status, 412)
  const next = saved.headers.get('etag')
  assert.equal((await put(next, 'broken')).status, 400)
  assert.equal((await put(next, serializeCharts([{ ...first, id: '../outside' }]))).status, 400)
  url = await start()
  assert.equal(await (await get()).text(), both)
  const changed = serializeCharts([{ ...second, name: 'Updated' }])
  assert.equal((await put(next, changed)).status, 204)
  assert.equal(await (await get()).text(), changed)
  assert.deepEqual(readdirSync(directory).sort(), ['index.json', second.id].sort())
  assert.equal(readdirSync(join(directory, second.id)).length, 1)
})

test('autosave coalesces edits, orders writes, retries failures and stops on conflict', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', (_, options) => new Promise(resolve => requests.push({ options, resolve })))
  const statuses = []
  const save = new Autosave({revision: 'first', charts: []}, status => statuses.push(status), 300)
  save.queue([createChart('a')])
  const writing = save.flush()
  save.queue([createChart('b')])
  const latest = [createChart('c')]
  save.queue(latest)
  assert.equal(requests.length, 1)
  requests[0].resolve(new Response(null, { headers: { ETag: 'second' } }))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(requests[1].options.headers['If-Match'], 'second')
  assert.equal(requests[1].options.body, serializeCharts(latest))
  requests[1].resolve(new Response(null, { status: 500 }))
  await writing
  assert.equal(statuses.at(-1), 'failed')
  const retry = save.flush()
  assert.equal(requests[2].options.body, serializeCharts(latest))
  requests[2].resolve(new Response(null, { status: 412 }))
  await new Promise(resolve => setImmediate(resolve))
  requests[3].resolve(new Response(serializeCharts([{ ...JSON.parse(requests[0].options.body).charts[0], name: 'Other' }]), { headers: { ETag: 'third' } }))
  await retry
  await save.flush()
  assert.equal(statuses.at(-1), 'conflict')
  assert.equal(requests.length, 4)
  assert.ok(save.dirty)
})

test('two sessions merge later typing, resolve overlap, and refresh without echoes', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'vanarana-sync-'))
  const server = createServer(transcriptionApi({ directory }))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { server.close(); rmSync(directory, { recursive: true, force: true }) })
  const request = globalThis.fetch
  const origin = 'http://127.0.0.1:' + server.address().port
  t.mock.method(globalThis, 'fetch', (path, options) => request(origin + path, options))
  const chart = createChart('Study')
  const setup = new Autosave(await loadLibrary(), () => {}, 100)
  setup.queue([chart])
  await setup.flush()
  let received, conflicts
  const mine = new Autosave(await loadLibrary(), (status, items) => { conflicts = items }, 100)
  mine.subscribe(next => { received = next })
  const theirs = new Autosave(await loadLibrary(), () => {}, 100)
  const remote = structuredClone(chart)
  remote.bars[0].referenceText = '5'
  theirs.queue([remote])
  await theirs.flush()
  const local = structuredClone(chart)
  local.bars[0].chords = parseBarText('4')
  mine.queue([local])
  const writing = mine.flush()
  local.bars[0].chords = parseBarText('4 5')
  mine.queue([local])
  await writing
  assert.equal(mine.dirty, false)
  assert.equal(received[0].bars[0].referenceText, '5')
  assert.deepEqual(received[0].bars[0].chords, local.bars[0].chords)
  assert.deepEqual((await loadLibrary()).charts, received)
  let otherView
  theirs.subscribe(next => { otherView = next })
  await theirs.refresh(new AbortController().signal)
  assert.deepEqual(otherView, received)
  otherView = undefined
  await theirs.refresh(new AbortController().signal)
  assert.equal(otherView, undefined)
  theirs.queue([{ ...received[0], name: 'Remote' }])
  await theirs.flush()
  mine.queue([{ ...received[0], name: 'Local', bpm: 95 }])
  await mine.flush()
  assert.equal(conflicts.length, 1)
  assert.ok(mine.dirty)
  await mine.resolve(['remote'])
  assert.equal(mine.dirty, false)
  assert.equal(received[0].name, 'Remote')
  assert.equal(received[0].bpm, 95)
  assert.deepEqual((await loadLibrary()).charts, received)
})

test('WebSocket subscribers get the committed revision for changed writes only', { timeout: 5000 }, async t => {
  const { WebSocket } = await import('ws')
  const { once } = await import('node:events')
  const directory = mkdtempSync(join(tmpdir(), 'vanarana-events-'))
  const server = createServer()
  server.on('request', transcriptionApi({ directory, server }))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const url = origin + '/api/transcriptions'
  const events = url.replace('http:', 'ws:') + '/events'
  const client = new WebSocket(events, { origin })
  t.after(() => { client.terminate(); server.close(); rmSync(directory, { recursive: true, force: true }) })
  await once(client, 'open')
  const invalid = new WebSocket(events, { origin: 'https://elsewhere.example' })
  await once(invalid, 'error')
  const revision = (await fetch(url)).headers.get('etag')
  const message = once(client, 'message')
  const put = (tag, charts) => fetch(url, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': tag }, body: serializeCharts(charts),
  })
  const chart = createChart('Saved')
  assert.equal((await put(revision, [])).status, 204)
  assert.equal((await put('stale', [chart])).status, 412)
  const saved = await put(revision, [chart])
  assert.equal((await message)[0].toString(), saved.headers.get('etag'))
})
