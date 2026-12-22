import { useContext, useMemo, useState } from 'react'
import { quizCategories } from './quizRegistry'
import type { QuizResult } from './results/schema'
import { describeSetup } from './results/setups'
import { Results } from './results/useResults'

const quizzes = quizCategories.flatMap(c => c.quizzes)

function previousSetups(results: QuizResult[], favorites: string[], filter: string) {
  const sessionsBySetup = new Map<string, Set<string>>()
  const starred = new Set(favorites)
  const setups = []
  for (const result of results.filter(r => !r.retryOf && (!filter || r.quizId === filter))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))) {
    const setup = describeSetup(result)
    if (!setup) continue
    const previous = sessionsBySetup.get(setup.key)
    if (previous) {
      previous.add(result.sessionId)
      continue
    }
    const sessions = new Set([result.sessionId])
    sessionsBySetup.set(setup.key, sessions)
    setups.push({ ...setup, sessions, favorite: starred.has(setup.key), result })
  }
  return setups.sort((a, b) => Number(b.favorite) - Number(a.favorite))
}

export default function PreviousSetups({ filter, start, showQuiz = false }: {
  filter: string; start: (result: QuizResult) => void; showQuiz?: boolean
}) {
  const { history, favorites, changeFavorite, savingFavorite, favoriteError } = useContext(Results)
  const [limit, setLimit] = useState(3)
  const setups = useMemo(() => previousSetups(history.results, favorites, filter), [history.results, favorites, filter])
  const visible = Math.max(limit, setups.filter(s => s.favorite).length)
  if (!setups.length) return null
  return <section className="dc-previous">
    <h3>Previous setups</h3>
    {favoriteError && <p role="alert">{favoriteError}</p>}
    {setups.slice(0, visible).map(setup => <div className="dc-setup-row" key={setup.key}>
      <button className="dc-restart" onClick={() => start(setup.result)}>
        {showQuiz && <span>{quizzes.find(q => q.id === setup.result.quizId)?.title}</span>}
        <strong>{setup.title}</strong>
        <span>{setup.detail}</span>
        <span>{setup.sessions.size} {setup.sessions.size === 1 ? 'round' : 'rounds'}</span>
      </button>
      <button className="dc-favorite" aria-pressed={setup.favorite} disabled={savingFavorite}
        aria-label={`Favorite ${setup.title} · ${setup.detail}`}
        title={setup.favorite ? 'Remove from favorites' : 'Add to favorites'}
        onClick={() => changeFavorite(setup.key, !setup.favorite)}>
        <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor"
          strokeWidth="1.7" strokeLinejoin="round" fill={setup.favorite ? 'currentColor' : 'none'}>
          <path d="M12 2 15 8.5 22 9.4 17 14.3 18.2 21.4 12 18 5.8 21.4 7 14.3 2 9.4 9 8.5Z" />
        </svg>
      </button>
    </div>)}
    {setups.length > visible && <button className="ear-text-button" onClick={() => setLimit(visible + 5)}>Show older setups</button>}
  </section>
}
