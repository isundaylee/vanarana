import { useContext } from 'react'
import { QueueContext } from './practiceQueueClient'
import QueuedNext from './QueuedNext'
import { shuffled } from './shuffle'

const modes = ['Explore', 'Practice', 'Listen'] as const
export type Mode = typeof modes[number]

export function ModePicker({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  return <div className="mistake-modes" role="group" aria-label="Mode">
    {modes.map(m => <button key={m} aria-keyshortcuts={m[0]} title={m + ' (' + m[0] + ')'}
      aria-pressed={mode === m} onClick={() => onChange(m)}>{m}</button>)}
  </div>
}

export function ProgressBar({ index, total, completed, score, children }: {
  index: number; total: number; completed: number; score: string; children?: React.ReactNode
}) {
  return <>
    <div className="ear-meta">
      <span>Question {index + 1} / {total}</span><span>{score}</span>{children}
    </div>
    <div className="ear-progress"><div style={{ width: (completed / total) * 100 + '%' }} /></div>
  </>
}

type Progress = { round: unknown[]; index: number; answers: unknown[]; score: number }

export function RoundProgress({ session, loading, restart }: { session: Progress; loading: boolean; restart: () => void }) {
  const { round, index, answers, score } = session
  return <ProgressBar index={index} total={round.length} completed={answers.length} score={score + (score === 1 ? ' point' : ' points')}>
    <button className="ear-text-button" disabled={loading} onClick={restart}>Restart</button>
  </ProgressBar>
}

export function NewRoundButton({ start, secondary = false, enter = true, disabled = false }: {
  start: () => void; secondary?: boolean; enter?: boolean; disabled?: boolean
}) {
  return <button className={secondary ? 'ear-primary ear-secondary' : 'ear-primary'}
    aria-keyshortcuts={enter ? 'Enter' : undefined} disabled={disabled} onClick={() => start()}>New round</button>
}

export function ResetAnswerButton({ reset }: { reset: () => void }) {
  return <button className="ear-text-button ear-reset-answer" aria-keyshortcuts="Backspace"
    onClick={reset}>Reset answer</button>
}

export function RoundResults<Q>({ session, restart, children }: {
  session: Progress & { missed: Q[]; queueComplete: boolean }; restart: (order?: Q[]) => void; children?: React.ReactNode
}) {
  const { round, missed, score, queueComplete } = session
  const { next, busy, error } = useContext(QueueContext)
  const pending = queueComplete && busy
  const enterStartsRound = !queueComplete || (!busy && !error && !next)
  return <>
    <h2>Round complete</h2>
    <div className="ear-score">{score} / {round.length}</div>
    {queueComplete && <QueuedNext />}
    {children}
    {missed.length > 0 && <button className="ear-primary" disabled={pending} onClick={() => restart(shuffled(missed))}>Practice missed questions ({missed.length})</button>}
    <NewRoundButton secondary={missed.length > 0} start={restart} enter={enterStartsRound} disabled={pending} />
  </>
}
