import { keyReviews } from './key-review.mjs'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = process.env.VANARANA_ROOT || fileURLToPath(new URL('../../../../', import.meta.url))
const moduleUrl = file => pathToFileURL(resolve(root, 'src/transcription', file))
const { unpack, pack } = await import(moduleUrl('package.ts'))
const { KEYS, parseBarText, barText, chartVersions, barKeys, barMeters, qualityDefinition } = await import(moduleUrl('model.ts'))
const challenge = process.argv[2] === '--challenge'
const args = process.argv.slice(challenge ? 3 : 2)
const [input, review, output] = args
if (args.length !== (challenge ? 2 : 3) || (!challenge && resolve(input) === resolve(output))) {
  throw Error('Usage: node reference.mjs --challenge aligned.zip draft.json OR node reference.mjs aligned.zip references.json new-output.zip')
}
const { chart, audio } = unpack(readFileSync(input))
const references = JSON.parse(readFileSync(review, 'utf8'))
if (!references || Array.isArray(references) || typeof references !== 'object' ||
    Object.keys(references).length !== chart.bars.length) {
  throw Error('Review every bar from 1 to ' + chart.bars.length + '. Use null for uncertain bars.')
}
const counts = { references: 0, unanswered: 0, missing: 0, correct: 0, minor: 0, major: 0 }
const unresolved = []
const keys = barKeys(chart.bars, chart.sourceKey)
const meters = barMeters(chart.bars, chart.timeSignature)
const checks = []
const triads = chart.bars.map(() => [])
let sounding = []
let dominant
let bass
chart.bars.forEach((bar, i) => {
  const number = i + 1
  if (!Object.hasOwn(references, number)) throw Error('Missing review for bar ' + number)
  const entry = references[number]
  const marked = entry !== null && typeof entry === 'object'
  if (marked && (typeof entry.referenceText !== 'string' || !Number.isInteger(entry.repeatOf) ||
      entry.repeatOf < 1 || entry.repeatOf >= number)) {
    throw Error('Bar ' + number + ' needs referenceText and a one-based repeatOf pointing to an earlier bar')
  }
  const text = marked ? entry.referenceText : entry
  if (text === null) {
    triads[i] = null
    sounding = []
    bass = undefined
    dominant = undefined
    if (challenge) checks.push({ number, beats: meters[i].count, slot: 0, slots: 1, label: '?', notes: sounding })
    unresolved.push(number)
    return
  }
  if (typeof text !== 'string' || !text.trim()) throw Error('Expected chords or null at bar ' + number)
  try {
    const chords = parseBarText(text, true)
    if (chords.some(chord => chord.unknown)) throw Error('Use null for uncertain reference bars, not ?')
    chords.forEach((chord, slot) => {
      const quality = qualityDefinition(chord.quality)
      const root = (keys[i] + chord.root) % 12
      const third = !chord.hold && quality.third !== undefined ? root + quality.third : undefined
      if (!chord.hold) {
        if (quality.fifth === 7 && [3, 4].includes(quality.third)) triads[i].push({ root, third: quality.third })
        // Audit all written tones, even when the piano omits one for clarity.
        const tones = quality.intervals.map(interval => root + interval)
        bass = (keys[i] + (chord.bass ?? chord.root)) % 12
        sounding = chord.bass === undefined ? tones : [...tones, keys[i] + chord.bass]
        dominant = quality.dominant ? tones : undefined
      }
      if (!challenge && !dominant && ![3, 4].includes(third - root)) return
      checks.push({
        number, beats: meters[i].count, slot, slots: chords.length, root, third,
        notes: sounding, dominant, bass, label: barText({ chords: [chord] }),
      })
    })
    if (challenge) return
    // Migrate a legacy correction to the learner's original answer before replacing its reference.
    if (bar.originalText !== undefined) {
      bar.chords = parseBarText(bar.originalText, true).map((chord, index) => ({
        ...chord, id: bar.chords[index]?.id ?? chord.id,
      }))
      delete bar.originalText
    }
    if (marked) bar.repeatOf = entry.repeatOf
    bar.referenceText = barText({ chords })
    counts.references++
    if (!bar.chords.length) counts.unanswered++
  } catch (error) { throw Error('Bar ' + number + ': ' + error.message) }
})
for (const { from, to, active, candidate } of keyReviews(triads, keys)) {
  console.log(`Key review bars ${from}–${to}: compare 1=${KEYS[active]} with 1=${KEYS[candidate]} and its relative minor. Check entry and return.`)
}
if (checks.length) {
  const audit = fileURLToPath(new URL('./check_thirds.py', import.meta.url))
  execFileSync('uv', ['run', audit, resolve(input)], {
    input: JSON.stringify({ checks, challenge }), stdio: ['pipe', 'inherit', 'inherit'],
  })
}
if (!challenge) {
  chartVersions(chart.bars).forEach(({ levels }, i) => {
    if (references[i + 1] !== null) for (const level of levels) counts[level]++
  })
  writeFileSync(output, pack(chart, audio), { flag: 'wx' })
  console.log(chart.name, counts, 'Unresolved (left unchanged):', unresolved.join(', ') || 'none')
}
