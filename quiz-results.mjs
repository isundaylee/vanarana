import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { legacySchema, resultSchema } from './src/ear-training/results/schema.ts'

const quizzes = ['dominant-colors', 'chord-progressions', 'my-mistakes']
function read(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

function list(directory) {
  if (!existsSync(directory)) return []
  return readdirSync(directory).filter(name => name.endsWith('.json')).flatMap(name => read(join(directory, name)))
}

// The single server process serializes each read/modify/rename without yielding.
function append(directory, value, legacy) {
  const folder = join(directory, legacy ? 'legacy' : value.quizId)
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const file = join(folder, (legacy ? value.id : value.sessionId) + '.json')
  const rows = existsSync(file) ? read(file) : []
  const previous = rows.find(row => row.id === value.id || (!legacy && row.questionIndex === value.questionIndex))
  if (previous) return isDeepStrictEqual(previous, value) ? 200 : 409
  rows.push(value)
  if (!legacy) rows.sort((a, b) => a.questionIndex - b.questionIndex)
  const temp = file + '.' + randomUUID() + '.tmp'
  writeFileSync(temp, JSON.stringify(rows, null, 2), { flag: 'wx', flush: true, mode: 0o600 })
  renameSync(temp, file)
  return 201
}

export function quizApi(directory = process.env.VANARANA_QUIZ_DIR || join(homedir(), '.vanarana', 'quiz-results')) {
  return async (req, res, next) => {
    const [path, query] = req.url.split('?')
    const legacy = path === '/api/quiz-results/legacy'
    if (!legacy && path !== '/api/quiz-results') return next()
    res.setHeader('Cache-Control', 'no-store')
    const end = status => { res.statusCode = status; res.end() }
    try {
      if (req.method === 'GET' && !legacy) {
        const quiz = new URLSearchParams(query).get('quizId')
        if (quiz && !quizzes.includes(quiz)) return end(400)
        const results = (quiz ? [quiz] : quizzes).flatMap(id => list(join(directory, id)))
        const imports = !quiz || quiz === 'my-mistakes' ? list(join(directory, 'legacy')) : []
        res.setHeader('Content-Type', 'application/json')
        return res.end(JSON.stringify({ results, imports }))
      }
      if (req.method !== 'POST') return end(405)
      if (req.headers['content-type'] !== 'application/json' || req.headers['sec-fetch-site'] === 'cross-site') return end(403)
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        if (size > 131072) return end(413)
        chunks.push(chunk)
      }
      let value
      try { value = (legacy ? legacySchema : resultSchema).parse(JSON.parse(Buffer.concat(chunks).toString())) }
      catch { return end(400) }
      end(append(directory, value, legacy))
    } catch (error) {
      console.error('Quiz results unavailable', error)
      end(500)
    }
  }
}
