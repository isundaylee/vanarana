/** Roots and slash basses are semitones relative to the chart's tonic. */
export type Quality = 'major' | 'minor' | 'half-diminished' | 'diminished7' | 'dominant' | 'sus4' | 'dominant9' | 'dominant9Flat13' | 'dominant13' | 'dominantFlat9' | 'dominantSharp9' | 'dominantSharp11' | 'dominantFlat13' | 'minor9' | 'minor7' | 'major7'

export interface Chord {
  id: string
  root: number
  quality: Quality
  bass?: number
  rootSpelling?: string
  bassSpelling?: string
  /** A timed continuation slot. Pitch fields are inert when this is true. */
  hold?: true
}

/** One note attack, stored at its onset in the chart's original/source key. */
export interface MelodyNote {
  id: string
  /** Absolute MIDI pitch in sourceKey, before any playback transposition. */
  pitch: number
  /** Quarter-note beats from the beginning of the owning bar, in [0, 4). */
  offset: number
  /** Quarter-note beats; sustained notes may extend across subsequent bars. */
  duration: number
  /** Normalized MIDI velocity in [0, 1]. */
  velocity: number
}

export interface Bar {
  id: string
  originalText?: string
  /** In practice bars, chords are the learner's editable answer. Missing means ungraded. */
  referenceText?: string
  chords: Chord[]
  melody?: MelodyNote[]
  /** From this bar onward, semitones above the chart tonic. Zero restores it. */
  keyOffset?: number
  newRow?: boolean
  section?: string
  time?: string
}

export interface Chart {
  timing?: Timing
  id: string
  name: string
  sourceKey: number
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

export interface QualityDefinition {
  id: Quality
  label: string
  suffix: string
  intervals: number[]
}

export const QUALITIES: QualityDefinition[] = [
  { id: 'major', label: 'Major', suffix: '', intervals: [0, 4, 7] },
  { id: 'minor', label: 'Minor', suffix: 'm', intervals: [0, 3, 7] },
  { id: 'half-diminished', label: 'Half-diminished', suffix: 'm7b5', intervals: [0, 3, 6, 10] },
  { id: 'diminished7', label: 'Diminished seventh', suffix: 'dim7', intervals: [0, 3, 6, 9] },
  { id: 'dominant', label: 'Dominant seventh', suffix: '7', intervals: [0, 4, 7, 10] },
]

// Keep the audition grid compact while allowing richer chords in chart text.
const chartQualities: QualityDefinition[] = [
  ...QUALITIES,
  { id: 'major7', label: 'Major seventh', suffix: 'maj7', intervals: [0, 4, 7, 11] },
  { id: 'minor7', label: 'Minor seventh', suffix: 'm7', intervals: [0, 3, 7, 10] },
  { id: 'sus4', label: 'Suspended fourth', suffix: 'sus4', intervals: [0, 5, 7] },
  { id: 'dominant9', label: 'Dominant ninth', suffix: '9', intervals: [0, 4, 7, 10, 14] },
  { id: 'dominant9Flat13', label: 'Dominant ninth flat thirteenth', suffix: '9b13', intervals: [0, 4, 7, 10, 14, 20] },
  { id: 'dominant13', label: 'Dominant thirteenth', suffix: '13', intervals: [0, 4, 7, 10, 21] },
  { id: 'dominantFlat9', label: 'Dominant seventh flat ninth', suffix: '7b9', intervals: [0, 4, 7, 10, 13] },
  { id: 'dominantSharp9', label: 'Dominant seventh sharp ninth', suffix: '7#9', intervals: [0, 4, 7, 10, 15] },
  { id: 'dominantSharp11', label: 'Dominant seventh sharp eleventh', suffix: '7#11', intervals: [0, 4, 7, 10, 18] },
  { id: 'dominantFlat13', label: 'Dominant seventh flat thirteenth', suffix: '7b13', intervals: [0, 4, 7, 10, 20] },
  { id: 'minor9', label: 'Minor ninth', suffix: 'm9', intervals: [0, 3, 7, 10, 14] },
]

/** The array index is the absolute pitch class of the key. */
export const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

const DEGREES = ['1', 'b2', '2', 'b3', '3', '4', 'b5', '5', 'b6', '6', 'b7', '7']
const DEGREE_LETTERS = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6]
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
const NATURAL_PITCHES = [0, 2, 4, 5, 7, 9, 11]
const QUALITY_BY_ID = new Map(chartQualities.map(quality => [quality.id, quality]))
const QUALITY_BY_SUFFIX = new Map(chartQualities.map(quality => [quality.suffix, quality.id]))

export const DEFAULT_BPM = 120
export const MIN_BPM = 40
export const MAX_BPM = 240

export const STORAGE_VERSION = 1
export const MAX_IMPORT_CHARACTERS = 2_000_000
export const MAX_CHARTS = 200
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

/** Fixed root-position chord tones, with an optional slash bass below the chord. */
export function chordMidi(chord: Chord, key: number): number[] {
  if (chord.hold) return []
  const quality = qualityDefinition(chord.quality)
  const root = 60 + (pitchClass(chord.root, 'Chord root') + pitchClass(key, 'Key')) % 12
  const notes = quality.intervals.map(interval => root + interval)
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
    if (token === '.') return { id: newId(), root: 0, quality: 'major', hold: true }
    // Consume the entire token: an unfinished slash or quality is never silently saved.
    const match = /^([b#♭♯]?)([1-7])([a-z0-9#♭♯]*)(?:\/([b#♭♯]?)([1-7]))?$/u.exec(token)
    const quality = match && QUALITY_BY_SUFFIX.get(match[3].replace('♭', 'b').replace('♯', '#'))
    if (!match || !quality) {
      const label = token.length > 32 ? `${token.slice(0, 32)}…` : token
      throw new Error(`Entry ${index + 1} ("${label}") is not a complete degree chord. Use 1–7 with optional b or #, a quality (${chartQualities.map(q => q.suffix).filter(Boolean).join(', ')}), a slash bass, or . to hold.`)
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
  if (!text.includes('=')) return { newRow, key: undefined, chords: text }
  const match = /^\s*1\s*=\s*([A-Ga-g])([b#♭♯]?)(?=\s|$)/u.exec(text)
  if (!match) throw new Error('Start the bar with a key such as 1=Eb or 1=F#, then enter chords separated by spaces.')
  const degree = LETTERS.indexOf(match[1].toUpperCase()) + 1
  return { newRow, key: parseDegree(match[2], String(degree)), chords: text.slice(match[0].length) }
}

export function originalChords(text: string) {
  return parseBarText(text, true, () => '')
}

function triad(quality: Quality) {
  return qualityDefinition(quality).intervals.slice(0, 3).join(',')
}

export function correctionLevel(original: Chord | undefined, current: Chord | undefined) {
  if (!original || !current || original.hold !== current.hold) return 'major'
  if (current.hold) return
  if (original.root !== current.root || triad(original.quality) !== triad(current.quality)) return 'major'
  if (original.quality !== current.quality || (original.bass ?? original.root) !== (current.bass ?? current.root)) return 'minor'
}

/** Old reviews store the correction in chords. Practice charts keep the reference separate. */
export function barVersions(bar: Bar) {
  const practice = bar.referenceText !== undefined
  const answer = bar.originalText === undefined ? bar.chords : originalChords(bar.originalText)
  const reference = bar.referenceText === undefined ? bar.chords : originalChords(bar.referenceText)
  const graded = practice ? answer.length > 0 : bar.originalText !== undefined
  const hasExtra = graded && answer.length > reference.length
  const levels = !graded ? [] : hasExtra ? answer.map(() => 'major' as const)
    : reference.map((chord, i) => {
      if (!answer[i]) return 'missing' as const
      return correctionLevel(answer[i], chord) ?? (practice ? 'correct' : undefined)
    })
  return { answer, reference, hasExtra, levels }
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

function qualityDefinition(value: Quality): QualityDefinition {
  const definition = QUALITY_BY_ID.get(value)
  if (!definition) throw new Error('Unknown chord quality.')
  return definition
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
        originalChords(bar.referenceText)
      }
      if (inputBar.keyOffset !== undefined) bar.keyOffset = pitchClass(inputBar.keyOffset, `${barLabel} key offset`)
      if (inputBar.newRow !== undefined) {
        if (typeof inputBar.newRow !== 'boolean') throw new Error(`${barLabel} newRow must be a boolean.`)
        if (inputBar.newRow) bar.newRow = true
      }
      if (inputBar.section !== undefined) bar.section = boundedText(inputBar.section, `${barLabel} section`, 120)
      if (inputBar.time !== undefined) bar.time = boundedText(inputBar.time, `${barLabel} time`, 32)
      bar.chords = list(inputBar.chords, `${barLabel} chords`, MAX_CHORDS_PER_BAR).map((chordValue, chordIndex) => {
        const chordLabel = `${barLabel}, chord ${chordIndex + 1}`
        const inputChord = record(chordValue, chordLabel)
        if (typeof inputChord.quality !== 'string' || !QUALITY_BY_ID.has(inputChord.quality as Quality)) {
          throw new Error(`${chordLabel} has an unknown quality.`)
        }
        const chord: Chord = {
          id: id(inputChord.id, chordLabel),
          root: pitchClass(inputChord.root, `${chordLabel} root`),
          quality: inputChord.quality as Quality,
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
        return chord
      })
      if (inputBar.melody !== undefined) {
        bar.melody = list(inputBar.melody, `${barLabel} melody`, MAX_MELODY_NOTES_PER_BAR).map((noteValue, noteIndex) => {
          const noteLabel = `${barLabel}, melody note ${noteIndex + 1}`
          const inputNote = record(noteValue, noteLabel)
          if (typeof inputNote.pitch !== 'number' || !Number.isInteger(inputNote.pitch) || inputNote.pitch < 0 || inputNote.pitch > 127) {
            throw new Error(`${noteLabel} pitch must be a whole MIDI number from 0 to 127.`)
          }
          if (typeof inputNote.offset !== 'number' || !Number.isFinite(inputNote.offset) || inputNote.offset < 0 || inputNote.offset >= 4) {
            throw new Error(`${noteLabel} offset must be a finite number of beats from 0 up to, but not including, 4.`)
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
    if (input.timing !== undefined) chart.timing = validateTiming(input.timing, chart.bars)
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
  /** Absolute timestamps of beats 2–4. Beat 1 is start. */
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

export function validateTiming(value: unknown, bars: Bar[]): Timing {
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
  const anchors = points.map((point, i) => {
    const entry = record(point, 'Bar timing')
    const id = bars[i].id
    if (entry.id !== id) throw Error('Timing must match chart bar IDs in order.')
    const anchor: Anchor = { id, start: time(entry.start) }
    if (entry.beats !== undefined) {
      const beats = list(entry.beats, 'Interior beats', 3)
      if (beats.length !== 3) throw Error('Provide exactly three interior beats per bar.')
      anchor.beats = beats.map(time)
    }
    return anchor
  })
  return { version: 1, title, url, duration, end, bars: anchors }
}

export function copyChart(chart: Chart): Chart {
  const bars = chart.bars.map(b => ({
    ...b, id: makeId(), chords: b.chords.map(c => ({ ...c, id: makeId() })),
    melody: b.melody?.map(note => ({ ...note, id: makeId() })),
  }))
  const timing = chart.timing && { ...chart.timing, bars: chart.timing.bars.map((point, i) => ({ ...point, id: bars[i].id })) }
  return { ...chart, bars, id: makeId(), timing }
}
