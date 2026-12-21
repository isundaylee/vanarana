import { octavePlayback } from '../src/transcription/octave.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zipSync, unzipSync, strToU8 } from 'fflate'
import { transcriptionApi } from '../library.mjs'
import { barMeters, changeMeter, createChart, parseBarText, parseCharts, serializeCharts, copyChart, validateTiming } from '../src/transcription/model.ts'
import { ChordPlayer } from '../src/transcription/player.ts'
import { beatTime, timeline, SynchronizedPlayer } from '../src/transcription/synchronized.ts'
import { pack, unpack } from '../src/transcription/package.ts'

// Original synthesized exercise with a change from 120 to 150 BPM.
const audio = readFileSync(new URL('fixtures/tempo-study.mp3', import.meta.url))
function study() {
  const chart = createChart('Four-bar study')
  const starts = [0, 2, 4, 5.6]
  chart.bars.forEach((bar, i) => { bar.chords = parseBarText(['1 .', '4 5', '6m', '1'][i]) })
  chart.bars[2].keyOffset = 2
  chart.timing = { version: 1, title: 'Study', url: '', duration: 7.2, end: 7.2,
    bars: chart.bars.map((bar, i) => ({ id: bar.id, start: starts[i] })) }
  return chart
}

test('timeline maps uneven beats, equal chord subdivisions, holds, melody and metronome across tempo changes', () => {
  const chart = study()
  chart.timing.bars[1].beats = [2.4, 3.15, 3.5]
  chart.bars[1].melody = [{id:'m', pitch:60, velocity:1, offset:1.5, duration:3.5}]
  const { events, slots } = timeline(chart, 0)
  assert.equal(beatTime(chart.timing, 5.5), 2.775)
  assert.deepEqual(slots.map(s => s.start), [0, 1, 2, 3.15, 4, 5.6])
  const chords = events.filter(e => e.kind === 'chord')
  assert.equal(chords.length, 5)
  assert.equal(chords[0].end, 2)
  assert.equal(chords.at(-1).notes[0] % 12, 2)
  const melody = events.find(e => e.kind === 'melody')
  assert.equal(melody.start, 2.775)
  assert.equal(melody.end, 4.4)
  const clicks = events.filter(e => e.kind === 'click')
  assert.equal(clicks.length, 16)
  assert.deepEqual(clicks.filter(e => e.accent).map(e => e.start), [0,2,4,5.6])
  assert.equal(clicks[9].start, 4.4)
  chart.metronome = false
  assert.ok(!timeline(chart, 0).events.some(e => e.kind === 'click'))
})

test('copying preserves interior beats and remaps timing IDs', () => {
  const chart = study()
  chart.timing.bars[0].beats = [.5,1,1.5]
  chart.timing.bars[1].beats = [2.5,3,3.5]
  const copy = copyChart(chart)
  assert.notEqual(copy.bars[1].id, chart.bars[1].id)
  assert.equal(copy.bars[1].id, copy.timing.bars[1].id)
  assert.deepEqual(parseCharts(serializeCharts([copy]))[0].timing, copy.timing)
})

test('rejects incomplete, out-of-order, out-of-range and malformed anchors', () => {
  for (const breakMap of [
    m => m.version++, m => m.bars.pop(), m => m.bars.reverse(), m => m.bars[0].id = 'missing',
    m => m.bars[1].start = 0, m => m.bars[1].start = NaN, m => m.bars[1].beats = [3,3.3],
    m => m.bars[0].beats = [0.5,1,2], m => m.end = 5, m => m.duration = 7, m => m.url = 'javascript:foo',
  ]) {
    const chart = study()
    breakMap(chart.timing)
    assert.throws(() => validateTiming(chart.timing, chart.bars))
  }
})

test('ZIP import validates audio before publishing, preserves existing charts, reopens and reimports separate copies', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'vanarana-sync-'))
  const server = createServer(transcriptionApi({ directory }))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { server.close(); rmSync(directory, { recursive: true, force: true }) })
  const url = 'http://127.0.0.1:' + server.address().port + '/api/transcriptions'
  let tag = (await fetch(url)).headers.get('etag')
  const post = body => fetch(url, {method:'POST', body, headers:{'Content-Type':'application/zip','If-Match':tag}})
  const put = charts => fetch(url, {method:'PUT', body:serializeCharts(charts), headers:{'Content-Type':'application/json','If-Match':tag}})
  const plain = createChart('Existing')
  tag = (await put([plain])).headers.get('etag')
  const chart = study()
  const bytes = pack(chart, audio)
  const files = unzipSync(bytes)
  delete files['audio.mp3']
  const invalid = zipSync({ ...files, 'audio.mp3':audio, 'timing.json':strToU8('{"version":1}') })
  for (const bad of [invalid, zipSync(files), pack(chart, new Uint8Array([1,2,3])), pack({...chart, timing:{...chart.timing,duration:10}}, audio)]) {
    assert.equal((await post(bad)).status, 400)
    assert.equal(await (await fetch(url)).text(), serializeCharts([plain]))
  }
  assert.equal((await put([plain,chart])).status,400)
  const response = await post(bytes)
  assert.equal(response.status, 200)
  assert.equal((await post(bytes)).status, 412)
  tag = response.headers.get('etag')
  const [prior, saved] = parseCharts(await (await fetch(url)).text())
  assert.deepEqual(prior, plain)
  assert.notEqual(saved.id,chart.id)
  assert.equal(saved.timing.bars[2].id, saved.bars[2].id)
  const asset = url + '/' + saved.id + '/audio'
  const mp3 = Buffer.from(await (await fetch(asset)).arrayBuffer())
  assert.deepEqual(mp3,audio)
  const exported = pack(saved,mp3)
  const download = await fetch(url + "/" + saved.id + "/package")
  assert.equal(download.status, 200)
  assert.deepEqual(unpack(new Uint8Array(await download.arrayBuffer())).chart, saved)
  assert.deepEqual(unpack(exported).chart,saved)
  const again = await post(exported)
  const charts = parseCharts(await again.text())
  assert.equal(charts.length,3)
  assert.notEqual(charts[2].bars[2].id,saved.bars[2].id)
  assert.equal(charts[2].timing.bars[2].start,4)
  tag = again.headers.get('etag')
  assert.equal((await put([prior,charts[2]])).status,204)
  assert.equal((await fetch(asset)).status,404)
  assert.equal((await fetch(url+'/'+charts[2].id+'/audio')).status,200)
})

test('play from a bar, pause, seek, resume and stop share the same sample clock', async t => {
  const context = {
    currentTime: 10, state: 'running', destination: {},
    createBiquadFilter: () => ({ frequency: {}, gain: {}, connect() {}, disconnect() {} }),
    createGain() { return {gain:{}, connect(){}, disconnect(){}} },
    createBuffer(channels, samples) {
      return {duration:7.2, length:samples, getChannelData: () => new Float32Array(samples)}
    },
    createBufferSource() {
      const source = {
        connect(output) { this.output = output },
        disconnect(){},
        start(when, offset) { this.when = when; this.offset = offset },
        stop() { this.stopped = true },
      }
      sources.push(source)
      return source
    },
  }
  const sources = [], events = [], states = []
  let tick
  t.mock.method(globalThis, 'setInterval', fn => { tick = fn; return 0 })
  t.mock.method(globalThis, 'clearInterval', () => {})
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(audio))
  t.mock.method(ChordPlayer.prototype, 'getContext', () => context)
  t.mock.method(ChordPlayer.prototype, 'audioTime', () => context.currentTime)
  t.mock.method(ChordPlayer.prototype, 'prepare', async () => {})
  t.mock.method(ChordPlayer.prototype, 'scheduleChord', (notes, when, duration, output, age) => {
    events.push({ notes, when, duration, output, age })
  })
  const clicks = t.mock.method(ChordPlayer.prototype, 'scheduleClick', () => {})
  const player = new SynchronizedPlayer(state => states.push(state))
  t.after(() => player.dispose())
  const chart = study()
  await player.play(chart, 0, 4)
  assert.equal(states.at(-1).barIndex, 2)
  const source = sources[0]
  assert.equal(source.offset, 4)
  assert.equal(events[0].when, source.when)
  assert.equal(clicks.mock.calls[0].arguments[0], source.when)
  const clickOutput = clicks.mock.calls[0].arguments[3]
  player.setMetronome(false)
  assert.equal(clickOutput.gain.value, 0)
  player.setMetronome(true)
  assert.equal(clickOutput.gain.value, 1)
  assert.equal(source.stopped, undefined)
  player.mix(0, .3)
  assert.equal(source.output.gain.value, 0)
  assert.equal(events[0].output.gain.value, .3)
  context.currentTime = source.when + .5
  player.pause()
  assert.equal(states.at(-1).position, 4.5)
  assert.ok(source.stopped)
  const oldTick = tick
  context.currentTime = 21
  await player.play(chart, 0, 4.5)
  assert.equal(sources[1].offset, 4.5)
  assert.equal(events[1].age, .5)
  assert.equal(events[1].when, sources[1].when)
  assert.equal(fetch.mock.callCount(), 1)
  await player.play(chart, 0, 2)
  assert.ok(sources[1].stopped)
  assert.equal(states.at(-1).barIndex, 1)
  context.currentTime = sources[2].when + 1.1
  tick()
  assert.equal(states.at(-1).chordId, chart.bars[1].chords[1].id)
  assert.equal(clicks.mock.callCount(), 2, 'expired metronome ticks are skipped')
  context.currentTime = sources[2].when + 1.4
  tick()
  assert.equal(clicks.mock.calls[2].arguments[0], sources[2].when + 1.5)
  oldTick()
  assert.equal(states.at(-1).barIndex, 1)
  chart.bars[2].chords = parseBarText('1')
  player.refresh(chart, 0)
  const queued = events.length
  tick()
  assert.equal(events.length, queued, 'editing does not repeat queued attacks')
  context.currentTime = sources[2].when + 1.9
  tick()
  assert.deepEqual(events.at(-1).notes, [62, 66, 69], 'next bar uses the revised chord in its own key')
  assert.equal(sources[2].stopped, undefined)
  assert.equal(sources.length, 3, 'refresh keeps the same recording source')
  const clickCount = clicks.mock.callCount()
  const pianoStop = t.mock.method(ChordPlayer.prototype, 'stop', () => {})
  chart.bars[2].chords = parseBarText('4')
  player.refresh(chart, 0)
  tick()
  assert.equal(pianoStop.mock.callCount(), 1, 'the queued version is cancelled')
  assert.deepEqual(events.at(-1).notes, [67, 71, 74])
  assert.equal(events.at(-1).when, sources[2].when + 2)
  context.currentTime = sources[2].when + 2.5
  chart.bars[2].chords = parseBarText('1')
  player.refresh(chart, 0)
  tick()
  assert.equal(pianoStop.mock.callCount(), 2)
  assert.deepEqual(events.at(-1).notes, [62, 66, 69])
  assert.equal(events.at(-1).age, .5, 'the piano sample continues at the correct age')
  assert.equal(events.at(-1).when, context.currentTime)
  assert.ok(Math.abs(events.at(-1).duration - 1.1) < 1e-6)
  assert.equal(events.at(-1).output.gain.value, .3)
  assert.equal(clicks.mock.callCount(), clickCount)
  assert.equal(sources.length, 3)
  assert.equal(source.output.gain.value, 0)
  assert.equal(sources[2].stopped, undefined)
  player.stop()
  tick()
  assert.ok(sources[2].stopped)
  assert.equal(states.at(-1).playing, false)
})

test('slow playback follows the pitch-preserved recording across rate changes and pause', async t => {
  let media, tick
  const original = globalThis.Audio
  globalThis.Audio = class {
    play() { media = this }
    pause() { this.paused = true }
  }
  t.after(() => { if (original) globalThis.Audio = original; else delete globalThis.Audio })
  const context = {
    currentTime: 10,
    createBiquadFilter: () => ({ frequency: {}, gain: {}, connect() {}, disconnect() {} }),
    createGain: () => ({ gain: {}, connect() {}, disconnect() {} }),
    createMediaElementSource: () => ({ connect() {}, disconnect() {} }),
  }
  t.mock.method(globalThis, 'setInterval', fn => { tick = fn; return 0 })
  t.mock.method(globalThis, 'fetch', async () => new Response(audio))
  t.mock.method(ChordPlayer.prototype, 'getContext', () => context)
  t.mock.method(ChordPlayer.prototype, 'audioTime', () => context.currentTime)
  t.mock.method(ChordPlayer.prototype, 'prepare', async () => {})
  const chords = t.mock.method(ChordPlayer.prototype, 'scheduleChord', () => {})
  const clicks = t.mock.method(ChordPlayer.prototype, 'scheduleClick', () => {})
  const states = []
  const player = new SynchronizedPlayer(state => states.push(state))
  t.after(() => player.dispose())
  const chart = study()
  player.setSpeed(.5, chart, 0)
  await player.play(chart, 0, 2)
  assert.equal(media.preservesPitch, true)
  assert.equal(media.playbackRate, .5)
  assert.equal(media.currentTime, 2)
  assert.equal(chords.mock.calls[0].arguments[2], 2)
  media.currentTime = 2.45
  context.currentTime = 10.9
  tick()
  assert.equal(clicks.mock.calls.at(-1).arguments[0], 11)
  const previous = media
  media.currentTime = 2.625
  await player.setSpeed(.75, chart, 0)
  assert.ok(previous.paused)
  assert.equal(media.currentTime, 2.625)
  assert.equal(media.playbackRate, .75)
  assert.equal(chords.mock.calls.at(-1).arguments[2], .5)
  media.currentTime = 3.1
  tick()
  assert.equal(states.at(-1).chordId, chart.bars[1].chords[1].id)
  player.pause()
  player.setSpeed(1, chart, 0)
  assert.equal(states.at(-1).position, 3.1)
  assert.ok(states.at(-1).paused)
})

test('missing recording and cancellation while loading leave no active transport', async t => {
  t.mock.method(ChordPlayer.prototype, 'getContext', () => ({ createGain: () => ({ gain: {}, connect() {}, disconnect() {} }) }))
  t.mock.method(ChordPlayer.prototype, 'prepare', async () => {})
  let finish
  const get = t.mock.method(globalThis, 'fetch', async () => new Response(null,{status:404}))
  const states = []
  const player = new SynchronizedPlayer(state => states.push(state))
  t.after(() => player.dispose())
  const chart = study()
  await player.play(chart,0,0)
  assert.match(states.at(-1).error, /recording could not be loaded/)
  get.mock.mockImplementation(() => new Promise(resolve => {finish=resolve}))
  const loading = player.play(chart,0,0)
  player.stop()
  finish(new Response(audio))
  await loading
  assert.equal(states.at(-1).playing,false)
  assert.equal(states.at(-1).error,null)
})

test('composed chords keep their voicing, bass and timing in recorded chart packages', () => {
  const chart = study()
  chart.bars[0].chords = parseBarText('16/9/3 2mM7')
  chart.bars[0].referenceText = '16add9/3 2mM9'
  const saved = unpack(pack(chart, audio)).chart
  assert.deepEqual(saved.bars[0], chart.bars[0])
  const events = timeline(saved, 0).events.filter(event => event.kind === 'chord')
  assert.deepEqual(events[0].notes, [52, 60, 64, 67, 69, 74])
  assert.deepEqual(events[1].notes, [62, 65, 69, 73])
  assert.equal(events[1].start, 1)
})

test('unknown slots stop synchronized chords without changing subsequent timing', () => {
  const chart = study()
  chart.bars[0].chords = parseBarText('1 ? . 5')
  const saved = unpack(pack(chart, audio)).chart
  const { slots, events } = timeline(saved, 0)
  assert.deepEqual(slots.slice(0,4).map(s => s.start), [0, .5, 1, 1.5])
  assert.deepEqual(events.filter(e => e.kind === 'chord' && e.start < 2).map(e => [e.start, e.end]), [[0, .5], [1.5, 2]])
})

test('short bar notes round-trip in ZIPs without affecting playback', () => {
  const chart = study()
  const before = timeline(chart, 0)
  chart.bars[0].note = 'Listen again.'
  chart.bars[0].referenceNote = 'Picardy third — the chorus lands in A♭ major.'
  const saved = unpack(pack(chart, audio)).chart
  assert.equal(saved.bars[0].note, chart.bars[0].note)
  assert.equal(saved.bars[0].referenceNote, chart.bars[0].referenceNote)
  assert.deepEqual(timeline(saved, 0), before)
  chart.bars[0].note = 'a'.repeat(241)
  assert.throws(() => pack(chart, audio), /note/)
})

test('reviewed grades survive recording packages without changing playback', () => {
  const chart = study()
  const before = timeline(chart, 0)
  chart.bars[0].referenceText = '1 4'
  chart.bars[0].gradeOverrides = [{slot: 2, answer: '1', reference: '4', level: 'minor'}]
  const saved = unpack(pack(chart, audio)).chart
  assert.deepEqual(saved.bars[0], chart.bars[0])
  assert.deepEqual(timeline(saved, 0), before)
})

test('repeat markers survive ZIPs and chart copies without copying answers or changing playback', () => {
  const chart = study()
  chart.bars[3].chords = []
  chart.bars[3].referenceText = '1add9'
  const before = timeline(chart, 0)
  chart.bars[3].repeatOf = 1
  const saved = unpack(pack(chart, audio)).chart
  assert.deepEqual(saved.bars[3], chart.bars[3])
  assert.equal(copyChart(saved).bars[3].repeatOf, 1)
  assert.deepEqual(timeline(saved, 0), before)
  for (const invalid of [0, -1, 4, 5, 1.5, '1', null]) {
    chart.bars[3].repeatOf = invalid
    assert.throws(() => parseCharts(serializeCharts([chart])), /repeatOf/)
  }
})

test('mixed meter follows changes through recording anchors, holds, melody and ZIPs', () => {
  const song = study()
  song.timeSignature = '3/4'
  song.bars[2].timeSignature = '6/8'
  song.bars[3].timeSignature = '4/4'
  song.timing.bars[1].beats = [2.5, 3.5]
  song.bars[1].melody = [{id:'cross', pitch:60, offset:2, duration:2.5, velocity:1}]
  const saved = unpack(pack(song, audio)).chart
  assert.deepEqual(barMeters(saved.bars, saved.timeSignature).map(m => m.signature), ['3/4', '3/4', '6/8', '4/4'])
  const { events, slots } = timeline(saved, 0)
  assert.deepEqual(slots.map(slot => slot.start), [0, 1, 2, 3, 4, 5.6])
  const clicks = events.filter(e => e.kind === 'click')
  assert.equal(clicks.length, 16)
  assert.deepEqual(clicks.filter(e => e.accent).map(e => e.start), [0, 2, 4, 4.8, 5.6])
  const note = events.find(e => e.kind === 'melody')
  assert.deepEqual([note.start, note.end], [3.5, 4.8])
  assert.equal(events.find(e => e.kind === 'chord').end, 2)
  song.bars[1].melody[0].offset = 3
  assert.throws(() => serializeCharts([song]), /offset/)
})

test('meter changes resample interior anchors without moving downbeats or later explicit changes', () => {
  const song = study()
  song.timing.bars[0].beats = [.5, 1, 1.5]
  song.bars[1].timeSignature = '4/4'
  song.timing.bars[1].beats = [2.4, 3.15, 3.5]
  const changed = changeMeter(song, 0, '3/4')
  assert.deepEqual(changed.timing.bars[0].beats, [2/3, 4/3])
  assert.deepEqual(changed.timing.bars.slice(1), song.timing.bars.slice(1))
  assert.deepEqual(changed.bars, song.bars)
  assert.equal(song.timing.bars[0].beats.length, 3)
  for (const invalid of ['0/4', '4/3', '3', 3, null]) {
    assert.throws(() => serializeCharts([{...song, timeSignature: invalid}]), /time signature/)
    assert.throws(() => serializeCharts([{...song, bars: [{...song.bars[0], timeSignature: invalid}]}]), /time signature/)
  }
})

test('octave shifts 55 Hz to 110 Hz on demand at each speed and stops queued chunks', async () => {
  const rate = 44100
  const tone = Float32Array.from({ length: rate * 3 }, (_, i) => Math.sin(2 * Math.PI * 55 * i / rate))
  const input = { sampleRate: rate, length: tone.length, numberOfChannels: 1, getChannelData: () => tone }
  for (const speed of [1, .75, .5]) {
    const controller = new AbortController()
    const nodes = []
    const context = {
      currentTime: 9.95,
      createBuffer(numberOfChannels, length) {
        const data = new Float32Array(length)
        return { numberOfChannels, length, getChannelData: () => data }
      },
      createBufferSource() {
        return {
          connect() {}, disconnect() {},
          start(at) { this.at = at; nodes.push(this) },
          stop() { this.stopped = true },
        }
      },
    }
    const { queue } = await octavePlayback(context, input, {}, 1, speed, controller.signal)
    queue(10)
    assert.ok(nodes.length > 0 && nodes.length < 8)
    for (let t = 10.1; t < 10 + 2/speed; t += .1) queue(t)
    let frames = 0, previous = 0
    const crossings = []
    for (const node of nodes) {
      assert.equal(node.at, 10 + frames / rate)
      for (const sample of node.buffer.getChannelData(0)) {
        assert.ok(Number.isFinite(sample))
        if (frames > rate / 4 && frames < 1.75 * rate && previous <= 0 && sample > 0) crossings.push(frames)
        previous = sample
        frames++
      }
    }
    const seconds = frames / rate
    assert.ok(Math.abs(seconds - 2 / speed) < 1 / rate)
    // Measure whole periods, excluding the partial cycles at both ends.
    const hz = (crossings.length - 1) * rate / (crossings.at(-1) - crossings[0])
    assert.ok(Math.abs(hz - 110) < 2, String(hz))
    for (let i = 1; i < crossings.length; i++) {
      assert.ok(crossings[i] - crossings[i - 1] < rate / 90, 'no gaps between scheduled blocks')
    }
    controller.abort()
    assert.ok(nodes.every(n => n.stopped))
  }
})
