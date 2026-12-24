import { useContext } from 'react'
import { QueueContext } from './practiceQueueClient'
import { transferQuery } from './practiceLinks'
import { type Group, type defaultContext } from './mistakes'
import { transferTasks, type TransferSources } from './transfer'
import './transfer.css'

export function TransferOptions({ group, change, review, setReview }: {
  group: Group, change: (group: Group) => void, review: boolean, setReview: (review: boolean) => void
}) {
  return <>
    <h3>Identify</h3>
    <div className="mistake-groups" role="group" aria-label="Transfer task">
      {(['Different bass', 'Root pairs'] as const).map(task => <button type="button" key={task}
        aria-pressed={group === task} onClick={() => change(task)}>{transferTasks[task]}</button>)}
    </div>
    <h3>Passages</h3>
    <div className="mistake-groups" role="group" aria-label="Passages">
      <button type="button" aria-pressed={!review} onClick={() => setReview(false)}>Unseen</button>
      <button type="button" aria-pressed={review} onClick={() => setReview(true)}>Review</button>
    </div>
    <p>Unseen skips targets already graded in Recordings or Transfer. Review uses only those targets.</p>
  </>
}

export function TransferSetup({ library, sources, setSources, count, start, review, ready, group, padding }: {
  library: TransferSources, sources: string[], setSources: (sources: string[]) => void,
  count: number, start: () => void, review: boolean, ready: boolean,
  group: Group, padding: typeof defaultContext
}) {
  const queue = useContext(QueueContext)
  const bass = group === 'Different bass'
  const href = '#quizzes/ear-training/my-mistakes' + transferQuery({
    mode: 'Transfer', group, focus: '', sources, reviewSeen: review, padding,
  })
  const title = `Transfer · ${bass ? 'Bass' : 'Harmony'} · ${review ? 'Review' : 'Unseen'}`
  const tooLong = href.length > 2048
  if (!library.length) return <p>No timed references found. <a href="#transcription">Open Transcription</a> to check your library.</p>
  return <>
    <h2>{bass ? 'Hear the bass' : 'Identify the harmony'}</h2>
    <p>Listen to the marked passage and choose {bass ? 'the lowest note' : 'the matching chord'}. The answer follows the chart reference.</p>
    <h3>Choose recordings</h3>
    <p>Pick charts you trust. Leave externally sourced answers unchecked. Feedback can reveal references for unfinished bars.</p>
    <div className="transfer-sources" role="group" aria-label="Include recordings">
      {library.map(({ id, name, targets }) => <label key={id}>
        <input type="checkbox" checked={sources.includes(id)} onChange={event =>
          setSources(event.target.checked ? [...sources, id] : sources.filter(source => source !== id))} />
        <span>{name}</span><small>{targets.length} targets</small>
      </label>)}
    </div>
    {!ready ? <p>Waiting for practice history…</p> : !count && !!sources.length &&
      <p>{review ? 'No graded passages in these recordings yet.' : 'No unseen targets left. Choose another recording or switch to Review.'}</p>}
    <button type="button" className="ear-primary" disabled={!ready || !count} onClick={start}>
      Start {review ? 'review' : 'transfer'}{ready && count > 0 && ' · ' + Math.min(count, 8) + (count === 1 ? ' question' : ' questions')}
    </button>
    <button type="button" className="ear-primary ear-secondary"
      disabled={!ready || !count || queue.busy || tooLong} onClick={() => queue.append({ href, title })}>
      + Queue
    </button>
    {tooLong && <p>Choose fewer recordings to fit the queue link.</p>}
  </>
}
