import { SimpleFilter, Stretch } from 'soundtouchjs'

// Stretch just ahead of playback, then play each contiguous chunk at double
// rate. This works on HTTP origins where AudioWorklet isn't available.
export function octavePlayback(context: AudioContext, input: AudioBuffer, output: AudioNode,
  when: number, offset: number, speed: number, signal: AbortSignal) {
  const rate = input.sampleRate
  const left = input.getChannelData(0)
  const right = input.numberOfChannels > 1 ? input.getChannelData(1) : left
  const start = Math.round(offset * rate)
  const stretch = new Stretch(true)
  stretch.setParameters(rate, 0, 0, 12)
  stretch.tempo = speed / 2
  const filter = new SimpleFilter({
    extract(samples, frames, position) {
      // Pad the final analysis window with silence so short tails play too.
      const from = start + position
      const count = Math.min(frames, left.length - from)
      for (let i = 0; i < count; i++) {
        samples[2*i] = left[from + i]
        samples[2*i + 1] = right[from + i]
      }
      return frames
    },
  }, stretch)
  const total = Math.ceil((left.length - start) * 2 / speed)
  const samples = new Float32Array(8192 * 2)
  const queued = new Set<AudioBufferSourceNode>()
  signal.addEventListener('abort', () => {
    for (const node of queued) { node.stop(); node.disconnect() }
    queued.clear()
  }, { once: true })
  let cursor = 0
  return (now: number) => {
    while (cursor < total && when + cursor / (2 * rate) < now + 0.35) {
      const frames = filter.extract(samples, Math.min(8192, total - cursor))
      if (!frames) throw Error('Could not stretch the recording.')
      const at = when + cursor / (2 * rate)
      cursor += frames
      const late = Math.max(0, now - at) * 2
      if (late >= frames / rate) continue
      const buffer = context.createBuffer(input.numberOfChannels, frames, rate)
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        const channel = buffer.getChannelData(c)
        for (let i = 0; i < frames; i++) channel[i] = samples[2*i + c]
      }
      const node = context.createBufferSource()
      node.buffer = buffer
      node.playbackRate.value = 2
      node.connect(output)
      queued.add(node)
      node.onended = () => queued.delete(node)
      node.start(Math.max(now, at), late)
    }
  }
}
