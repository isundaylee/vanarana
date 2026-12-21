import instruments from '../../content/instruments/manifest.json' with { type: 'json' }

export type SampleManifest = Readonly<Record<string, string>>

export const samples: SampleManifest = Object.fromEntries(
  Object.entries(instruments).flatMap(([program, pitches]) => pitches.map(midi => [
    `${program}:${midi}`,
    `${import.meta.env.BASE_URL}audio/instruments/${program}-${midi}.wav`,
  ])),
)

export const instrumentPrograms = { Piano: [0], Strings: [42, 48] }
export type Instrument = keyof typeof instrumentPrograms
export type Sample = { midi: number; path: string; gain: number }

export function sampleBank(instrument: Instrument, manifest: SampleManifest = samples) {
  const bank: Sample[] = []
  for (const [key, path] of Object.entries(manifest)) {
    const match = /^(\d+):(0|[1-9]\d*)$/.exec(key)
    if (!match) continue
    const program = Number(match[1])
    const midi = Number(match[2])
    if (!instrumentPrograms[instrument].includes(program) || midi > 127) continue
    // The cello recordings are much louder than the upper string ensemble.
    bank.push({ midi, path, gain: program === 42 ? 0.5 : 1 })
  }
  bank.sort((a, b) => a.midi - b.midi)
  function nearest(note: number) {
    if (!bank.length) throw new Error(`A ${instrument.toLowerCase()} sample is missing. Please reload this page.`)
    // Sorted order breaks equal-distance ties toward the lower sample.
    return bank.reduce((a, b) => Math.abs(note - b.midi) < Math.abs(note - a.midi) ? b : a)
  }
  return { bank, nearest }
}
