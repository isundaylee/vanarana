import { useContext, useMemo } from 'react'
import { Results } from './results/useResults'
import { orderedTracks } from './planOrder'
import './practice-plan.css'

type Drill = ReturnType<typeof orderedTracks>[number]['drills'][number]

function DrillLink({ drill }: { drill: Drill }) {
  return <a className={'plan-drill' + (drill.recommended ? ' plan-recommended' : '')} href={drill.href}>
    <span>
      <strong>{drill.name}</strong>
      {drill.recommended && <span className="plan-label">Recommended</span>}
      <small>{drill.recent && 'Recent · '}{drill.detail}</small>
    </span>
    <span aria-hidden="true">→</span>
  </a>
}

export default function PracticePlan() {
  const { history } = useContext(Results)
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
    <div className="plan-tracks">
      {practiceTracks.map(track => (
        <section className="plan-track" key={track.id} aria-labelledby={'plan-' + track.id}>
          <h2 id={'plan-' + track.id}>{track.title}</h2>
          <p>{track.cue}</p>
          <ul>
            {track.drills.map(drill => <li key={drill.href}><DrillLink drill={drill} /></li>)}
          </ul>
        </section>
      ))}
    </div>
  </main>
}
