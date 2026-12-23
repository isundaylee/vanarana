import PreviousSetups from './ear-training/PreviousSetups'
import PracticeCalendar from './ear-training/PracticeCalendar'
import { dayKey } from './ear-training/practiceCalendarData'
import { describeSetup } from './ear-training/results/setups'
import { useContext, useState } from 'react'
import { quizCategories } from './ear-training/quizRegistry'
import { adaptive, groupBy, labels, summary } from './ear-training/results/analytics'
import Review, { type ReviewPlan } from './ear-training/results/Review'
import { Results } from './ear-training/results/useResults'
import type { QuizResult } from './ear-training/results/schema'
import { shuffled } from './ear-training/shuffle'

const quizzes = quizCategories.flatMap(c => c.quizzes)
const title = (r: QuizResult) => quizzes.find(q => q.id === r.quizId)?.title
const date = (r: QuizResult) => new Date(r.timestamp).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function QuizIcon({ id }: { id: string }) {
  return <div className="quiz-card-art" aria-hidden="true">
    <svg viewBox="0 0 36 28" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none">
      {id === 'my-mistakes' ? <path d="M3 10v8m6-13v18m6-15v12m6-17v22m6-17v12m6-9v6" />
        : id === 'chord-quality' ? <path d="M4 23h9M4 15h9M4 7h9M22 23h9M22 17h9M22 7h9" strokeWidth="4" />
        : id === 'bass-inversions' ? <path d="M4 5h6m5 0h6m5 0h6M4 11h6m5 0h6m5 0h6M4 24h6m5-3h6m5-3h6" strokeWidth="3" />
        : id === 'chromatic-solfege' ? <path d="M3 24h6v-5h6v-5h6V9h6V4h6" />
        : id === 'voice-separation' ? <path d="M3 11h8c7 0 8-7 15-7h7M3 17h8c7 0 8 7 15 7h7M3 14h30" />
        : id === 'dominant-colors' ? <>{[9, 18, 27].map(x => <circle key={x} cx={x} cy="14" r="8" />)}</>
          : <path d="M4 18v6m5-6v6m5-13v6m5-6v6m5-13v6m5-6v6" strokeWidth="3" />}
    </svg>
    <span>→</span>
  </div>
}

export default function QuizHub({ restart, historyOnly }: { restart: (result: QuizResult) => void; historyOnly?: boolean }) {
  const { history } = useContext(Results)
  const [filter, setFilter] = useState('')
  const [day, setDay] = useState('')
  const [review, setReview] = useState<ReviewPlan>()
  const [limit, setLimit] = useState(5)
  const rows = history.results.filter(r => (!filter || r.quizId === filter) &&
    (!day || (!r.retryOf && dayKey(new Date(r.timestamp)) === day)))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
  function selectDay(value: string, track: string) {
    setFilter(track)
    setDay(value)
    setLimit(5)
  }
  const missed = rows.filter(r => !r.correct)
  const sessions = groupBy(rows, r => r.sessionId).sort((a, b) => b[1][0].timestamp.localeCompare(a[1][0].timestamp))
  const confusions = groupBy(missed, r => title(r) + ' · ' + labels(r).join(' → '))
  const tags = new Set(rows.flatMap(r => r.tags))
  function practice(items: QuizResult[], mode: ReviewPlan['mode'] = 'exact') {
    setReview({ rows: items, mode })
    if (window.scrollY) window.scrollTo(0, 0)
  }
  if (review) return <Review {...review} close={() => setReview(undefined)} />
  return <main className="quiz-hub" aria-label="Quizzes">
    <div className="quiz-category-list">
    <nav className="quiz-breadcrumb hub-actions" aria-label="Practice">
      {historyOnly ? <a href="#quizzes">← All quizzes</a> :
        <button className="ear-text-button" onClick={() => {
          const catalog = document.getElementById('quiz-catalog')
          catalog?.focus({ preventScroll: true })
          catalog?.scrollIntoView()
        }}>Browse quizzes ↓</button>}
      <a href="#quizzes/practice-plan">Practice plan</a>
      <a className="play-queue" href="#quizzes/wait"><span aria-hidden="true">▶</span> Play practice queue</a>
    </nav>
    <section className="quiz-history">
      <header><h2>Practice history</h2>
        <select aria-label="Filter quiz history" value={filter} onChange={e => selectDay('', e.target.value)}>
          <option value="">All quizzes</option>
          {quizzes.map(q => <option key={q.id} value={q.id}>{q.title}</option>)}
        </select>
      </header>
      <PracticeCalendar results={history.results} selected={day} selectedTrack={filter} onSelect={selectDay} />
      {!rows.length ? <p>Graded answers will appear here as you practice.</p> : <>
        <p>{summary(rows)} · {sessions.length} {sessions.length === 1 ? 'round' : 'rounds'}</p>
        {!day && <PreviousSetups key={filter} filter={filter} start={restart} showQuiz={!filter} />}
        {!!missed.length && <div className="history-actions">
          <button onClick={() => practice(shuffled(missed.slice(0, 12)))}>Replay recent misses ({Math.min(12, missed.length)})</button>
          <button onClick={() => practice(adaptive(rows), 'adaptive')}>Practice weak spots</button>
          <small>Practice your lowest recent scores in new keys. Recordings keep their original pitch.</small>
        </div>}
        <div className="history-columns">
          <div><h3>Recent rounds</h3>
            {sessions.slice(0, limit).map(([id, attempts]) => {
              const latest = attempts[0]
              const setup = describeSetup(latest)
              const mixed = latest.retryOf && attempts.some(r => describeSetup(r)?.key !== setup?.key)
              return <div className="history-round" key={id}>
                {setup && !mixed && <button onClick={() => restart(latest)}>Practice again</button>}
                <details>
                  <summary>{mixed ? 'Mixed review' : title(latest)}
                    {setup && !mixed && <small>{setup.title} · {setup.detail}</small>}
                    <small>{date(latest)} · {summary(attempts)}</small>
                  </summary>
                  <ol className="history-answers">
                    {attempts.slice().sort((a, b) => a.questionIndex - b.questionIndex).map(r => <li key={r.id}>
                      <span>{r.correct ? '✓ ' + labels(r)[0] : '✗ ' + labels(r).join(' → ')}
                        {r.quizId === 'my-mistakes' && <small>{r.data.question.source.name} · Bar {r.data.question.source.bar}, slot {r.data.question.source.slot}</small>}
                      </span>
                      <small>{Math.round(r.score * 100)}% · {r.replayCount} {r.replayCount === 1 ? 'replay' : 'replays'} · {(r.responseTimeMs / 1000).toFixed(1)}s</small>
                    </li>)}
                  </ol>
                </details>
              </div>
            })}
            {sessions.length > limit && <button onClick={() => setLimit(limit + 10)}>Show older rounds</button>}
          </div>
          <div>
            {!!confusions.length && <>
              <h3>Common confusions</h3><small>Expected → your answer</small>
              {confusions.slice(0, 6).map(([name, attempts]) => <div className="history-row" key={name}>
                <span>{!filter && <small>{title(attempts[0])}</small>}
                  <strong>{labels(attempts[0]).join(' → ')}</strong> · {attempts.length}×</span>
                <button onClick={() => practice(attempts, 'pair')}>Practice</button>
              </div>)}
            </>}
            <details open={!confusions.length}><summary>Accuracy by skill</summary>
              {[...tags].sort().map(tag => <div className="history-row" key={tag}>
                <span>{tag}</span><span>{summary(rows.filter(r => r.tags.includes(tag)))}</span>
              </div>)}
            </details>
          </div>
        </div>
      </>}
      {!day && !!history.imports.length && (!filter || filter === 'my-mistakes') &&
        <small>Earlier My Mistakes totals count toward skill scores in that quiz. Individual answers were unavailable.</small>}
    </section>
    {!historyOnly && <div id="quiz-catalog" tabIndex={-1}>{quizCategories.map(category => <section key={category.id} aria-labelledby={`category-${category.id}`}>
      <header className="quiz-category-heading">
        <h1 id={`category-${category.id}`}>{category.title}</h1>
      </header>
      <div className="quiz-card-grid">{category.quizzes.map(quiz => {
        const attempts = history.results.filter(r => r.quizId === quiz.id)
        return <a className="quiz-card" href={quiz.href} key={quiz.id}>
          <QuizIcon id={quiz.id} />
          <h2>{quiz.title}</h2>
          <p>{quiz.detail}</p>
          {!!attempts.length && <small>{summary(attempts)}</small>}
        </a>
      })}</div>
    </section>)}</div>}
    </div>
  </main>
}
