import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const root = process.env.VANARANA_ROOT || fileURLToPath(new URL('../../../../', import.meta.url))
const { validatePackage } = await import(pathToFileURL(resolve(root, 'src/transcription/package.ts')))
const { values, positionals } = parseArgs({ options: { server: { type: 'string' } }, allowPositionals: true })
if (positionals.length !== 1) throw Error('Usage: node validate.mjs transcription.zip [--server http://host:port]')
const body = readFileSync(positionals[0])
const { chart } = await validatePackage(body)
console.log(chart.name, chart.bars.length, 'bars,', chart.timing.duration, 'seconds,', chart.timing.title)
console.log('Package validated')
if (values.server) {
  const url = new URL('/api/transcriptions', values.server)
  const library = await fetch(url)
  const revision = library.headers.get('etag')
  if (!library.ok || !revision) throw Error('Cannot read the library revision.')
  const before = (await library.json()).charts
  const response = await fetch(url, {
    method: 'POST', body, redirect: 'error',
    headers: { 'If-Match': revision, 'Content-Type': 'application/zip' },
  })
  if (!response.ok) throw Error('Server rejected the package (HTTP ' + response.status + ').')
  const { charts } = await response.json()
  if (charts.length !== before.length + 1) throw Error('Check the library before retrying.')
  console.log('Imported copy:', url.href + '/' + charts.at(-1).id + '/package')
}
