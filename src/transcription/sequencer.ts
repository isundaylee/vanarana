import { barKeys, barMeters, chordMidi, DEFAULT_BPM, MAX_BPM, MIN_BPM, type Chart } from './model'
import type { ChordPlayer, ClickPattern } from './player'

export interface ChartPlaybackState {
  position?: number
  paused?: boolean
  playing: boolean
  barId: string | null
  chordId: string | null
  error: string | null
  audioReady?: boolean
  barIndex?: number
}

export interface ChartPlaybackOptions {
  resumeMs?: number
}

export type SequenceState = ChartPlaybackState

/** Cancellable wakeups; audioTime() remains the authoritative production clock. */
export interface SequencerClock {
  now(): number
  setTimeout(callback: () => void, delay: number): ReturnType<typeof setTimeout>
  clearTimeout(timer: ReturnType<typeof setTimeout>): void
}

const browserClock: SequencerClock = {
  now: () => performance.now(),
  setTimeout: (callback, delay) => setTimeout(callback, delay),
  clearTimeout: timer => clearTimeout(timer),
}

type SequencePlayer = Pick<ChordPlayer, 'prepare' | 'play' | 'stop' | 'startMetronome' | 'stopMetronome'> &
  Partial<Pick<ChordPlayer, 'audioTime' | 'scheduleMelodyNote' | 'stopMelody'>>
type Sound = { midi: number[]; end: number }
type Slot = { barId: string; chordId: string | null; sound: Sound | null; end: number }
type Melody = { id: string; pitch: number; velocity: number; start: number; end: number }
type Snapshot = { pattern: ClickPattern; slots: Slot[]; melody: Melody[]; bpm: number; metronome: boolean }
const idle = (): ChartPlaybackState => ({ playing: false, barId: null, chordId: null, error: null })
const MELODY_LOOKAHEAD_MS = 100
const AUDIO_WATCHDOG_MS = 100

/** Play an immutable chart snapshot. */
export class ChartSequencer {
  private readonly player: SequencePlayer
  private readonly onState: (state: ChartPlaybackState) => void
  private readonly clock: SequencerClock
  private timer: ReturnType<typeof setTimeout> | null = null
  private cancelActivation: (() => void) | null = null
  private request = 0
  private disposed = false
  private slots: Slot[] = []
  private melody: Melody[] = []
  private nextMelody = 0
  private currentSlot = -1
  private currentSound: Sound | null = null
  private musicStartedAt = 0
  private pausedAt?: { firstBar: string; elapsed: number }
  private activated = false
  private metronomeEnabled = false
  private bpm = DEFAULT_BPM
  private pattern: ClickPattern = []
  private options: ChartPlaybackOptions = {}

  constructor(player: SequencePlayer, onState: (state: ChartPlaybackState) => void, clock: SequencerClock = browserClock) {
    this.player = player
    this.onState = onState
    this.clock = clock
  }

  /** Call directly in a click/key handler. Resolves once initial activation finishes. */
  async play(chart: Chart, key: number, startBarId?: string, options: ChartPlaybackOptions = {}): Promise<void> {
    if (this.disposed) return
    this.cancel()
    const request = this.request
    try {
      this.options = { ...options }
      const sequence = snapshot(chart, key, startBarId)
      this.slots = sequence.slots
      this.melody = sequence.melody
      this.bpm = sequence.bpm
      this.pattern = sequence.pattern
      this.metronomeEnabled = sequence.metronome
      if (!this.slots.length) { this.onState(idle()); return }
      const cancelled = new Promise<void>(resolve => { this.cancelActivation = resolve })
      // Construction/resume runs in the original gesture, even for an empty bar.
      const prepared = this.player.prepare()
      this.onState({ playing: true, barId: this.slots[0].barId, chordId: null, error: null })
      await Promise.race([prepared, cancelled])
      if (!this.isCurrent(request)) return
      this.cancelActivation = null
      const startedAt = this.now() - (options.resumeMs ?? 0)
      this.musicStartedAt = startedAt
      this.activated = true
      if (this.metronomeEnabled) {
        const duration = this.slots[this.slots.length - 1].end / 1000
        this.player.startMetronome(sequence.bpm, duration, startedAt / 1000, this.pattern)
      }
      this.advance(request)
    } catch (error) { this.fail(request, error) }
  }

  /** Change chord versions without resetting the metronome or the selected start. */
  refresh(chart: Chart, key: number): void {
    if (!this.slots.length) return
    const { slots } = snapshot(chart, key, this.slots[0].barId)
    this.slots = slots
    if (!this.activated) return
    if (this.timer !== null) this.clock.clearTimeout(this.timer)
    this.currentSlot = -1
    this.advance(this.request)
  }

  pause(): void {
    if (!this.slots.length) return
    const elapsed = this.activated ? this.now() - this.musicStartedAt : this.options.resumeMs ?? 0
    const slot = this.slots.find(item => item.end > elapsed)
    if (!slot) { this.stop(); return }
    const firstBar = this.slots[0].barId
    this.cancel()
    this.pausedAt = { firstBar, elapsed }
    this.onState({ playing: true, paused: true, barId: slot.barId, chordId: slot.chordId, error: null })
  }

  resume(chart: Chart, key: number): Promise<void> {
    if (!this.pausedAt) return Promise.resolve()
    return this.play(chart, key, this.pausedAt.firstBar, { resumeMs: this.pausedAt.elapsed })
  }

  setMetronome(enabled: boolean): void {
    this.metronomeEnabled = enabled
    if (!this.activated) return
    if (!enabled) this.player.stopMetronome()
    else this.player.startMetronome(this.bpm, this.slots[this.slots.length - 1].end / 1000, this.musicStartedAt / 1000, this.pattern)
  }

  stop(): void {
    if (this.disposed) return
    this.cancel()
    this.onState(idle())
  }

  /** The owner retains the shared player and is responsible for disposing it. */
  dispose(): void {
    if (this.disposed) return
    this.cancel()
    this.disposed = true
    this.onState(idle())
  }

  private now(): number { return this.player.audioTime ? this.player.audioTime() * 1000 : this.clock.now() }
  private isCurrent(request: number): boolean { return !this.disposed && this.request === request }

  private cancel(): void {
    this.pausedAt = undefined
    this.request++
    if (this.timer !== null) this.clock.clearTimeout(this.timer)
    this.timer = null
    this.cancelActivation?.()
    this.cancelActivation = null
    this.slots = []
    this.melody = []
    this.nextMelody = 0
    this.currentSlot = -1
    this.currentSound = null
    this.activated = false
    this.options = {}
    this.player.stopMetronome()
    this.player.stopMelody?.()
    this.player.stop(true)
  }

  private fail(request: number, error: unknown): void {
    if (!this.isCurrent(request)) return
    this.cancel()
    this.onState({ ...idle(), error: error instanceof Error ? error.message : 'Chart playback could not start. Please try again.' })
  }

  private advance(request: number): void {
    if (!this.isCurrent(request)) return
    this.timer = null
    try { this.advanceAudio(request) } catch (error) { this.fail(request, error) }
  }

  private advanceAudio(request: number): void {
    const now = this.now()
    const elapsed = now - this.musicStartedAt
    this.scheduleMelody(now)
    let index = Math.max(0, this.currentSlot)
    while (index < this.slots.length && this.slots[index].end <= elapsed) index++
    if (index >= this.slots.length) { this.stop(); return }
    const slot = this.slots[index]
    if (index !== this.currentSlot) {
      this.currentSlot = index
      const sound = slot.sound
      const previous = this.currentSound
      const changeSound = sound !== previous && !(sound && previous && sound.end === previous.end &&
        sound.midi.length === previous.midi.length && sound.midi.every((note, i) => note === previous.midi[i]))
      if (changeSound) { this.player.stop(true); this.currentSound = sound }
      this.onState({ playing: true, barId: slot.barId, chordId: slot.chordId, error: null })
      if (!this.isCurrent(request)) return
      if (changeSound && sound) {
        const playing = this.player.play([...sound.midi], { durationSeconds: (sound.end - elapsed) / 1000 })
        void playing.catch(error => {
          if (this.isCurrent(request) && this.currentSound === sound) this.fail(request, error)
        })
      }
    }
    this.wake(request, this.musicStartedAt + slot.end, now)
  }

  private scheduleMelody(now: number): void {
    while (this.nextMelody < this.melody.length) {
      const note = this.melody[this.nextMelody]
      const start = this.musicStartedAt + note.start
      if (start > now + MELODY_LOOKAHEAD_MS) break
      this.nextMelody++
      const end = this.musicStartedAt + note.end
      // Timer throttling skips expired notes and trims the head of a held note.
      if (end <= now) continue
      const when = Math.max(now, start)
      this.player.scheduleMelodyNote?.(`playback:${this.request}:${note.id}`, note.pitch, when / 1000,
        (end - when) / 1000, note.velocity)
    }
  }

  private wake(request: number, deadline: number, now: number): void {
    if (!this.isCurrent(request)) return
    const next = this.melody[this.nextMelody]
    if (next) deadline = Math.min(deadline, this.musicStartedAt + next.start - MELODY_LOOKAHEAD_MS)
    if (this.player.audioTime) deadline = Math.min(deadline, now + AUDIO_WATCHDOG_MS)
    const delay = Math.max(1, deadline - this.now())
    this.timer = this.clock.setTimeout(() => this.advance(request), delay)
  }
}

function snapshot(chart: Chart, key: number, startBarId: string | undefined): Snapshot {
  if (!Number.isInteger(key) || key < 0 || key > 11) throw new Error('Key must be a whole number from 0 to 11.')
  const first = startBarId === undefined ? 0 : chart.bars.findIndex(bar => bar.id === startBarId)
  if (first < 0) throw new Error('The selected bar is no longer in this chart.')
  const requestedBpm = chart.bpm ?? DEFAULT_BPM
  const bpm = Number.isFinite(requestedBpm) ? Math.max(MIN_BPM, Math.min(MAX_BPM, requestedBpm)) : DEFAULT_BPM
  const beatDuration = 60_000 / bpm
  const meters = barMeters(chart.bars, chart.timeSignature)
  const origin = meters[first]?.start ?? 0
  const pattern: ClickPattern = []
  const slots: Slot[] = []
  const melody: Melody[] = []
  const bars = chart.bars
  let previousMidi: number[] | null = null
  let sound: Sound | null = null
  const keys = barKeys(bars, key)
  for (let i = 0; i < first; i++) {
    for (const chord of bars[i].chords) if (!chord.hold) previousMidi = chord.unknown ? null : chordMidi(chord, keys[i])
  }
  bars.slice(first).forEach((bar, barIndex) => {
    const meter = meters[first + barIndex]
    const start = (meter.start - origin) * beatDuration
    const end = (meter.end - origin) * beatDuration
    const barDuration = meter.length * beatDuration
    for (let n = 0; n < meter.count; n++) {
      pattern.push({ quarter: meter.start - origin + n * meter.unit, accent: n % meter.group === 0 })
    }
    if (!bar.chords.length) {
      sound = null
      slots.push({ barId: bar.id, chordId: null, sound: null, end })
      return
    }
    bar.chords.forEach((chord, chordIndex) => {
      const slotEnd = chordIndex === bar.chords.length - 1 ? end : start + (chordIndex + 1) * barDuration / bar.chords.length
      if (chord.unknown) { previousMidi = null; sound = null }
      else if (!chord.hold) { previousMidi = chordMidi(chord, keys[first + barIndex]); sound = { midi: previousMidi, end: slotEnd } }
      else if (sound) sound.end = slotEnd
      else if (previousMidi) sound = { midi: previousMidi, end: slotEnd }
      slots.push({ barId: bar.id, chordId: chord.id, sound, end: slotEnd })
    })
  })
  const sequenceEnd = slots.at(-1)?.end ?? 0
  // Include notes held across a selected start, trimming only their elapsed head.
  chart.bars.forEach((bar, index) => {
    for (const note of bar.melody ?? []) {
      const start = (meters[index].start - origin + note.offset) * beatDuration
      const end = Math.min(sequenceEnd, start + note.duration * beatDuration)
      if (end <= 0 || start >= sequenceEnd) continue
      const pitch = note.pitch + key - chart.sourceKey
      if (!Number.isInteger(pitch) || pitch < 0 || pitch > 127) throw new Error('This transposed melody is outside the playable MIDI range.')
      melody.push({ id: note.id, pitch, velocity: note.velocity, start: Math.max(0, start), end })
    }
  })
  melody.sort((a, b) => a.start - b.start)
  return { pattern, slots, melody, bpm, metronome: chart.metronome !== false }
}
