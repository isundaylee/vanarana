import Dictation from './ear-training/Dictation'
import WaitingPractice from './ear-training/WaitingPractice'
import { QueueContext, queueHref, usePracticeQueue } from './ear-training/practiceQueueClient'
import { practiceQuery, readPractice } from './ear-training/practiceLinks'
import type { QuizResult } from './ear-training/results/schema'
import { Results, useResults } from './ear-training/results/useResults'
import HarmonyQuiz from './ear-training/HarmonyQuiz'
import ChordProgressions from './ear-training/ChordProgressions'
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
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
  if (hash.startsWith('#quizzes/queue/')) return 'queue'
  if (hash === '#quizzes/wait') return 'wait'
  if (hash === '#quizzes/practice-plan') return 'practice-plan'
  if (hash === '#quizzes/ear-training/easily-confused-progressions' ||
      hash === '#quizzes/ear-training/5-over-7-vs-7m7b5') return 'bass-seven'
  if (hash === '#transcription' || hash.startsWith('#transcription/')) return 'transcription'
  if (hash === '#ear-training' || hash === '#quizzes' || hash.startsWith('#quizzes/')) {
    return quizzes.find(entry => entry.href === hash)?.id ?? 'quizzes'
  }
  return 'chords'
}

function currentRoute(hash = window.location.hash) {
  const [path, query = ''] = hash.split(/\?(.*)/)
  const feature = currentFeature(path)
  return { feature, query, queueId: feature === 'queue' ? path.slice('#quizzes/queue/'.length) : '', practice: readPractice(feature, query), historyOnly: path === '#quizzes/history' }
}

export default function FeatureApp() {
  const [route, setRoute] = useState(() => currentRoute())
  const { feature, query, practice, historyOnly, queueId } = route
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
      if (window.scrollY && (next.feature === 'quizzes' || next.feature === 'queue' || next.feature === 'wait' ||
          event.oldURL?.endsWith('#quizzes') || (next.practice && event.oldURL?.endsWith('#quizzes/practice-plan')))) {
        window.scrollTo(0, 0)
      }
      setRoute(next)
      setVisited(previous => new Set([...previous, next.feature]))
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const inQuizzes = feature !== 'chords' && feature !== 'transcription'
  const results = useResults(inQuizzes)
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
      {feature === 'quizzes' && <QuizHub restart={restart} historyOnly={historyOnly} />}
      {inQuizzes && feature !== 'quizzes' && <QueuePage key={queueId} route={route} />}
    </Results.Provider>
    <div hidden={feature !== 'transcription'}>{visited.has('transcription') && <Transcription active={feature === 'transcription'} />}</div>
  </>
}

function QueuePage({ route }: { route: ReturnType<typeof currentRoute> }) {
  const queue = usePracticeQueue(route.queueId)
  const waiting = route.feature === 'wait'
  const first = queue.items[0]
  useEffect(() => {
    if (waiting && first && !queue.busy && !queue.error && window.location.hash === '#quizzes/wait') {
      // Back should return to the previous page instead of reopening the waiting screen.
      window.location.replace(queueHref(first))
    }
  }, [waiting, first, queue.busy, queue.error])
  const queued = useMemo(() => queue.active && currentRoute(queue.active.href), [queue.active])
  const exercise = route.feature === 'queue' ? queued : route
  return <QueueContext.Provider value={queue}>
    {waiting ? <WaitingPractice /> : route.feature === 'practice-plan' ? <Suspense fallback={<p className="quiz-sync" role="status">Loading practice plan…</p>}>
      <PracticePlan />
    </Suspense> : exercise ? <TrainingQuiz route={exercise} /> :
      <p className="quiz-sync" role="status">{queue.busy ? 'Loading exercise…' : <>
        {queue.error ? <>{queue.error} <button onClick={queue.refresh}>Retry</button></> : 'This exercise is no longer queued.'}
        {' '}<a href="#quizzes/practice-plan">Back to practice plan</a>
      </>}</p>}
  </QueueContext.Provider>
}

function TrainingQuiz({ route }: { route: ReturnType<typeof currentRoute> }) {
  const { feature, query, practice } = route
  return <>
    {(feature === 'my-mistakes' || feature === 'bass-seven') &&
      <MistakeQuiz initial={practice?.quizId === 'my-mistakes' ? practice.settings : undefined}
        key={feature + query} bassSeven={feature === 'bass-seven'} />}
    {(feature === 'chord-quality' || feature === 'bass-inversions' || feature === 'voice-separation' || feature === 'chromatic-solfege') &&
      <HarmonyQuiz key={feature + query} quizId={feature} explore={practice && 'explore' in practice && practice.explore}
        initial={practice?.quizId === feature ? practice.settings : undefined} />}
    {feature === 'dictation' && <Dictation key={query} initial={practice?.quizId === 'dictation' ? practice.settings : undefined}
      explore={practice?.quizId === 'dictation' && practice.explore} />}
    {feature === 'chord-progressions' && <ChordProgressions key={query} initial={practice?.quizId === 'chord-progressions' ? practice.settings : undefined} />}
    {feature === 'dominant-colors' && <DominantColors key={query} initial={practice?.quizId === 'dominant-colors' ? practice.settings : undefined} />}
  </>
}
