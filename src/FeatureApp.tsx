import type { QuizResult } from './ear-training/results/schema'
import { Results, useResults } from './ear-training/results/useResults'
import ChordProgressions from './ear-training/ChordProgressions'
import { useEffect, useState } from 'react'
import Chords from './App'
import './ear-training/ear-training.css'
import MistakeQuiz from './ear-training/MistakeQuiz'
import QuizHub from './QuizHub'
import Transcription from './transcription/Transcription'
import { quizCategories } from './ear-training/quizRegistry'
import DominantColors from './ear-training/DominantColors'
import './features.css'

const quizzes = quizCategories.flatMap(category => category.quizzes)
const currentFeature = () => {
  const hash = window.location.hash
  if (hash === '#quizzes/ear-training/easily-confused-progressions' ||
      hash === '#quizzes/ear-training/5-over-7-vs-7m7b5') return 'bass-seven'
  if (hash === '#transcription' || hash.startsWith('#transcription/')) return 'transcription'
  if (hash === '#ear-training' || hash === '#quizzes' || hash.startsWith('#quizzes/')) {
    return quizzes.find(entry => entry.href === hash)?.id ?? 'quizzes'
  }
  return 'chords'
}

export default function FeatureApp() {
  const [feature, setFeature] = useState(currentFeature)
  const [practice, setPractice] = useState<QuizResult>()
  function restart(result: QuizResult) {
    const quiz = quizzes.find(q => q.id === result.quizId)
    if (!quiz) return
    setPractice(result)
    window.location.hash = quiz.href
    if (window.scrollY) window.scrollTo(0, 0)
  }
  const [visited, setVisited] = useState(() => new Set([currentFeature()]))
  useEffect(() => {
    const navigate = () => {
      const next = currentFeature()
      setFeature(next)
      setPractice(previous => previous?.quizId === next ? previous : undefined)
      setVisited(previous => new Set([...previous, next]))
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const inQuizzes = feature !== 'chords' && feature !== 'transcription'
  const results = useResults(feature === 'dominant-colors' || feature === 'quizzes' || feature === 'my-mistakes' || feature === 'bass-seven')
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
      {feature === 'quizzes' && <QuizHub restart={restart} />}
      {(feature === 'my-mistakes' || feature === 'bass-seven') &&
        <MistakeQuiz initial={practice?.quizId === 'my-mistakes' ? practice.data.settings : undefined}
          key={feature} bassSeven={feature === 'bass-seven'} />}
      {feature === 'chord-progressions' && <ChordProgressions initial={practice?.quizId === 'chord-progressions' ? practice.data.settings : undefined} />}
      {feature === 'dominant-colors' && <DominantColors initial={practice?.quizId === 'dominant-colors' ? practice.data.settings : undefined} />}
    </Results.Provider>
    <div hidden={feature !== 'transcription'}>{visited.has('transcription') && <Transcription active={feature === 'transcription'} />}</div>
  </>
}
