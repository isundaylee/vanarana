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

export default function PracticeCalendar({ results, selected, selectedTrack, onSelect }: Props) {
  const { days, tracks } = practiceWeek(results, new Date())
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
        </tr>
      </thead>
      <tbody>
        {tracks.map(({ id, title, counts }) => (
          <tr key={id}>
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
          </tr>
        ))}
      </tbody>
    </table>
  </section>
}
