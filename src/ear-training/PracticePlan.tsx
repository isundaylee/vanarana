import { useContext, useMemo } from 'react'
import { Results } from './results/useResults'
import { orderedTracks, queuedCounts } from './planOrder'
import PracticeQueue from './PracticeQueue'
import PracticeReviews from './PracticeReviews'
import { QueueContext } from './practiceQueueClient'
import './practice-plan.css'

type Drill = ReturnType<typeof orderedTracks>[number]['drills'][number]

function DrillLink({ drill, queued }: { drill: Drill, queued: number }) {
  const { busy, append } = useContext(QueueContext)
  const primary = drill.step?.status === 'Active'
  const explore = new URLSearchParams(drill.href.split('?')[1]).get('mode') === 'explore'
  return <li>
    <a className={'plan-drill' + (primary ? ' plan-recommended' : '')} href={drill.href}>
      <span>
        <strong>{drill.name}</strong>
        {drill.step && <span className="plan-label" data-status={drill.step.status}>
          {primary ? 'Primary target' : drill.step.status}
        </span>}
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
  const practiceTracks = useMemo(() => orderedTracks(history.results, history.milestones), [history.results, history.milestones])
  const queued = useMemo(() => queuedCounts(items), [items])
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
    <PracticeQueue items={items} remove={remove} busy={busy} />
    {error && <p className="queue-error" role="alert">{error}</p>}
    <PracticeReviews queued={queued} />
    <p>Recording transfer · <a href="#quizzes/ear-training/my-mistakes?practice=Transfer&group=Different+bass">Bass</a>
      {' · '}<a href="#quizzes/ear-training/my-mistakes?practice=Transfer">Harmony</a> · Choose trusted recordings first.</p>
    <div className="plan-tracks">
      {practiceTracks.map(track => (
        <section className="plan-track" key={track.id} aria-labelledby={'plan-' + track.id}>
          <h2 id={'plan-' + track.id}>{track.title}</h2>
          <p>{track.cue}</p>
          <ul>
            {track.drills.map(drill => <DrillLink key={drill.href} drill={drill} queued={queued(drill.href)} />)}
          </ul>
        </section>
      ))}
    </div>
  </main>
}
