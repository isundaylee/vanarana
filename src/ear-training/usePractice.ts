import type { Answer } from './results/schema'
import { useRecorder } from './results/useResults'
import { QueueContext } from './practiceQueueClient'
import { useContext, useEffect, useEffectEvent, useRef, useState } from 'react'
import { samples, type Instrument } from '../data/samples'
import { ChordPlayer } from '../transcription/player'

export function useAutoAdvance(enabled: boolean, advance: () => void, delayMs = 750) {
  const next = useEffectEvent(advance)
  useEffect(() => {
    if (!enabled) return
    const timer = setTimeout(next, delayMs)
    return () => clearTimeout(timer)
  }, [enabled, delayMs])
}

type RoundControls<Q> = {
  initialSetup: boolean
  mode: string
  onAdvance: (question: Q | undefined) => void
  onResetAnswer: () => void
  loading?: boolean
  delayMs?: number
}

export function useRound<Q, A>(generate: () => Q[], grade: (question: Q, answer: A) => number,
  { initialSetup, mode, onAdvance, onResetAnswer, loading, delayMs }: RoundControls<Q>) {
  const recorder = useRecorder()
  const [round, setRound] = useState(generate)
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<A[]>([])
  const scores = answers.map((answer, i) => grade(round[i], answer))
  const score = Number(scores.reduce((sum, n) => sum + n, 0).toFixed(2))
  const missed = round.filter((_, i) => scores[i] < 1)

  // Only the original, unmodified round may consume a queue entry. Wait
  // for the final advance so the last answer can still be corrected.
  const { active, finish, busy } = useContext(QueueContext)
  const [eligible, setEligible] = useState(initialSetup)
  const finished = useRef(false)
  const queueComplete = eligible && initialSetup && !!active && index === round.length && answers.length === round.length
  useEffect(() => {
    if (!queueComplete || busy || finished.current) return
    finished.current = true
    finish()
  }, [queueComplete, busy, finish])

  function start(order = generate()) {
    setEligible(false)
    // Missed questions reuse the prompt objects in shuffled order. A fresh
    // round generates new objects, even when the notes happen to match.
    recorder.reset(order.map(prompt => recorder.attempts[round.indexOf(prompt)]?.id))
    setRound(order)
    setIndex(0)
    setAnswers([])
  }

  function advance() {
    recorder.next()
    setIndex(index + 1)
    onAdvance(round[index + 1])
  }

  function submit(choice: A, answer: Answer, reveal?: () => void) {
    recorder.record(index, answer, () => {
      if (!initialSetup) setEligible(false)
      setAnswers([...answers, choice])
      reveal?.()
    })
  }

  function resetAnswer() {
    if (answers.length > index) {
      setAnswers(answers.slice(0, index))
    }
    recorder.undo()
    onResetAnswer()
  }

  useAutoAdvance(mode === 'Practice' && !loading && scores[index] === 1, advance, delayMs)

  return {
    round, index, answers, heard: recorder.heard, played: recorder.played, score, missed, start, advance,
    recorder, pending: recorder.pending, replayLocked: recorder.replayLocked && index === answers.length,
    target: round[index], guess: answers[index], submit, resetAnswer, queueComplete,
  }
}

export function usePlayback(instrument: Instrument, mode: string) {
  const player = useRef<ChordPlayer | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (mode === 'Listen') return
    const chordPlayer = new ChordPlayer(samples, instrument)
    player.current = chordPlayer
    return () => { chordPlayer.dispose(); player.current = null }
  }, [mode, instrument])

  async function play(action: (player: ChordPlayer) => Promise<void>) {
    const current = player.current
    if (!current) return false
    setError('')
    setLoading(true)
    try {
      await action(current)
      return current === player.current
    } catch (e) {
      if (current === player.current) setError(e instanceof Error ? e.message : 'Could not play the chord.')
      return false
    } finally {
      setLoading(false)
    }
  }

  function stop() {
    player.current?.stop()
    player.current?.stopMetronome()
    setError('')
  }

  function playNote(pitch: number) {
    return play(player => player.play([pitch]))
  }

  return { play, playNote, stop, loading, error }
}
