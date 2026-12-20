import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import { parseCharts, serializeCharts, validateTiming, type Chart } from './model.ts'

export const MAX_PACKAGE = 36_000_000

export function unpack(bytes: Uint8Array) {
  const limits = new Map([['chart.json', 2_000_000], ['timing.json', 2_000_000], ['audio.mp3', 32_000_000]])
  if (bytes.length > MAX_PACKAGE) throw Error('Package exceeds 36 MB.')
  const files = unzipSync(bytes, { filter: entry => {
    const limit = limits.get(entry.name)
    if (!limit || !entry.originalSize || entry.originalSize > limit) throw Error('Unexpected, duplicate, empty or oversized ZIP entry.')
    limits.delete(entry.name)
    return true
  } })
  if (limits.size) throw Error('Package requires chart.json, timing.json and audio.mp3.')
  const charts = parseCharts(strFromU8(files['chart.json']))
  if (charts.length !== 1) throw Error('A package must contain one chart.')
  const chart = charts[0]
  chart.timing = validateTiming(JSON.parse(strFromU8(files['timing.json'])), chart.bars, chart.timeSignature)
  return { chart, audio: files['audio.mp3'] }
}

export function pack(chart: Chart, audio: Uint8Array) {
  if (!chart.timing) throw Error('No recording timing.')
  return zipSync({
    'chart.json': strToU8(serializeCharts([{ ...chart, timing: undefined }])),
    'timing.json': strToU8(JSON.stringify(validateTiming(chart.timing, chart.bars, chart.timeSignature))),
    'audio.mp3': audio,
  }, { level: 0 })
}

// Decode the same gapless PCM on the server and in each browser. Native Web Audio
// decoders can disagree about MP3 priming/padding by one or more frames.
type AudioSink = (channels: Float32Array[], sampleRate: number, offset: number) => void

export async function decodeRecording(audio: Uint8Array, expected: number, write?: AudioSink, signal?: AbortSignal) {
  const { MPEGDecoder } = await import('mpg123-decoder')
  const decoder = new MPEGDecoder()
  await decoder.ready
  try {
    let rate = 0
    let length = 0
    let channels = 0
    for (let i = 0; i < audio.length; i += 65536) {
      if (signal?.aborted) throw Error('Playback cancelled.')
      const block = decoder.decode(audio.subarray(i, i + 65536))
      if (block.errors.length) throw Error('Invalid MP3 data.')
      if (!block.samplesDecoded) continue
      if (!rate) {
        rate = block.sampleRate
        channels = block.channelData.length
      }
      if (block.sampleRate !== rate || block.channelData.length !== channels) throw Error('MP3 format changed during playback.')
      if ((length + block.samplesDecoded) / rate > expected + 0.001) throw Error('Audio exceeds the declared duration.')
      write?.(block.channelData, rate, length)
      length += block.samplesDecoded
      if (i % (65536 * 8) === 0) await new Promise(resolve => setTimeout(resolve, 0))
    }
    if (!length || Math.abs(length / rate - expected) > 0.001) throw Error('Audio does not match the timing map.')
  } finally { decoder.free() }
}

/** Validate the full recording before allowing a package into the library. */
export async function validatePackage(bytes: Uint8Array) {
  const result = unpack(bytes)
  await decodeRecording(result.audio, result.chart.timing!.duration)
  return result
}
