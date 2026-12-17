type Choice = { label: string; notes: number[]; hint: string }
export type PianoQuiz = {
  prompt: string
  context: string
  choices: Choice[]
  resolution: number[][]
}

export const pianoQuizzes: Record<string, PianoQuiz> = {
  'easily-confused-progressions': {
    prompt: 'Which progression did you hear?',
    context: 'Key of G♭',
    choices: [
      { label: '5/7 → 37 → 6m', notes: [53, 56, 61, 65], hint: 'D♭/F doubles the bass F on top. Listen for the octave.' },
      { label: '7m7♭5 → 37 → 6m', notes: [53, 56, 59, 63], hint: 'F half-diminished has C♭ in place of D♭. Listen for E♭ on top instead of F.' },
    ],
    // B♭7 → E♭m
    resolution: [[46, 56, 62, 65], [51, 58, 63, 66]],
  },
  'dominant-colors': {
    prompt: 'Which dominant chord did you hear?',
    context: 'Root C',
    choices: [
      { label: '7', notes: [48, 55, 58, 64], hint: 'Listen for the bare C7 chord with E on top.' },
      { label: '9', notes: [48, 55, 58, 62, 64], hint: 'D, the natural ninth, sits a whole step below E.' },
      { label: '7♭9', notes: [48, 55, 58, 61, 64], hint: 'D♭ is a half step above the root, one octave up.' },
      { label: '7♯9', notes: [48, 55, 58, 63, 64], hint: 'D♯ rubs against the major third E, a half step above it.' },
      { label: '7♯11', notes: [48, 55, 58, 64, 66], hint: 'F♯ on top forms a tritone with the root C.' },
      { label: '7♭13', notes: [48, 55, 58, 64, 68], hint: 'A♭ on top sits a major third above E.' },
      { label: '7♭9♭13', notes: [48, 58, 61, 64, 68], hint: 'Listen for D♭ below E and A♭ above it.' },
      { label: '7♯9♭13', notes: [48, 58, 63, 64, 68], hint: 'Listen for the D♯–E half step under the high A♭.' },
    ],
    resolution: [],
  },
}
