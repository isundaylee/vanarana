import { useContext, useEffect, useRef } from 'react'
import { QueueContext, queueHref } from './practiceQueueClient'

export default function QueuedNext() {
  const { active, items, next, busy, error, finish } = useContext(QueueContext)
  const waiting = useRef(false)
  useEffect(() => {
    if (!active || busy || error || window.location.hash !== queueHref(active)) return
    // Before completion the current item can be the only item, with no next.
    // Wait for a confirmed empty queue before following a later addition.
    if (!items.length) waiting.current = true
    else if (waiting.current && next) {
      waiting.current = false
      window.location.hash = queueHref(next)
    }
  }, [active, items, next, busy, error])

  return <div className="queued-next listening-tip">
    {busy ? <span role="status">Updating queue…</span>
      : error ? <>
        <span role="alert">{error}</span>{' '}
        <button className="ear-text-button" onClick={finish}>Retry</button>
      </> : next ? <a className="ear-text-button" aria-keyshortcuts="Enter" href={queueHref(next)}>Next in queue · {next.title} →</a>
        : <a className="ear-text-button" href="#quizzes/practice-plan">Queue complete · Back to practice plan →</a>}
  </div>
}
