import { barText, serializeCharts, type Bar, type Chart } from './model.ts'

export type Choice = 'local' | 'remote'
export interface Conflict {
  label: string
  local: string
  remote: string
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const describe = (v: unknown) => v === undefined ? 'Removed' : typeof v === 'string' ? v : JSON.stringify(v)

// Both snapshots are validated by the model before merging. A chord entry is
// one editable field: the parser creates fresh chord IDs on every keystroke.
export function mergeLibrary(base: Chart[], local: Chart[], remote: Chart[], choices: Choice[] = []) {
  const conflicts: Conflict[] = []
  function decide(label: string, mine: string, theirs: string) {
    conflicts.push({ label, local: mine, remote: theirs })
    return choices[conflicts.length - 1] ?? 'local'
  }

  function fields<T extends object>(label: string, before: T, mine: T, theirs: T, skip: string[] = []) {
    const result = { ...mine }
    for (const key of Object.keys({ ...before, ...mine, ...theirs }) as (keyof T & string)[]) {
      if (skip.includes(key)) continue
      const display = (value: T[keyof T]) => key === 'chords'
        ? barText({ id: '', chords: value as Bar['chords'] }) || 'Empty'
        : describe(value)
      const equal = (a: T[keyof T], b: T[keyof T]) => key === 'chords' ? display(a) === display(b) : same(a, b)
      if (equal(before[key], theirs[key]) || equal(mine[key], theirs[key])) continue
      if (equal(before[key], mine[key]) ||
          decide(label + ' · ' + key, display(mine[key]), display(theirs[key])) === 'remote') {
        if (theirs[key] === undefined) delete result[key]
        else result[key] = theirs[key]
      }
    }
    return result
  }

  function byId<T extends Chart | Bar>(before: T[], mine: T[], theirs: T[],
    label: (item: T, index: number) => string, combine: (name: string, a: T, b: T, c: T) => T) {
    const index = (items: T[]) => new Map(items.map(x => [x.id, x]))
    const original = index(before), here = index(mine), there = index(theirs)
    // The editor appends new charts and bars. Keep server order and place
    // local-only entries after their nearest surviving predecessor.
    const order = [...there.keys()]
    let cursor = 0
    for (const id of here.keys()) {
      if (there.has(id)) cursor = order.indexOf(id) + 1
      else if (original.has(id)) order.splice(cursor++, 0, id)
      else order.push(id)
    }
    const result: T[] = []
    for (const id of order) {
      const a = original.get(id), b = here.get(id), c = there.get(id)
      const name = label((b ?? c)!, result.length)
      let item: T | undefined
      if (same(a, b)) item = c
      else if (same(a, c) || same(b, c)) item = b
      else if (a && b && c) item = combine(name, a, b, c)
      else {
        const summary = (x?: T) => !x ? 'Deleted' : 'chords' in x ? barText(x) || 'Empty bar' : 'Keep chart'
        const lostAudio = b && 'timing' in b && b.timing && !c
        const pick = decide(name, lostAudio ? 'Keep as a plain chart without the deleted recording' : summary(b), summary(c))
        item = pick === 'remote' ? c : b
        if (item && lostAudio) item = { ...item, timing: undefined }
      }
      if (item) result.push(item)
    }
    return result
  }

  const charts = byId(base, local, remote, chart => chart.name, (name, a, b, c) => {
    const merged = fields(name, a, b, c, ['bars'])
    merged.bars = byId(a.bars, b.bars, c.bars, (_, i) => name + ' · Bar ' + (i + 1), fields)
    return merged
  })
  serializeCharts(charts)
  return { charts, conflicts }
}
