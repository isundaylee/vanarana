import { watchRevisions } from '../watchRevisions'
import { createContext, useCallback, useEffect, useRef, useState } from 'react'

const endpoint = '/api/quiz-results/queue'

type Drill = { title: string; href: string }
type Item = Drill & { id: string }
type Change = { action: 'append'; items: Drill[] } | { action: 'remove' | 'complete'; id: string }
type Queue = {
  items: Item[]
  active?: Item
  next?: Item
  busy: boolean
  error: string
  append: (item: Drill) => void
  appendMany: (items: Drill[]) => void
  remove: (id: string) => void
  finish: () => void
}

export const queueHref = (item: Item) => '#quizzes/queue/' + item.id
export const QueueContext = createContext<Queue>({
  items: [], busy: false, error: '', append() {}, appendMany() {}, remove() {}, finish() {},
})

// The queue page is keyed by item ID. Keep its exercise mounted on completion
// so a refresh of the pending list never changes the question or score.
export function usePracticeQueue(id: string) {
  const [items, setItems] = useState<Item[]>([])
  const [active, setActive] = useState<Item>()
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const finishing = useRef(false)
  const writing = useRef(false)
  const revision = useRef(0)
  const refreshPending = useRef(false)
  const sync = useCallback(async function sync(change?: Change) {
    if (writing.current) {
      if (!change) refreshPending.current = true
      return
    }
    const request = ++revision.current
    if (change) {
      if (change.action === 'complete') finishing.current = true
      writing.current = true
      setBusy(true)
    }
    try {
      const response = await fetch(endpoint, {
        cache: 'no-store', signal: AbortSignal.timeout(10000),
        ...(change && { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(change), keepalive: true }),
      })
      if (!response.ok) throw Error()
      const data = await response.json()
      if (!Array.isArray(data.items)) throw Error()
      if (request !== revision.current) return
      const pending: Item[] = data.items
      setItems(pending)
      setActive(previous => previous ?? pending.find(item => item.id === id))
      // A refresh can succeed after a failed completion. Keep Retry visible
      // until the server confirms that this exercise left the queue.
      if (!pending.some(item => item.id === id)) finishing.current = false
      setError(finishing.current ? 'This exercise is still in the queue. Retry completion.' : '')
    } catch {
      if (request === revision.current) setError(change ? 'Couldn’t update the queue. Check your connection and retry.' : 'Couldn’t load the queue.')
    } finally {
      if (request === revision.current) setBusy(false)
      if (change) {
        writing.current = false
        if (refreshPending.current) {
          refreshPending.current = false
          void sync()
        }
      }
    }
  }, [id])

  useEffect(() => {
    queueMicrotask(() => void sync())
    return watchRevisions(endpoint, () => sync(), undefined, 1000)
  }, [sync])

  return {
    items, busy, error, active, next: items.find(item => item.id !== id),
    append: (item: Drill) => sync({ action: 'append', items: [item] }),
    appendMany: (items: Drill[]) => items.length && sync({ action: 'append', items }),
    remove: (itemId: string) => sync({ action: 'remove', id: itemId }),
    finish: () => sync({ action: 'complete', id }),
    refresh: () => sync(),
  }
}
