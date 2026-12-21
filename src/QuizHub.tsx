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
  if (review) return <main><Review {...review} close={() => setReview(undefined)} /></main>
  return <main className="quiz-hub" aria-label="Quizzes">
    <div className="quiz-category-list">{quizCategories.map(category => <section key={category.id} aria-labelledby={`category-${category.id}`}>
      <h2 id={`category-${category.id}`}>{category.title}</h2>
      <div className="quiz-card-grid">{category.quizzes.map(quiz => {
        const attempts = history.results.filter(r => r.quizId === quiz.id)
        return <a className="quiz-card" href={quiz.href} key={quiz.id}>
          <h3>{quiz.title}<span aria-hidden="true">↗</span></h3>
          <small>{quiz.detail}</small>
          {!!attempts.length && <p>{summary(attempts)}</p>}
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
              <summary>{filter ? '' : (attempts.some(r => r.quizId !== attempts[0].quizId) ? 'Mixed review' : title(attempts[0])) + ' · '}{date(attempts[0])}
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
                <span>{filter ? name.split(' · ')[1] : name} · {attempts.length}×</span>
                <button onClick={() => practice(attempts, 'pair')}>Practice</button>
              </div>)}
            </>}
            <details><summary>Accuracy by skill</summary>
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
