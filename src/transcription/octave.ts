// Use the PCM interface so playback also works on HTTP without AudioWorklet.
async function loadEngine() {
  const { createSignalsmithStretch } = await import('signalsmith-stretch-js')
  return createSignalsmithStretch()
}
let engine: ReturnType<typeof loadEngine> | undefined

export async function octavePlayback(context: AudioContext, input: AudioBuffer, output: AudioNode,
  offset: number, speed: number, signal: AbortSignal) {
  const rate = input.sampleRate
  const block = 4096
  const stretch = await (engine ??= loadEngine().catch(error => {
    engine = undefined
    throw error
  }))
  signal.throwIfAborted()
  const stream = await stretch.createStreamProcessor({
    sampleRate: rate, channels: input.numberOfChannels, maxBlockSize: block,
    pitchSemitones: 12, timeRatio: 1 / speed, quality: 'high',
  })
  if (signal.aborted) { stream.dispose(); signal.throwIfAborted() }

  const queued = new Set<AudioBufferSourceNode>()
  signal.addEventListener('abort', () => {
    stream.dispose()
    for (const node of queued) { node.stop(); node.disconnect() }
    queued.clear()
  }, { once: true })

  const channels = Array.from({ length: input.numberOfChannels }, (_, i) => input.getChannelData(i))
  const start = Math.round(offset * rate)
  // Prime the analysis with preceding audio on seeks. Discard the pre-roll
  // and processing latency so the first output frame aligns with the piano.
  const preroll = Math.min(start, Math.ceil(stream.latencyFrames * speed))
  let read = start - preroll
  let skip = stream.latencyFrames + Math.round(preroll / speed)
  const total = Math.round((input.length - start) / speed)
  let cursor = 0
  const when = context.currentTime + 0.05
  function queue(now: number) {
    while (cursor < total && when + cursor / rate < now + 0.45) {
      // Keep one continuous processor across blocks. Feed silence at EOF
      // until the delayed tail has played for exactly the remaining duration.
      const samples = stream.process(channels.map(channel =>
        read < input.length ? channel.subarray(read, read + block) : new Float32Array(block)))
      read += block
      const trim = Math.min(skip, samples[0].length)
      skip -= trim
      const frames = Math.min(samples[0].length - trim, total - cursor)
      if (!frames) continue
      const at = when + cursor / rate
      cursor += frames
      const late = Math.max(0, now - at)
      if (late >= frames / rate) continue
      const buffer = context.createBuffer(channels.length, frames, rate)
      samples.forEach((data, i) => buffer.getChannelData(i).set(data.subarray(trim, trim + frames)))
      const node = context.createBufferSource()
      node.buffer = buffer
      node.connect(output)
      queued.add(node)
      node.onended = () => queued.delete(node)
      node.start(Math.max(now, at), late)
    }
  }
  return { when, queue }
}
