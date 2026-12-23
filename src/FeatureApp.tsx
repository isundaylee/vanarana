import { practiceQuery, readPractice } from './ear-training/practiceLinks'
import type { QuizResult } from './ear-training/results/schema'
import { Results, useResults } from './ear-training/results/useResults'
import HarmonyQuiz from './ear-training/HarmonyQuiz'
import ChordProgressions from './ear-training/ChordProgressions'
import { lazy, Suspense, useEffect, useState } from 'react'
import Chords from './App'
import './ear-training/ear-training.css'
import MistakeQuiz from './ear-training/MistakeQuiz'
import QuizHub from './QuizHub'
import Transcription from './transcription/Transcription'
import { quizCategories } from './ear-training/quizRegistry'
import DominantColors from './ear-training/DominantColors'
import './features.css'

const PracticePlan = lazy(() => import('./ear-training/PracticePlan'))
const quizzes = quizCategories.flatMap(category => category.quizzes)
const currentFeature = (hash: string) => {
  if (hash === '#quizzes/practice-plan') return 'practice-plan'
  if (hash === '#quizzes/ear-training/easily-confused-progressions' ||
      hash === '#quizzes/ear-training/5-over-7-vs-7m7b5') return 'bass-seven'
  if (hash === '#transcription' || hash.startsWith('#transcription/')) return 'transcription'
  if (hash === '#ear-training' || hash === '#quizzes' || hash.startsWith('#quizzes/')) {
    return quizzes.find(entry => entry.href === hash)?.id ?? 'quizzes'
  }
  return 'chords'
}

function currentRoute() {
  const [path, query = ''] = window.location.hash.split(/\?(.*)/)
  const feature = currentFeature(path)
  return { feature, query, practice: readPractice(feature, query) }
}

export default function FeatureApp() {
  const [{ feature, query, practice }, setRoute] = useState(currentRoute)
  function restart(result: QuizResult) {
    const quiz = quizzes.find(q => q.id === result.quizId)
    if (!quiz) return
    window.location.hash = quiz.href + practiceQuery(result)
    if (window.scrollY) window.scrollTo(0, 0)
  }
  const [visited, setVisited] = useState(() => new Set([feature]))
  useEffect(() => {
    const navigate = (event: HashChangeEvent) => {
      const next = currentRoute()
      if (next.practice && event.oldURL?.endsWith('#quizzes/practice-plan') && window.scrollY) window.scrollTo(0, 0)
      setRoute(next)
      setVisited(previous => new Set([...previous, next.feature]))
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const inQuizzes = feature !== 'chords' && feature !== 'transcription'
  const results = useResults(inQuizzes && feature !== 'practice-plan')
  return <>
    <nav className="feature-nav" aria-label="Features">
      <div className="feature-nav-inner">
        <a href="#chords" aria-current={feature === 'chords' ? 'page' : undefined}>Chords</a>
        <a href="#quizzes" aria-current={inQuizzes ? 'page' : undefined}>Quizzes</a>
        <a href="#transcription" aria-current={feature === 'transcription' ? 'page' : undefined}>Transcription</a>
      </div>
    </nav>
    <div hidden={feature !== 'chords'}>{visited.has('chords') && <Chords />}</div>
    <Results.Provider value={results}>
      {inQuizzes && results.status && <p className="quiz-sync" role="status">{results.status}</p>}
      {quizzes.some(q => q.id === feature) && new URLSearchParams(query).has('practice') && !practice &&
        <p className="quiz-sync" role="alert">Invalid practice link. Choose a setup to start.</p>}
      {feature === 'quizzes' && <QuizHub restart={restart} />}
      {visited.has('practice-plan') && <div hidden={feature !== 'practice-plan'}>
        <Suspense fallback={<p className="quiz-sync" role="status">Loading practice plan…</p>}>
          <PracticePlan />
        </Suspense>
      </div>}
      {(feature === 'my-mistakes' || feature === 'bass-seven') &&
        <MistakeQuiz initial={practice?.quizId === 'my-mistakes' ? practice.settings : undefined}
          key={feature + query} bassSeven={feature === 'bass-seven'} />}
      {(feature === 'chord-quality' || feature === 'bass-inversions' || feature === 'voice-separation') &&
        <HarmonyQuiz key={feature + query} quizId={feature} explore={practice?.quizId === 'voice-separation' && practice.explore}
          initial={practice?.quizId === feature ? practice.settings : undefined} />}
      {feature === 'chord-progressions' && <ChordProgressions key={query} initial={practice?.quizId === 'chord-progressions' ? practice.settings : undefined} />}
      {feature === 'dominant-colors' && <DominantColors key={query} initial={practice?.quizId === 'dominant-colors' ? practice.settings : undefined} />}
    </Results.Provider>
    <div hidden={feature !== 'transcription'}>{visited.has('transcription') && <Transcription active={feature === 'transcription'} />}</div>
  </>
}
