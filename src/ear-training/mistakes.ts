import { barKeys, barTime, chartVersions, degreeName, qualityDefinition, type Chart, type Chord } from '../transcription/model'
import { shuffledStudies } from './round'

export type Mode = 'Piano' | 'Recordings'
export type History = Record<string, { correct: number; attempts: number }>
type Passage = { target: number; end: number; duration: number }
export const defaultContext = { leadIn: 1.5, release: .9 }

export function clipWindow({ target, end, duration }: Passage, { leadIn, release } = defaultContext) {
  return { start: Math.max(0, target - leadIn), target, end, stop: Math.min(duration, end + release) }
}

export type Mistake = {
  chart: string
  name: string
  bar: number
  slot: number
  key: number
  pair: string
  entry: Chord
  reference: Chord
  clip?: Passage
}

// Grading resolves holds in the opening key. Restore the current bar's degrees.
function localChord(written: Chord, resolved: Chord, offset: number): Chord {
  if (!written.hold) return written
  const local = (n: number) => (n - offset + 12) % 12
  return { id: '', quality: resolved.quality, root: local(resolved.root),
    bass: resolved.bass === undefined ? undefined : local(resolved.bass) }
}

export function mistakes(charts: Chart[]) {
  const items: Mistake[] = []
  for (const chart of charts) {
    const keys = barKeys(chart.bars, chart.sourceKey)
    const timing = chart.timing
    chartVersions(chart.bars).forEach(({ answer, reference, levels, actual, expected, hasExtra }, i) => {
      if (hasExtra || chart.bars[i].referenceText === undefined) return
      levels.forEach((level, j) => {
        const a = actual[j], b = expected[j]
        if (level !== 'major' || !a || !b || (answer[j].hold && reference[j].hold)) return
        const offset = keys[i] - chart.sourceKey
        const entry = localChord(answer[j], a, offset)
        const ref = localChord(reference[j], b, offset)
        const pair = entry.root === ref.root ? 'Same root' :
          [entry.root, ref.root].sort((x, y) => x - y).map(degreeName).join(' ↔ ')
        const item: Mistake = { chart: chart.id, name: chart.name, bar: i + 1, slot: j + 1,
          key: keys[i], pair, entry, reference: ref }
        if (timing) {
          const target = barTime(timing, i, j / reference.length)
          const end = barTime(timing, i, (j + 1) / reference.length)
          item.clip = { target, end, duration: timing.duration }
        }
        items.push(item)
      })
    })
  }
  return items
}

// IV – V7 – I in root position. The seventh falls to 3 while 7 rises to 1.
export function cadence(key: number) {
  const tonic = key > 6 ? 36 + key : 48 + key
  return [
    [5, 12, 17, 21, 24],
    [7, 14, 17, 19, 23],
    [0, 12, 16, 19, 24],
  ].map(chord => chord.map(interval => tonic + interval))
}

// Keep shared tones in the same register and include extensions even when
// the compact chart voicing would omit them.
export function voicing(chord: Chord, key: number, floor: number) {
  const bass = 40 + ((chord.bass ?? chord.root) + key + 8) % 12
  const upper = qualityDefinition(chord.quality).intervals.map(n => floor + (key + chord.root + n + 72 - floor) % 12)
  return [bass, ...new Set(upper)]
}

export type Question = {
  item: Mistake
  key: number
  floor: number
  target: Chord
  options: Chord[]
}

export function rankedPairs(items: Mistake[]) {
  const pairs = new Map<string, Set<string>>()
  for (const item of items) {
    if (!pairs.has(item.pair)) pairs.set(item.pair, new Set())
    pairs.get(item.pair)!.add(item.chart)
  }
  return [...pairs].map(([pair, charts]) => ({
    pair, songs: charts.size, count: items.filter(item => item.pair === pair).length,
  })).sort((a, b) => b.count - a.count)
}

export function makeRound(items: Mistake[], mode: Mode, history: History): Question[] {
  const pool = items.filter(item => mode === 'Piano' || item.clip)
  if (!pool.length) return []
  const pairs = rankedPairs(pool)
  const keys = shuffledStudies(Array.from({ length: 12 }, (_, i) => i))
  const round: Question[] = []
  let remaining = pool.slice()
  for (const key of keys) {
    if (!remaining.length) {
      if (mode === 'Recordings') break
      remaining = pool.slice()
    }
    // Each slot gets a chance. Favor multi-song patterns and reduce the
    // weight of pairs with a high success rate in this mode.
    const weights = remaining.map(({ pair }) => {
      const score = history[mode + pair]
      const mastery = score ? score.correct / (score.attempts + 3) : 0
      return Math.sqrt(pairs.find(p => p.pair === pair)!.songs) * (1 - .85 * mastery)
    })
    let draw = Math.random() * weights.reduce((a, b) => a + b)
    const [item] = remaining.splice(weights.findIndex(w => (draw -= w) <= 0), 1)
    const piano = mode === 'Piano'
    round.push({ item, key: piano ? key : item.key, floor: 55 + Math.floor(Math.random() * 8),
      target: piano && Math.random() < .5 ? item.entry : item.reference,
      options: shuffledStudies([item.entry, item.reference]) })
  }
  return round
}
