import { firstSummary } from './results/analytics'
import type { useRecorder } from './results/useResults'
import { useContext } from 'react'
import { QueueContext } from './practiceQueueClient'
import QueuedNext from './QueuedNext'
import { shuffled } from './shuffle'

const modes = ['Explore', 'Practice', 'Listen'] as const
export type Mode = typeof modes[number]

export function ModePicker({ mode, onChange, allowListen = true }: { mode: Mode; allowListen?: boolean; onChange: (mode: Mode) => void }) {
  return <div className="mistake-modes" role="group" aria-label="Mode">
    {modes.filter(m => allowListen || m !== 'Listen').map(m => <button key={m} aria-keyshortcuts={m[0]} title={m + ' (' + m[0] + ')'}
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

type Recorder = ReturnType<typeof useRecorder>

export function JudgmentControls({ recorder, index, answered, loading, manualConfirm, reset }: {
  recorder: Recorder; index: number; answered: boolean; loading: boolean; manualConfirm?: boolean; reset: () => void
}) {
  const { heard, pending, measureFirst, toggleFirst } = recorder
  if (answered) return null
  if (!index && !heard) return <label className="first-judgment">
    <input type="checkbox" disabled={loading} checked={measureFirst} onChange={event => {
      toggleFirst(event.target.checked)
      event.target.blur()
    }} /> First judgment before replay
  </label>
  if (!measureFirst) return null
  if (!pending) return <p className="first-judgment">Give your first answer to unlock replay. Feedback waits for your final answer.</p>
  return <div className="first-judgment">
    <span role="status">First answer · {pending.label}. Replay or {manualConfirm ? 'submit your final answer.' : 'choose again to finish.'}</span>
    {!manualConfirm && <>
      <button className="ear-primary" aria-keyshortcuts="Enter" disabled={loading} onClick={() => pending.confirm(index)}>Confirm first answer</button>
      {pending.canReset && <ResetAnswerButton reset={reset} />}
    </>}
  </div>
}

export function RoundProgress({ session, loading, restart, manualConfirm }: {
  session: Progress & { recorder: Recorder; resetAnswer: () => void }; loading: boolean; restart: () => void; manualConfirm?: boolean
}) {
  const { round, index, answers, score } = session
  return <>
    <ProgressBar index={index} total={round.length} completed={answers.length} score={score + (score === 1 ? ' point' : ' points')}>
      <button className="ear-text-button" disabled={loading} onClick={restart}>Restart</button>
    </ProgressBar>
    <JudgmentControls recorder={session.recorder} index={index} loading={loading} answered={answers.length > index}
      manualConfirm={manualConfirm} reset={session.resetAnswer} />
  </>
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
  session: Progress & { recorder: Recorder; missed: Q[]; queueComplete: boolean }; restart: (order?: Q[]) => void; children?: React.ReactNode
}) {
  const { round, missed, score, queueComplete } = session
  const { active, busy } = useContext(QueueContext)
  const pending = queueComplete && busy
  const comparison = firstSummary(session.recorder.attempts)
  return <>
    <h2>Round complete</h2>
    <div className="ear-score">{score} / {round.length}</div>
    {comparison && <p>{comparison}</p>}
    {queueComplete && <QueuedNext />}
    {children}
    {missed.length > 0 && <button className="ear-primary" disabled={pending} onClick={() => restart(shuffled(missed))}>Practice missed questions ({missed.length})</button>}
    <NewRoundButton secondary={missed.length > 0} start={restart} enter={!active} disabled={pending} />
  </>
}
