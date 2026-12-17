import { parseCharts, serializeCharts, type Chart } from './model'

const url = '/api/transcriptions'
export type SaveStatus = 'saved' | 'saving' | 'failed' | 'conflict'

function revisionOf(response: Response) {
  const tag = response.headers.get('ETag')
  if (!response.ok || !tag) throw Error('Library unavailable')
  return tag
}

export async function loadLibrary(signal: AbortSignal) {
  const response = await fetch(url, { signal, cache: 'no-store' })
  const revision = revisionOf(response)
  return { revision, charts: parseCharts(await response.text()) }
}

// Only one write at a time. Edits during a request replace the queued snapshot.
export class Autosave {
  private pending?: string
  private timer?: ReturnType<typeof setTimeout>
  private writing = false
  private conflict = false
  private revision: string
  private report: (status: SaveStatus) => void
  private delay: number

  constructor(revision: string, report: (status: SaveStatus) => void, delay: number) {
    this.revision = revision
    this.report = report
    this.delay = delay
  }

  get dirty() { return this.writing || this.pending !== undefined }

  async importPackage(file: File) {
    if (this.dirty) throw Error('Wait for your library to finish saving before importing.')
    const response = await fetch(url, {
      method: 'POST', body: file,
      headers: { 'Content-Type': 'application/zip', 'If-Match': this.revision },
    })
    if (response.status === 412) throw Error('Library changed elsewhere. Reload before importing.')
    if (!response.ok) throw Error('Package rejected. Check the MP3, timing map and library size.')
    const charts = parseCharts(await response.text())
    this.revision = revisionOf(response)
    return charts
  }

  queue(charts: Chart[]) {
    this.pending = serializeCharts(charts)
    if (this.conflict) return
    this.report('saving')
    clearTimeout(this.timer)
    if (this.delay) this.timer = setTimeout(this.flush, this.delay)
    else void this.flush()
  }

  flush = async () => {
    clearTimeout(this.timer)
    if (this.writing || !this.pending || this.conflict) return
    this.writing = true
    this.report('saving')
    const body = this.pending
    this.pending = undefined
    try {
      const response = await fetch(url, {
        method: 'PUT', body, keepalive: new Blob([body]).size < 64000,
        headers: { 'Content-Type': 'application/json', 'If-Match': this.revision },
      })
      this.conflict = response.status === 412
      this.revision = revisionOf(response)
    } catch {
      this.pending ??= body
      this.report(this.conflict ? 'conflict' : 'failed')
      return
    } finally {
      this.writing = false
    }
    if (this.pending) void this.flush()
    else this.report('saved')
  }
}

export async function fetchRecording(id: string, signal?: AbortSignal) {
  const response = await fetch(url + '/' + encodeURIComponent(id) + '/audio', { signal })
  if (!response.ok) throw Error('The recording could not be loaded. Check the server audio file.')
  return response.arrayBuffer()
}
