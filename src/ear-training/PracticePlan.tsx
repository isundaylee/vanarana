import { useContext, useEffect, useMemo, useState } from 'react'
import { Results } from './results/useResults'
import { orderedTracks } from './planOrder'
import PracticeQueue from './PracticeQueue'
import { QueueContext, queueHref } from './practiceQueueClient'
import './practice-plan.css'

type Drill = ReturnType<typeof orderedTracks>[number]['drills'][number]

function DrillLink({ drill }: { drill: Drill }) {
  const { items, busy, append } = useContext(QueueContext)
  const queued = items.filter(item => item.href === drill.href).length
  const explore = new URLSearchParams(drill.href.split('?')[1]).get('mode') === 'explore'
  return <li>
    <a className={'plan-drill' + (drill.recommended ? ' plan-recommended' : '')} href={drill.href}>
      <span>
        <strong>{drill.name}</strong>
        {drill.recommended && <span className="plan-label">Recommended</span>}
        <small>{drill.recent && 'Recent · '}{drill.detail}</small>
      </span>
      <span aria-hidden="true">→</span>
    </a>
    {!explore && <button className="queue-add" type="button" disabled={busy}
      aria-label={`Add ${drill.name} to queue`} onClick={() => append({ title: drill.name, href: drill.href })}>
      + Queue
      {!!queued && <span>{queued} queued</span>}
    </button>}
  </li>
}

export default function PracticePlan() {
  const { history } = useContext(Results)
  const { items, remove, busy, error } = useContext(QueueContext)
  const [waiting, setWaiting] = useState(false)
  const first = items[0]
  useEffect(() => {
    if (waiting && first && !busy && !error && window.location.hash.split('?')[0] === '#quizzes/practice-plan') {
      window.location.hash = queueHref(first)
    }
  }, [waiting, first, busy, error])
  const practiceTracks = useMemo(() => orderedTracks(history.results), [history.results])
  const exerciseCount = practiceTracks.reduce((total, track) => total + track.drills.length, 0)
  return <main className="ear-training practice-plan">
    <nav className="quiz-breadcrumb" aria-label="Quiz breadcrumb">
      <a href="#quizzes">← Quizzes</a>
    </nav>
    <header className="quiz-heading">
      <div>
        <h1>Practice plan</h1>
        <p>{exerciseCount} exercises across {practiceTracks.length} tracks</p>
      </div>
    </header>
    <PracticeQueue items={items} remove={remove} busy={busy} waiting={waiting} onWaitChange={setWaiting} />
    {error && <p className="queue-error" role="alert">{error}</p>}
    <div className="plan-tracks">
      {practiceTracks.map(track => (
        <section className="plan-track" key={track.id} aria-labelledby={'plan-' + track.id}>
          <h2 id={'plan-' + track.id}>{track.title}</h2>
          <p>{track.cue}</p>
          <ul>
            {track.drills.map(drill => <DrillLink key={drill.href} drill={drill} />)}
          </ul>
        </section>
      ))}
    </div>
  </main>
}
