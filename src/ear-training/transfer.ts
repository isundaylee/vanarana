import { barKeys, barTime, correctionLevel, originalChords, type Chart, type Chord } from '../transcription/model.ts'
import { bass, classify, type Group, type Mistake, type Question } from './mistakes.ts'
import type { QuizResult } from './results/schema'
import { shuffled } from './shuffle.ts'

type Target = Omit<Mistake, 'entry' | 'tags'>
export const transferTasks = { 'Different bass': 'Bass', 'Root pairs': 'Harmony' }

// Chart provenance isn't recorded. Nothing is eligible for a round until the
// learner opts in to that chart. Read only the reference, never the answer.
export function transferSources(charts: Chart[]) {
  return charts.flatMap(({ id, name, bars, sourceKey, timing }) => {
    if (!timing) return []
    const keys = barKeys(bars, sourceKey)
    const targets = bars.flatMap(({ referenceText, repeatOf, gradeOverrides }, i) => {
      if (!referenceText || repeatOf || !timing.bars[i]) return []
      const reference = originalChords(referenceText)
      return reference.flatMap((chord, j): Target[] => {
        if (chord.hold || chord.unknown || gradeOverrides?.some(o => o.slot === j + 1)) return []
        const target = barTime(timing, i, j / reference.length)
        const end = barTime(timing, i, (j + 1) / reference.length)
        if (!(target >= 0 && end > target && end <= timing.duration)) return []
        return [{ chart: id, name, bar: i + 1, slot: j + 1, key: keys[i], reference: chord,
          clip: { target, end, duration: timing.duration } }]
      })
    })
    return targets.length ? [{ id, name, targets }] : []
  })
}

export type TransferSources = ReturnType<typeof transferSources>

function passage({ chart, bar, slot }: Target) {
  return [chart, bar, slot].join('/')
}

export function transferPool(library: TransferSources, sources: string[], results: QuizResult[], reviewSeen: boolean) {
  if (!sources.length) return { selected: [], pool: [] }
  const seen = new Set<string>()
  for (const row of results) {
    if (row.quizId === 'my-mistakes' && row.data.settings.mode !== 'Piano') {
      seen.add(passage(row.data.question.source))
    }
  }
  const selected = library.filter(chart => sources.includes(chart.id)).flatMap(chart => chart.targets)
  return { selected, pool: selected.filter(item => seen.has(passage(item)) === reviewSeen) }
}

function alternative(reference: Chord, selected: Target[], group: Group) {
  const choices = selected.filter(({ reference: chord }) => group === 'Different bass'
    ? bass(chord) !== bass(reference)
    : chord.root !== reference.root && correctionLevel(chord, reference) === 'major')
  if (choices.length) return choices[Math.floor(Math.random() * choices.length)].reference
  // Even a single usable passage needs two distinct options. Transpose the
  // comparison chord while preserving quality and inversion.
  const offset = Math.random() < .5 ? 5 : 7
  return { id: '', root: (reference.root + offset) % 12, quality: reference.quality,
    bass: reference.bass === undefined ? undefined : (reference.bass + offset) % 12 }
}

export function transferRound({ selected, pool }: ReturnType<typeof transferPool>, group: Group): Question[] {
  return shuffled(pool).slice(0, 8).map(source => {
    const target = source.reference
    // Reuse the comparison slot of the two-choice prompt. In Transfer it is
    // always an alternative, never a transcription by the learner.
    const entry = alternative(target, selected, group)
    return { item: { ...source, entry, tags: classify(entry, target) }, key: source.key, floor: 60,
      target, options: shuffled([entry, target]) }
  })
}
