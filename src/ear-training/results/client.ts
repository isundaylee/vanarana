import { favoriteKeys, legacySchema, resultSchema, undoSchema, type Legacy, type QuizResult, type Undo } from './schema'

const api = '/api/quiz-results'
const prefix = 'vanarana.pending.'
const migration = 'vanarana.mistakes.import'
export type Submission = QuizResult | Legacy | Undo
export type History = { results: QuizResult[]; imports: Legacy[] }
export const empty: History = { results: [], imports: [] }

// getRandomValues also works on HTTP LAN addresses.
export function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
}

export function merge(history: History, additions: Submission[]): History {
  const results = new Map(history.results.map(r => [r.id, r]))
  const imports = new Map(history.imports.map(r => [r.id, r]))
  for (const item of additions) {
    if ('history' in item) imports.set(item.id, item)
    else if ('undoOf' in item) results.delete(item.undoOf)
    else results.set(item.id, item)
  }
  return { results: [...results.values()], imports: [...imports.values()] }
}

export async function load(signal: AbortSignal): Promise<History & { favorites: string[] }> {
  const response = await fetch(api, { signal, cache: 'no-store' })
  if (!response.ok) throw Error()
  const { results, imports, favorites = [] } = await response.json()
  return { results: resultSchema.array().parse(results), imports: legacySchema.array().parse(imports), favorites: favoriteKeys.parse(favorites) }
}

export async function saveFavorite(key: string, favorite: boolean) {
  const response = await fetch(api + '/favorite', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key, favorite }), signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw Error()
  return favoriteKeys.parse(await response.json())
}

export class Outbox {
  pending = new Map<string, Submission>()
  volatile = new Set<string>()
  sending = new Set<string>()

  add(item: Submission) {
    this.pending.set(item.id, item)
    try { window.localStorage.setItem(prefix + item.id, JSON.stringify(item)) }
    catch { this.volatile.add(item.id) }
    if ('undoOf' in item) this.remove(item.undoOf)
  }

  private remove(id: string) {
    this.pending.delete(id)
    this.volatile.delete(id)
    try { window.localStorage.removeItem(prefix + id) }
    catch { /* Storage may be unavailable. */ }
  }

  restore() {
    try {
      const storage = window.localStorage
      for (const key of Object.keys(storage).filter(k => k.startsWith(prefix))) {
        try {
          const item = resultSchema.or(legacySchema).or(undoSchema).parse(JSON.parse(storage.getItem(key)!))
          this.pending.set(item.id, item)
        } catch { /* Leave unrecognized entries untouched. */ }
      }
      for (const item of this.pending.values()) {
        if ('undoOf' in item) this.remove(item.undoOf)
      }
      // Never overwrite or reinterpret old aggregate counts as individual attempts.
      const raw = storage.getItem('vanarana.mistakes.v1')
      if (raw && !storage.getItem(migration)) {
        const item = legacySchema.parse({ id: newId(), history: JSON.parse(raw) })
        storage.setItem(migration, item.id)
        this.add(item)
        if (this.volatile.has(item.id)) storage.removeItem(migration)
      }
    } catch { /* Storage or a legacy export may be unavailable. */ }
    return [...this.pending.values()]
  }

  private async send(item: Submission) {
    if (this.sending.has(item.id)) return
    this.sending.add(item.id)
    try {
      const response = await fetch(api + ('history' in item ? '/legacy' : 'undoOf' in item ? '/undo' : ''), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item), signal: AbortSignal.timeout(15000), keepalive: true,
      })
      if (response.status !== 201 && response.status !== 200) return
      this.remove(item.id)
    } catch { /* Retry on reconnect, reload or the next periodic flush. */ }
    finally { this.sending.delete(item.id) }
  }

  async flush() {
    // Finish cancellations before posting replacements for those same slots.
    const undos = [...this.pending.values()].filter(item => 'undoOf' in item)
    if (undos.length) await Promise.all(undos.map(item => this.send(item)))
    const pending = [...this.pending.values()]
    const blocked = pending.filter(item => 'undoOf' in item)
    await Promise.all(pending.map(item => {
      if ('undoOf' in item) return
      if ('sessionId' in item && blocked.some(undo => undo.sessionId === item.sessionId &&
        undo.questionIndex === item.questionIndex && undo.quizId === item.quizId)) return
      return this.send(item)
    }))
  }
}
