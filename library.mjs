import { WebSocket, WebSocketServer } from 'ws'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pack, validatePackage, MAX_PACKAGE } from './src/transcription/package.ts'
import { copyChart, parseCharts, serializeCharts, MAX_IMPORT_CHARACTERS } from './src/transcription/model.ts'

const hash = text => createHash('sha256').update(text).digest('hex')

async function decodePackage(bytes) {
  const { chart, audio } = await validatePackage(bytes)
  return { chart: copyChart(chart), audio }
}

// A single server process performs the revision check and commit synchronously.
// Publish the ordered index last so readers never see a partial import.
function library(directory) {
  const index = join(directory, 'index.json')
  const file = ({ id, digest }) => join(directory, id, digest + '.json')
  function read() {
    const entries = existsSync(index) ? JSON.parse(readFileSync(index, 'utf8')) : []
    const charts = entries.map(entry => {
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(entry.id) || !/^[a-f0-9]{64}$/.test(entry.digest)) throw Error('Invalid index')
      const json = readFileSync(file(entry), 'utf8')
      const chart = JSON.parse(json)
      if (hash(json) !== entry.digest || chart.id !== entry.id) throw Error('Invalid chart')
      return chart
    })
    const json = serializeCharts(charts)
    return { entries, json, revision: '"' + hash(json) + '"' }
  }
  function publish(path, text) {
    const temp = path + '.' + randomUUID() + '.tmp'
    writeFileSync(temp, text, { flag: 'wx', flush: true })
    renameSync(temp, path)
  }
  const recording = id => join(directory, id, 'audio.mp3')
  function save(previous, charts, imported) {
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    const retained = new Set()
    const entries = charts.map(chart => {
      const text = JSON.stringify(chart, null, 2)
      const entry = { id: chart.id, digest: hash(text) }
      mkdirSync(join(directory, chart.id), { recursive: true })
      if (!existsSync(file(entry)) || readFileSync(file(entry), 'utf8') !== text) publish(file(entry), text)
      retained.add(file(entry))
      return entry
    })
    if (imported) publish(recording(imported.chart.id), imported.audio)
    publish(index, JSON.stringify(entries, null, 2))
    for (const entry of previous) {
      if (retained.has(file(entry))) continue
      try {
        unlinkSync(file(entry))
        if (!charts.some(chart => chart.id === entry.id)) {
          if (existsSync(recording(entry.id))) unlinkSync(recording(entry.id))
          rmdirSync(join(directory, entry.id))
        }
      } catch (error) {
        if (error.code !== 'ENOTEMPTY') console.error('Chart cleanup failed', error)
      }
    }
  }
  return { read, save, recording }
}

// Route only our upgrade path so Vite can keep using its own WebSocket.
function revisionFeed(server) {
  const feed = new WebSocketServer({ noServer: true, maxPayload: 256 })
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/api/transcriptions/events') return
    const origin = req.headers.origin
    if (!origin || !['http://', 'https://'].some(scheme => origin === scheme + req.headers.host)) {
      socket.destroy()
      return
    }
    feed.handleUpgrade(req, socket, head, client => {
      client.on('error', () => client.terminate())
      client.on('message', () => client.close(1008))
    })
  })
  server.once('close', () => feed.close())
  return revision => {
    for (const client of feed.clients) {
      if (client.readyState === WebSocket.OPEN) client.send(revision)
    }
  }
}

/** @param {{ directory?: string, server?: import("node:events").EventEmitter | null }} [options] */
export function transcriptionApi({
  server = undefined,
  directory = process.env.VANARANA_DATA_DIR || join(homedir(), '.vanarana', 'transcriptions'),
} = {}) {
  const store = library(directory)
  const notify = server && revisionFeed(server)
  return async (req, res, next) => {
    const path = req.url.split('?')[0]
    const asset = /^\/api\/transcriptions\/([a-zA-Z0-9_-]{1,128})\/(audio|package)$/.exec(path)
    if (!asset && path !== '/api/transcriptions') return next()
    res.setHeader('Cache-Control', 'no-store')
    const end = status => { res.statusCode = status; res.end() }

    try {
      if (asset) {
        if (req.method !== 'GET') return end(405)
        const file = store.recording(asset[1])
        if (!existsSync(file)) return end(404)
        if (asset[2] === 'package') {
          const chart = parseCharts(store.read().json).find(chart => chart.id === asset[1])
          if (!chart?.timing) return end(404)
          res.setHeader('Content-Type', 'application/zip')
          res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(chart.name).replaceAll("'", '%27') + '.zip')
          return res.end(pack(chart, readFileSync(file)))
        }
        res.setHeader('Content-Type', 'audio/mpeg')
        return res.end(readFileSync(file))
      }
      if (req.method === 'GET') {
        const { json, revision } = store.read()
        if (req.headers['if-none-match'] === revision) {
          res.setHeader('ETag', revision)
          return end(304)
        }
        res.writeHead(200, { 'Content-Type': 'application/json', ETag: revision })
        return res.end(json)
      }
      const importing = req.method === 'POST'
      if (!importing && req.method !== 'PUT') return end(405)
      if (req.headers['content-type'] !== (importing ? 'application/zip' : 'application/json') || req.headers['sec-fetch-site'] === 'cross-site') return end(403)
      const chunks = []
      let bytes = 0
      for await (const chunk of req) {
        bytes += chunk.length
        if (bytes > (importing ? MAX_PACKAGE : MAX_IMPORT_CHARACTERS * 3)) return end(413)
        chunks.push(chunk)
      }
      let imported
      if (importing) {
        try { imported = await decodePackage(Buffer.concat(chunks)) }
        catch { return end(400) }
      }
      const current = store.read()
      const before = parseCharts(current.json)
      const stale = req.headers['if-match'] !== current.revision
      let charts, json
      try {
        charts = imported ? [...before, imported.chart] : parseCharts(Buffer.concat(chunks).toString('utf8'))
        for (const chart of charts) {
          if (!/^[a-zA-Z0-9_-]{1,128}$/.test(chart.id)) return end(400)
          if (stale || chart === imported?.chart) continue
          const prior = before.find(item => item.id === chart.id)
          if (chart.timing?.duration !== prior?.timing?.duration) return end(400)
        }
        json = serializeCharts(charts)
      } catch { return end(400) }
      const revision = '"' + hash(json) + '"'
      if (current.json !== json) {
        if (stale) return end(412)
        store.save(current.entries, charts, imported)
        notify?.(revision)
      }
      res.setHeader('ETag', revision)
      if (imported) {
        res.setHeader('Content-Type', 'application/json')
        return res.end(json)
      }
      end(204)
    } catch (error) {
      console.error('Transcription request failed', error)
      end(500)
    }
  }
}
