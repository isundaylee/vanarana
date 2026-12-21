import instruments from '../../content/instruments/manifest.json' with { type: 'json' }

export type SampleManifest = Readonly<Record<string, string>>

export const samples: SampleManifest = Object.fromEntries(
  Object.entries(instruments).flatMap(([program, pitches]) => pitches.map(midi => [
    `${program}:${midi}`,
    `${import.meta.env.BASE_URL}audio/instruments/${program}-${midi}.wav`,
  ])),
)
