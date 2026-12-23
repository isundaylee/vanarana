import { useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import PracticeQueue from './PracticeQueue'
import { QueueContext } from './practiceQueueClient'

type PageProps = {
  title: string
  controls?: ReactNode
  setup?: ReactNode
  shortcut?: ReactNode
  summary?: string
  back?: () => void
  children: ReactNode
}

export default function QuizPage({ title, controls, setup, summary, shortcut, back, children }: PageProps) {
  const queue = useContext(QueueContext)
  const [expanded, setExpanded] = useState(false)
  const id = useId()
  const toggle = useRef<HTMLButtonElement>(null)
  const page = useRef<HTMLElement>(null)
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const key = event.key === ' ' || event.code === 'Space' ? 'Space' : event.key
      const modeKey = /^[epl]$/i.test(key)
      if (!modeKey && !/^(Space|Enter|Backspace|[0-9=-])$/.test(key)) return
      const target = event.target instanceof window.HTMLElement ? event.target : null
      if (target?.isContentEditable || target?.closest('input, select, textarea, summary, a, [role="slider"]')) return
      // A click can leave focus on the mode picker or the previous answer.
      const focused = target?.closest('button')
      if (focused?.matches('.ear-reset-answer') && (key === 'Enter' || key === 'Space')) return
      if (!modeKey && key !== 'Backspace' && focused && !focused.matches('.quiz-activity [aria-keyshortcuts], .mistake-modes [aria-pressed=true]')) return
      const shortcut = modeKey ? key.toUpperCase() : key
      const control = page.current?.querySelector<HTMLElement>(`[aria-keyshortcuts="${shortcut}"]`)
      if (!control) return
      event.preventDefault()
      if (event.repeat || control.matches(':disabled, [aria-disabled="true"]')) return
      if (modeKey) control.focus({ preventScroll: true })
      control.click()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function closeSetup() {
    setExpanded(false)
    toggle.current?.focus()
  }
  return <main ref={page} className={'ear-training' + (setup ? '' : ' quiz-focused')}>
    <nav className="quiz-breadcrumb" aria-label="Quiz breadcrumb">
      {back ? <button className="ear-text-button" onClick={back}>← Back to history</button>
        : <><a href="#quizzes">← All quizzes</a><a href="#quizzes/practice-plan">Practice plan</a></>}
    </nav>
    <header className="quiz-heading"><h1>{title}</h1>{controls}</header>
    <div className="quiz-layout">
      {setup && <aside className="quiz-sidebar" aria-label="Quiz setup">
        <div className="quiz-setup">
          <button ref={toggle} className="setup-toggle" aria-expanded={expanded} aria-controls={id}
            onClick={() => setExpanded(!expanded)}>
            <strong>Setup</strong><span>{summary}</span>
          </button>
          <div id={id} className="setup-content">
            <h2>Setup</h2>
            {setup}
            <button className="setup-done" onClick={closeSetup}>Done</button>
          </div>
          {shortcut}
        </div>
        <PracticeQueue sidebar items={queue.items} activeId={queue.active?.id} remove={queue.remove} busy={queue.busy} />
        {queue.error && <p className="queue-error" role="alert">{queue.error}</p>}
      </aside>}
      <section className="quiz-activity">{children}</section>
    </div>
  </main>
}
