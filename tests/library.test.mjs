import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { transcriptionApi } from '../library.mjs'
import { createChart, serializeCharts } from '../src/transcription/model.ts'
import { Autosave } from '../src/transcription/library.ts'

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
  const save = new Autosave('first', status => statuses.push(status), 300)
  save.queue([createChart('a')])
  const writing = save.flush()
  save.queue([createChart('b')])
  const latest = [createChart('c')]
  save.queue(latest)
  assert.equal(requests.length, 1)
  requests[0].resolve(new Response(null, { headers: { ETag: 'second' } }))
  await writing
  assert.equal(requests[1].options.headers['If-Match'], 'second')
  assert.equal(requests[1].options.body, serializeCharts(latest))
  requests[1].resolve(new Response(null, { status: 500 }))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(statuses.at(-1), 'failed')
  const retry = save.flush()
  assert.equal(requests[2].options.body, serializeCharts(latest))
  requests[2].resolve(new Response(null, { status: 412 }))
  await retry
  save.queue([])
  await save.flush()
  assert.equal(statuses.at(-1), 'conflict')
  assert.equal(requests.length, 3)
  assert.ok(save.dirty)
})
