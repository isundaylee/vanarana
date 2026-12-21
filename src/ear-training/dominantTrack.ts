import { type Instrument } from '../data/samples'
import { phraseTiming } from '../transcription/player'
import { isSecondary, phrase, questions, targetIndex, type Color, type Settings } from './dominantVoicings'

import { renderTrack } from './listeningTrack'

const names: Record<Color, string> = {
  '♭9': 'flat9', '9': '9', '♯9': 'sharp9', '♯11': 'sharp11', '♭13': 'flat13', '13': '13',
}

export function buildTrack(settings: Settings, signal: AbortSignal, instrument: Instrument = 'Piano') {
  const items = Array.from({ length: 15 }, () => questions(settings)).flat().map(q => {
    const { root, cadence, answer } = q
    const arpeggiate = settings.arpeggio ? [targetIndex(cadence)] : []
    return {
      cue: { root, cadence, answer },
      prompt: phraseTiming(phrase(answer, q), arpeggiate, isSecondary(cadence)),
      words: (answer.length ? answer.map(c => names[c]) : ['plain']).map(name => 'dominant/' + name),
    }
  })
  return renderTrack(items, signal, instrument)
}
