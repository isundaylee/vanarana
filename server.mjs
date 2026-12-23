import { quizApi } from './quiz-results.mjs'
import { createServer } from 'node:http'
import sirv from 'sirv'
import { transcriptionApi } from './library.mjs'

const server = createServer()
const quizzes = quizApi(undefined, server)
const api = transcriptionApi({ server })
const assets = sirv('dist', { etag: true })
server.on('request', (req, res) => api(req, res, () => quizzes(req, res, () => assets(req, res))))
  .listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1')
