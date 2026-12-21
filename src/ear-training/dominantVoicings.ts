import { shuffled } from './shuffle'

export type Choice = { label: string; voicings: [number[], number[], number[], number[]]; hint: string }

// Four piano voicings per dominant color, written in C.
export const colors: Choice[] = [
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
]

export function questions() {
  const keys = shuffled([-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5])
  const choices = shuffled(colors).map((choice, i) => ({ ...choice, voicing: i % 4 }))
  return shuffled(choices).map((choice, i) => ({ ...choice, shift: keys[i] }))
}

export function notes(choice: Choice, { shift, voicing }: { shift: number; voicing: number }) {
  return choice.voicings[voicing].map(note => note + shift)
}
