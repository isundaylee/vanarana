import { watchRevisions } from '../../watchRevisions'
import { milestoneState } from '../milestones'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { empty, load, merge, newId, Outbox, type Submission } from './client'
import { cueOffset } from './timing'
import { labels } from './analytics'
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

const preference = 'vanarana.earTraining.firstJudgment'
type Pending = {
  answer: Answer
  commit: () => void
  first: NonNullable<QuizResult['firstJudgment']>
}

export function useRecorder() {
  const { save } = useContext(Results)
  const [measureFirst, setMeasureFirst] = useState(() => {
    try { return window.localStorage.getItem(preference) === '1' } catch { return false }
  })
  const retryIds = useRef<(string | undefined)[]>([])
  const [attempts, setAttempts] = useState<QuizResult[]>([])
  const [pending, setPending] = useState<Pending>()
  const [plays, setPlays] = useState(0)
  const heard = plays > 0
  const state = useRef<{ sessionId: string; first: number; plays: number; offset?: number }>({ sessionId: '', first: 0, plays: 0 })
  const last = useRef<{ result: QuizResult; pending?: Pending; plays: number; first: number } | null>(null)

  function toggleFirst(enabled: boolean) {
    setMeasureFirst(enabled)
    try { window.localStorage.setItem(preference, enabled ? '1' : '0') } catch { /* Keep this session's setting. */ }
  }

  function played(offset?: number) {
    if (!state.current.plays++) {
      state.current.first = performance.now()
      state.current.offset = offset
    }
    setPlays(state.current.plays)
  }

  function record(questionIndex: number, answer: Answer, commit: () => void) {
    const current = state.current
    const responseTimeMs = current.plays ? Math.round(performance.now() - current.first) : 0
    const cueOffsetMs = current.offset ?? cueOffset(answer)
    const premature = responseTimeMs < cueOffsetMs
    const correct = answer.score === 1
    if (measureFirst && !pending && current.plays === 1) {
      const response = answer.quizId === 'my-mistakes' ? labels(answer)[1] : answer.data.response
      setPending({ answer, commit, first: { response, correct, responseTimeMs, premature } })
      return
    }

    current.sessionId ||= newId()
    const result: QuizResult = {
      ...answer, version: 1, id: newId(), sessionId: current.sessionId, questionIndex,
      retryOf: retryIds.current[questionIndex],
      timestamp: new Date().toISOString(), correct, cueOffsetMs, responseTimeMs, premature,
      replayCount: Math.max(0, current.plays - 1),
      ...(pending && { firstJudgment: pending.first }),
    }
    save(result)
    setAttempts(rows => [...rows, result])
    last.current = { result, pending, plays: current.plays, first: current.first }
    setPending(undefined)
    commit()
  }

  function next() {
    setPending(undefined)
    setPlays(0)
    state.current.plays = 0
    last.current = null
  }

  return {
    played, record, heard, attempts, measureFirst, toggleFirst, next,
    replayLocked: measureFirst && heard && !pending,
    pending: pending && {
      canReset: plays === 1,
      label: labels(pending.answer)[1],
      confirm: (index: number) => record(index, pending.answer, pending.commit),
    },
    undo() {
      // A replay makes it impossible to collect a new first hearing.
      if (!last.current) {
        if (state.current.plays === 1) setPending(undefined)
        return
      }
      const { result, first, plays, pending } = last.current
      setPending(pending)
      setPlays(plays)
      const { id, sessionId, questionIndex, quizId } = result
      last.current = null
      state.current = { sessionId, first, plays, offset: result.cueOffsetMs }
      setAttempts(rows => rows.filter(row => row.id !== id))
      save({ id: newId(), undoOf: id, sessionId, questionIndex, quizId })
    },
    reset(retries: (string | undefined)[] = []) {
      next()
      setAttempts([])
      retryIds.current = retries
      state.current.sessionId = ''
    },
  }
}
