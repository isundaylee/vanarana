import { revisionFeed } from './revision-feed.mjs'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { changeMilestone, curriculum, initialMilestones, milestoneChange, milestoneState } from './src/ear-training/milestones.ts'
import { queueChange, queueSchema, updateQueue } from './practice-queue.mjs'
import { legacySchema, resultSchema, undoSchema } from './src/ear-training/results/schema.ts'

const quizzes = ['dominant-colors', 'chord-progressions', 'my-mistakes', 'chord-quality', 'bass-inversions', 'voice-separation', 'chromatic-solfege', 'dictation']
function read(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

function entries(directory) {
  return existsSync(directory) ? readdirSync(directory, { withFileTypes: true }) : []
}

function sessionPath(folder, day, id) {
  return join(folder, ...day.split('-'), id + '.json')
}

function indexSessions(folder) {
  const files = new Map()
  let dates = [folder]
  for (const pattern of [/^\d{4}$/, /^\d{2}$/, /^\d{2}$/]) {
    dates = dates.flatMap(parent => entries(parent)
      .filter(entry => entry.isDirectory() && pattern.test(entry.name))
      .map(entry => join(parent, entry.name)))
  }
  for (const date of dates) {
    for (const entry of entries(date)) {
      if (!entry.isFile() || !/^[a-f0-9]{32}\.json$/.test(entry.name)) continue
      const id = entry.name.slice(0, -5)
      if (files.has(id)) throw Error('Duplicate quiz session ' + id)
      files.set(id, relative(folder, date).split(sep).join('-'))
    }
  }
  return files
}

// The single server process serializes each read/modify/rename without yielding.
function append(file, value, legacy, beforeWrite) {
  const rows = existsSync(file) ? read(file) : []
  const previous = rows.find(row => row.id === value.id || (!legacy && row.questionIndex === value.questionIndex))
  if (previous) return isDeepStrictEqual(previous, value) ? 200 : 409
  rows.push(value)
  if (!legacy) rows.sort((a, b) => a.questionIndex - b.questionIndex)
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  beforeWrite?.()
  write(file, rows)
  return 201
}

// The coach can skip unrelated day folders. Publish the wider date range
// before writing the answer so a crash can only cause an extra lookup.
function extendDates(folder, sessionId, day, answered) {
  if (day === answered) return
  const path = join(folder, 'cross-date.json')
  const ranges = existsSync(path) ? read(path) : {}
  const { first, last } = ranges[sessionId] ?? { first: day, last: day }
  if (answered >= first && answered <= last) return
  ranges[sessionId] = { day, first: answered < first ? answered : first, last: answered > last ? answered : last }
  write(path, ranges)
}

function write(file, value) {
  const temp = file + '.' + randomUUID() + '.tmp'
  writeFileSync(temp, JSON.stringify(value, null, 2), { flag: 'wx', flush: true, mode: 0o600 })
  renameSync(temp, file)
}

/** @param {string} [directory] @param {import("node:events").EventEmitter | null} [server] */
export function quizApi(directory = process.env.VANARANA_QUIZ_DIR || join(homedir(), '.vanarana', 'quiz-results'), server) {
  const notify = server && revisionFeed(server, '/api/quiz-results/queue/events')
  const notifyMilestones = server && revisionFeed(server, '/api/quiz-results/milestones/events')
  const milestoneFile = join(directory, 'milestones.json')
  const coachFile = join(directory, '.coach-token')
  const milestones = () => existsSync(milestoneFile) ? milestoneState.parse(read(milestoneFile)) : initialMilestones
  const legacyFolder = join(directory, 'legacy')
  // Index paths once per quiz, including after restart. Only the first accepted
  // answer selects the UTC day, even when offline answers arrive out of order.
  const indexes = new Map()
  function sessions(quiz) {
    if (!indexes.has(quiz)) indexes.set(quiz, indexSessions(join(directory, quiz)))
    return indexes.get(quiz)
  }
  const queueFile = join(directory, 'practice-queue.json')
  const queue = () => existsSync(queueFile) ? queueSchema.parse(read(queueFile)) : { items: [] }
  return async (req, res, next) => {
    const [path, query] = req.url.split('?')
    const legacy = path === '/api/quiz-results/legacy'
    const undo = path === '/api/quiz-results/undo'
    const queued = path === '/api/quiz-results/queue'
    const coaching = path === '/api/quiz-results/milestones'
    if (!coaching && !legacy && !undo && !queued && path !== '/api/quiz-results') return next()
    res.setHeader('Cache-Control', 'no-store')
    const end = status => { res.statusCode = status; res.end() }
    try {
      if (coaching && req.method === 'GET') {
        res.setHeader('Content-Type', 'application/json')
        return res.end(JSON.stringify({ ...milestones(), curriculum }))
      }
      if (queued && req.method === 'GET') {
        res.setHeader('Content-Type', 'application/json')
        return res.end(JSON.stringify(queue()))
      }
      if (req.method === 'GET' && path === '/api/quiz-results') {
        const quiz = new URLSearchParams(query).get('quizId')
        if (quiz && !quizzes.includes(quiz)) return end(400)
        const results = (quiz ? [quiz] : quizzes).flatMap(id =>
          [...sessions(id)].flatMap(([key, day]) => read(sessionPath(join(directory, id), day, key))))
        const imports = !quiz || quiz === 'my-mistakes' ? entries(legacyFolder)
          .filter(entry => entry.isFile() && entry.name.endsWith('.json'))
          .flatMap(entry => read(join(legacyFolder, entry.name))) : []
        res.setHeader('Content-Type', 'application/json')
        return res.end(JSON.stringify({ results, imports, milestones: milestones() }))
      }
      if (req.method !== 'POST') return end(405)
      if (req.headers['content-type'] !== 'application/json' || req.headers['sec-fetch-site'] === 'cross-site') return end(403)
      if (coaching) {
        // Coach commands originate on the server host. Browser clients only read.
        if (req.headers.origin || req.socket.remoteAddress !== req.socket.localAddress || !existsSync(coachFile)) return end(403)
        const token = readFileSync(coachFile, 'utf8').trim()
        if (!token || req.headers.authorization !== 'Bearer ' + token) return end(403)
      }
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        if (size > 131072) return end(413)
        chunks.push(chunk)
      }
      let value
      try {
        const schema = coaching ? milestoneChange : queued ? queueChange : legacy ? legacySchema : undo ? undoSchema : resultSchema
        value = schema.parse(JSON.parse(Buffer.concat(chunks).toString()))
      }
      catch { return end(400) }
      if (coaching) {
        const updated = changeMilestone(milestones(), value, new Date().toISOString())
        if (!updated) return end(409)
        write(milestoneFile, updated)
        notifyMilestones?.(String(updated.revision))
        res.setHeader('Content-Type', 'application/json')
        return res.end(JSON.stringify({ ...updated, curriculum }))
      }
      if (queued) {
        const { items } = queue()
        const updated = updateQueue(items, value)
        if (updated.length !== items.length) {
          mkdirSync(directory, { recursive: true, mode: 0o700 })
          write(queueFile, { items: updated })
          notify?.('changed')
        }
        res.setHeader('Content-Type', 'application/json')
        return res.end(JSON.stringify({ items: updated }))
      }
      if (legacy) return end(append(join(legacyFolder, value.id + '.json'), value, true))
      const { quizId, sessionId, timestamp } = value
      const files = sessions(quizId)
      const folder = join(directory, quizId)
      // An undo can beat the original POST or its retry from another tab.
      // Remember the cancelled ID independently of the replacement answer.
      const cancelledFile = join(folder, 'undone', sessionId + '.json')
      const cancelled = existsSync(cancelledFile) ? read(cancelledFile) : {}
      if (undo) {
        const { undoOf, questionIndex } = value
        const day = files.get(sessionId)
        const file = day && sessionPath(folder, day, sessionId)
        const rows = file ? read(file) : []
        const row = rows.find(r => r.id === undoOf)
        if ((row && row.questionIndex !== questionIndex) ||
          (undoOf in cancelled && cancelled[undoOf] !== questionIndex)) return end(409)
        mkdirSync(dirname(cancelledFile), { recursive: true, mode: 0o700 })
        write(cancelledFile, { ...cancelled, [undoOf]: questionIndex })
        if (row) write(file, rows.filter(r => r.id !== undoOf))
        return end(200)
      }
      if (cancelled[value.id] === value.questionIndex) return end(200)
      const answered = timestamp.slice(0, 10)
      const day = files.get(sessionId) ?? answered
      const status = append(sessionPath(folder, day, sessionId), value, false,
        () => extendDates(folder, sessionId, day, answered))
      if (status === 201) files.set(sessionId, day)
      end(status)
    } catch (error) {
      console.error('Quiz results unavailable', error)
      end(500)
    }
  }
}
