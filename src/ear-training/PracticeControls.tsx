import { shuffled } from './shuffle'

const modes = ['Explore', 'Practice', 'Listen'] as const
export type Mode = typeof modes[number]

export function ModePicker({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  return <div className="mistake-modes">
    {modes.map(m => <button key={m} aria-pressed={mode === m} onClick={() => onChange(m)}>{m}</button>)}
  </div>
}

type Progress = { round: unknown[]; index: number; answers: unknown[]; score: number }

export function RoundProgress({ session, loading, restart }: { session: Progress; loading: boolean; restart: () => void }) {
  const { round, index, answers, score } = session
  return <>
    <div className="ear-meta"><span>Question {index + 1} / {round.length}</span><span>{score} points</span>
      <button className="ear-text-button" disabled={loading} onClick={restart}>Restart</button>
    </div>
    <div className="ear-progress"><div style={{ width: (answers.length / round.length) * 100 + '%' }} /></div>
  </>
}

export function RoundResults<Q>({ session, restart, children }: {
  session: Progress & { missed: Q[] }; restart: (order?: Q[]) => void; children?: React.ReactNode
}) {
  const { round, missed, score } = session
  return <>
    <h2>Round complete</h2>
    <div className="ear-score">{score} / {round.length}</div>
    {children}
    {missed.length > 0 && <button className="ear-primary" onClick={() => restart(shuffled(missed))}>Practice missed questions ({missed.length})</button>}
    <button className="ear-primary ear-secondary" onClick={() => restart()}>New round</button>
  </>
}
