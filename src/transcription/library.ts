import { mergeLibrary, type Choice, type Conflict } from './merge.ts'
import { parseCharts, serializeCharts, type Chart } from './model'

const url = '/api/transcriptions'
export type SaveStatus = 'saved' | 'saving' | 'failed' | 'conflict'

function revisionOf(response: Response) {
  const tag = response.headers.get('ETag')
  if (!response.ok || !tag) throw Error('Library unavailable')
  return tag
}

export async function loadLibrary(signal?: AbortSignal) {
  const response = await fetch(url, { signal, cache: 'no-store' })
  const revision = revisionOf(response)
  return { revision, charts: parseCharts(await response.text()) }
}

// Notifications only invalidate the snapshot. Always read through the same
// conditional HTTP endpoint, including on reconnect after a missed event.
export function watchLibrary(save: Autosave) {
  const controller = new AbortController()
  let socket: WebSocket | undefined
  let reconnect: number | undefined
  let delay = 1000
  let refreshing = false
  let requested = false
  const refresh = async () => {
    if (document.hidden || controller.signal.aborted) return
    requested = true
    if (refreshing) return
    refreshing = true
    try {
      while (requested && !controller.signal.aborted) {
        requested = false
        await save.refresh(controller.signal)
      }
    } catch {
      // Retry on the next focus, change or fallback poll.
    } finally {
      refreshing = false
    }
  }
  function connect() {
    if (!window.WebSocket || controller.signal.aborted) return
    const address = new URL(url + '/events', window.location.href)
    address.protocol = address.protocol === 'https:' ? 'wss:' : 'ws:'
    try {
      socket = new window.WebSocket(address)
    } catch {
      return // Some environments block WebSockets but allow HTTP.
    }
    socket.onopen = () => { delay = 1000; void refresh() }
    socket.onmessage = event => {
      if (event.data !== save.revision) void refresh()
    }
    socket.onclose = () => {
      if (controller.signal.aborted) return
      reconnect = window.setTimeout(connect, delay)
      delay = Math.min(30000, delay * 2)
    }
  }
  connect()
  const fallback = window.setInterval(() => {
    if (socket?.readyState !== 1) void refresh()
  }, 3000)
  const catchUp = window.setInterval(refresh, 60000)
  window.addEventListener('focus', refresh)
  document.addEventListener('visibilitychange', refresh)
  return () => {
    controller.abort()
    socket?.close()
    window.clearTimeout(reconnect)
    window.clearInterval(fallback)
    window.clearInterval(catchUp)
    window.removeEventListener('focus', refresh)
    document.removeEventListener('visibilitychange', refresh)
  }
}

type Snapshot = Awaited<ReturnType<typeof loadLibrary>>

// Each PUT is based on the last acknowledged snapshot. While it is in flight,
// pending always contains the latest local edits, including later keystrokes.
export class Autosave {
  private pending?: string
  private timer?: ReturnType<typeof setTimeout>
  private writing = false
  private deferred?: AbortSignal
  private importing = false
  private competing?: Snapshot
  private base: Snapshot
  private report: (status: SaveStatus, conflicts?: Conflict[]) => void
  private delay: number
  private onUpdate?: (charts: Chart[]) => void

  constructor(base: Snapshot, report: Autosave['report'], delay: number) {
    this.base = base
    this.report = report
    this.delay = delay
  }

  subscribe(listener: (charts: Chart[]) => void) {
    this.onUpdate = listener
    return () => { this.onUpdate = undefined }
  }

  get revision() { return this.base.revision }

  get dirty() { return this.writing || this.pending !== undefined }

  async refresh(signal: AbortSignal) {
    if (this.dirty || this.importing) {
      this.deferred = signal
      return
    }
    const base = this.base
    const response = await fetch(url, { signal, cache: 'no-store', headers: { 'If-None-Match': base.revision } })
    if (response.status === 304) return
    const revision = revisionOf(response)
    if (revision === base.revision) return
    const charts = parseCharts(await response.text())
    if (signal.aborted || this.base !== base || this.dirty || this.importing) return
    this.base = { revision, charts }
    this.onUpdate?.(charts)
  }

  private catchUp() {
    const signal = this.deferred
    this.deferred = undefined
    if (signal && !signal.aborted && !this.dirty) void this.refresh(signal).catch(() => {})
  }

  async importPackage(file: File) {
    if (this.dirty || this.importing) throw Error('Wait for your library to finish saving before importing.')
    this.importing = true
    try {
      let revision = this.base.revision
      for (let attempt = 0; attempt < 3; attempt++) {
        const response = await fetch(url, {
          method: 'POST', body: file,
          headers: { 'Content-Type': 'application/zip', 'If-Match': revision },
        })
        // Only retry an explicit rejection. A lost acknowledgement may mean
        // the server already added the recording.
        if (response.status === 412) {
          revision = (await loadLibrary()).revision
          continue
        }
        if (!response.ok) throw Error('Package rejected. Check the MP3, timing map and library size.')
        const charts = parseCharts(await response.text())
        this.base = { revision: revisionOf(response), charts }
        return charts
      }
      throw Error('Library still changing. Try importing again.')
    } finally {
      this.importing = false
    }
  }

  queue(charts: Chart[]) {
    this.pending = serializeCharts(charts)
    if (this.competing) {
      this.reconcile(this.competing)
      if (this.competing) return
      if (!this.pending) return this.report('saved')
    }
    this.report('saving')
    clearTimeout(this.timer)
    if (this.delay) this.timer = setTimeout(this.flush, this.delay)
    else void this.flush()
  }

  private reconcile(remote: Snapshot, choices: Choice[] = []) {
    const { charts, conflicts } = mergeLibrary(this.base.charts, parseCharts(this.pending!), remote.charts, choices)
    if (conflicts.length > choices.length) {
      this.competing = remote
      this.report('conflict', conflicts)
      return
    }
    const merged = serializeCharts(charts)
    this.base = remote
    this.competing = undefined
    this.pending = merged === serializeCharts(remote.charts) ? undefined : merged
    this.onUpdate?.(charts)
  }

  resolve(choices: Choice[]) {
    if (!this.competing) return
    this.reconcile(this.competing, choices)
    if (this.competing) return
    if (this.pending) return this.flush()
    this.report('saved')
    this.catchUp()
  }

  flush = async () => {
    clearTimeout(this.timer)
    if (this.writing || !this.pending || this.competing) return
    this.writing = true
    this.report('saving')
    try {
      let retries = 0
      while (this.pending) {
        const body: string = this.pending
        const response = await fetch(url, {
          method: 'PUT', body, keepalive: new Blob([body]).size < 64000,
          headers: { 'Content-Type': 'application/json', 'If-Match': this.base.revision },
        })
        if (response.status === 412) {
          if (++retries > 3) throw Error('Library still changing')
          this.reconcile(await loadLibrary())
          if (this.competing) return
        } else {
          this.base = { revision: revisionOf(response), charts: parseCharts(body) }
          if (this.pending === body) this.pending = undefined
          retries = 0
        }
      }
      this.report('saved')
    } catch {
      this.report('failed')
    } finally {
      this.writing = false
      this.catchUp()
    }
  }
}

export async function fetchRecording(id: string, signal?: AbortSignal) {
  const response = await fetch(url + '/' + encodeURIComponent(id) + '/audio', { signal })
  if (!response.ok) throw Error('The recording could not be loaded. Check the server audio file.')
  return response.arrayBuffer()
}
