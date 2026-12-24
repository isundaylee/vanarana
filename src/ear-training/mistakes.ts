import { barKeys, barTime, chartVersions, degreeName, qualityDefinition, type Chart, type Chord } from '../transcription/model.ts'
import { shuffled } from './shuffle.ts'

export type Mode = 'Piano' | 'Recordings' | 'Transfer'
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
  tags: Record<Group, string[]>
  entry: Chord
  reference: Chord
  clip?: Passage
}

export const groups = ['Root pairs', 'Same bass', 'Different bass', 'Chord quality', 'Shared notes'] as const
export type Group = typeof groups[number]

export function bass(chord: Chord) { return chord.bass ?? chord.root }
function pair(a: number, b: number) {
  return [a, b].sort((x, y) => x - y).map(degreeName).join(' ↔ ')
}

function qualityChanges(a: Chord, b: Chord) {
  if (a.root !== b.root) return []
  const x = qualityDefinition(a.quality), y = qualityDefinition(b.quality)
  const tags = []
  if (x.third !== y.third) {
    const suspended = [x.third, y.third].some(n => n === 2 || n === 5)
    tags.push(suspended ? 'Suspension' : 'Third')
  }
  if (x.fifth !== y.fifth) tags.push('Fifth')
  if (x.seventh !== y.seventh) tags.push('Seventh')
  const colors = (q: typeof x) => q.intervals.filter(n => n >= 12 || (n === 9 && q.seventh !== 9)).join(',')
  if (colors(x) !== colors(y)) tags.push('Extensions')
  return tags
}

function pitches(c: Chord) {
  return new Set([bass(c), ...qualityDefinition(c.quality).intervals.map(n => (c.root + n) % 12)])
}

export function classify(entry: Chord, ref: Chord): Mistake['tags'] {
  const a = bass(entry), b = bass(ref)
  const x = pitches(entry), y = pitches(ref)
  const shared = [...x].filter(n => y.has(n)).length
  const changes = []
  if (shared === x.size && shared === y.size) changes.push('Same notes')
  else if (shared === x.size) changes.push('Missing tones')
  else if (shared === y.size) changes.push('Extra tones')
  else if (shared === x.size - 1 && x.size === y.size) changes.push('One swap')
  return {
    'Root pairs': [entry.root === ref.root ? 'Same root' : pair(entry.root, ref.root)],
    'Same bass': a === b ? ['Bass ' + degreeName(a)] : [],
    'Different bass': a !== b ? [pair(a, b)] : [],
    'Chord quality': qualityChanges(entry, ref),
    'Shared notes': changes,
  }
}

// Preserve existing root-pair history. Bass pairs can have the same labels.
export function scoreKey(mode: Mode, group: Group, tag: string) {
  return group === 'Root pairs' ? mode + tag : [mode, group, tag].join(':')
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
        const item: Mistake = { chart: chart.id, name: chart.name, bar: i + 1, slot: j + 1,
          key: keys[i], tags: classify(entry, ref), entry, reference: ref }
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

export function rankedTags(items: Mistake[], group: Group) {
  const counts = new Map<string, { count: number; charts: Set<string> }>()
  for (const item of items) {
    for (const tag of item.tags[group]) {
      const row = counts.get(tag) ?? { count: 0, charts: new Set<string>() }
      row.count++
      row.charts.add(item.chart)
      counts.set(tag, row)
    }
  }
  return [...counts].map(([tag, row]) => ({ tag, songs: row.charts.size, count: row.count }))
    .sort((a, b) => b.count - a.count)
}

export function practicePool(items: Mistake[], mode: Mode, group: Group, focus = '') {
  if (mode === 'Transfer') return []
  return items.filter(item => (mode === 'Piano' || item.clip) &&
    (focus ? item.tags[group].includes(focus) : item.tags[group].length > 0))
}

export function makeRound(items: Mistake[], mode: Mode, history: History, group: Group = 'Root pairs', focus = ''): Question[] {
  const pool = practicePool(items, mode, group, focus)
  if (!pool.length) return []
  const weightsByTag = new Map(rankedTags(pool, group).map(({tag, songs}) => {
    const score = history[scoreKey(mode, group, tag)]
    const mastery = score ? score.correct / (score.attempts + 3) : 0
    return [tag, Math.sqrt(songs) * (1 - .85 * mastery)]
  }))
  const keys = shuffled(Array.from({ length: 12 }, (_, i) => i))
  const round: Question[] = []
  let remaining = pool.slice()
  for (const key of keys) {
    if (!remaining.length) {
      if (mode !== 'Piano') break
      remaining = pool.slice()
    }
    // Multiple changed intervals still represent a single passage.
    const weights = remaining.map(item => {
      const tags = focus ? [focus] : item.tags[group]
      return tags.reduce((sum, tag) => sum + weightsByTag.get(tag)!, 0) / tags.length
    })
    let draw = Math.random() * weights.reduce((a, b) => a + b)
    const [item] = remaining.splice(weights.findIndex(w => (draw -= w) <= 0), 1)
    const piano = mode === 'Piano'
    round.push({ item, key: piano ? key : item.key, floor: 55 + Math.floor(Math.random() * 8),
      target: piano && Math.random() < .5 ? item.entry : item.reference,
      options: shuffled([item.entry, item.reference]) })
  }
  return round
}
