import { parseCharts } from '../src/transcription/model.ts'

export function mockLibrary(json) {
  const writes = []
  let revision = 0
  globalThis.fetch = async (url, options) => {
    if (url !== '/api/transcriptions') throw Error('Unexpected URL')
    if (options.method === 'PUT') {
      if (options.headers['If-Match'] !== String(revision)) return new Response(null, { status: 412 })
      json = options.body
      writes.push(parseCharts(json))
      revision++
    }
    return new Response(json, { headers: { ETag: String(revision) } })
  }
  return { writes, read: () => json }
}
