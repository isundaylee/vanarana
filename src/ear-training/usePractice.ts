import { useRecorder } from './results/useResults'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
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
  mode: string
  onAdvance: (question: Q | undefined) => void
  onResetAnswer: () => void
  loading?: boolean
  delayMs?: number
}

export function useRound<Q, A>(generate: () => Q[], grade: (question: Q, answer: A) => number,
  { mode, onAdvance, onResetAnswer, loading, delayMs }: RoundControls<Q>) {
  const recorder = useRecorder()
  const [round, setRound] = useState(generate)
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<A[]>([])
  const [heard, setHeard] = useState(false)
  const scores = answers.map((answer, i) => grade(round[i], answer))
  const score = Number(scores.reduce((sum, n) => sum + n, 0).toFixed(2))
  const missed = round.filter((_, i) => scores[i] < 1)

  function start(order = generate()) {
    recorder.reset()
    setRound(order)
    setIndex(0)
    setAnswers([])
    setHeard(false)
  }

  function advance() {
    recorder.next()
    setIndex(index + 1)
    setHeard(false)
    onAdvance(round[index + 1])
  }

  function resetAnswer() {
    if (answers.length > index) {
      recorder.undo()
      setAnswers(answers.slice(0, index))
    }
    onResetAnswer()
  }

  useAutoAdvance(mode === 'Practice' && !loading && scores[index] === 1, advance, delayMs)

  return {
    round, index, answers, heard, played: () => { recorder.played(); setHeard(true) }, record: recorder.record, score, missed, start, advance,
    target: round[index], guess: answers[index], submit: (answer: A) => setAnswers([...answers, answer]), resetAnswer,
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
    setError('')
  }

  return { play, stop, loading, error }
}
