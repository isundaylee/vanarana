import { watchRevisions } from '../../watchRevisions'
import { milestoneState } from '../milestones'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { empty, load, merge, newId, Outbox, type Submission } from './client'
import type { Answer, QuizResult } from './schema'

export function useResults(active: boolean) {
  const [outbox] = useState(() => new Outbox())
  const [history, setHistory] = useState(empty)
  const loading = useRef<Submission[] | null>(null)
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState(false)

  const flush = useCallback(async () => {
    await outbox.flush()
    setStatus(outbox.volatile.size ? 'Unsaved answers. Keep this tab open while we retry.'
      : outbox.pending.size ? 'Results saved in this browser. Retrying sync…' : '')
  }, [outbox])

  useEffect(() => {
    const pending = outbox.restore()
    if (pending.length) {
      queueMicrotask(() => setHistory(h => merge(h, pending)))
    }
    const controller = new AbortController()
    async function refresh() {
      if (outbox.pending.size) void flush()
      if (!active) return
      // A fresh snapshot removes answers undone in another tab. Overlay all
      // local writes pending or made during this GET, even if already flushed.
      const updates = [...outbox.pending.values()]
      loading.current = updates
      try {
        const remote = await load(controller.signal)
        if (!controller.signal.aborted && loading.current === updates) {
          setHistory(current => {
            const merged = merge(remote, updates)
            // A coach update can arrive while the larger history snapshot is loading.
            return (current.milestones?.revision ?? 0) > (remote.milestones?.revision ?? 0)
              ? { ...merged, milestones: current.milestones } : merged
          })
          setFailed(false)
        }
      } catch { if (!controller.signal.aborted && loading.current === updates) setFailed(true) }
      finally { if (loading.current === updates) loading.current = null }
    }
    queueMicrotask(() => { if (!controller.signal.aborted) void refresh() })
    window.addEventListener('online', refresh)
    window.addEventListener('focus', refresh)
    const timer = window.setInterval(() => { if (outbox.pending.size) void flush() }, 30000)
    return () => {
      controller.abort()
      window.removeEventListener('online', refresh)
      window.removeEventListener('focus', refresh)
      window.clearInterval(timer)
    }
  }, [active, outbox, flush])

  const hasMilestones = !!history.milestones
  useEffect(() => {
    if (!active || !hasMilestones) return
    const endpoint = '/api/quiz-results/milestones'
    return watchRevisions(endpoint, async signal => {
      const response = await fetch(endpoint, { signal, cache: 'no-store' })
      if (!response.ok) return
      const { revision, completed } = await response.json()
      const milestones = milestoneState.parse({ revision, completed })
      setHistory(h => (h.milestones?.revision ?? -1) < revision ? { ...h, milestones } : h)
    })
  }, [active, hasMilestones])

  function save(result: Submission) {
    outbox.add(result)
    loading.current?.push(result)
    setHistory(h => merge(h, [result]))
    void flush()
  }

  return { history, save, status: status || (failed ? 'Couldn’t load full quiz history.' : '') }
}

export const Results = createContext<ReturnType<typeof useResults>>({
  history: empty, status: '', save: () => {},
})

export function useRecorder() {
  const { save } = useContext(Results)
  const state = useRef({ sessionId: '', first: 0, plays: 0 })
  const last = useRef<{ result: QuizResult; plays: number; first: number } | null>(null)
  function played() {
    if (!state.current.plays++) state.current.first = performance.now()
  }
  function record(questionIndex: number, answer: Answer, retryOf?: string) {
    const current = state.current
    current.sessionId ||= newId()
    const result: QuizResult = {
      ...answer, version: 1, id: newId(), sessionId: current.sessionId, questionIndex,
      timestamp: new Date().toISOString(), correct: answer.score === 1, retryOf,
      replayCount: Math.max(0, current.plays - 1),
      responseTimeMs: current.plays ? Math.round(performance.now() - current.first) : 0,
    }
    save(result)
    last.current = { result, plays: current.plays, first: current.first }
    current.plays = 0
  }
  return {
    played, record,
    undo() {
      if (!last.current) return
      const { result, first, plays } = last.current
      const { id, sessionId, questionIndex, quizId } = result
      last.current = null
      state.current = { sessionId, first, plays }
      save({ id: newId(), undoOf: id, sessionId, questionIndex, quizId })
    },
    reset: () => { state.current = { sessionId: '', first: 0, plays: 0 }; last.current = null },
    next: () => { state.current.plays = 0; last.current = null },
  }
}
