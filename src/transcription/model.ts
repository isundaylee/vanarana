import { parseQuality, qualityDefinition, validQuality, type Quality } from './qualities.ts'
export { QUALITIES, qualityDefinition, type Quality } from './qualities.ts'

/** Roots and slash basses are semitones relative to the chart's tonic. */
export interface Chord {
  id: string
  root: number
  quality: Quality
  bass?: number
  rootSpelling?: string
  bassSpelling?: string
  /** A timed continuation slot. Pitch fields are inert when this is true. */
  hold?: true
  /** Attempted but unidentified. Occupies one silent slot. */
  unknown?: true
}

/** One note attack, stored at its onset in the chart's original/source key. */
export interface MelodyNote {
  id: string
  /** Absolute MIDI pitch in sourceKey, before any playback transposition. */
  pitch: number
  /** Quarter-note beats from the beginning of the owning bar, strictly before its end. */
  offset: number
  /** Quarter-note beats; sustained notes may extend across subsequent bars. */
  duration: number
  /** Normalized MIDI velocity in [0, 1]. */
  velocity: number
}

export interface GradeOverride {
  slot: number
  answer: string
  reference: string
  level: 'correct' | 'minor' | 'major'
  reason?: string
}

export interface Bar {
  id: string
  originalText?: string
  /** In practice bars, chords are the learner's editable answer. Missing means ungraded. */
  referenceText?: string
  /** One-based earlier bar with substantially the same harmony. Display only. */
  repeatOf?: number
  gradeOverrides?: GradeOverride[]
  chords: Chord[]
  melody?: MelodyNote[]
  /** From this bar onward, semitones above the chart tonic. Zero restores it. */
  keyOffset?: number
  /** Applies from this bar until the next explicit change. */
  timeSignature?: string
  newRow?: boolean
  /** Learner note and optional analysis revealed with corrections. */
  note?: string
  referenceNote?: string
  section?: string
  time?: string
}

export interface Chart {
  timing?: Timing
  id: string
  name: string
  sourceKey: number
  timeSignature?: string
  bpm?: number
  metronome?: boolean
  recordingRate?: 1 | 0.5
  bars: Bar[]
}

export function barKeys(bars: readonly Bar[], tonic: number): number[] {
  let offset = 0
  return bars.map(bar => {
    offset = bar.keyOffset ?? offset
    return (tonic + offset) % 12
  })
}

export const DEFAULT_METER = '4/4'
const METERS = [4, 8, 2, 16].flatMap(unit =>
  Array.from({ length: 16 }, (_, i) => `${i + 1}/${unit}`))

function meter(value: unknown, label: string) {
  if (typeof value !== 'string' || !METERS.includes(value)) throw Error(`${label} has an invalid time signature.`)
  return value
}

// BPM and melody positions always use quarter notes. Anchors and clicks use
// the written beat unit, so 6/8 spans three quarters with six eighth-note clicks.
function measure(signature: string) {
  const [count, denominator] = signature.split('/').map(Number)
  const unit = 4 / denominator
  const group = denominator >= 8 && count >= 6 && count % 3 === 0 ? 3 : count
  return { signature, count, unit, group, length: count * unit }
}

export function barMeters(bars: readonly Bar[], opening = DEFAULT_METER) {
  let current = measure(opening)
  let end = 0
  return bars.map(bar => {
    if (bar.timeSignature) current = measure(bar.timeSignature)
    const start = end
    end += current.length
    return { ...current, start, end }
  })
}

/** The array index is the absolute pitch class of the key. */
export const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

const DEGREES = ['1', 'b2', '2', 'b3', '3', '4', 'b5', '5', 'b6', '6', 'b7', '7']
const DEGREE_LETTERS = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6]
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
const NATURAL_PITCHES = [0, 2, 4, 5, 7, 9, 11]
export const DEFAULT_BPM = 120
export const MIN_BPM = 40
export const MAX_BPM = 240

export const STORAGE_VERSION = 1
export const MAX_IMPORT_CHARACTERS = 2_000_000
export const MAX_CHARTS = 200
export const MAX_BAR_NOTE = 240
export const MAX_BARS_PER_CHART = 1_000
export const MAX_CHORDS_PER_BAR = 64
export const MAX_MELODY_NOTES_PER_BAR = 256
export const MAX_MELODY_DURATION_BEATS = MAX_BARS_PER_CHART * 4
const MAX_TOTAL_ITEMS = 25_000

let nextId = 0

export function makeId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()
  // The counter keeps IDs unique even if the clock and random source repeat.
  nextId += 1
  return `chart-${Date.now().toString(36)}-${nextId.toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function createChart(name = 'Untitled chart'): Chart {
  const chartName = name.trim() || 'Untitled chart'
  boundedText(chartName, 'Chart name', 160, false)
  return { id: makeId(), name: chartName, sourceKey: 0, bars: Array.from({ length: 4 }, () => ({ id: makeId(), chords: [] })) }
}

export function degreeName(root: number): string {
  return DEGREES[pitchClass(root, 'Chord root')]
}

/** Spell each degree against the selected tonic, including accidentals in that key. */
export function noteName(relative: number, key: number, letterOffset = DEGREE_LETTERS[relative]): string {
  pitchClass(relative, 'Relative note')
  pitchClass(key, 'Key')
  const tonicLetter = LETTERS.indexOf(KEYS[key][0])
  const letter = (tonicLetter + letterOffset) % 7
  const absolute = (key + relative) % 12
  const difference = ((absolute - NATURAL_PITCHES[letter] + 18) % 12) - 6
  const accidental = difference < 0 ? 'b'.repeat(-difference) : '#'.repeat(difference)
  return LETTERS[letter] + accidental
}

export function chordLabel(chord: Chord, mode: 'degrees' | 'letters', key: number): string {
  if (chord.unknown) return '?'
  if (chord.hold) return '.'
  const quality = qualityDefinition(chord.quality)
  const name = (root: number, spelling?: string) => {
    if (mode === 'degrees') return spelling ?? degreeName(root)
    const letter = spelling ? Number(spelling.at(-1)) - 1 : undefined
    return noteName(root, key, letter)
  }
  const symbol = name(chord.root, chord.rootSpelling) + quality.suffix
  if (chord.bass === undefined) return symbol
  const bass = name(chord.bass, chord.bassSpelling)
  return `${symbol}/${bass}`
}

/** Compact playback voicing, with an optional slash bass below the chord. */
export function chordMidi(chord: Chord, key: number): number[] {
  if (chord.hold || chord.unknown) return []
  const quality = qualityDefinition(chord.quality)
  const root = 60 + (pitchClass(chord.root, 'Chord root') + pitchClass(key, 'Key')) % 12
  const notes = quality.voicing.map(interval => root + interval)
  if (chord.bass !== undefined) {
    let bass = 48 + (pitchClass(chord.bass, 'Slash bass') + key) % 12
    while (bass >= root) bass -= 12
    notes.unshift(bass)
  }
  return notes
}

/** Parse whitespace-separated degree chords and continuation slots for one bar. */
export function parseBarText(text: string, preserveSpelling = false, newId = makeId): Chord[] {
  if (typeof text !== 'string') throw new Error('Bar text must be text.')
  const trimmed = text.trim()
  if (!trimmed) return []
  const tokens = trimmed.split(/\s+/u)
  if (tokens.length > MAX_CHORDS_PER_BAR) {
    throw new Error(`A bar can contain at most ${MAX_CHORDS_PER_BAR} chord or hold entries.`)
  }
  return tokens.map((token, index) => {
    if (token === '?') return { id: newId(), root: 0, quality: 'major', unknown: true }
    if (token === '.') return { id: newId(), root: 0, quality: 'major', hold: true }
    // Consume the entire token: an unfinished slash or quality is never silently saved.
    const match = /^([b#♭♯]?)([1-7])((?:[a-zM0-9#♭♯]|6\/9)*)(?:\/([b#♭♯]?)([1-7]))?$/u.exec(token)
    const quality = match && parseQuality(match[3])
    if (!match || !quality) {
      const label = token.length > 32 ? `${token.slice(0, 32)}…` : token
      throw new Error(`Entry ${index + 1} ("${label}") is not a complete degree chord. Use 1–7 with optional b or #, a quality such as mM7, maj9, 7sus4 or 7b9b13, a slash bass, . to hold or ? for an unknown chord.`)
    }
    const chord: Chord = {
      id: newId(),
      root: parseDegree(match[1], match[2]),
      quality,
    }
    if (match[5] !== undefined) chord.bass = parseDegree(match[4], match[5])
    if (preserveSpelling) {
      const root = match[1] + match[2]
      if (root !== degreeName(chord.root)) chord.rootSpelling = root
      if (chord.bass !== undefined) {
        const bass = match[4] + match[5]
        if (bass !== degreeName(chord.bass)) chord.bassSpelling = bass
      }
    } else if (match[5] === '5' && (match[4] === '#' || match[4] === '♯')) chord.bassSpelling = '#5'
    return chord
  })
}

/** Canonical, key-independent text suitable for editing and round-tripping. */
export function barText(bar: Bar): string {
  return bar.chords.map(chord => chordLabel(chord, 'degrees', 0)).join(' ')
}

/** Inline key markers are in the source key, even during transposed playback. */
export function parseBarPrefix(input: string) {
  let text = input.trimStart()
  const newRow = text.startsWith('^')
  if (newRow) text = text.slice(1)
  let key: number | undefined
  let timeSignature: string | undefined
  while (text.includes('=')) {
    const tonic = /^\s*1\s*=\s*([A-Ga-g])([b#♭♯]?)(?=\s|$)/u.exec(text)
    const time = /^\s*T\s*=\s*(\d+\/\d+)(?=\s|$)/i.exec(text)
    if (tonic && key === undefined) {
      key = parseDegree(tonic[2], String(LETTERS.indexOf(tonic[1].toUpperCase()) + 1))
      text = text.slice(tonic[0].length)
    } else if (time && timeSignature === undefined) {
      timeSignature = meter(time[1], 'Bar')
      text = text.slice(time[0].length)
    } else {
      throw new Error('Use one key such as 1=Eb and one time signature such as T=3/4 at most, before the chords.')
    }
  }
  return { newRow, key, timeSignature, chords: text }
}

export function originalChords(text: string) {
  return parseBarText(text, true, () => '')
}

function bassPitch(chord: Chord) {
  return chord.bass ?? chord.root
}

// One bit per pitch class in the chart key. Include the bass and every written
// tone, even when the compact playback voicing omits a fifth or ninth.
function pitchClassMask(chord: Chord, intervals: readonly number[]) {
  let mask = 1 << bassPitch(chord)
  for (const interval of intervals) mask |= 1 << ((chord.root + interval) % 12)
  return mask
}

/** Compare the learner answer first and the reference second. */
export function correctionLevel(original: Chord | undefined, current: Chord | undefined) {
  if (!original || !current || original.unknown || current.unknown || original.hold !== current.hold) return 'major'
  if (current.hold) return
  const a = qualityDefinition(original.quality)
  const b = qualityDefinition(current.quality)
  if (bassPitch(original) === bassPitch(current) &&
      pitchClassMask(original, a.intervals) === pitchClassMask(current, b.intervals)) return
  // Suspensions occupy the third slot, but only a minor vs major third changes the grade to major.
  const thirdConflict = (a.third === 3 && b.third === 4) || (a.third === 4 && b.third === 3)
  const addedDominantSeventh = a.dominant && b.seventh === undefined
  if (original.root !== current.root || thirdConflict || addedDominantSeventh ||
      (a.fifth !== undefined && b.fifth !== undefined && a.fifth !== b.fifth) ||
      (a.seventh !== undefined && b.seventh !== undefined && a.seventh !== b.seventh)) return 'major'
  return 'minor'
}

function offsetChord(chord: Chord, offset: number): Chord {
  if (!offset) return chord
  return {
    ...chord, root: (chord.root + offset) % 12,
    bass: chord.bass === undefined ? undefined : (chord.bass + offset) % 12,
  }
}

// Track each side independently. Offsets from the opening key keep a sustained
// pitch fixed even when the next bar uses different scale degrees.
function holdResolver() {
  let sounding: Chord | undefined
  return (chords: Chord[], offset: number) => {
    if (!chords.length) sounding = undefined
    return chords.map(chord => {
      if (chord.hold) return sounding
      if (chord.unknown) sounding = undefined
      else sounding = offsetChord(chord, offset)
      return sounding
    })
  }
}

/** Old reviews store the correction in chords. Practice charts keep the reference separate. */
export function chartVersions(bars: Bar[]) {
  const resolveAnswer = holdResolver()
  const resolveReference = holdResolver()
  const practiceChart = bars.some(bar => bar.referenceText !== undefined)
  let offset = 0
  return bars.map(bar => {
    offset = bar.keyOffset ?? offset
    const practice = bar.referenceText !== undefined
    const answer = bar.originalText === undefined ? bar.chords : originalChords(bar.originalText)
    const graded = practice ? answer.length > 0 : bar.originalText !== undefined
    const written = bar.referenceText === undefined ? bar.chords : originalChords(bar.referenceText)
    // A lone chord lasts the full bar. Subdivide only the comparison and reveal,
    // leaving the written chart and playback timing intact.
    const reference = graded && written.length === 1 && answer.length > 1
      ? written.concat(answer.slice(1).map((): Chord => ({ id: '', root: 0, quality: 'major', hold: true })))
      : written
    const hasExtra = graded && answer.length > reference.length
    const actual = resolveAnswer(answer, offset)
    // An ungraded practice bar cannot supply a reference from the learner's answer.
    const ungraded = practiceChart && !practice && bar.originalText === undefined
    const expected = resolveReference(ungraded ? [] : reference, offset)
    const automatic = !graded
      ? answer.some(c => c.unknown) ? answer.map(c => c.unknown ? 'major' as const : undefined) : []
      : hasExtra ? answer.map(() => 'major' as const)
      : reference.map((_, i) => {
        if (!answer[i]) return 'missing' as const
        return correctionLevel(actual[i], expected[i]) ?? (practice ? 'correct' : undefined)
      })
    // Match the reviewed pair by sounding harmony. Edits regenerate chord IDs,
    // and a dot can sustain a different chord after an earlier bar changes.
    const overrides = new Map<number, GradeOverride>()
    // Preview consecutive holds without counting missing slots as answered.
    let holdHints = 0
    if (graded && !hasExtra) {
      const last = actual.at(-1)
      for (let i = 0; i < expected.length; i++) {
        const missing = i >= answer.length
        const candidate = missing ? last : actual[i]
        if (missing && (!candidate || !expected[i])) break
        const review = bar.gradeOverrides?.find(r => r.slot === i + 1 &&
          !correctionLevel(candidate, offsetChord(originalChords(r.answer)[0], offset)) &&
          !correctionLevel(expected[i], offsetChord(originalChords(r.reference)[0], offset)))
        if (missing) {
          if ((review?.level ?? correctionLevel(candidate, expected[i])) === 'major') break
          holdHints++
        } else if (review) overrides.set(i, review)
      }
    }
    const levels = overrides.size ? automatic.map((level, i) => overrides.get(i)?.level ?? level) : automatic
    // Only distinguish bass mistakes within partial credit, after resolving holds and reviews.
    const bassWarnings = levels.map((level, i) =>
      level === 'minor' && bassPitch(actual[i]!) !== bassPitch(expected[i]!))
    return { answer, reference, hasExtra, levels, automatic, overrides, holdHints, bassWarnings, actual, expected }
  })
}

export function barVersions(bar: Bar) {
  return chartVersions([bar])[0]
}

export function playbackVersion(chart: Chart, reveal: boolean): Chart {
  return { ...chart, bars: chart.bars.map(bar => {
    const text = reveal ? bar.referenceText : bar.originalText
    if (text === undefined) return bar
    const chords = originalChords(text).map((chord, index) => ({
      ...chord, id: bar.chords[index]?.id ?? `${bar.id}-original-${index}`,
    }))
    return { ...bar, chords }
  }) }
}

function parseDegree(accidental: string, degree: string): number {
  const offset = accidental === 'b' || accidental === '♭' ? -1 : accidental === '#' || accidental === '♯' ? 1 : 0
  return (NATURAL_PITCHES[Number(degree) - 1] + offset + 12) % 12
}

function pitchClass(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 11) {
    throw new Error(`${label} must be a whole number from 0 to 11.`)
  }
  return value
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`)
  }
  return value as Record<string, unknown>
}

function boundedText(value: unknown, label: string, limit: number, allowEmpty = true): string {
  if (typeof value !== 'string' || value.length > limit || (!allowEmpty && !value.trim())) {
    throw new Error(`${label} must be ${allowEmpty ? '' : 'nonempty '}text of at most ${limit} characters.`)
  }
  if ([...value].some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
    throw new Error(`${label} cannot contain control characters.`)
  }
  return value
}

function list(value: unknown, label: string, limit: number): unknown[] {
  if (!Array.isArray(value) || value.length > limit) {
    throw new Error(`${label} must be a list with at most ${limit} items.`)
  }
  return value
}

function gradeOverrides(value: unknown, barLabel: string): GradeOverride[] {
  const label = barLabel + ' grade override'
  const slots = new Set<number>()
  const chordText = (value: unknown) => {
    const text = boundedText(value, label, 4096, false)
    const chords = originalChords(text)
    if (chords.length !== 1 || chords[0].hold || chords[0].unknown) {
      throw new Error(label + ' must identify one sounding chord per side.')
    }
    return text
  }
  return list(value, label + 's', MAX_CHORDS_PER_BAR).map(entry => {
    const input = record(entry, label)
    const { slot, level } = input
    if (typeof slot !== 'number' || !Number.isInteger(slot) || slot < 1 || slot > MAX_CHORDS_PER_BAR || slots.has(slot)) {
      throw new Error(label + ' needs a unique one-based slot.')
    }
    slots.add(slot)
    if (level !== 'minor' && level !== 'correct' && level !== 'major') {
      throw new Error(label + ' must be minor, correct or major.')
    }
    const review: GradeOverride = { slot, level, answer: chordText(input.answer), reference: chordText(input.reference) }
    if (input.reason !== undefined) review.reason = boundedText(input.reason, label + ' reason', MAX_BAR_NOTE)
    return review
  })
}

/** Validate and rebuild known fields so imported objects cannot carry extra properties. */
function validateCharts(value: unknown): Chart[] {
  const seenIds = new Set<string>()
  const id = (value: unknown, label: string): string => {
    const result = boundedText(value, `${label} ID`, 128, false)
    if (result !== result.trim()) throw new Error(`${label} ID cannot begin or end with whitespace.`)
    if (seenIds.has(result)) throw new Error(`Duplicate ID "${result}". Every chart, bar, chord, and melody note needs a unique ID.`)
    seenIds.add(result)
    if (seenIds.size > MAX_TOTAL_ITEMS) throw new Error(`The import exceeds the ${MAX_TOTAL_ITEMS}-item limit.`)
    return result
  }

  return list(value, 'Charts', MAX_CHARTS).map((chartValue, chartIndex) => {
    const label = `Chart ${chartIndex + 1}`
    const input = record(chartValue, label)
    const chart: Chart = {
      id: id(input.id, label),
      name: boundedText(input.name, `${label} name`, 160, false),
      sourceKey: pitchClass(input.sourceKey, `${label} source key`),
      bars: [],
    }
    if (input.timeSignature !== undefined) chart.timeSignature = meter(input.timeSignature, label)
    let barLength = measure(chart.timeSignature ?? DEFAULT_METER).length
    if (input.bpm !== undefined) {
      if (typeof input.bpm !== 'number' || !Number.isInteger(input.bpm) || input.bpm < MIN_BPM || input.bpm > MAX_BPM) throw new Error(`Tempo must be a whole number from ${MIN_BPM} to ${MAX_BPM} BPM.`)
      chart.bpm = input.bpm
    }
    if (input.recordingRate !== undefined) {
      if (input.recordingRate !== 1 && input.recordingRate !== 0.5) throw new Error('Recording speed must be 1x or ½x.')
      chart.recordingRate = input.recordingRate
    }
    if (input.metronome !== undefined) {
      if (typeof input.metronome !== 'boolean') throw new Error('Metronome must be on or off.')
      chart.metronome = input.metronome
    }
    chart.bars = list(input.bars, `${label} bars`, MAX_BARS_PER_CHART).map((barValue, barIndex) => {
      const barLabel = `${label}, bar ${barIndex + 1}`
      const inputBar = record(barValue, barLabel)
      const bar: Bar = { id: id(inputBar.id, barLabel), chords: [] }
      if (inputBar.originalText !== undefined) {
        bar.originalText = boundedText(inputBar.originalText, `${barLabel} original chords`, 4096)
        originalChords(bar.originalText)
      }
      if (inputBar.referenceText !== undefined) {
        if (bar.originalText !== undefined) throw new Error(`${barLabel} cannot contain both original and reference text.`)
        bar.referenceText = boundedText(inputBar.referenceText, `${barLabel} reference chords`, 4096)
        if (originalChords(bar.referenceText).some(c => c.unknown)) {
          throw new Error(`${barLabel} reference cannot contain an unknown chord.`)
        }
      }
      if (inputBar.repeatOf !== undefined) {
        const source = inputBar.repeatOf
        if (typeof source !== 'number' || !Number.isInteger(source) || source < 1 || source > barIndex) {
          throw new Error(`${barLabel} repeatOf must name an earlier bar starting at 1.`)
        }
        bar.repeatOf = source
      }
      if (inputBar.gradeOverrides !== undefined) bar.gradeOverrides = gradeOverrides(inputBar.gradeOverrides, barLabel)
      if (inputBar.timeSignature !== undefined) {
        bar.timeSignature = meter(inputBar.timeSignature, barLabel)
        barLength = measure(bar.timeSignature).length
      }
      if (inputBar.keyOffset !== undefined) bar.keyOffset = pitchClass(inputBar.keyOffset, `${barLabel} key offset`)
      if (inputBar.newRow !== undefined) {
        if (typeof inputBar.newRow !== 'boolean') throw new Error(`${barLabel} newRow must be a boolean.`)
        if (inputBar.newRow) bar.newRow = true
      }
      if (inputBar.referenceNote !== undefined) bar.referenceNote = boundedText(inputBar.referenceNote, `${barLabel} reference note`, MAX_BAR_NOTE)
      if (inputBar.note !== undefined) bar.note = boundedText(inputBar.note, `${barLabel} note`, MAX_BAR_NOTE)
      if (inputBar.section !== undefined) bar.section = boundedText(inputBar.section, `${barLabel} section`, 120)
      if (inputBar.time !== undefined) bar.time = boundedText(inputBar.time, `${barLabel} time`, 32)
      bar.chords = list(inputBar.chords, `${barLabel} chords`, MAX_CHORDS_PER_BAR).map((chordValue, chordIndex) => {
        const chordLabel = `${barLabel}, chord ${chordIndex + 1}`
        const inputChord = record(chordValue, chordLabel)
        if (!validQuality(inputChord.quality)) {
          throw new Error(`${chordLabel} has an unknown quality.`)
        }
        const chord: Chord = {
          id: id(inputChord.id, chordLabel),
          root: pitchClass(inputChord.root, `${chordLabel} root`),
          quality: inputChord.quality,
        }
        if (inputChord.bass !== undefined) chord.bass = pitchClass(inputChord.bass, `${chordLabel} slash bass`)
        for (const part of ['root', 'bass'] as const) {
          const field = `${part}Spelling` as const
          const spelling = inputChord[field]
          if (spelling === undefined) continue
          const match = typeof spelling === 'string' && /^([b#♭♯]?)([1-7])$/u.exec(spelling)
          if (!match || parseDegree(match[1], match[2]) !== chord[part]) {
            throw new Error(`${chordLabel} has an invalid ${part} spelling.`)
          }
          chord[field] = match[0]
        }
        if (inputChord.hold !== undefined) {
          if (inputChord.hold !== true) throw new Error(`${chordLabel} hold must be true when present.`)
          chord.hold = true
        }
        if (inputChord.unknown !== undefined) {
          if (inputChord.unknown !== true || chord.hold) throw new Error(`${chordLabel} has an invalid unknown marker.`)
          chord.unknown = true
        }
        return chord
      })
      if (inputBar.melody !== undefined) {
        bar.melody = list(inputBar.melody, `${barLabel} melody`, MAX_MELODY_NOTES_PER_BAR).map((noteValue, noteIndex) => {
          const noteLabel = `${barLabel}, melody note ${noteIndex + 1}`
          const inputNote = record(noteValue, noteLabel)
          if (typeof inputNote.pitch !== 'number' || !Number.isInteger(inputNote.pitch) || inputNote.pitch < 0 || inputNote.pitch > 127) {
            throw new Error(`${noteLabel} pitch must be a whole MIDI number from 0 to 127.`)
          }
          if (typeof inputNote.offset !== 'number' || !Number.isFinite(inputNote.offset) || inputNote.offset < 0 || inputNote.offset >= barLength) {
            throw new Error(`${noteLabel} offset must be a finite number of beats from 0 up to, but not including, ${barLength}.`)
          }
          if (typeof inputNote.duration !== 'number' || !Number.isFinite(inputNote.duration) || inputNote.duration <= 0 || inputNote.duration > MAX_MELODY_DURATION_BEATS) {
            throw new Error(`${noteLabel} duration must be positive and at most ${MAX_MELODY_DURATION_BEATS} beats.`)
          }
          if (typeof inputNote.velocity !== 'number' || !Number.isFinite(inputNote.velocity) || inputNote.velocity < 0 || inputNote.velocity > 1) {
            throw new Error(`${noteLabel} velocity must be a finite number from 0 to 1.`)
          }
          return {
            id: id(inputNote.id, noteLabel),
            pitch: inputNote.pitch,
            offset: inputNote.offset,
            duration: inputNote.duration,
            velocity: inputNote.velocity,
          }
        })
      }
      return bar
    })
    if (input.timing !== undefined) chart.timing = validateTiming(input.timing, chart.bars, chart.timeSignature)
    return chart
  })
}

export function parseCharts(json: string): Chart[] {
  if (typeof json !== 'string' || json.length > MAX_IMPORT_CHARACTERS) {
    throw new Error(`Choose a chart JSON file smaller than ${MAX_IMPORT_CHARACTERS / 1_000_000} MB.`)
  }
  let value: unknown
  try {
    value = JSON.parse(json)
  } catch {
    throw new Error('This is not valid JSON. Choose an exported chart JSON file.')
  }
  const envelope = record(value, 'Chart file')
  if (envelope.version !== STORAGE_VERSION) throw new Error('Unsupported chart file version. Expected version 1.')
  return validateCharts(envelope.charts)
}

export function serializeCharts(charts: Chart[]): string {
  const json = JSON.stringify({ version: STORAGE_VERSION, charts: validateCharts(charts) }, null, 2)
  if (json.length > MAX_IMPORT_CHARACTERS) throw new Error('These charts are too large to save in one file.')
  return json
}

export interface Anchor {
  id: string
  start: number
  /** Absolute timestamps of the interior beats in the active meter. Beat 1 is start. */
  beats?: number[]
}

export interface Timing {
  version: 1
  title: string
  url: string
  duration: number
  end: number
  bars: Anchor[]
}

export function validateTiming(value: unknown, bars: Bar[], opening?: string): Timing {
  const data = record(value, 'Recording timing')
  if (data.version !== 1) throw Error('Unsupported timing version.')
  const title = boundedText(data.title, 'Recording title', 512, false)
  const url = boundedText(data.url ?? '', 'Recording source', 2048)
  if (url && !/^https?:\/\//i.test(url)) throw Error('Expected a web address for the recording source.')
  const { duration, end } = data
  if (typeof duration !== 'number' || !(duration > 0 && duration <= 900)
    || typeof end !== 'number' || !(end > 0 && end <= duration)) throw Error('Invalid recording duration or final timestamp.')
  const points = list(data.bars, 'Timing map', MAX_BARS_PER_CHART)
  if (!bars.length || points.length !== bars.length) throw Error('Timing must cover every bar.')
  let previous = -1
  const time = (t: unknown): number => {
    if (typeof t !== 'number' || !(t >= 0 && t > previous && t < end)) throw Error('Timestamps must increase within the recording.')
    previous = t
    return t
  }
  const meters = barMeters(bars, opening)
  const anchors = points.map((point, i) => {
    const entry = record(point, 'Bar timing')
    const id = bars[i].id
    if (entry.id !== id) throw Error('Timing must match chart bar IDs in order.')
    const anchor: Anchor = { id, start: time(entry.start) }
    if (entry.beats !== undefined) {
      const count = meters[i].count - 1
      const beats = list(entry.beats, 'Interior beats', count)
      if (beats.length !== count) throw Error(`Provide ${count} interior beats for bar ${i + 1}.`)
      anchor.beats = beats.map(time)
    }
    return anchor
  })
  return { version: 1, title, url, duration, end, bars: anchors }
}

/** Convert a fraction of a measure to seconds, following any uneven beat anchors. */
export function barTime(map: Timing, index: number, fraction: number) {
  const bar = map.bars[index]
  const next = map.bars[index + 1]?.start ?? map.end
  if (fraction >= 1) return next
  if (!bar.beats?.length) return bar.start + fraction * (next - bar.start)
  const offset = fraction * (bar.beats.length + 1)
  const i = Math.floor(offset)
  const a = bar.beats[i - 1] ?? bar.start
  return a + ((bar.beats[i] ?? next) - a) * (offset - i)
}

/** Change meter without moving recorded downbeats or touching chord entries. */
export function changeMeter(chart: Chart, index: number, signature?: string): Chart {
  const bars = chart.bars.slice()
  const bar = { ...bars[index] }
  if (index && signature) bar.timeSignature = signature
  else delete bar.timeSignature
  bars[index] = bar
  const next = { ...chart, bars }
  if (!index) next.timeSignature = signature
  const map = chart.timing
  if (map) {
    const meters = barMeters(bars, next.timeSignature)
    next.timing = { ...map, bars: map.bars.map((point, i) => {
      const count = meters[i].count
      if (!point.beats || point.beats.length === count - 1) return point
      const beats = Array.from({ length: count - 1 }, (_, j) => barTime(map, i, (j + 1) / count))
      return { ...point, beats }
    }) }
  }
  return next
}

export function copyChart(chart: Chart): Chart {
  const bars = chart.bars.map(b => ({
    ...b, id: makeId(), chords: b.chords.map(c => ({ ...c, id: makeId() })),
    melody: b.melody?.map(note => ({ ...note, id: makeId() })),
  }))
  const timing = chart.timing && { ...chart.timing, bars: chart.timing.bars.map((point, i) => ({ ...point, id: bars[i].id })) }
  return { ...chart, bars, id: makeId(), timing }
}
