import { useContext } from 'react'
import { QueueContext } from './practiceQueueClient'
import QuizPage from './QuizPage'
import './practice-queue.css'

export default function WaitingPractice() {
  const { error } = useContext(QueueContext)
  return <QuizPage title="Practice queue">
    <div className="waiting-practice">
      <svg width="56" height="16" viewBox="0 0 56 16" fill="currentColor" aria-hidden="true">
        <circle cx="8" cy="8" r="6" />
        <circle cx="28" cy="8" r="6" opacity=".55" />
        <circle cx="48" cy="8" r="6" opacity=".25" />
      </svg>
      <div className="queue-waiting" role="status">
        <h2>Waiting for the next exercise…</h2>
        {error ? <p className="queue-error">{error}</p>
          : <p>Stay on this page. Your next exercise will open automatically once it’s queued.</p>}
      </div>
      <a className="queue-cancel" href="#quizzes/practice-plan">Cancel</a>
    </div>
  </QuizPage>
}
