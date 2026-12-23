import { practiceTracks } from './practicePlanData'
import { queueHref } from './practiceQueueClient'
import { quizCategories } from './quizRegistry'
import './practice-queue.css'

type Props = {
  items: { id: string, title: string, href: string }[]
  remove: (id: string) => void
  busy: boolean
}

const trackNames = new Map(quizCategories.flatMap(category => category.quizzes.map(quiz => [quiz.href, quiz.title] as const)))
const details = new Map(practiceTracks.flatMap(track => track.drills.map(drill => [drill.href, drill.detail] as const)))

export default function PracticeQueue({ items, remove, busy }: Props) {
  return <section className="practice-queue" id="queue" aria-labelledby="queue-title" aria-busy={busy}>
    <h2 id="queue-title" aria-live="polite">Practice queue · {items.length}</h2>
    {!items.length ? <p>{busy ? 'Loading queue…' : 'Use + Queue below to add exercises in order. Add one again for another round.'}</p> :
      <ol>
        {items.map((item, i) => {
          const track = trackNames.get(item.href.split('?')[0])
          const detail = details.get(item.href)
          return <li key={item.id}>
            <span className="queue-position" aria-hidden="true">{i + 1}</span>
            <div>
              <strong>{item.title}</strong>
              <small>{[track, detail].filter(Boolean).join(' · ')}</small>
            </div>
            {i === 0 && <a className="queue-start" href={busy ? undefined : queueHref(item)} aria-disabled={busy}>Start</a>}
            <button type="button" className="queue-remove" disabled={busy}
              aria-label={`Remove ${item.title} from queue`} title="Remove from queue" onClick={() => remove(item.id)}>×</button>
          </li>
        })}
      </ol>}
  </section>
}
