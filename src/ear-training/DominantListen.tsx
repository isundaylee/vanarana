import { useEffect, useRef, useState } from 'react'
import { KEYS } from '../transcription/model'
import { buildTrack, type Cue } from './dominantTrack'
import { isSecondary, type Settings } from './dominantVoicings'

export default function DominantListen({ settings }: { settings: Settings }) {
  const [mix, setMix] = useState(0)
  const [settled, setSettled] = useState(settings)
  useEffect(() => {
    if (settings === settled) return
    const timer = setTimeout(() => setSettled(settings), 1000)
    return () => clearTimeout(timer)
  }, [settings, settled])

  return <div className="dc-listen">
    <h2>Hands-free practice</h2>
    <p>{settings.context === 'isolated' ? 'Listen to each dominant chord.' : settings.context === 'secondary' ? 'Listen to the third chord after the home chord and local ii.' : settings.context === 'tonic' ? 'Listen to the middle chord.' : 'Name the solo chord, the middle of three, or the third chord in longer phrases.'} You have three seconds to name the colors before the spoken answer.</p>
    {settings === settled
      ? <Track key={mix} settings={settings} shuffle={() => setMix(mix + 1)} />
      : <div className="ear-player" role="status">Waiting for settings…</div>}
    <p>Start playback before locking your screen. The mix loops until you pause it. If your browser stops in the background, download the mix and use repeat in your music player.</p>
  </div>
}

function Track({ settings, shuffle }: { settings: Settings; shuffle: () => void }) {
  const [track, setTrack] = useState<{ url: string; cues: Cue[] }>()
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
      const { audio: data, cues } = await buildTrack(settings, controller.signal)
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
      if (navigator.mediaSession?.metadata?.title === 'Dominant Colors') navigator.mediaSession.metadata = null
    }
  }, [settings])

  const cue = track?.cues.find((_, i, cues) => !cues[i + 1] || time < cues[i + 1].start)
  return <>
    <div className="ear-player">
      {failed ? <p role="alert">Couldn’t prepare the audio. Check your connection and try again.</p>
        : cue ? <div className="dc-cue"><span>{cue.cadence === 'isolated' ? 'Root' : isSecondary(cue.cadence) ? 'Third chord' : 'Middle chord'} {KEYS[cue.root]}</span>
          <strong>{time < cue.reveal ? 'Listen…' : cue.answer.join(' + ') || 'Plain 7'}</strong></div>
          : <p role="status">Preparing audio…</p>}
      <audio ref={player} controls loop preload="metadata" src={track?.url} aria-label="Dominant Colors listening practice"
        onTimeUpdate={e => setTime(e.currentTarget.currentTime)}
        onError={() => setFailed(true)}
        onPlay={() => {
          if (navigator.mediaSession && typeof MediaMetadata !== 'undefined') {
            navigator.mediaSession.metadata = new MediaMetadata({ title: 'Dominant Colors', artist: 'Vanarana' })
          }
        }} />
    </div>
    <div className="dc-tools">
      <button className="ear-text-button" onClick={shuffle} disabled={!track && !failed}>{failed ? 'Try again' : 'Shuffle new mix'}</button>
      {track && <a download="Dominant Colors.wav" href={track.url}>Download audio</a>}
    </div>
  </>
}
