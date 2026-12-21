import { useEffect, useState } from 'react'
import Chords from './App'
import EarTraining from './ear-training/EarTraining'
import MistakeQuiz from './ear-training/MistakeQuiz'
import QuizHub from './QuizHub'
import Transcription from './transcription/Transcription'
import { quizCategories } from './ear-training/quizRegistry'
import PianoQuizView from './ear-training/PianoQuizView'
import { pianoQuizzes } from './ear-training/pianoQuizzes'
import './features.css'

const quizzes = quizCategories.flatMap(category => category.quizzes)
const currentFeature = () => {
  const hash = window.location.hash
  if (hash === '#quizzes/ear-training/easily-confused-progressions') return '5-over-7-vs-7m7b5'
  if (hash === '#transcription' || hash.startsWith('#transcription/')) return 'transcription'
  const quiz = quizzes.find(entry => entry.href === hash)
  if (hash === '#ear-training' || quiz?.id === 'picardy-thirds') return 'ear-training'
  if (quiz && (quiz.id === 'my-mistakes' || pianoQuizzes[quiz.id])) return quiz.id
  if (hash === '#quizzes' || hash.startsWith('#quizzes/')) return 'quizzes'
  return 'chords'
}

export default function FeatureApp() {
  const [feature, setFeature] = useState(currentFeature)
  const [visited, setVisited] = useState(() => new Set([currentFeature()]))
  useEffect(() => {
    const navigate = () => {
      const next = currentFeature()
      setFeature(next)
      setVisited(previous => new Set([...previous, next]))
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const piano = quizzes.find(entry => entry.id === feature)
  return <>
    <nav className="feature-nav" aria-label="Features">
      <div className="feature-nav-inner">
        <a href="#chords" aria-current={feature === 'chords' ? 'page' : undefined}>Chords</a>
        <a href="#quizzes" aria-current={(feature === 'quizzes' || feature === 'ear-training' || piano) ? 'page' : undefined}>Quizzes</a>
        <a href="#transcription" aria-current={feature === 'transcription' ? 'page' : undefined}>Transcription</a>
      </div>
    </nav>
    <div hidden={feature !== 'chords'}>{visited.has('chords') && <Chords />}</div>
    {feature === 'quizzes' && <QuizHub />}
    {feature === 'my-mistakes' && <MistakeQuiz />}
    {piano && pianoQuizzes[piano.id] && <PianoQuizView key={piano.id} title={piano.title} quiz={pianoQuizzes[piano.id]} />}
    <div hidden={feature !== 'transcription'}>{visited.has('transcription') && <Transcription active={feature === 'transcription'} />}</div>
    <div hidden={feature !== 'ear-training'}>{visited.has('ear-training') && <>
      <nav className="quiz-breadcrumb" aria-label="Quiz breadcrumb"><a href="#quizzes">← All quizzes</a><span aria-hidden="true">/</span><span>Ear training</span><span aria-hidden="true">/</span><span aria-current="page">Picardy Thirds</span></nav>
      <EarTraining active={feature === 'ear-training'} />
    </>}</div>
  </>
}
