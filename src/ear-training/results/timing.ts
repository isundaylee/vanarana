import { isSecondary, targetIndex } from '../dominantVoicings'
import { phraseTiming } from '../../transcription/player'
import type { Answer, QuizResult } from './schema'

// Use the scheduled onset of the informative event, not the opening tonic.
// For arpeggiated colors the final voice is the last piece of the cue.
export function cueOffset(answer: Answer) {
  const phrase = answer.data.question?.phrase
  if (!phrase?.length) return 0
  if (answer.quizId === 'my-mistakes' && answer.data.question.clip) {
    const { target, start } = answer.data.question.clip
    return Math.max(0, Math.round((target - start) * 1000))
  }
  let index = phrase.length - 1
  let arpeggio = false
  let fixed = false
  if (answer.quizId === 'dominant-colors') {
    const cadence = answer.data.question.cadence
    index = targetIndex(cadence)
    arpeggio = answer.data.settings.arpeggio
    fixed = isSecondary(cadence)
  }
  if (answer.quizId === 'chord-progressions' && answer.data.settings.predict) index--
  const events = phraseTiming(phrase, arpeggio ? [index] : [], fixed)
  const cue = events[index]
  if (!cue) return 0
  const before = events.slice(0, index).reduce((sum, event) => sum + event.duration, 0)
  return Math.round(1000 * (before + cue.spacing * (cue.notes.length - 1)))
}

export function fluencySeconds(row: QuizResult) {
  if (Array.isArray(row.data.expected) && row.quizId !== 'dominant-colors') return 3 + row.data.expected.length
  if (row.quizId === 'chord-progressions') return row.data.settings.predict ? 5 : 4
  if (row.quizId === 'dominant-colors') return row.data.settings.combine ? 5 : 4
  if (row.quizId === 'voice-separation' && ['change', 'embedded'].includes(row.data.settings.stage)) return 4
  if (row.quizId === 'bass-inversions' && (row.data.settings.sevenths || row.data.settings.stage === 'line')) return 4
  return 3
}

export function judgmentTime(row: QuizResult) {
  const offset = row.cueOffsetMs ?? cueOffset(row)
  const decision = row.firstJudgment ?? row
  const ms = decision.responseTimeMs - offset
  return { seconds: Math.max(0, ms) / 1000, premature: decision.premature ?? ms < 0 }
}
