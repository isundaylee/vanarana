import type { Instrument } from '../data/samples'
import { useEffect, useRef, useState } from 'react'
import type { Timing } from './listeningTrack'

type Playback<S, C extends Timing> = {
  settings: S
  instrument: Instrument
  title: string
  build: (settings: S, signal: AbortSignal, instrument: Instrument) => Promise<{ audio: Blob; cues: C[] }>
  label: (cue: C) => string
  answer: (cue: C) => string
}

export default function ListeningMix<S, C extends Timing>(props: Playback<S, C> & { children: React.ReactNode }) {
  const { settings, instrument, children } = props
  const [mix, setMix] = useState(0)
  const [settled, setSettled] = useState(settings)
  useEffect(() => {
    if (settings === settled) return
    const timer = setTimeout(() => setSettled(settings), 1000)
    return () => clearTimeout(timer)
  }, [settings, settled])

  return <div className="dc-listen">
    <h2>Hands-free practice</h2>
    <p>{children}</p>
    {settings === settled
      ? <Track key={instrument + mix} {...props} shuffle={() => setMix(mix + 1)} />
      : <div className="ear-player" role="status">Waiting for settings…</div>}
    <details className="dc-options"><summary>Listening with the screen locked</summary>
      <p>Start playback before locking your screen. The mix loops until you pause it. If playback stops, download the mix and use repeat in your music player.</p>
    </details>
  </div>
}

function Track<S, C extends Timing>({ settings, instrument, title, build, label, answer, shuffle }: Playback<S, C> & { shuffle: () => void }) {
  const [track, setTrack] = useState<{ url: string; cues: C[] }>()
  const [time, setTime] = useState(0)
  const [failed, setFailed] = useState(false)
  const player = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    let url: string | undefined
    const audio = player.current!
    // Let a discarded mount clean up before starting sample requests.
    async function prepare() {
      await Promise.resolve()
      if (controller.signal.aborted) return
      const { audio: data, cues } = await build(settings, controller.signal, instrument)
      if (controller.signal.aborted) return
      url = URL.createObjectURL(data)
      setTrack({ url, cues })
    }
    void prepare().catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    })
    return () => {
      controller.abort()
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      if (url) URL.revokeObjectURL(url)
      if (navigator.mediaSession?.metadata?.title === title) navigator.mediaSession.metadata = null
    }
  }, [settings, instrument, title, build])

  const cue = track?.cues.find((_, i, cues) => !cues[i + 1] || time < cues[i + 1].start)
  return <>
    <div className="ear-player">
      {failed ? <p role="alert">Couldn’t prepare the audio. Check your connection and try again.</p>
        : cue ? <div className="dc-cue"><span>{label(cue)}</span>
          <strong>{time < cue.reveal ? 'Listen…' : answer(cue)}</strong></div>
          : <p role="status">Preparing audio…</p>}
      <audio ref={player} controls loop preload="metadata" src={track?.url} aria-label={title + " listening practice"}
        onTimeUpdate={e => setTime(e.currentTarget.currentTime)}
        onError={() => setFailed(true)}
        onPlay={() => {
          if (navigator.mediaSession && typeof MediaMetadata !== 'undefined') {
            navigator.mediaSession.metadata = new MediaMetadata({ title, artist: 'Vanarana' })
          }
        }} />
    </div>
    <div className="dc-tools">
      <button className="ear-text-button" onClick={shuffle} disabled={!track && !failed}>{failed ? 'Try again' : 'Shuffle new mix'}</button>
      {track && <a download={`${title} - ${instrument}.wav`} href={track.url}>Download audio</a>}
    </div>
  </>
}
