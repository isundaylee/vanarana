import { useRef, useState } from 'react'
import { practiceTracks } from './practicePlanData'
import './practice-plan.css'

type Drill = (typeof practiceTracks)[number]['drills'][number]
const exerciseCount = practiceTracks.reduce((total, track) => total + track.drills.length, 0)

function DrillLink({ drill }: { drill: Drill }) {
  return <a className={'plan-drill' + (drill.recommended ? ' plan-recommended' : '')} href={drill.href}>
    <span>
      {drill.recommended && <span className="plan-label">Recommended</span>}
      <strong>{drill.name}</strong>
      <small>{drill.detail}</small>
    </span>
    <span aria-hidden="true">→</span>
  </a>
}

export default function PracticePlan() {
  const tracks = useRef<HTMLDivElement>(null)
  const [allOpen, setAllOpen] = useState(false)

  function toggleAll() {
    tracks.current?.querySelectorAll('details').forEach(group => { group.open = !allOpen })
    setAllOpen(!allOpen)
  }

  return <main className="ear-training practice-plan">
    <nav className="quiz-breadcrumb" aria-label="Quiz breadcrumb">
      <a href="#quizzes">← Quizzes</a>
    </nav>
    <header className="quiz-heading">
      <div>
        <h1>Practice plan</h1>
        <p>{exerciseCount} exercises across {practiceTracks.length} tracks</p>
      </div>
      <button className="ear-text-button" onClick={toggleAll}>
        {allOpen ? 'Show recommended only' : 'Show all exercises'}
      </button>
    </header>
    <div className="plan-tracks" ref={tracks}>
      {practiceTracks.map(track => {
        const recommended = track.drills.find(drill => drill.recommended)
        const others = track.drills.filter(drill => drill !== recommended)
        return <section className="plan-track" key={track.id} aria-labelledby={'plan-' + track.id}>
          <div className="plan-overview">
            <div>
              <h2 id={'plan-' + track.id}>{track.title}</h2>
              <p>{track.cue}</p>
            </div>
            {recommended && <DrillLink drill={recommended} />}
          </div>
          {!!others.length && <details onToggle={() => setAllOpen(!tracks.current?.querySelector('details:not([open])'))}>
            <summary>{others.length} {recommended && 'more '}{others.length === 1 ? 'exercise' : 'exercises'}</summary>
            <ul>
              {others.map(drill => <li key={drill.href}><DrillLink drill={drill} /></li>)}
            </ul>
          </details>}
        </section>
      })}
    </div>
  </main>
}
