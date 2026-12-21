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
        : id === 'dominant-colors' ? <>{[9, 18, 27].map(x => <circle key={x} cx={x} cy="14" r="8" />)}</>
          : <path d="M4 18v6m5-6v6m5-13v6m5-6v6m5-13v6m5-6v6" strokeWidth="3" />}
    </svg>
    <span>→</span>
  </div>
}

export default function QuizHub() {
  const { history } = useContext(Results)
  const [filter, setFilter] = useState('')
  const [review, setReview] = useState<ReviewPlan>()
  const [limit, setLimit] = useState(5)
  const rows = history.results.filter(r => !filter || r.quizId === filter).sort((a, b) => b.timestamp.localeCompare(a.timestamp))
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
    <div className="quiz-category-list">{quizCategories.map(category => <section key={category.id} aria-labelledby={`category-${category.id}`}>
      <h1 id={`category-${category.id}`}>{category.title}</h1>
      <div className="quiz-card-grid">{category.quizzes.map(quiz => {
        const attempts = history.results.filter(r => r.quizId === quiz.id)
        return <a className="quiz-card" href={quiz.href} key={quiz.id}>
          <QuizIcon id={quiz.id} />
          <h2>{quiz.title}</h2>
          <p>{quiz.detail}</p>
          {!!attempts.length && <small>{summary(attempts)}</small>}
        </a>
      })}</div>
    </section>)}
    <section className="quiz-history">
      <header><h2>Practice history</h2>
        <select aria-label="Filter quiz history" value={filter} onChange={e => { setFilter(e.target.value); setLimit(5) }}>
          <option value="">All quizzes</option>
          {quizzes.map(q => <option key={q.id} value={q.id}>{q.title}</option>)}
        </select>
      </header>
      {!rows.length ? <p>Graded answers will appear here as you practice.</p> : <>
        <p>{summary(rows)} · {sessions.length} {sessions.length === 1 ? 'round' : 'rounds'}</p>
        {!!missed.length && <div className="history-actions">
          <button onClick={() => practice(shuffled(missed.slice(0, 12)))}>Replay recent misses ({Math.min(12, missed.length)})</button>
          <button onClick={() => practice(adaptive(rows), 'adaptive')}>Practice weak spots</button>
          <small>Practice your lowest recent scores in new keys. Recordings keep their original pitch.</small>
        </div>}
        <div className="history-columns">
          <div><h3>Recent rounds</h3>
            {sessions.slice(0, limit).map(([id, attempts]) => <details key={id}>
              <summary>{attempts.some(r => r.quizId !== attempts[0].quizId) ? 'Mixed review' : title(attempts[0])}
                <small>{date(attempts[0])}</small>
                <small>{summary(attempts)}</small></summary>
              {attempts.slice().reverse().map(r => <div className="history-row" key={r.id}>
                <span>{r.correct ? '✓ ' + labels(r)[0] : labels(r).join(' → ')}
                  <small>{Math.round(r.score * 100)}% · {r.replayCount} replays · {(r.responseTimeMs / 1000).toFixed(1)}s</small>
                  {r.quizId === 'my-mistakes' && <small>{r.data.question.source.name} · Bar {r.data.question.source.bar}, slot {r.data.question.source.slot}</small>}
                </span>
                <button onClick={() => practice([r])}>Retry</button>
              </div>)}
            </details>)}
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
      {!!history.imports.length && (!filter || filter === 'my-mistakes') &&
        <small>Earlier My Mistakes totals count toward skill scores in that quiz. Individual answers were unavailable.</small>}
    </section></div>
  </main>
}
