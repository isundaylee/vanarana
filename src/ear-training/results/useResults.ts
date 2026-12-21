import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { empty, load, merge, newId, Outbox } from './client'
import type { Answer, QuizResult } from './schema'

export function useResults(active: boolean) {
  const [outbox] = useState(() => new Outbox())
  const [history, setHistory] = useState(empty)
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
      try {
        const remote = await load(controller.signal)
        if (!controller.signal.aborted) {
          setHistory(h => merge(h, [...remote.results, ...remote.imports]))
          setFailed(false)
        }
      } catch { if (!controller.signal.aborted) setFailed(true) }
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

  function save(result: QuizResult) {
    outbox.add(result)
    setHistory(h => merge(h, [result]))
    void flush()
  }

  return { history, save, status: status || (failed ? 'Couldn’t load full quiz history.' : '') }
}

export const Results = createContext<ReturnType<typeof useResults>>({ history: empty, status: '', save: () => {} })

export function useRecorder() {
  const { save } = useContext(Results)
  const state = useRef({ sessionId: '', first: 0, plays: 0 })
  function played() {
    if (!state.current.plays++) state.current.first = performance.now()
  }
  function record(questionIndex: number, answer: Answer, retryOf?: string) {
    const current = state.current
    current.sessionId ||= newId()
    save({
      ...answer, version: 1, id: newId(), sessionId: current.sessionId, questionIndex,
      timestamp: new Date().toISOString(), correct: answer.score === 1, retryOf,
      replayCount: Math.max(0, current.plays - 1),
      responseTimeMs: current.plays ? Math.round(performance.now() - current.first) : 0,
    })
    current.plays = 0
  }
  return {
    played, record,
    reset: () => { state.current = { sessionId: '', first: 0, plays: 0 } },
    next: () => { state.current.plays = 0 },
  }
}
