import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
const root = process.env.VANARANA_ROOT || fileURLToPath(new URL('../../../../', import.meta.url))
const { parseCharts, serializeCharts, parseBarText, barText, makeId, MAX_BARS_PER_CHART } = await import(pathToFileURL(resolve(root, 'src/transcription/model.ts')))
const input = readFileSync(process.argv[2], 'utf8')
const data = JSON.parse(input)
function tonic(name) {
  const match = /^([A-G])([#b♭♯]?)$/.exec(name)
  if (!match) throw Error('Unsupported tonic ' + name)
  return ('C D EF G A B'.indexOf(match[1]) + (match[2] ? '#♯'.includes(match[2]) ? 1 : -1 : 0) + 12) % 12
}
function convert({name, rows, barCount, keys, times = {}, sections = {}, meters = {}}) {
  if (barCount !== undefined) {
    if (rows !== undefined || !Number.isInteger(barCount) || barCount < 1 || barCount > MAX_BARS_PER_CHART) {
      throw Error('Use either rows or an integer barCount from 1 to ' + MAX_BARS_PER_CHART)
    }
    rows = [Array(barCount).fill('')]
  }
  if (!keys?.[1] || !Array.isArray(rows) || !rows.every(Array.isArray)) throw Error('Supply keys[1] and a grid of rows')
  const sourceKey = tonic(keys[1])
  const bars = rows.flat().map((cell, i) => {
    const n = i + 1
    try {
      const chords = parseBarText(cell, true)
      const canonical = barText({chords})
      if (canonical !== cell.trim()) console.error('Bar', n, 'check spelling:', cell, '→', canonical)
      return { id: makeId(), chords, time: times[n], section: sections[n],
        timeSignature: n > 1 ? meters[n] : undefined,
        newRow: n > 1 && sections[n] ? true : undefined,
        keyOffset: n > 1 && keys[n] ? (tonic(keys[n]) - sourceKey + 12) % 12 : undefined }
    } catch (error) { throw Error('Bar ' + n + ': ' + error.message) }
  })
  for (const obj of [keys, times, sections, meters]) for (const n of Object.keys(obj)) {
    if (!bars[Number(n)-1]) throw Error('Invalid bar reference: ' + n)
  }
  return [{id:makeId(), name, sourceKey, timeSignature: meters[1], bars}]
}
const charts = data.charts ? parseCharts(input) : convert(data)
if (charts.length !== 1 || !charts[0].bars.length) throw Error('Expected one nonempty chart')
console.error(charts[0].name, charts[0].bars.length, 'bars, opening meter', charts[0].timeSignature ?? '4/4')
charts[0].bars.forEach((b,i) => { if (b.time || b.section || b.timeSignature || b.keyOffset !== undefined) console.error(i+1, b.time ?? '', b.section ?? '', b.timeSignature ?? '', 'key offset', b.keyOffset ?? '') })
if (process.argv[3]) {
  const changes = JSON.parse(readFileSync(process.argv[3], 'utf8'))
  for (const [number, text] of Object.entries(changes)) {
    const bar = charts[0].bars[Number(number) - 1]
    if (!bar || !/^[1-9]\d*$/.test(number)) throw Error('Invalid correction bar ' + number)
    if (bar.referenceText !== undefined) throw Error('Use reference.mjs to update practice references')
    const chords = parseBarText(text, true)
    if (text.trim() === barText(bar)) continue
    bar.originalText ??= barText(bar)
    bar.chords = chords.map((chord, i) => ({ ...chord, id: bar.chords[i]?.id ?? chord.id }))
    if (bar.originalText === barText(bar)) delete bar.originalText
    console.error('Bar', number, '→', barText(bar))
  }
}
console.log(serializeCharts(charts))
