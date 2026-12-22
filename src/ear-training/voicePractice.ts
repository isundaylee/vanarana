import { KEYS, noteName } from '../transcription/model'
import { labels, major } from './bass'
import { substitution } from './results/answers'
import type { Answer } from './results/schema'
import type { SavedSettings } from './results/setups'
import { makeQuestion, titles, type Question, type Settings } from './voices'

type Setup = SavedSettings<'voice-separation'>
export type VoicePrompt = { settings: Setup; question: Omit<Question, 'answer'>; expected: string }

const ranks = ['Lowest', 'Middle', 'Highest']
export function ascending(p: VoicePrompt) {
  return p.question.phrase[0].map(note => [note])
}

const positions = ['Bottom', 'Lower inner', 'Upper inner', 'Top']
export function voiceName({ settings, question: { phrase, voice: target } }: VoicePrompt, voice = target) {
  if (settings.stage === 'order') return ranks[voice]
  return phrase[1].length === 2 ? ['Lower', 'Upper'][voice] : positions[voice]
}

// Keep both presentations of the chord at equal levels, even after an assisted round.
export function guidedPhrase({ question: { phrase: [, notes], voice } }: VoicePrompt) {
  return [notes, [notes[voice]], notes]
}

export function voiceLabel(settings: Settings, choice: string) {
  if (settings.stage === 'order') return ranks[Number(choice) - 1]
  return settings.stage === 'change' ? positions[Number(choice) - 1] : labels[choice]
}

export function voicePrompt(settings: Setup, { answer, ...question }: Question): VoicePrompt {
  return { settings, question, expected: answer }
}

export function varyVoice({ settings, question }: VoicePrompt, choice: string, transpose: number) {
  return voicePrompt(settings, makeQuestion(settings, (question.key + transpose) % 12, question.voice, choice))
}

export function gradeVoice(p: VoicePrompt, response: string): Answer {
  const { settings, question, expected } = p
  const tags = [titles[settings.stage], voiceName(p) + ' voice']
  return { quizId: 'voice-separation', score: Number(expected === response), tags,
    data: { settings, question, ...substitution(expected, response) } }
}

export function voicePitch(p: VoicePrompt, pitch: number) {
  const step = (pitch - p.question.key + 12) % 12
  return { name: noteName(step, p.question.key), degree: String(major.indexOf(step) + 1) }
}

export function voiceHint(p: VoicePrompt) {
  if (p.settings.stage === 'order') return 'Chord → single note'
  return p.settings.stage === 'change' ? 'Four voices' : KEYS[p.question.key] + ' major · ' + voiceName(p)
}

export function voiceCue(p: VoicePrompt) {
  const { voice, phrase } = p.question
  if (p.settings.stage === 'order') return { words: ['harmony/' + ranks[voice].toLowerCase()] }
  if (p.settings.stage === 'change') return { words: ['harmony/voice' + (voice + 1)] }
  const name = phrase[1].length === 2 ? ['lower', 'upper'][voice] : 'voice' + (voice + 1)
  return { instruction: 'harmony/' + name, words: ['harmony/degree' + p.expected] }
}

export function voiceBoost({ settings, question }: VoicePrompt) {
  if (settings.stage === 'order') return
  if (settings.balance) return { db: settings.balance, from: settings.stage === 'change' ? 0 : 1, voice: question.voice }
}

export function voiceExplanation(p: VoicePrompt) {
  const { voice, phrase: [before, after] } = p.question
  const note = (n: number) => voicePitch(p, n).name
  if (p.settings.stage === 'order') return ranks[voice] + ' · ' + note(before[voice])
  if (p.settings.stage === 'change') {
    const distance = after[voice] - before[voice]
    return note(before[voice]) + ' → ' + note(after[voice]) + ' · ' + (distance > 0 ? 'up' : 'down') +
      (Math.abs(distance) === 1 ? ' a half step' : ' a whole step')
  }
  return voiceName(p) + ' · ' + note(after[voice]) + ' in ' + KEYS[p.question.key] + ' major'
}

// After grading, let the learner audition the actual voice or the selected
// scale degree in the target register without generating a different example.
export function isolate(p: VoicePrompt, choice: string) {
  const { key, voice, phrase } = p.question
  if (p.settings.stage === 'order') return [[phrase[0][Number(choice) - 1]]]
  if (p.settings.stage === 'change') return phrase.map(notes => [notes[Number(choice) - 1]])
  const notes = phrase[1]
  const match = notes.find(n => voicePitch(p, n).degree === choice)
  const target = notes[voice]
  const offset = (key + major[Number(choice) - 1] - target % 12 + 18) % 12 - 6
  return [[match ?? target + offset]]
}
