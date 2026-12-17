import { createServer } from 'node:http'
import sirv from 'sirv'
import { transcriptionApi } from './library.mjs'

const api = transcriptionApi()
const assets = sirv('dist', { etag: true })
createServer((req, res) => api(req, res, () => assets(req, res)))
  .listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1')
