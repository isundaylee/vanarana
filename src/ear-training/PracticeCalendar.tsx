import { useMemo, useState } from 'react'
import { stages, trackProgress } from './trackProgress'
import { practiceQuery } from './practiceLinks'
import { usePracticeQueue } from './practiceQueueClient'
import { groupBy, labels } from './results/analytics'
import { primaryTargets, queuedCounts } from './planOrder'
import { practiceWeek } from './practiceCalendarData'
import type { QuizResult } from './results/schema'
import './practice-calendar.css'

type Props = {
  results: QuizResult[]
  selected: string
  selectedTrack: string
  onSelect: (day: string, track: string) => void
}

const fullDate = new Intl.DateTimeFormat('en', { dateStyle: 'full' })
const weekday = new Intl.DateTimeFormat('en', { weekday: 'short' })
const thresholds = [72, 36, 12, 1, 0]

function ExerciseDetails({ rows, skill }: { rows: QuizResult[], skill: string }) {
  const queue = usePracticeQueue('')
  const latest = rows[0]
  const path = '#quizzes/ear-training/' + latest.quizId
  const href = path + practiceQuery(latest)
  const count = useMemo(() => queuedCounts(queue.items)(href), [queue.items, href])
  const mistakes = groupBy(rows.filter(row => !row.correct), row => labels(row).join(' → '))
  const skills = groupBy(rows, row => labels(row)[0])
  const tags = [...new Set(rows.flatMap(row => row.tags))]
  for (const tag of tags) {
    const answers = rows.filter(row => row.tags.includes(tag))
    if (answers.length < rows.length && !skills.some(([name]) => name === tag)) skills.push([tag, answers])
  }
  return <>
    <div className="progress-breakdown">
      <div>
        <strong>Common confusions</strong>
        {mistakes.length ? <>
          <small>Expected → your answer</small>
          {mistakes.map(([pair, attempts]) => <p key={pair}>{pair} <b>{attempts.length}×</b></p>)}
        </> : <p>No misses in these rounds.</p>}
      </div>
      <div>
        <strong>Accuracy by skill</strong>
        {skills.map(([name, answers]) => {
          const correct = answers.filter(row => row.correct).length
          return <p key={name}>{name} <b>{correct}/{answers.length} · {Math.round(100 * correct / answers.length)}%</b></p>
        })}
      </div>
    </div>
    <div className="progress-queue">
      <button className="ear-primary" type="button" disabled={queue.busy}
        aria-label={`Add ${skill} to queue`} onClick={() => queue.append({ title: skill, href })}>+ Queue</button>
      <span role="status">{count > 0 && `${count} queued`}</span>
      {queue.error && <span role="alert">{queue.error}</span>}
    </div>
  </>
}

export default function PracticeCalendar({ results, selected, selectedTrack, onSelect }: Props) {
  const { days, tracks } = practiceWeek(results, new Date())
  const progress = useMemo(() => trackProgress(results), [results])
  const [expanded, setExpanded] = useState<QuizResult['quizId']>()
  const detail = expanded && progress.get(expanded)
  const dates = days.map(day => new Date(day + 'T12:00'))

  return <section className="practice-calendar" aria-label="Weekly practice">
    <div className="calendar-summary">
      <strong>Graded answers · Last 7 days</strong>
      {selected && <button type="button" className="ear-text-button" onClick={() => onSelect('', '')}>Clear filter</button>}
    </div>
    <table aria-label="Graded answers by track and day, excluding retries">
      <thead>
        <tr>
          <th scope="col">Track</th>
          {dates.map((date, i) => (
            <th key={days[i]} scope="col" aria-current={i === days.length - 1 ? 'date' : undefined}>
              <time dateTime={days[i]} title={fullDate.format(date)}>
                {weekday.format(date)} <span>{date.getDate()}</span>
              </time>
            </th>
          ))}
          <th scope="col" className="calendar-progress">Target progress</th>
        </tr>
      </thead>
      <tbody>
        {tracks.map(({ id, title, counts }) => {
          const current = progress.get(id)
          const target = primaryTargets.get(id)!
          return <tr key={id}>
            <th scope="row">{title}</th>
            {counts.map((count, i) => {
              const pressed = selected === days[i] && selectedTrack === id
              const label = `${title} · ${fullDate.format(dates[i])} · ${count} ${count === 1 ? 'answer' : 'answers'}`
              return <td key={days[i]}>
                <button type="button" className="calendar-day" data-track={id} data-day={days[i]}
                  data-level={thresholds.find(level => count >= level)}
                  title={label} aria-label={label} aria-pressed={pressed} disabled={!count}
                  onClick={() => pressed ? onSelect('', '') : onSelect(days[i], id)}>
                  {count || ''}
                </button>
              </td>
            })}
            <td className="calendar-progress">
              {current ? <button type="button" className="progress-toggle" title={current.setup.title + " · " + current.setup.detail}
                aria-expanded={expanded === id} aria-controls="progress-detail"
                aria-label={`${title} · ${current.skill} · ${stages[current.stage]} · ${current.accuracy}% ${current.trend} · Progress details`}
                onClick={() => setExpanded(expanded === id ? undefined : id)}>
                <span className="progress-dots" aria-hidden="true">{stages.map((name, index) =>
                  <i key={name} data-filled={index <= current.stage} />)}</span>
                <span>{stages[current.stage]}</span>
                <strong>{current.accuracy}% {current.trend}</strong>
                <small>{current.skill}</small>
              </button> : <a className="target-start" href={target.href} title={target.detail}>
                Start target round →<small>{target.name}</small>
              </a>}
            </td>
          </tr>
        })}
      </tbody>
    </table>
    <div id="progress-detail" hidden={!detail}>
      {detail && <>
        <button className="ear-text-button" onClick={() => setExpanded(undefined)}>Close</button>
        <strong>{tracks.find(t => t.id === expanded)?.title} · {detail.setup.title}</strong>
        <p>{detail.setup.detail}</p>
        {detail.rounds.map((r, i) => <p key={r.end}>
          <b>{i ? 'Previous' : 'Latest'}</b> · {new Date(r.end).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
          {' · '}{r.correct}/8 · {r.median.toFixed(2)}s median · {r.replays} {r.replays === 1 ? 'replay' : 'replays'}
        </p>)}
        <ExerciseDetails rows={detail.rounds.flatMap(round => round.rows)} skill={detail.skill} />
        <details><summary>How progress is estimated</summary>
          <p>Only the last one or two complete rounds matching the primary target count toward progress. Other exercises still count in the calendar.
          Arrows compare the latest score with the previous one. Linked retries are excluded.</p>
          <ol>
            <li>Learning · Fewer than 6 correct in the latest round.</li>
            <li>Developing · At least 6 correct in the latest round.</li>
            <li>Reliable · At least 7 correct in each of two rounds.</li>
            <li>Fluent · Also within 5 seconds median and 4 replays per round.</li>
            <li>Retained · Two fluent rounds separated by at least 8 hours.</li>
          </ol>
        </details>
      </>}
    </div>
  </section>
}
