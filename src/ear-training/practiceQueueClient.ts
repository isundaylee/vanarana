import { createContext, useCallback, useEffect, useRef, useState } from 'react'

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
  remove: (id: string) => void
  finish: () => void
}

export const queueHref = (item: Item) => '#quizzes/queue/' + item.id
export const QueueContext = createContext<Queue>({
  items: [], busy: false, error: '', append() {}, remove() {}, finish() {},
})

// The queue page is keyed by item ID. Keep its exercise mounted on completion
// so a refresh of the pending list never changes the question or score.
export function usePracticeQueue(id: string) {
  const [items, setItems] = useState<Item[]>([])
  const [active, setActive] = useState<Item>()
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const writing = useRef(false)
  const revision = useRef(0)
  const sync = useCallback(async (change?: Change) => {
    if (writing.current) return
    const request = ++revision.current
    if (change) {
      writing.current = true
      setBusy(true)
    }
    try {
      const response = await fetch('/api/quiz-results/queue', {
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
      setError('')
    } catch {
      if (request === revision.current) setError(change ? 'Couldn’t update the queue. Check your connection and retry.' : 'Couldn’t load the queue.')
    } finally {
      if (change) writing.current = false
      if (request === revision.current) setBusy(false)
    }
  }, [id])

  // Check for rounds added by the coach while the plan or score is open.
  const waiting = !id || (active && !items.some(item => item.id === id))
  useEffect(() => { queueMicrotask(() => void sync()) }, [sync])
  useEffect(() => {
    if (!waiting) return
    const refresh = () => { if (!document.hidden) void sync() }
    const timer = window.setInterval(refresh, 10000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [sync, waiting])

  return {
    items, busy, error, active, next: items.find(item => item.id !== id),
    append: (item: Drill) => sync({ action: 'append', items: [item] }),
    remove: (itemId: string) => sync({ action: 'remove', id: itemId }),
    finish: () => sync({ action: 'complete', id }),
    refresh: () => sync(),
  }
}
