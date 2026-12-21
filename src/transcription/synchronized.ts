import { barKeys, barMeters, barTime, chordMidi, validateTiming, type Chart, type Timing } from './model'
import { octavePlayback } from './octave'
import { ChordPlayer } from './player'
import { decodeRecording } from './package'
import { fetchRecording } from './library'
import type { SequenceState } from './sequencer'

type Slot = { start: number; end: number; barIndex: number; barId: string; chordId: string | null }
type Event = { start: number; end: number } & (
  { kind: 'chord'; notes: number[] } |
  { kind: 'click'; accent: boolean } |
  { kind: 'melody'; id: string; pitch: number; velocity: number }
)

// Interpolate within a beat, including uneven beats and chords that divide a bar into thirds.
export function beatTime(map: Timing, beat: number, meters?: ReturnType<typeof barMeters>): number {
  if (!meters) {
    const index = Math.floor(beat / 4)
    return index >= map.bars.length ? map.end : barTime(map, index, beat / 4 - index)
  }
  let lo = 0, hi = meters.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (meters[mid].end <= beat) lo = mid + 1
    else hi = mid
  }
  return lo === meters.length ? map.end : barTime(map, lo, (beat - meters[lo].start) / meters[lo].length)
}

export function timeline(chart: Chart, key: number) {
  const map = validateTiming(chart.timing, chart.bars, chart.timeSignature)
  const meters = barMeters(chart.bars, chart.timeSignature)
  const keys = barKeys(chart.bars, key)
  const slots: Slot[] = []
  const events: Event[] = []
  let sound: Event | undefined
  chart.bars.forEach((bar, i) => {
    const meter = meters[i]
    const at = (offset: number) => beatTime(map, meter.start + offset, meters)
    if (chart.metronome !== false) {
      for (let n = 0; n < meter.count; n++) events.push({
        kind: 'click', start: at(n * meter.unit), end: at((n + 1) * meter.unit), accent: n % meter.group === 0,
      })
    }
    for (const note of bar.melody ?? []) {
      events.push({ kind: 'melody', start: at(note.offset), end: at(note.offset + note.duration),
        id: note.id, pitch: note.pitch + key - chart.sourceKey, velocity: note.velocity })
    }
    const count = bar.chords.length || 1
    for (let j = 0; j < count; j++) {
      const chord = bar.chords[j]
      const start = at(meter.length * j / count)
      const end = at(meter.length * (j + 1) / count)
      slots.push({ start, end, barIndex: i, barId: bar.id, chordId: chord?.id ?? null })
      if (!chord || chord.unknown) sound = undefined
      else if (chord.hold) {
        if (sound) sound.end = end
      } else {
        sound = { kind: 'chord', start, end, notes: chordMidi(chord, keys[i]) }
        events.push(sound)
      }
    }
  })
  return { slots, events: events.sort((a,b) => a.start - b.start) }
}

type PianoEvent = Extract<Event, { kind: 'chord' }>

function queuedChords(events: Event[], position: number, through: number) {
  return events.filter((event): event is PianoEvent =>
    event.kind === 'chord' && event.end > position && event.start <= through)
}

function sameChord(a: PianoEvent, b: PianoEvent) {
  return a.start === b.start && a.end === b.end && a.notes.length === b.notes.length &&
    a.notes.every((note, i) => note === b.notes[i])
}

const idle = { playing: false, chordId: null, barId: null, error: null }

export class SynchronizedPlayer {
  private player = new ChordPlayer()
  private source?: AudioBufferSourceNode
  private track?: GainNode
  private clicks?: GainNode
  private piano?: GainNode
  private controller?: AbortController
  private cache?: { id: string; bytes: ArrayBuffer; buffer?: AudioBuffer }
  private media?: HTMLAudioElement
  private bass = false
  private octave = false
  private shelf?: BiquadFilterNode
  private headroom?: GainNode
  private clockSpeed = 0
  private speed = 1
  private timer?: ReturnType<typeof setInterval>
  private origin = 0
  private position = 0
  private report: (state: SequenceState) => void
  private pendingTimeline?: ReturnType<typeof timeline>

  refresh(chart: Chart, key: number) {
    if (this.controller) this.pendingTimeline = timeline({ ...chart, metronome: true }, key)
  }

  private levels = [0.75, 1]

  constructor(report: (state: SequenceState) => void) { this.report = report }

  mix(recording: number, piano: number) {
    this.levels = [recording, piano]
    if (this.track) this.track.gain.value = recording
    if (this.piano) this.piano.gain.value = piano
  }

  setBass(enabled: boolean) {
    this.bass = enabled
    if (this.shelf && this.headroom) {
      const now = this.shelf.context.currentTime
      this.shelf.gain.setTargetAtTime(enabled ? 10 : 0, now, 0.01)
      this.headroom.gain.setTargetAtTime(enabled ? 0.4 : 1, now, 0.01)
    }
  }

  setOctave(enabled: boolean, chart: Chart, key: number) {
    if (enabled === this.octave) return
    const position = this.currentPosition()
    this.octave = enabled
    if (this.controller) return this.play(chart, key, position)
  }

  setMetronome(enabled: boolean) {
    if (this.clicks) this.clicks.gain.value = enabled ? 1 : 0
  }

  private cancel() {
    this.pendingTimeline = undefined
    this.controller?.abort()
    this.controller = undefined
    this.media = undefined
    clearInterval(this.timer)
    this.source?.stop()
    this.source?.disconnect()
    this.source = undefined
    this.clicks?.disconnect()
    this.clockSpeed = 0
    this.shelf?.disconnect()
    this.shelf = undefined
    this.headroom?.disconnect()
    this.headroom = undefined
    this.track?.disconnect()
    this.piano?.disconnect()
    this.player.stop(true)
    this.player.stopMelody()
    this.player.stopMetronome()
  }

  stop() { this.cancel(); this.report(idle) }
  dispose() { this.cancel(); this.player.dispose(); this.cache = undefined }

  private currentPosition() {
    if (this.media) return Math.max(this.position, this.media.currentTime)
    if (this.clockSpeed) return Math.max(this.position, (this.player.getContext().currentTime - this.origin) * this.clockSpeed)
    return this.position
  }

  setSpeed(speed: number, chart: Chart, key: number) {
    if (speed === this.speed) return
    this.speed = speed
    // Rebuild queued notes and clicks from the same musical position.
    if (this.controller) return this.play(chart, key, this.currentPosition())
  }

  pause() {
    this.position = this.currentPosition()
    this.cancel()
    this.report({ ...idle, playing: true, paused: true, position: this.position })
  }

  private async load(chart: Chart, context: AudioContext, signal: AbortSignal) {
    const cached = this.cache?.id === chart.id ? this.cache : undefined
    const bytes = cached?.bytes ?? await fetchRecording(chart.id, signal)
    if ((!this.octave && this.speed !== 1) || cached?.buffer) return { id: chart.id, bytes, buffer: cached?.buffer }
    const duration = chart.timing!.duration
    let buffer: AudioBuffer | undefined
    await decodeRecording(new Uint8Array(bytes), duration, (channels, rate, offset) => {
      // Stream into the Web Audio buffer to avoid holding two full PCM copies.
      const output = buffer ??= context.createBuffer(channels.length, Math.round(duration * rate), rate)
      channels.forEach((samples, i) => {
        if (offset < output.length) output.getChannelData(i).set(samples.subarray(0, output.length - offset), offset)
      })
    }, signal)
    if (!buffer) throw Error('Empty recording.')
    return { id: chart.id, bytes, buffer }
  }

  async play(chart: Chart, key: number, offset: number, paused = false) {
    this.cancel()
    const controller = new AbortController()
    this.controller = controller
    const { signal } = controller
    this.position = offset
    if (paused) { this.pause(); return }
    this.report({ ...idle, playing: true, position: offset, audioReady: false })
    const fail = (error: unknown) => {
      if (signal.aborted) return
      this.cancel()
      this.report({ ...idle, error: error instanceof Error ? error.message : 'Could not play recording.' })
    }
    try {
      const context = this.player.getContext()
      // Route even queued beats through a live gain so toggles never change the timeline.
      this.clicks = context.createGain()
      this.clicks.connect(context.destination)
      this.setMetronome(chart.metronome !== false)
      let { slots, events } = timeline({ ...chart, metronome: true }, key)
      const [, recording] = await Promise.all([
        this.player.prepare(),
        this.load(chart, context, signal),
      ])
      if (signal.aborted) return
      this.cache = recording
      this.track = context.createGain()
      this.piano = context.createGain()
      const shelf = this.shelf = context.createBiquadFilter()
      shelf.type = 'lowshelf'
      shelf.frequency.value = this.octave ? 320 : 160
      shelf.gain.value = this.bass ? 10 : 0
      this.track.connect(shelf)
      // Leave ~8 dB of headroom for the 10 dB low shelf.
      this.headroom = context.createGain()
      this.headroom.gain.value = this.bass ? 0.4 : 1
      shelf.connect(this.headroom)
      this.headroom.connect(context.destination)
      this.piano.connect(context.destination)
      this.mix(this.levels[0], this.levels[1])
      const speed = this.speed
      let queueOctave: ((now: number) => void) | undefined
      if (this.octave) {
        const octave = await octavePlayback(context, recording.buffer!, this.track, offset, speed, signal)
        if (signal.aborted) return
        this.clockSpeed = speed
        this.origin = octave.when - offset / speed
        queueOctave = octave.queue
      } else if (speed === 1) {
        this.clockSpeed = 1
        const source = context.createBufferSource()
        this.source = source
        source.buffer = recording.buffer!
        source.connect(this.track)
        const when = this.player.audioTime() + 0.05
        this.origin = when - offset
        source.start(when, offset)
      } else {
        // BufferSource playbackRate shifts pitch. Let the browser time-stretch
        // the MP3 and use its media clock for the synchronized layers.
        const media = new Audio()
        this.media = media
        const node = context.createMediaElementSource(media)
        node.connect(this.track)
        const url = URL.createObjectURL(new Blob([recording.bytes], { type: 'audio/mpeg' }))
        signal.addEventListener('abort', () => {
          media.pause()
          node.disconnect()
          URL.revokeObjectURL(url)
        }, { once: true })
        media.src = url
        media.preservesPitch = true
        media.defaultPlaybackRate = media.playbackRate = speed
        media.currentTime = offset
        await media.play()
        if (signal.aborted) return
      }
      let cursor = 0
      let slotIndex = 0
      let scheduledThrough = -1
      let lastReport = -1
      let lastSlot: Slot | undefined
      const tick = () => {
        if (signal.aborted) return
        try {
          const now = this.player.audioTime()
          queueOctave?.(now)
          const position = this.media ? this.currentPosition() : Math.max(offset, (now - this.origin) * speed)
          const audioAt = (time: number) => this.media ? now + (time - position) / speed : this.origin + time / speed
          if (this.media?.ended || position >= chart.timing!.duration) { this.stop(); return }
          this.position = position
          if (this.pendingTimeline) {
            // Replace only the piano layer. Keep the track, clicks and melody on their original clock.
            const oldChords = queuedChords(events, position, scheduledThrough)
            const newChords = queuedChords(this.pendingTimeline.events, position, scheduledThrough)
            if (oldChords.length !== newChords.length || oldChords.some((event, i) => !sameChord(event, newChords[i]))) {
              this.player.stop()
              for (const event of newChords) {
                const start = Math.max(position, event.start)
                this.player.scheduleChord(event.notes, audioAt(start), (event.end - start) / speed, this.piano!, (start - event.start) / speed)
              }
            }
            slots = this.pendingTimeline.slots
            events = this.pendingTimeline.events
            this.pendingTimeline = undefined
            slotIndex = cursor = 0
            while (cursor < events.length && events[cursor].start <= scheduledThrough) cursor++
          }
          scheduledThrough = position + 0.18 * speed
          while (cursor < events.length && events[cursor].start <= scheduledThrough) {
            const event = events[cursor++]
            if (event.end <= position) continue
            const start = Math.max(position, event.start)
            const at = audioAt(start)
            const duration = (event.end - start) / speed
            if (event.kind === 'chord') {
              this.player.scheduleChord(event.notes, at, duration, this.piano!, (start - event.start) / speed)
            } else if (event.kind === 'melody') {
              this.player.scheduleMelodyNote(event.id, event.pitch, at, duration, event.velocity)
            } else if (start - event.start < 0.015) {
              this.player.scheduleClick(at, event.accent, at + duration, this.clicks)
            }
          }
          while (slotIndex < slots.length && slots[slotIndex].end <= position) slotIndex++
          const slot = slots[slotIndex]?.start <= position ? slots[slotIndex] : undefined
          if (lastSlot !== slot || position - lastReport >= 0.1 * speed) {
            this.report({ ...idle, playing: true, audioReady: true, position, barIndex: slot?.barIndex,
              barId: slot?.barId ?? null, chordId: slot?.chordId ?? null })
            lastReport = position
            lastSlot = slot
          }
        } catch (error) { fail(error) }
      }
      this.timer = setInterval(tick, 25)
      tick()
    } catch (error) { fail(error) }
  }
}
