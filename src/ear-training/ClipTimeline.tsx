import type { clipWindow, defaultContext } from './mistakes'

type Window = ReturnType<typeof clipWindow>
type Padding = typeof defaultContext

export default function ClipTimeline({ clip, duration, position, padding, disabled, change, seek }: {
  clip: Window
  duration: number
  position?: number
  padding: Padding
  disabled: boolean
  change: (value: Padding) => void
  seek: (time: number) => void
}) {
  const { start, target, end, stop } = clip
  const before = Math.min(target, 10)
  const after = Math.min(duration - end, 10)
  const origin = target - before
  const span = end + after - origin
  const percent = (seconds: number) => seconds / span * 100 + '%'
  const left = (time: number) => percent(time - origin)
  const current = position ?? start

  return <div className="clip-timeline">
    <div className="clip-track">
      <div className="clip-selection" style={{ left: left(start), width: percent(stop - start) }} />
      <div className="clip-target" style={{ left: left(target), width: percent(end - target) }} />
      <div className="clip-progress" style={{ left: left(start), width: percent(current - start) }} />
      <div className="clip-cursor" style={{ left: left(current) }} />
      <div className="clip-seek" role="slider" aria-label="Playback position" tabIndex={0}
        aria-valuemin={origin} aria-valuemax={origin + span} aria-valuenow={current} aria-disabled={disabled}
        onClick={event => {
          const rect = event.currentTarget.getBoundingClientRect()
          if (!disabled) seek(origin + span * (event.clientX - rect.left) / rect.width)
        }}
        onKeyDown={event => {
          if (disabled) return
          const times: Record<string, number> = { ArrowLeft: current - .5, ArrowRight: current + .5, Home: start, End: stop - .1 }
          if (Object.hasOwn(times, event.key)) {
            event.preventDefault()
            seek(Math.min(origin + span, Math.max(origin, times[event.key])))
          }
        }} />
      {(['leadIn', 'release'] as const).map(field => {
        const lead = field === 'leadIn'
        const max = lead ? before : after
        const value = Math.min(max, padding[field])
        return <input key={field} type="range" className={lead ? 'clip-left' : 'clip-right'}
          aria-label={lead ? 'Lead-in' : 'Release'} aria-valuetext={value.toFixed(1) + ' seconds'}
          style={{ width: 'calc(' + percent(max) + ' + var(--grip))' }}
          disabled={disabled || !max} min={0} max={max} step="0.1" value={value}
          onChange={event => change({ ...padding, [field]: event.target.valueAsNumber })} />
      })}
    </div>
    <div className="clip-labels">
      <span>−{(target - start).toFixed(1)}s</span>
      <strong>{position === undefined ? '' : position < target ? 'Lead-in' : position < end ? 'Target' : 'Release'}</strong>
      <span>+{(stop - end).toFixed(1)}s</span>
    </div>
  </div>
}
