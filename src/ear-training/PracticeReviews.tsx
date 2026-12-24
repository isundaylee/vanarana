import { useContext, useEffect, useMemo, useState } from 'react'
import { dayKey } from './practiceCalendarData'
import { QueueContext } from './practiceQueueClient'
import { pendingReviews, reviewSchedule, type Review } from './reviewSchedule'
import { Results } from './results/useResults'
import './practice-reviews.css'

const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' })

function ReviewLink({ review, today, queued }: { review: Review, today: string, queued: boolean }) {
  const { dueOn, maintenance, last, reason, confusion } = review
  return <li>
    <a href={review.href}>
      <span>
        <small>{review.title} · {maintenance ? 'Maintenance' : 'Primary target'}{queued && ' · Queued'}</small>
        <strong>{review.name}</strong>
        <small>
          {last && <>{last.kind} {last.correct}/8 · {last.repeats > 0 && `+${last.repeats} repeats · `}</>}
          {reason}{confusion && ' · ' + confusion}
        </small>
      </span>
      {dueOn && <time dateTime={dueOn}>
        {dueOn === today ? 'Today' : (dueOn < today ? 'Due ' : '') + date.format(new Date(dueOn + 'T12:00'))}
      </time>}
    </a>
  </li>
}

export default function PracticeReviews({ queued }: { queued: (href: string) => number }) {
  const { history } = useContext(Results)
  const { items, busy, appendMany } = useContext(QueueContext)
  const [today, setToday] = useState(() => dayKey(new Date()))
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    const refresh = () => setToday(dayKey(new Date()))
    const timer = window.setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  const reviews = useMemo(() => reviewSchedule(history.results, history.milestones, today),
    [history.results, history.milestones, today])
  if (!history.milestones) return null
  const due = reviews.filter(r => r.due)
  const upcoming = reviews.filter(r => !r.due && r.dueOn)
  const pending = pendingReviews(due, items)
  const list = (checks: Review[]) => <ul>{checks.map(review =>
    <ReviewLink key={review.href} review={review} today={today} queued={queued(review.href) > 0} />)}</ul>

  return <section className="practice-reviews" aria-labelledby="reviews-title">
    <div className="reviews-heading">
      <h2 id="reviews-title">Spaced review · {due.length} due</h2>
      {!!due.length && <button type="button" className="ear-primary" disabled={busy || !pending.length}
        onClick={() => appendMany(pending)}>
        {pending.length ? 'Queue due · ' + pending.length : 'All due reviews queued'}
      </button>}
    </div>
    {due.length || upcoming.length ? <>
      <p>Try each check before warming up. Only the first complete round each day can extend the interval, after 8 hours away from that track.</p>
      {!!due.length && list(due)}
      {!!upcoming.length && <>
        <button type="button" className="ear-text-button" aria-expanded={expanded} aria-controls="next-reviews"
          onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Hide upcoming reviews' : 'Upcoming reviews · ' + upcoming.length}
        </button>
        <div id="next-reviews" hidden={!expanded}>{list(upcoming)}</div>
      </>}
    </> : <p>Finish a primary target round below to schedule its first review for tomorrow.</p>}
  </section>
}
