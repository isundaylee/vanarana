import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  barVersions, chartVersions, playbackVersion, correctionLevel, originalChords, QUALITIES, KEYS, STORAGE_VERSION, MAX_IMPORT_CHARACTERS,
  MAX_CHARTS, MAX_BARS_PER_CHART, MAX_CHORDS_PER_BAR,
  MAX_MELODY_NOTES_PER_BAR, MAX_MELODY_DURATION_BEATS,
  makeId, createChart, degreeName, noteName, chordLabel, chordMidi,
  parseCharts, serializeCharts, parseBarText, barText,
} from '../src/transcription/model.ts'

const chord = (overrides = {}) => ({ id: 'chord-1', root: 0, quality: 'major', ...overrides })
const chart = (overrides = {}) => ({
  id: 'chart-1', name: 'Afternoon sketch', sourceKey: 2,
  bars: [{ id: 'bar-1', section: 'Verse', time: '0:12', chords: [chord({ bass: 4 })] }],
  ...overrides,
})
const envelope = charts => JSON.stringify({ version: STORAGE_VERSION, charts })
const malformedChord = overrides => envelope([chart({ bars: [{ id: 'bar-1', chords: [chord(overrides)] }] })])


test('charts begin with four empty bars and unique, stable IDs', () => {
  const first = createChart('  New song  ')
  const second = createChart()
  assert.equal(first.name, 'New song')
  assert.equal(first.sourceKey, 0)
  assert.equal(first.bars.length, 4)
  assert.ok(first.bars.every(bar => bar.chords.length === 0))
  assert.equal(second.name, 'Untitled chart')
  assert.equal(createChart('  ').name, 'Untitled chart')
  const ids = [first.id, ...first.bars.map(bar => bar.id), second.id, ...second.bars.map(bar => bar.id), makeId()]
  assert.equal(new Set(ids).size, ids.length)
  assert.deepEqual(parseCharts(serializeCharts([first, second])), [first, second])
  assert.throws(() => createChart('x'.repeat(161)), /160/)
})

test('degree labels include exactly the twelve requested chromatic choices', () => {
  assert.deepEqual(Array.from({ length: 12 }, (_, index) => degreeName(index)),
    ['1', 'b2', '2', 'b3', '3', '4', 'b5', '5', 'b6', '6', 'b7', '7'])
  assert.equal(KEYS.length, 12)
  for (const invalid of [-1, 12, 0.5, NaN, Infinity, '0', null]) {
    assert.throws(() => degreeName(invalid), /0 to 11/)
    assert.throws(() => noteName(0, invalid), /0 to 11/)
  }
})

test('letter notes follow target-key spelling while relative degrees remain unchanged', () => {
  assert.equal(noteName(0, 1), 'Db')
  assert.equal(noteName(4, 2), 'F#')
  assert.equal(noteName(11, 7), 'F#')
  assert.equal(noteName(7, 10), 'F')
  assert.equal(noteName(5, 6), 'Cb')
  assert.equal(noteName(1, 1), 'Ebb')
  const input = chord({ root: 7, quality: 'dominant', bass: 11 })
  assert.equal(chordLabel(input, 'degrees', 0), '57/7')
  assert.equal(chordLabel(input, 'degrees', 2), '57/7')
  assert.equal(chordLabel(input, 'letters', 0), 'G7/B')
  assert.equal(chordLabel(input, 'letters', 2), 'A7/C#')
  assert.deepEqual(input, chord({ root: 7, quality: 'dominant', bass: 11 }))
})

test('quality choices use the five exact baseline suffixes and correct intervals', () => {
  assert.deepEqual(QUALITIES.map(value => value.id), ['major', 'minor', 'half-diminished', 'diminished7', 'dominant'])
  assert.deepEqual(QUALITIES.map(value => value.suffix), ['', 'm', 'm7b5', 'dim7', '7'])
  assert.deepEqual(QUALITIES.map(value => chordLabel(chord({ quality: value.id }), 'degrees', 0)),
    ['1', '1m', '1m7b5', '1dim7', '17'])
  assert.deepEqual(QUALITIES.map(value => chordMidi(chord({ quality: value.id }), 0)), [
    [60, 64, 67], [60, 63, 67], [60, 63, 66, 70], [60, 63, 66, 69], [60, 64, 67, 70],
  ])
  assert.throws(() => chordLabel(chord({ quality: 'unknown' }), 'degrees', 0), /quality/)
})

test('fixed MIDI voicings transpose, preserve chord intervals, and put slash bass below', () => {
  assert.deepEqual(chordMidi(chord(), 2), [62, 66, 69])
  assert.deepEqual(chordMidi(chord({ root: 11 }), 2), [61, 65, 68])
  assert.deepEqual(chordMidi(chord({ bass: 4 }), 0), [52, 60, 64, 67])
  assert.deepEqual(chordMidi(chord({ bass: 0 }), 0), [48, 60, 64, 67])
  for (let key = 0; key < 12; key++) {
    for (let root = 0; root < 12; root++) {
      for (const quality of QUALITIES) {
        const midi = chordMidi(chord({ root, quality: quality.id }), key)
        assert.deepEqual(midi.map(note => note - midi[0]), quality.intervals)
        assert.equal(midi[0] % 12, (key + root) % 12)
        for (let bass = 0; bass < 12; bass++) {
          const slash = chordMidi(chord({ root, quality: quality.id, bass }), key)
          assert.deepEqual(slash.slice(1), midi)
          assert.equal(slash[0] % 12, (key + bass) % 12)
          assert.ok(slash[0] < slash[1])
          assert.ok(slash.every(note => Number.isInteger(note) && note >= 0 && note <= 127))
        }
      }
    }
  }
})

test('bar text parses equal chord and hold slots, slash basses, and all qualities', () => {
  const parsed = parseBarText('  1 . 5/7 6m  ')
  assert.deepEqual(parsed.map(({ id, ...value }) => value), [
    { root: 0, quality: 'major' },
    { root: 0, quality: 'major', hold: true },
    { root: 7, quality: 'major', bass: 11 },
    { root: 9, quality: 'minor' },
  ])
  assert.equal(new Set(parsed.map(value => value.id)).size, parsed.length)
  assert.equal(barText({ id: 'bar', chords: parsed }), '1 . 5/7 6m')
  assert.deepEqual(parseBarText('1 1m 1m7b5 1dim7 17').map(value => value.quality), QUALITIES.map(value => value.id))
  assert.equal(barText({ id: 'bar', chords: parseBarText('b3m7b5/#4 57/b7 7dim7/2') }), 'b3m7b5/b5 57/b7 7dim7/2')
  assert.deepEqual(parseBarText(' \n\t '), [])
  assert.equal(barText({ id: 'bar', chords: [] }), '')
})

test('degree text accepts chromatic degrees and canonicalizes equivalent accidentals', () => {
  const text = '1 b2 2 b3 3 4 #4 5 b6 6 b7 7'
  const parsed = parseBarText(text)
  assert.deepEqual(parsed.map(value => value.root), Array.from({ length: 12 }, (_, index) => index))
  assert.equal(barText({ id: 'bar', chords: parsed }), text.replace('#4', 'b5'))
  assert.equal(barText({ id: 'bar', chords: parseBarText('b1 #1 #2 b4 #3 b5 #5 #6 #7 ♭3/♯4') }), '7 b2 b3 3 4 b5 b6 b7 1 b3/b5')
  for (const quality of QUALITIES) {
    for (let root = 0; root < 12; root++) {
      for (let bass = 0; bass < 12; bass++) {
        const original = chord({ root, quality: quality.id, bass })
        const [parsed] = parseBarText(chordLabel(original, 'degrees', 0))
        const { id, ...actual } = parsed
        const { id: originalId, ...expected } = original
        assert.deepEqual(actual, expected)
      }
    }
  }
})

test('bar text rejects incomplete and unsupported tokens rather than truncating them', () => {
  for (const text of ['5/', '5/#', '5/7x', '5//7', '5/7/1', '1dimX', '1m7b', '8', '0', '11', '12', 'b', '#', 'C', '1,', '1.', '..', '1 . nope']) {
    assert.throws(() => parseBarText(text), /Entry \d+.*not a complete degree chord/)
  }
  for (const value of [null, undefined, 1, []]) assert.throws(() => parseBarText(value), /must be text/)
  assert.equal(parseBarText(Array(MAX_CHORDS_PER_BAR).fill('.').join(' ')).length, MAX_CHORDS_PER_BAR)
  assert.throws(() => parseBarText(Array(MAX_CHORDS_PER_BAR + 1).fill('1').join(' ')), /at most 64/)
})

test('holds display as dots, do not generate an attack, and survive version 1 storage', () => {
  const held = chord({ hold: true })
  assert.equal(chordLabel(held, 'degrees', 0), '.')
  assert.equal(chordLabel(held, 'letters', 2), '.')
  assert.deepEqual(chordMidi(held, 2), [])
  const original = chart({ bars: [{ id: 'bar-1', chords: parseBarText('1 . 5/7 . .') }] })
  assert.deepEqual(parseCharts(serializeCharts([original])), [original])
  assert.equal(JSON.parse(serializeCharts([original])).version, 1)
  assert.equal(parseCharts(serializeCharts([chart()]))[0].bars[0].chords[0].hold, undefined)
  for (const value of [false, null, 0, 1, '.', 'true', {}]) {
    assert.throws(() => parseCharts(malformedChord({ hold: value })), /hold must be true/)
  }
})

const melodyNote = (overrides = {}) => ({ id: 'melody-1', pitch: 62, offset: 3.5, duration: 5.25, velocity: 0.8, ...overrides })
const chartWithMelody = (notes = [melodyNote()]) => chart({ bars: [{ ...chart().bars[0], melody: notes }] })

test('optional melody notes round-trip in version 1, including cross-bar duration and metadata', () => {
  const original = chartWithMelody([melodyNote(), melodyNote({ id: 'melody-2', pitch: 127, offset: 0, duration: 0.001, velocity: 0 })])
  original.bpm = 143
  original.metronome = false
  assert.deepEqual(parseCharts(serializeCharts([original])), [original])
  assert.equal(JSON.parse(serializeCharts([original])).version, 1)
  assert.equal(parseCharts(serializeCharts([chart()]))[0].bars[0].melody, undefined)
  assert.deepEqual(parseCharts(serializeCharts([chartWithMelody([])]))[0].bars[0].melody, [])
  const input = chartWithMelody([melodyNote({ untrusted: 'stripped' })])
  assert.deepEqual(parseCharts(envelope([input]))[0].bars[0].melody, [melodyNote()])
})

test('melody validation rejects malformed notes, nonfinite timing, and invalid MIDI values', () => {
  for (const invalid of [null, 'notes', {}, 1]) {
    assert.throws(() => serializeCharts([chartWithMelody(invalid)]), /melody.*list/)
  }
  for (const invalid of [null, 'note', []]) {
    assert.throws(() => serializeCharts([chartWithMelody([invalid])]), /object/)
  }
  for (const pitch of [-1, 128, 62.5, NaN, Infinity, '62', null, undefined]) {
    assert.throws(() => serializeCharts([chartWithMelody([melodyNote({ pitch })])]), /pitch/)
  }
  for (const offset of [-0.001, 4, 10, NaN, Infinity, '0', null, undefined]) {
    assert.throws(() => serializeCharts([chartWithMelody([melodyNote({ offset })])]), /offset/)
  }
  for (const duration of [0, -1, MAX_MELODY_DURATION_BEATS + 0.001, NaN, Infinity, '1', null, undefined]) {
    assert.throws(() => serializeCharts([chartWithMelody([melodyNote({ duration })])]), /duration/)
  }
  for (const velocity of [-0.001, 1.001, NaN, Infinity, '1', null, undefined]) {
    assert.throws(() => serializeCharts([chartWithMelody([melodyNote({ velocity })])]), /velocity/)
  }
  assert.doesNotThrow(() => serializeCharts([chartWithMelody([
    melodyNote({ id: 'low', pitch: 0, duration: MAX_MELODY_DURATION_BEATS, velocity: 0 }),
    melodyNote({ id: 'high', pitch: 127, offset: 0, duration: Number.MIN_VALUE, velocity: 1 }),
  ])]))
})

test('melody IDs share the global uniqueness and item limits with chart data', () => {
  for (const id of ['', ' ', ' leading', 'trailing ', 'x'.repeat(129), null, 1, 'chart-1', 'bar-1', 'chord-1']) {
    assert.throws(() => serializeCharts([chartWithMelody([melodyNote({ id })])]), /ID/)
  }
  assert.throws(() => serializeCharts([chartWithMelody([melodyNote(), melodyNote()])]), /Duplicate ID/)
  assert.throws(() => serializeCharts([chartWithMelody(Array(MAX_MELODY_NOTES_PER_BAR + 1).fill(melodyNote()))]), /at most 256/)
  const manyNotes = chart({ bars: Array.from({ length: 100 }, (_, barIndex) => ({
    id: `bar-${barIndex}`, chords: [],
    melody: Array.from({ length: 250 }, (_, noteIndex) => melodyNote({ id: `note-${barIndex}-${noteIndex}` })),
  })) })
  assert.throws(() => serializeCharts([manyNotes]), /25000-item limit/)
})

test('exports a versioned list and round-trips chart metadata, order, and slash bass', () => {
  const second = chart({ id: 'chart-2', name: 'Another chart', sourceKey: 11, bars: [] })
  const original = [chart(), second]
  const json = serializeCharts(original)
  assert.equal(JSON.parse(json).version, STORAGE_VERSION)
  const imported = parseCharts(json)
  assert.deepEqual(imported, original)
  assert.notEqual(imported[0], original[0])
  assert.notEqual(imported[0].bars, original[0].bars)
  assert.deepEqual(parseCharts(serializeCharts([])), [])
})

test('unrecognized properties cannot survive an import or pollute object prototypes', () => {
  const original = JSON.parse(envelope([chart()]))
  original.charts[0].untrusted = { dangerous: true }
  original.charts[0].bars[0].unexpected = 'ignored'
  original.charts[0].bars[0].chords[0].constructor = { prototype: { polluted: true } }
  const json = JSON.stringify(original).replace('"version":1', '"__proto__":{"polluted":true},"version":1')
  assert.deepEqual(parseCharts(json), [chart()])
  assert.equal({}.polluted, undefined)
})

test('rejects malformed JSON, incompatible versions, and malformed chart structures', () => {
  for (const json of ['', '{', 'not json']) assert.throws(() => parseCharts(json), /valid JSON/)
  for (const value of [null, [], 1]) assert.throws(() => parseCharts(JSON.stringify(value)), /object/)
  for (const version of [undefined, '1', 0, 2]) {
    assert.throws(() => parseCharts(JSON.stringify({ version, charts: [] })), /version/)
  }
  for (const charts of [null, {}, [null], [chart({ name: '' })], [chart({ bars: null })]]) {
    assert.throws(() => parseCharts(envelope(charts)))
  }
  assert.throws(() => parseCharts(envelope([chart({ bars: [{ id: 'bar-1', chords: null }] })])), /chords/)
  assert.throws(() => parseCharts(envelope([chart({ bars: [{ id: 'bar-1', chords: [null] }] })])), /object/)
})

test('rejects noninteger/out-of-range pitches, invalid qualities, and oversized metadata', () => {
  for (const invalid of [-1, 12, 0.5, null, '3', NaN, Infinity]) {
    assert.throws(() => parseCharts(malformedChord({ root: invalid })), /root/)
    assert.throws(() => parseCharts(malformedChord({ bass: invalid })), /bass/)
    assert.throws(() => parseCharts(envelope([chart({ sourceKey: invalid })])), /source key/)
  }
  assert.throws(() => parseCharts(malformedChord({ root: undefined })), /root/)
  assert.throws(() => parseCharts(malformedChord({ quality: 'unknown' })), /quality/)
  assert.throws(() => parseCharts(envelope([chart({ name: 'x'.repeat(161) })])), /160/)
  assert.throws(() => parseCharts(envelope([chart({ name: 'Line\nbreak' })])), /control/)
  for (const metadata of [{ section: 'x'.repeat(121) }, { time: 'x'.repeat(33) }, { time: 5 }]) {
    assert.throws(() => parseCharts(envelope([chart({ bars: [{ id: 'bar-1', chords: [], ...metadata }] })])))
  }
  assert.throws(() => serializeCharts([chart({ sourceKey: NaN })]), /source key/)
})

test('IDs must be nonempty strings and unique across every chart, bar, and chord', () => {
  for (const id of ['', ' ', 1, null, 'leading ', 'x'.repeat(129)]) {
    assert.throws(() => parseCharts(envelope([chart({ id })])), /ID/)
  }
  assert.throws(() => parseCharts(envelope([chart(), chart()])), /Duplicate ID/)
  assert.throws(() => parseCharts(envelope([chart({ bars: [{ id: 'chart-1', chords: [] }] })])), /Duplicate ID/)
  assert.throws(() => parseCharts(malformedChord({ id: 'bar-1' })), /Duplicate ID/)
})

test('import size and per-list limits prevent unbounded chart data', () => {
  assert.throws(() => parseCharts(' '.repeat(MAX_IMPORT_CHARACTERS + 1)), /smaller/)
  assert.throws(() => parseCharts(envelope(Array(MAX_CHARTS + 1).fill(chart()))), /at most/)
  assert.throws(() => parseCharts(envelope([chart({ bars: Array(MAX_BARS_PER_CHART + 1).fill({}) })])), /at most/)
  assert.throws(() => parseCharts(envelope([chart({ bars: [{ id: 'bar-1', chords: Array(MAX_CHORDS_PER_BAR + 1).fill({}) }] })])), /at most/)
})

test('tempo is optional for old charts and round-trips with validated bounds', () => {
  const chart = createChart('Tempo')
  assert.equal(parseCharts(serializeCharts([chart]))[0].bpm, undefined)
  for (const bpm of [40, 120, 240]) assert.equal(parseCharts(serializeCharts([{ ...chart, bpm }]))[0].bpm, bpm)
  for (const bpm of [0, 39, 241, 100.5, NaN, Infinity, '120']) assert.throws(() => serializeCharts([{ ...chart, bpm }]), /Tempo/)
})


test('metronome is optional for old charts and round-trips boolean settings only', () => {
  const chart = createChart('Metronome')
  assert.equal(parseCharts(serializeCharts([chart]))[0].metronome, undefined)
  for (const metronome of [true, false]) assert.equal(parseCharts(serializeCharts([{ ...chart, metronome }]))[0].metronome, metronome)
  for (const metronome of [0, 1, 'false', null]) assert.throws(() => serializeCharts([{ ...chart, metronome }]), /Metronome/)
})

test('recording speed is optional and only supports full or half speed', () => {
  const chart = createChart('Recording speed')
  assert.equal(parseCharts(serializeCharts([chart]))[0].recordingRate, undefined)
  for (const recordingRate of [1, 0.5]) assert.equal(parseCharts(serializeCharts([{ ...chart, recordingRate }]))[0].recordingRate, recordingRate)
  for (const recordingRate of [0, 2, 0.25, '0.5', NaN, null]) assert.throws(() => serializeCharts([{ ...chart, recordingRate }]), /Recording speed/)
})

test('backup validation rejects invalid key offsets and inconsistent slash spellings', () => {
  for (const keyOffset of [-1, 12, null, 1.5, '1']) {
    const song = chart()
    song.bars[0].keyOffset = keyOffset
    assert.throws(() => parseCharts(envelope([song])), /key offset/)
  }
  assert.throws(() => parseCharts(malformedChord({ bass: 7, bassSpelling: '#5' })), /bass spelling/)
})

test('extended chart chords retain their suffixes and intervals', () => {
  const chords = parseBarText('5sus4 3/#5 b79 6m9')
  assert.equal(barText({ chords }), '5sus4 3/#5 b79 6m9')
  assert.deepEqual(chords.map(value => chordLabel(value, 'letters', 2)), ['Asus4', 'F#/A#', 'C9', 'Bm9'])
  assert.deepEqual(chords.map(value => chordMidi(value, 2)), [
    [69, 74, 76], [58, 66, 70, 73], [60, 64, 67, 70, 74], [71, 74, 78, 81, 85],
  ])
})

test('opt-in chart spellings preserve chromatic roots and bass through backup and transposition', () => {
  const song = createChart()
  song.bars[0].chords = parseBarText('#4m/#1 b5/♯4', true)
  const [bar] = parseCharts(serializeCharts([song]))[0].bars
  assert.equal(barText(bar), '#4m/#1 b5/♯4')
  assert.deepEqual(bar.chords.map(chord => chordLabel(chord, 'letters', 0)), ['F#m/C#', 'Gb/F#'])
  bar.chords[0].rootSpelling = '#2'
  assert.throws(() => serializeCharts([{...song, bars:[bar]}]), /root spelling/)
})

test('review preserves the original and compares harmony independently of spelling', () => {
  const chart = createChart()
  const originalText = '1 2m 5 #4 1 5 .'
  chart.bars = [{ id: 'bar', originalText, chords: parseBarText('1/3 2m7 57 b5 1m 4 1') }]
  const [saved] = parseCharts(serializeCharts([chart]))
  assert.equal(saved.bars[0].originalText, originalText)
  const before = originalChords(originalText)
  assert.deepEqual(saved.bars[0].chords.map((c, i) => correctionLevel(before[i], c)),
    ['minor', 'minor', 'minor', undefined, 'major', 'major', 'major'])
  assert.deepEqual(chordMidi(parseBarText('1maj7')[0], 0), [60, 64, 67, 71])
  chart.bars[0].originalText = 'invalid'
  assert.throws(() => serializeCharts([chart]))
})

test('practice answers, unknowns and hidden references survive a round trip independently', () => {
  const chart = createChart()
  chart.bars[0].referenceText = '4maj7 5/7 6m'
  chart.bars[1].referenceText = '1'
  chart.bars[2].chords = parseBarText('4')
  assert.deepEqual(barVersions(chart.bars[0]).levels, [])
  chart.bars[0].chords = parseBarText('4 2')
  assert.deepEqual(barVersions(chart.bars[0]).levels, ['minor', 'major', 'missing'])
  chart.bars[0].chords = parseBarText('4 5/7 1')
  const [saved] = parseCharts(serializeCharts([chart]))
  assert.deepEqual(barVersions(saved.bars[0]).levels, ['minor', 'correct', 'major'])
  assert.deepEqual(barVersions(saved.bars[2]).levels, [])
  assert.deepEqual(playbackVersion(saved, true).bars.map(barText), ['4maj7 5/7 6m', '1', '4', ''])
  assert.deepEqual(playbackVersion(saved, false).bars.map(barText), ['4 5/7 1', '', '4', ''])
  assert.equal(saved.bars[1].chords.length, 0)
  chart.bars[1].originalText = '2'
  assert.throws(() => serializeCharts([chart]), /both original and reference/)
  chart.bars[1].originalText = undefined
  chart.bars[1].referenceText = 'not a chord'
  assert.throws(() => serializeCharts([chart]))
})

test('altered dominants round-trip, play the specified tension and grade it as a minor difference', () => {
  const chords = parseBarText('57b9 57#9 57♯11 57♭13/7')
  const text = '57b9 57#9 57#11 57b13/7'
  assert.equal(barText({ chords }), text)
  assert.deepEqual(chords.map(c => chordLabel(c, 'letters', 0)), ['G7b9', 'G7#9', 'G7#11', 'G7b13/B'])
  const study = createChart('Alterations')
  study.bars[0].chords = chords
  study.bars[0].referenceText = text
  const bar = parseCharts(serializeCharts([study]))[0].bars[0]
  assert.deepEqual(barVersions(bar).levels, Array(4).fill('correct'))
  const [plain, other] = parseBarText('57 47')
  bar.chords.forEach((c, i) => {
    assert.deepEqual(chordMidi(c, 0), [...(i === 3 ? [59] : []), 67, 71, 74, 77, [80, 82, 85, 87][i]])
    assert.equal(correctionLevel(plain, c), 'minor')
    assert.equal(correctionLevel(c, chords[(i + 1) % 4]), 'minor')
    assert.equal(correctionLevel(other, c), 'major')
  })
  for (const invalid of ['57b', '57#', '57#1', '57b11']) assert.throws(() => parseBarText(invalid))
})

test('dominant thirteenths play the natural extension and grade seventh-only answers as minor', () => {
  const study = createChart('Thirteenths')
  study.bars[0].referenceText = '513 513 513'
  study.bars[0].chords = parseBarText('513 57 57b13')
  const bar = parseCharts(serializeCharts([study]))[0].bars[0]
  assert.equal(barText(bar), '513 57 57b13')
  assert.equal(chordLabel(bar.chords[0], 'letters', 0), 'G13')
  assert.deepEqual(chordMidi(bar.chords[0], 0), [67, 71, 74, 77, 88])
  assert.deepEqual(barVersions(bar).levels, ['correct', 'minor', 'minor'])
})

test('9b13 includes both tensions and grades either omission as minor', () => {
  const study = createChart('Combined tensions')
  study.bars[0].chords = parseBarText('69♭13 67b13 69 67')
  study.bars[0].referenceText = '69b13 69b13 69b13 69b13'
  const bar = parseCharts(serializeCharts([study]))[0].bars[0]
  assert.equal(barText(bar), '69b13 67b13 69 67')
  assert.equal(chordLabel(bar.chords[0], 'letters', 6), 'Eb9b13')
  assert.deepEqual(chordMidi(bar.chords[0], 6), [63, 67, 70, 73, 77, 83])
  assert.deepEqual(barVersions(bar).levels, ['correct', 'minor', 'minor', 'minor'])
})

test('composed chords round-trip through both degree text and v1 storage', () => {
  const text = '1dim 1aug 1sus2 16 1m6 169/3 2mM7 2mM9 2mM13 4maj9#11 1maj13 2m11 57sus4 59sus4 513sus4 57#9b13 513b9 59#11 57b5 57#5 57no3no5 1add9/3'
  const song = createChart()
  song.bars[0].chords = parseBarText(text)
  song.bars[0].referenceText = text
  const [saved] = parseCharts(serializeCharts([song]))
  const bar = saved.bars[0]
  assert.equal(barText(bar), text)
  assert.deepEqual(barVersions(bar).levels, bar.chords.map(() => 'correct'))
  assert.equal(chordLabel(bar.chords[5], 'letters', 0), 'C69/E')
  assert.equal(chordLabel(bar.chords[6], 'letters', 0), 'DmM7')
  assert.equal(barText({ chords: parseBarText('57♭9♭13 4maj9♯11/♭3') }), '57b9b13 4maj9#11/b3')
})

test('chord construction replaces altered intervals, keeps suspensions and applies omissions', () => {
  const expected = {
    '1dim': [0,3,6], '1aug': [0,4,8], '1mM7': [0,3,7,11], '1mM9': [0,3,7,11,14],
    '1m11': [0,3,7,10,14,17], '19sus4': [0,5,7,10,14], '1sus2': [0,2,7],
    '16/9': [0,4,7,9,14], '1maj9#11': [0,4,7,11,14,18],
    '113b9': [0,4,7,10,13,21], '17#9b13': [0,4,7,10,15,20],
    '17b5no3': [0,6,10], '17no5add11': [0,4,10,17], '17b9#11b13': [0,4,10,13,18,20],
  }
  for (const [text, intervals] of Object.entries(expected)) {
    assert.deepEqual(chordMidi(parseBarText(text)[0], 0).map(n => n - 60), intervals, text)
  }
})

test('grade the harmony sustained on both sides without changing written slots', () => {
  const grade = (answer, referenceText) => barVersions({ chords: parseBarText(answer), referenceText }).levels
  assert.deepEqual(grade('6m . 1/5 .', '6m7 . 6m7/5 1'), ['minor', 'minor', 'major', 'minor'])
  assert.deepEqual(grade('1/5 . .', '1/5 1 4'), ['correct', 'minor', 'major'])
  assert.deepEqual(grade('1 1/5 1', '1 . .'), ['correct', 'minor', 'correct'])
  assert.deepEqual(grade('1 . .', '4 . .'), ['major', 'major', 'major'])
  assert.deepEqual(grade('1 ? .', '1 5 1'), ['correct', 'major', 'major'])
  assert.deepEqual(grade('. .', '1 1'), ['major', 'major'])
  assert.deepEqual(grade('1', '1 .'), ['correct', 'missing'])
})

test('holds cross bars and key changes at the original pitch and stop at empty bars', () => {
  const bar = (answer, referenceText, keyOffset) => ({ chords: parseBarText(answer), referenceText, keyOffset })
  const bars = [bar('5/7', '5'), bar('.', '.'), bar('. .', '1/3 .', 7), bar('', '1'), bar('.', '1')]
  const versions = chartVersions(bars)
  assert.deepEqual(versions.map(v => v.levels), [['minor'], ['minor'], ['correct', 'correct'], [], ['major']])
  assert.equal(barText({ chords: versions[2].answer }), '. .')
  assert.equal(barText({ chords: versions[2].reference }), '1/3 .')
  assert.deepEqual(chartVersions([bar('1', undefined), bar('1', '.')])[1].levels, ['major'])
})

test('conflicting sevenths are major errors while omissions retain partial credit', () => {
  for (const [a, b, level] of [
    ['17add9', '1maj9', 'major'], ['17', '1maj7', 'major'], ['2m7', '2mM7', 'major'],
    ['7dim7', '7m7b5', 'major'], ['59sus4', '5maj9sus4', 'major'],
    ['1', '1maj7', 'minor'], ['1add9', '1maj9', 'minor'], ['16', '1maj7', 'minor'],
    ['17add9', '19', 'correct'], ['511sus4', '59sus4', 'correct'],
  ]) {
    for (const [answer, referenceText] of [[a, b], [b, a]]) {
      assert.deepEqual(barVersions({ chords: parseBarText(answer), referenceText }).levels, [level], answer + ' vs ' + referenceText)
    }
  }
  const bar = { chords: parseBarText('17'), referenceText: '17 1maj7' }
  assert.equal(barVersions(bar).holdHints, 0)
  assert.deepEqual(barVersions({ ...bar, chords: parseBarText('17 .') }).levels, ['correct', 'major'])
})

test('suspensions alone are minor differences', () => {
  for (const [answer, reference, level] of [
    ['5', '5sus4', 'minor'], ['5', '5sus2', 'minor'], ['57', '57sus4', 'minor'],
    ['5sus2', '5sus4', 'minor'], ['5sus4', '4sus4', 'major'], ['5sus4', '5aug', 'major'],
    ['5', '5m', 'major'], ['5', '5dim', 'major'],
  ]) {
    for (const [a, b] of [[answer, reference], [reference, answer]]) {
      assert.deepEqual(barVersions({ chords: parseBarText(a), referenceText: b }).levels, [level], a + ' vs ' + b)
    }
  }
})

test('grading compares musical identity independently of spelling and compact piano voicings', () => {
  const grade = (a, b) => correctionLevel(...parseBarText(a + ' ' + b))
  for (const [a, b] of [['57b9b13','57b13b9'], ['57add9','59'], ['16/9','16add9'],
    ['1aug','1#5'], ['1dim','1mb5'], ['1maj13','1maj7add9add13']]) {
    assert.equal(grade(a,b), undefined)
  }
  for (const b of ['57no3','57no5','57#11','57b9b13','513','57/7']) assert.equal(grade('57',b), 'minor')
  for (const b of ['5m7','5aug','5dim7','47']) assert.equal(grade('57',b), 'major')
  assert.equal(grade('2m7','2mM7'), 'major')
  assert.equal(grade('513','57add13'), 'minor')
})

test('full credit follows the complete pitch set and bass across different chord roots', () => {
  const grade = (answer, referenceText) => barVersions({ chords: parseBarText(answer), referenceText }).automatic
  for (const [a, b] of [
    ['57sus4b9', '4m6/5'], ['6m7', '16/6'], ['2m7', '46/2'], ['5sus4', '1sus2/5'],
    ['1/2', '1add9/2'],
  ]) {
    assert.deepEqual(grade(a, b), ['correct'])
    assert.deepEqual(grade(b, a), ['correct'])
  }
  assert.deepEqual(grade('57sus4b9 .', '4m6/5'), ['correct', 'correct'])
  assert.deepEqual(grade('57sus4b9', '4m6/5 4m6/5'), ['correct', 'missing'])
  assert.deepEqual(grade('6m7 37/#5 3m7 513', '16 #5dim7 1maj9/3 57add13'),
    ['major', 'major', 'major', 'minor'])
})

test('the grammar rejects incomplete, contradictory and malformed combinations on entry and import', () => {
  for (const text of ['1mM','1mMaj7','1maj','1maj6','1m7sus4','17b9#9','17#5no5','17no3no3',
    '17add','1sus4no3','16/9/','16/9/9','17b13b13','1add9b9','17add9garbage']) {
    assert.throws(() => parseBarText(text), /not a complete degree chord/, text)
  }
  for (const quality of ['composed:unknown','composed:7#','composed:7b9#9','composed:constructor']) {
    assert.throws(() => parseCharts(malformedChord({ quality })), /quality/)
  }
})

test('six-nine chords use a single slash for bass while older text and stored IDs still load', () => {
  assert.equal(barText({ chords: parseBarText('16/9/3 169/3 2m6/9 2m69 69') }), '169/3 169/3 2m69 2m69 69')
  const old = parseCharts(malformedChord({ quality: 'composed:6/9', bass: 4 }))[0]
  assert.equal(barText(old.bars[0]), '169/3')
  assert.deepEqual(chordMidi(old.bars[0].chords[0], 0), [52, 60, 64, 67, 69, 74])
})

test('unknown attempts are silent, red and distinct from blank bars and holds', () => {
  const song = createChart()
  song.bars[0].chords = parseBarText('1 ? .')
  const [saved] = parseCharts(serializeCharts([song]))
  const bar = saved.bars[0]
  assert.equal(barText(bar), '1 ? .')
  assert.equal(chordLabel(bar.chords[1], 'letters', 4), '?')
  assert.deepEqual(chordMidi(bar.chords[1], 4), [])
  assert.deepEqual(barVersions(bar).levels, [undefined, 'major', undefined])
  assert.throws(() => parseCharts(malformedChord({ hold: true, unknown: true })), /unknown marker/)
  assert.throws(() => parseCharts(malformedChord({ unknown: 'yes' })), /unknown marker/)
  bar.referenceText = '1 ? .'
  assert.throws(() => serializeCharts([saved]), /reference cannot contain/)
})

test('a review applies only to its slot and matching pair, including held chords', () => {
  const chart = createChart('Review')
  const bar = chart.bars[0]
  const review = {slot: 2, answer: 'b2aug', reference: '2mM7/#1', level: 'minor', reason: 'Shared bass.'}
  bar.chords = parseBarText('2m b2aug', true)
  bar.referenceText = '2m7 2mM7/#1'
  bar.gradeOverrides = [review]
  const [saved] = parseCharts(serializeCharts([chart]))
  assert.deepEqual(saved.bars[0], bar)
  assert.deepEqual(barVersions(bar).automatic, ['minor', 'major'])
  assert.deepEqual(barVersions(bar).levels, ['minor', 'minor'])
  assert.deepEqual(barVersions({...bar, referenceText: '2m7 4'}).levels, ['minor', 'major'])
  assert.deepEqual(barVersions({...bar, chords: parseBarText('2m 4')}).levels, ['minor', 'major'])
  assert.deepEqual(barVersions({...bar, chords: parseBarText('2m ?')}).levels, ['minor', 'major'])
  assert.deepEqual(barVersions({...bar, chords: parseBarText('2m')}).levels, ['minor', 'missing'])
  assert.deepEqual(barVersions({...bar, chords: []}).levels, [])
  assert.deepEqual(barVersions({...bar, chords: parseBarText('2m b2aug 4')}).levels, ['major', 'major', 'major'])
  const held = { ...bar, chords: parseBarText('. .') }
  assert.deepEqual(chartVersions([bar, held])[1].levels, ['major','minor'])
  assert.deepEqual(chartVersions([{...bar, chords: parseBarText('4')}, held])[1].levels, ['major','major'])
  assert.deepEqual(barVersions({...bar, gradeOverrides: [{...review, level: 'correct'}]}).levels, ['minor', 'correct'])
})

test('reject malformed grade overrides and duplicate slot decisions', () => {
  const chart = createChart('Review')
  const review = {slot: 1, answer: '1', reference: '4', level: 'minor'}
  for (const invalid of [{slot: 0}, {slot: 1.5}, {level: 'missing'}, {answer: '?'}, {reference: '.'},
    {answer: '1 2'}, {reason: 'x'.repeat(241)}]) {
    chart.bars[0].gradeOverrides = [{...review, ...invalid}]
    assert.throws(() => serializeCharts([chart]), /grade override/)
  }
  chart.bars[0].gradeOverrides = [review, review]
  assert.throws(() => serializeCharts([chart]), /unique/)
})

test('a single reference spans every answer slot without changing playback or the next hold', () => {
  const bar = { id: 'a', chords: parseBarText('513sus4 5'), referenceText: '59sus4' }
  const next = { id: 'b', chords: parseBarText('. 4 . 59sus4'), referenceText: '.' }
  const bars = [bar, next]
  const [first, second] = chartVersions(bars)
  assert.deepEqual(first.levels, ['minor', 'minor'])
  assert.deepEqual(second.levels, ['minor', 'major', 'major', 'correct'])
  assert.equal(barText({ chords: first.reference }), '59sus4 .')
  assert.equal(barText(playbackVersion(chart({ bars }), true).bars[0]), '59sus4')
  assert.equal(barText(bar), '513sus4 5')
  assert.equal(bar.referenceText, '59sus4')
})

test('missing slots suggest only consecutive holds that avoid a major correction', () => {
  const bar = (answer, referenceText) => ({ chords: parseBarText(answer), referenceText })
  const hints = (answer, reference) => barVersions(bar(answer, reference)).holdHints
  assert.equal(hints('4', '4 4'), 1)
  assert.equal(hints('4', '4maj7 . 4/6'), 2)
  assert.equal(hints('4 .', '4 . 4sus4'), 1)
  assert.equal(hints('4', '4 4m 4'), 0)
  assert.equal(hints('4', '4 4 5 4'), 1)
  assert.equal(hints('4 ?', '4 4 4'), 0)
  assert.equal(hints('', '4 4'), 0)
  assert.equal(hints('.', '. .'), 0)
  const next = { ...bar('.', '1 .'), keyOffset: 5 }
  assert.equal(chartVersions([bar('4', '4'), next])[1].holdHints, 1)
  const reviewed = { ...bar('4', '4 2m'), gradeOverrides: [{slot: 2, answer: '4', reference: '2m', level: 'minor'}] }
  const preview = barVersions(reviewed)
  assert.equal(preview.holdHints, 1)
  assert.deepEqual(preview.levels, ['correct', 'missing'])
  assert.equal(preview.overrides.size, 0)
})

test('adding a dominant seventh is major while omitting it earns partial credit', () => {
  const bar = (answer, referenceText) => ({ chords: parseBarText(answer), referenceText })
  for (const [dominant, plain] of [['17', '1'], ['57/7', '5/7'], ['19', '1add9'], ['57sus4', '5sus4']]) {
    assert.deepEqual(barVersions(bar(dominant, plain)).levels, ['major'])
    assert.deepEqual(barVersions(bar(plain, dominant)).levels, ['minor'])
  }
  assert.deepEqual(barVersions(bar('1maj7 2m7 17add9', '1 2m 17')).levels, ['minor', 'minor', 'minor'])
  assert.deepEqual(barVersions(bar('17 .', '17 1')).levels, ['correct', 'major'])
  assert.equal(barVersions(bar('17', '17 1')).holdHints, 0)
  assert.equal(barVersions(bar('1', '1 17')).holdHints, 1)
  const override = {slot: 1, answer: '17', reference: '1', level: 'minor'}
  const reviewed = barVersions({...bar('17', '1'), gradeOverrides: [override]})
  assert.deepEqual(reviewed.automatic, ['major'])
  assert.deepEqual(reviewed.levels, ['minor'])
})

test('bass warnings use sounding bass after holds, key changes and reviewed grades', () => {
  const bar = (answer, referenceText) => ({ chords: parseBarText(answer), referenceText })
  const versions = chartVersions([
    bar('1/5 .', '1/5 1'),
    { ...bar('. .', '4/1 4'), keyOffset: 7 },
    bar('4 4/6 4/1 4 4 ?', '4maj7 4maj7/6 4/6 4/6 5 4'),
  ])
  assert.deepEqual(versions[0].bassWarnings, [false, true])
  assert.deepEqual(versions[1].bassWarnings, [false, true])
  assert.deepEqual(versions[2].bassWarnings, [false, false, true, true, false, false])
  const reviewed = barVersions({ ...bar('1 1 1/5', '6m 6m/1 1'), gradeOverrides: [
    {slot: 1, answer: '1', reference: '6m', level: 'minor'},
    {slot: 2, answer: '1', reference: '6m/1', level: 'minor'},
    {slot: 3, answer: '1/5', reference: '1', level: 'correct'},
  ] })
  assert.deepEqual(reviewed.bassWarnings, [true, false, false])
})
