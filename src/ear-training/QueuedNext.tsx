import { useContext } from 'react'
import { QueueContext, queueHref } from './practiceQueueClient'

export default function QueuedNext() {
  const { next, busy, error, finish } = useContext(QueueContext)
  return <div className="queued-next listening-tip">
    {busy ? <span role="status">Updating queue…</span>
      : error ? <>
        <span role="alert">{error}</span>{' '}
        <button className="ear-text-button" onClick={finish}>Retry</button>
      </> : next ? <a className="ear-text-button" aria-keyshortcuts="Enter" href={queueHref(next)}>Next in queue · {next.title} →</a>
        : <a className="ear-text-button" href="#quizzes/practice-plan">Queue complete · Back to practice plan →</a>}
  </div>
}
