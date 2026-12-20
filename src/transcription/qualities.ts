// Preserve the IDs used by existing v1 exports. New combinations store their
// validated suffix, so a new combination needs no registry entry.
const legacy = {
  major: '', minor: 'm', 'half-diminished': 'm7b5', diminished7: 'dim7',
  dominant: '7', major7: 'maj7', minor7: 'm7', sus4: 'sus4', minor9: 'm9',
  dominant9: '9', dominant9Flat13: '9b13', dominant13: '13',
  dominantFlat9: '7b9', dominantSharp9: '7#9', dominantSharp11: '7#11', dominantFlat13: '7b13',
} as const

type Legacy = keyof typeof legacy
export type Quality = Legacy | `composed:${string}`
const ids = new Map<string, Legacy>(Object.keys(legacy).map(key => [legacy[key as Legacy], key as Legacy]))

// Modifiers address scale degrees, not positions in the final voicing.
const modifiers = {
  b5: [5, 6], '#5': [5, 8], b9: [9, 13], '#9': [9, 15],
  '#11': [11, 18], b13: [13, 20], add9: [9, 14], add11: [11, 17],
  add13: [13, 21], no3: [3, null], no5: [5, null],
} as const
type Modifier = keyof typeof modifiers
const symbols = Object.keys(modifiers) as Modifier[]

function compose(suffix: string) {
  const parts = /^(maj|mM|m|dim|aug)?(69|6|7|9|11|13)?(sus[24])?(.*)$/.exec(suffix)
  if (!parts || parts[0] !== suffix) return
  const [, base, extension, suspension] = parts
  const majorSeventh = base === 'maj' || base === 'mM'
  if (majorSeventh && (!extension || extension.startsWith('6'))) return
  if (suspension && base && base !== 'maj') return

  const third = suspension === 'sus2' ? 2 : suspension ? 5
    : base === 'm' || base === 'mM' || base === 'dim' ? 3 : 4
  let fifth = base === 'dim' ? 6 : base === 'aug' ? 8 : 7
  const notes = new Map([[1, 0], [3, third], [5, fifth]])
  if (extension?.startsWith('6')) {
    notes.set(6, 9)
    if (extension === '69') notes.set(9, 14)
  } else if (extension) {
    notes.set(7, majorSeventh ? 11 : base === 'dim' ? 9 : 10)
    if (Number(extension) >= 9) notes.set(9, 14)
    if (extension === '11') notes.set(11, 17)
    if (extension === '13') notes.set(13, 21)
  }

  let rest = parts[4]
  const changed = new Set<number>()
  while (rest) {
    const symbol = symbols.find(name => rest.startsWith(name))
    if (!symbol) return
    const [degree, pitch] = modifiers[symbol]
    if (changed.has(degree) || (degree === 3 && suspension)) return
    if (degree === 5 && pitch !== null && fifth !== 7) return
    changed.add(degree)
    if (pitch === null) notes.delete(degree)
    else {
      if (degree === 5) fifth = pitch
      notes.set(degree, pitch)
    }
    rest = rest.slice(symbol.length)
  }
  const intervals = [...notes.values()].sort((a, b) => a - b)
  const identity = [...new Set(intervals.map(n => n % 12))].sort((a, b) => a - b).join(',')
  // Keep the familiar compact 13th sound. Prefer explicit tensions over
  // an implied ninth or an unaltered fifth in dense chords.
  const voicing = intervals.filter(n => !(n === 14 && extension === '13' && !changed.has(9)))
  if (voicing.length > 6 && fifth === 7 && notes.has(5)) voicing.splice(voicing.indexOf(7), 1)
  return {
    suffix, intervals, identity, voicing, third: notes.get(3), fifth: notes.get(5), seventh: notes.get(7),
    dominant: notes.get(7) === 10 && (third === 4 || !!suspension),
  }
}

// Older charts store the six-nine extension with an internal slash.
const normalizeSixNine = (suffix: string) => suffix.replace('6/9', '69')

export function parseQuality(suffix: string): Quality | undefined {
  const normalized = normalizeSixNine(suffix).replaceAll('♭', 'b').replaceAll('♯', '#')
  return ids.get(normalized) ?? (compose(normalized) ? `composed:${normalized}` : undefined)
}

const baseline = new Map(Object.entries(legacy).map(([id, suffix]) => [id, compose(suffix)]))

function lookup(id: string) {
  if (baseline.has(id)) return baseline.get(id)
  if (!id.startsWith('composed:')) return
  const suffix = normalizeSixNine(id.slice('composed:'.length))
  if (!ids.has(suffix)) return compose(suffix)
}

export function validQuality(id: unknown): id is Quality {
  return typeof id === 'string' && !!lookup(id)
}

export function qualityDefinition(id: Quality) {
  const definition = lookup(id)
  if (!definition) throw new Error('Unknown chord quality.')
  return definition
}

// The audition grid deliberately exposes only these five common choices.
export const QUALITIES = ([
  ['major', 'Major'], ['minor', 'Minor'], ['half-diminished', 'Half-diminished'],
  ['diminished7', 'Diminished seventh'], ['dominant', 'Dominant seventh'],
] as const).map(([id, label]) => ({ id, label, ...qualityDefinition(id) }))
