import { useContext, useEffect, useMemo, useState } from 'react'
import { dayKey } from './practiceCalendarData'
import { QueueContext } from './practiceQueueClient'
import { pendingReviews, reviewSchedule, type Review } from './reviewSchedule'
import { Results } from './results/useResults'
import './practice-reviews.css'

const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' })

function ReviewLink({ review, today, queued, deferred }: {
  review: Review, today: string, queued: boolean, deferred: boolean
}) {
  const { append, busy } = useContext(QueueContext)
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
    {deferred && <div className="review-deferred">
      <small>Deferred · same track</small>
      <button type="button" className="queue-add" disabled={busy}
        aria-label={`Queue deferred review of ${review.name}`}
        onClick={() => append({ href: review.href, title: review.name })}>+ Queue</button>
    </div>}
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
  const list = (checks: Review[]) => <ul>{checks.map(review => {
    const inQueue = queued(review.href) > 0
    const deferred = review.due && !inQueue && !pending.some(item => item.href === review.href)
    return <ReviewLink key={review.href} review={review} today={today} queued={inQueue} deferred={deferred} />
  })}</ul>

  return <section className="practice-reviews" aria-labelledby="reviews-title">
    <div className="reviews-heading">
      <h2 id="reviews-title">Spaced review · {due.length} due</h2>
      {!!due.length && <button type="button" className="ear-primary" disabled={busy || !pending.length}
        onClick={() => appendMany(pending)}>
        {pending.length ? 'Queue due · ' + pending.length : 'All due tracks in queue'}
      </button>}
    </div>
    {due.length || upcoming.length ? <>
      <p>Queue due adds one check per track and skips tracks already queued. To extend an interval, take the first round of the day after 8 hours away from that track.</p>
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
