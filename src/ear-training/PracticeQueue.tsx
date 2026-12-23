import { useId, useState } from 'react'
import { practiceTracks } from './practicePlanData'
import { queueHref } from './practiceQueueClient'
import { quizCategories } from './quizRegistry'
import './practice-queue.css'

type Props = {
  items: { id: string, title: string, href: string }[]
  remove: (id: string) => void
  busy: boolean
  sidebar?: boolean
  activeId?: string
  waiting?: boolean
  onWaitChange?: (waiting: boolean) => void
}

const trackNames = new Map(quizCategories.flatMap(category => category.quizzes.map(quiz => [quiz.href, quiz.title] as const)))
const details = new Map(practiceTracks.flatMap(track => track.drills.map(drill => [drill.href, drill.detail] as const)))

export default function PracticeQueue({ items, remove, busy, sidebar, activeId, waiting, onWaitChange }: Props) {
  const [expanded, setExpanded] = useState(false)
  const contentId = useId()
  const active = items.find(item => item.id === activeId)
  const heading = `Practice queue · ${items.length}`
  const canWait = !sidebar && onWaitChange
  const hint = sidebar ? <a href="#quizzes/practice-plan">Add exercises from the practice plan</a>
    : 'Use + Queue below to add exercises in order. Add one again for another round.'
  return <section className="practice-queue" id="queue" aria-label="Practice queue" aria-busy={busy}>
    {sidebar && <button className="setup-toggle" aria-expanded={expanded} aria-controls={contentId}
      onClick={() => setExpanded(!expanded)}>
      <strong>{heading}</strong><span>{active ? `In progress · ${active.title}` : items[0]?.title}</span>
    </button>}
    <div id={contentId} className={sidebar ? 'setup-content' : undefined}>
      <h2 aria-live="polite">{heading}</h2>
      {!items.length ? <div className="queue-empty">
        <p role="status" className={canWait && waiting ? 'queue-waiting' : undefined}>
          {canWait && waiting ? 'Waiting for the next exercise… It will open automatically when added.'
            : busy ? 'Loading queue…' : hint}
        </p>
        {canWait && <button type="button" className={waiting ? 'queue-cancel' : 'queue-wait'}
          disabled={busy && !waiting} onClick={() => onWaitChange(!waiting)}>
          {waiting ? 'Cancel' : 'Wait for next exercise'}
        </button>}
      </div> :
        <ol>
          {items.map((item, i) => {
            const current = item.id === activeId
            const track = trackNames.get(item.href.split('?')[0])
            const detail = details.get(item.href)
            return <li key={item.id} aria-current={current ? 'step' : undefined}>
              <span className="queue-position" aria-hidden="true">{i + 1}</span>
              <div>
                {current && <span className="queue-current">In progress</span>}
                <strong>{item.title}</strong>
                <small>{[track, detail].filter(Boolean).join(' · ')}</small>
              </div>
              {!active && i === 0 && <a className="queue-start" href={busy ? undefined : queueHref(item)} aria-disabled={busy}>Start</a>}
              {!current && <button type="button" className="queue-remove" disabled={busy}
                aria-label={`Remove ${item.title} from queue`} title="Remove from queue" onClick={() => remove(item.id)}>×</button>}
            </li>
          })}
        </ol>}
    </div>
  </section>
}
