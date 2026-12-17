import { shuffledStudies } from './round'

// Fixed piano voicings in C. Each column is one comparison set, including
// the corresponding ending for both versions of the progression.
type Voicings = [number[], number[], number[], number[]]
type Choice = { label: string; voicings: Voicings; hint: string }
export type PianoQuiz = {
  prompt: string
  choices: Choice[]
  resolution: Voicings[]
}

export const pianoQuizzes: Record<string, PianoQuiz> = {
  '5-over-7-vs-7m7b5': {
    prompt: 'Which progression did you hear?',
    choices: [
      {
        label: '5/7 → 37 → 6m',
        voicings: [[47, 55, 59, 62], [47, 50, 55, 59], [47, 59, 62, 67], [47, 55, 62, 71]],
        hint: 'Listen for a major triad with its third in the bass. Scale degree 5 rises a half step into the next chord.',
      },
      {
        label: '7m7♭5 → 37 → 6m',
        voicings: [[47, 53, 57, 62], [47, 50, 53, 57], [47, 57, 62, 65], [47, 53, 62, 69]],
        hint: 'Listen for the tritone between scale degrees 7 and 4. The first chord also contains degree 6.',
      },
    ],
    // E7 → Am
    resolution: [
      [[40, 56, 59, 62], [40, 50, 56, 59], [52, 59, 62, 68], [40, 56, 62, 71]],
      [[45, 57, 60, 64], [45, 52, 57, 60], [45, 60, 64, 69], [45, 57, 64, 72]],
    ],
  },
  'dominant-colors': {
    prompt: 'Which dominant chord did you hear?',
    choices: [
      {
        label: '7',
        voicings: [[48, 55, 58, 64], [48, 52, 55, 58], [48, 58, 64, 67], [48, 52, 67, 70]],
        hint: 'Listen for the major third and minor seventh without any extra tensions.',
      },
      {
        label: '9',
        voicings: [[48, 55, 58, 62, 64], [48, 52, 55, 58, 62], [48, 58, 62, 64, 67], [48, 52, 62, 67, 70]],
        hint: 'The natural ninth is a whole step above the root, up an octave.',
      },
      {
        label: '7♭9',
        voicings: [[48, 55, 58, 61, 64], [48, 52, 55, 58, 61], [48, 58, 61, 64, 67], [48, 52, 61, 67, 70]],
        hint: 'The flat ninth is a half step above the root, up an octave.',
      },
      {
        label: '7♯9',
        voicings: [[48, 55, 58, 63, 64], [48, 52, 55, 58, 63], [48, 58, 63, 64, 67], [48, 52, 63, 67, 70]],
        hint: 'The sharp ninth sounds like a minor third against the major third.',
      },
      {
        label: '7♯11',
        voicings: [[48, 55, 58, 64, 66], [48, 52, 55, 58, 66], [48, 58, 64, 66, 67], [48, 52, 66, 67, 70]],
        hint: 'The sharp eleventh forms a tritone with the root.',
      },
      {
        label: '7♭13',
        voicings: [[48, 55, 58, 64, 68], [48, 52, 55, 58, 68], [48, 58, 64, 67, 68], [48, 52, 67, 68, 70]],
        hint: 'The flat thirteenth is a half step above the fifth, with no added ninth.',
      },
      {
        label: '7♭9♭13',
        voicings: [[48, 58, 61, 64, 68], [48, 52, 58, 61, 68], [48, 56, 58, 61, 64], [48, 52, 61, 68, 70]],
        hint: 'Listen for the flat thirteenth together with the flat ninth just above the octave.',
      },
      {
        label: '7♯9♭13',
        voicings: [[48, 58, 63, 64, 68], [48, 52, 58, 63, 68], [48, 56, 58, 63, 64], [48, 52, 63, 68, 70]],
        hint: 'Listen for the flat thirteenth together with the bluesy clash of both thirds.',
      },
    ],
    resolution: [],
  },
}

type Context = { shift: number; voicing: number }
const shifts = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]

export function questions(quiz: PianoQuiz) {
  const keys = shuffledStudies(shifts)
  const voicings = [0, 1, 2, 3]
  const choices = quiz.resolution.length
    ? quiz.choices.flatMap(choice => voicings.map(voicing => ({ ...choice, voicing })))
    : shuffledStudies(quiz.choices).map((choice, i) => ({ ...choice, voicing: i % voicings.length }))
  return shuffledStudies(choices).map((choice, i) => ({ ...choice, shift: keys[i] }))
}

export function phrase(quiz: PianoQuiz, choice: Choice, { shift, voicing }: Context) {
  return [choice.voicings, ...quiz.resolution].map(chord => chord[voicing].map(note => note + shift))
}
