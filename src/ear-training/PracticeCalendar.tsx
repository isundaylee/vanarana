import { useLayoutEffect, useRef } from 'react'
import { calendarDays } from './practiceCalendarData'
import type { QuizResult } from './results/schema'
import './practice-calendar.css'

type Props = {
  results: QuizResult[]
  selected: string
  onSelect: (day: string) => void
}

const fullDate = new Intl.DateTimeFormat('en', { dateStyle: 'full' })
const month = new Intl.DateTimeFormat('en', { month: 'short' })
const levels = [0, 1, 12, 36, 72]
const thresholds = [...levels].reverse()

export default function PracticeCalendar({ results, selected, onSelect }: Props) {
  const { days, activeDays, total } = calendarDays(results, new Date())
  const scroller = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = scroller.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [])

  return <section className="practice-calendar" aria-label="Daily practice">
    <div className="calendar-summary">
      <strong>{total.toLocaleString()} {total === 1 ? 'answer' : 'answers'} · {activeDays} active {activeDays === 1 ? 'day' : 'days'} over 53 weeks</strong>
      <span className="calendar-legend">Less
        {levels.map(level => <i key={level} data-level={level} title={level ? level + '+ answers' : 'No answers'} />)}
        More
      </span>
    </div>
    <div className="calendar-chart">
      <div className="calendar-week" aria-hidden="true">
        {['', '', 'Mon', '', 'Wed', '', 'Fri', ''].map((label, i) => <span key={i}>{label}</span>)}
      </div>
      <div className="calendar-scroll" ref={scroller}>
        {days.map((start, i) => {
          if (i % 7) return null
          const sunday = new Date(start.key + 'T12:00')
          return <div className="calendar-week" key={start.key}>
            <span aria-hidden="true">{sunday.getDate() <= 7 && month.format(sunday)}</span>
            {days.slice(i, i + 7).map(({ key, count, correct, tracks }) => {
              const date = fullDate.format(new Date(key + 'T12:00'))
              const label = count
                ? `${date} · ${correct} of ${count} correct · ${tracks} ${tracks === 1 ? 'track' : 'tracks'}`
                : `${date} · No practice`
              return <button key={key} type="button" className="calendar-day" data-day={key}
                data-level={thresholds.find(level => count >= level)}
                title={label} aria-label={label} aria-pressed={selected === key} disabled={!count}
                onClick={() => onSelect(selected === key ? '' : key)} />
            })}
          </div>
        })}
      </div>
    </div>
    <div className="calendar-filter" aria-live="polite">
      {selected ? <>
        {fullDate.format(new Date(selected + 'T12:00'))}
        <button className="ear-text-button" type="button" onClick={() => onSelect('')}>Clear date</button>
      </> : 'Select a day to filter practice history.'}
    </div>
  </section>
}
