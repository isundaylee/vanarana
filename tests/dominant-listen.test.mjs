import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buildTrack } from '../src/ear-training/dominantTrack.ts'
import { colors } from '../src/ear-training/dominantVoicings.ts'

const read = path => readFileSync(new URL('../public' + path, import.meta.url))
const files = { '♭9': 'flat9', '9': '9', '♯9': 'sharp9', '♯11': 'sharp11', '♭13': 'flat13', '13': '13' }
const rate = 22050

test('hands-free WAV leaves three seconds after each question and speaks the selected colors in order', async t => {
  t.mock.method(globalThis, 'fetch', async path => new Response(read(path)))
  const options = { pool: colors, plain: true, combine: false, randomRoot: true, vary: true, root: 0 }
  for (const context of [false, true]) {
    const settings = context ? { ...options, context, combine: true, pool: ['♭9', '13'], plain: false } : options
    const { audio, cues } = await buildTrack(settings, new AbortController().signal)
    assert.equal(audio.type, 'audio/wav')
    assert.equal(cues.length, 120)
    if (context) assert.ok(cues.some(c => c.answer.length === 2))
    else assert.ok(cues.some(c => !c.answer.length))
    const header = Buffer.from(await audio.slice(0, 44).arrayBuffer())
    assert.equal(header.readUInt32LE(4), audio.size - 8)
    assert.equal(header.readUInt32LE(40), audio.size - 44)
    const offset = seconds => 44 + 2 * Math.round(seconds * rate)
    for (const cue of cues.slice(0, 8)) {
      const reveal = offset(cue.reveal)
      assert.equal(reveal - offset(cue.start), 2 * Math.round(rate * (context ? 6.2 : 4.4)))
      const gap = reveal - 3 * rate * 2
      const chord = Buffer.from(await audio.slice(offset(cue.start), gap).arrayBuffer())
      assert.ok(chord.some(n => n !== 0))
      const silence = Buffer.from(await audio.slice(gap, reveal).arrayBuffer())
      assert.ok(silence.every(n => n === 0))
      let pos = reveal
      for (const name of cue.answer.length ? cue.answer.map(c => files[c]) : ['plain']) {
        const word = read('/audio/dominant/' + name + '.wav').subarray(44)
        assert.deepEqual(Buffer.from(await audio.slice(pos, pos + word.length).arrayBuffer()), word)
        pos += word.length + 2 * Math.round(rate * 0.14)
      }
    }
  }
})
