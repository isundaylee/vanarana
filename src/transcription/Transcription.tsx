import { useCallback, useLayoutEffect, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { chartVersions, playbackVersion, barKeys, barMeters, changeMeter, KEYS, QUALITIES, DEFAULT_BPM, MIN_BPM, MAX_BPM, MAX_BAR_NOTE, MAX_BARS_PER_CHART, createChart, copyChart, makeId, degreeName, noteName, chordLabel, chordMidi, parseCharts, serializeCharts, parseBarPrefix, parseBarText, barText, type Chart, type Bar, type Chord, type Quality } from './model'
import { ChordPlayer } from './player'
import { ChartSequencer, type SequenceState } from './sequencer'
import type { Conflict, Choice } from './merge'
import { Autosave, fetchRecording, loadLibrary, watchLibrary, type SaveStatus } from './library'
import { MAX_PACKAGE, pack, unpack } from './package'
import { SynchronizedPlayer } from './synchronized'
import RecordingControls from './RecordingControls'
import './transcription.css'

const chartNames = new Intl.Collator(undefined, { numeric: true, sensitivity: 'accent' })
const scaleRoots = [0, 2, 4, 5, 7, 9, 11]
const gridRoots = [...scaleRoots, 1, 3, 6, 8, 10]
const scaleQualities: Quality[] = ['major', 'minor', 'minor', 'major', 'major', 'minor', 'half-diminished']
const gridQualities = ['major', 'minor', 'dominant', 'half-diminished', 'diminished7']
  .map(id => QUALITIES.find(q => q.id === id)!)

const wideGrid = '(min-width: 960px)'
function subscribeGrid(listener: () => void) {
  const media = window.matchMedia?.(wideGrid)
  media?.addEventListener('change', listener)
  return () => media?.removeEventListener('change', listener)
}

function AuditionPiano({ mode, tonic, disabled, onPlay }: {
  mode: 'degrees' | 'letters'
  tonic: number
  disabled: boolean
  onPlay: (notes: number[]) => void
}) {
  let column = 0
  return <div className="tx-piano" role="group" aria-label="Preview individual notes">
    {Array.from({ length: 25 }, (_, index) => {
      const midi = 48 + index
      const pitch = midi % 12
      const white = scaleRoots.includes(pitch)
      if (white) column++
      const degree = degreeName((pitch - tonic + 12) % 12)
      const name = KEYS[pitch] + (Math.floor(midi / 12) - 1)
      const label = `Play ${name} · degree ${degree}`
      return <button key={midi} className={white ? 'tx-white' : 'tx-black'} style={{ gridColumn: column }}
        disabled={disabled} aria-label={label} title={label} onClick={() => onPlay([midi])}>
        {mode === 'degrees' ? degree : pitch === 0 ? name : KEYS[pitch]}
      </button>
    })}
  </div>
}

function AuditionGrid({ mode, tonic, adding, disabled, last, onPlay }: {
  mode: 'degrees' | 'letters'
  tonic: number
  adding: boolean
  disabled: boolean
  last?: Chord
  onPlay: (root: number, quality: Quality) => void
}) {
  const wide = useSyncExternalStore(subscribeGrid, () => window.matchMedia?.(wideGrid).matches ?? false)
  const rootName = (root: number) => mode === 'degrees' ? degreeName(root) : noteName(root, tonic)
  const cell = (root: number, quality: Quality) => {
    const label = chordLabel({ id: '', root, quality }, mode, tonic)
    const diatonic = scaleQualities[scaleRoots.indexOf(root)] === quality || (root === 7 && quality === 'dominant')
    return <td key={root + quality}>
      <button disabled={disabled} className={diatonic ? 'is-diatonic' : undefined}
        aria-current={last?.root === root && last.quality === quality ? 'true' : undefined}
        aria-label={`${adding ? 'Play and add' : 'Play'} ${label}`} onClick={() => onPlay(root, quality)}>{label}</button>
    </td>
  }
  return <table className="tx-grid">
    <thead><tr><th scope="col">{wide ? 'Quality' : 'Root'}</th>
      {wide ? gridRoots.map(root => <th scope="col" key={root}>{rootName(root)}</th>)
        : gridQualities.map(q => <th scope="col" key={q.id}>{q.label}</th>)}
    </tr></thead>
    <tbody>{wide
      ? gridQualities.map(q => <tr key={q.id}><th scope="row">{q.label}</th>{gridRoots.map(root => cell(root, q.id))}</tr>)
      : KEYS.map((_, root) => <tr key={root}><th scope="row">{rootName(root)}</th>{gridQualities.map(q => cell(root, q.id))}</tr>)}
    </tbody>
  </table>
}

const DRAFT_WARNING = 'Finish the bar text or discard the unfinished edit first. Your last valid chart is unchanged.'
/** Melody coverage includes bars crossed by one sustained note. */
function melodyCoverage(bars: Bar[], opening?: string): Set<string> {
  const meters = barMeters(bars, opening)
  let until = 0
  const covered = new Set<string>()
  bars.forEach((bar, i) => {
    for (const note of bar.melody ?? []) until = Math.max(until, meters[i].start + note.offset + note.duration)
    if (until > meters[i].start) covered.add(bar.id)
  })
  return covered
}
/** Use the rendered rows so forced section breaks and narrow screens work alike. */
function adjacentBar(button: HTMLElement, key: string) {
  const step = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1
  const sibling = (cell: Element) => step < 0 ? cell.previousElementSibling : cell.nextElementSibling
  let next = sibling(button)
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    while (next instanceof HTMLElement && next.offsetTop === button.offsetTop) next = sibling(next)
    if (!(next instanceof HTMLElement)) return
    const row = next.offsetTop
    let closest = next
    for (let cell = sibling(next); cell instanceof HTMLElement && cell.offsetTop === row; cell = sibling(cell)) {
      if (Math.abs(cell.offsetLeft - button.offsetLeft) < Math.abs(closest.offsetLeft - button.offsetLeft)) closest = cell
    }
    return closest
  }
  return next instanceof HTMLElement ? next : undefined
}

function positionNote(event: { currentTarget: HTMLElement }) {
  const cell = event.currentTarget
  const preview = cell.querySelector<HTMLElement>('.tx-note-preview')
  if (!preview) return
  const bounds = cell.getBoundingClientRect()
  const left = Math.min(Math.max(8, bounds.left), window.innerWidth - preview.offsetWidth - 8)
  cell.style.setProperty('--note-left', (left - bounds.left) + 'px')
  cell.toggleAttribute('data-note-below', bounds.top < preview.offsetHeight + 12)
}

/** Retain a working trailing block; never remove the cell currently being edited. */
function trimTrailingBars(chart: Chart, protectedId: string | null): Chart {
  if (chart.timing) return chart
  const melodyBars = melodyCoverage(chart.bars, chart.timeSignature)
  let end = chart.bars.length
  let empty = 0
  for (let index = end - 1; index >= 0; index--) {
    const bar = chart.bars[index]
    if (bar.originalText !== undefined || bar.referenceText !== undefined || bar.chords.length || melodyBars.has(bar.id) || bar.keyOffset !== undefined || bar.timeSignature || bar.newRow || bar.note || bar.referenceNote || bar.repeatOf || bar.gradeOverrides?.length || bar.section || bar.time) break
    empty++
  }
  const protectedIndex = chart.bars.findIndex(bar => bar.id === protectedId)
  while (empty >= 16 && end - 8 > protectedIndex) { end -= 8; empty -= 8 }
  return end === chart.bars.length ? chart : { ...chart, bars: chart.bars.slice(0, end) }
}

const chartHash = (id: string) => id ? `#transcription/${encodeURIComponent(id)}` : '#transcription'
const linkedChart = (charts: Chart[]) => charts.find(item => chartHash(item.id) === window.location.hash)

function updateChartLink(id: string) {
  const hash = chartHash(id)
  if (window.location.hash !== hash) window.history.replaceState(window.history.state, '', hash)
}

type Props = { active: boolean; saveDelay?: number }

function ConflictDialog({ conflicts, resolve }: { conflicts: Conflict[], resolve: (choices: Choice[]) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [choices, setChoices] = useState<Choice[]>([])
  const conflict = conflicts[choices.length]
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  const choose = (choice: Choice) => {
    const next = [...choices, choice]
    if (next.length === conflicts.length) resolve(next)
    else setChoices(next)
  }
  return <dialog className="tx-conflict" ref={dialog} aria-labelledby="tx-conflict-title" onCancel={event => event.preventDefault()}>
    <h2 id="tx-conflict-title">Choose which edit to keep</h2>
    <p>Saving paused. Independent changes will be kept.</p>
    <div aria-live="polite" aria-atomic="true">
      <strong>{conflict.label}</strong>
      <p>Conflict {choices.length + 1} of {conflicts.length}</p>
      <div className="tx-choices">
        <button onClick={() => choose('local')}>Keep mine<code>{conflict.local}</code></button>
        <button onClick={() => choose('remote')}>Use server edit<code>{conflict.remote}</code></button>
      </div>
    </div>
  </dialog>
}

export default function Transcription(props: Props) {
  const [initial, setInitial] = useState<Awaited<ReturnType<typeof loadLibrary>>>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    loadLibrary(controller.signal).then(data => {
      if (!controller.signal.aborted) setInitial(data)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [attempt])
  if (initial) return <Editor {...props} initial={initial} />
  return <main className="transcription content"><p role="status">{failed
    ? <>Saved transcriptions could not be read. <button onClick={() => { setFailed(false); setAttempt(attempt + 1) }}>Retry</button></>
    : 'Loading transcriptions…'}</p></main>
}

function Editor({ active, initial, saveDelay = 300 }: Props & { initial: Awaited<ReturnType<typeof loadLibrary>> }) {
  const [charts, updateCharts] = useState(initial.charts)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [conflicts, setConflicts] = useState<Conflict[]>([])
  const [autosave] = useState(() => new Autosave(initial, (status, items) => {
    setStatus(status)
    setConflicts(items ?? [])
  }, saveDelay))
  const setCharts = useCallback((next: Chart[]) => {
    autosave.queue(next)
    updateCharts(next)
  }, [autosave])
  const [chartId, setChartId] = useState(() => linkedChart(initial.charts)?.id ?? initial.charts[0]?.id ?? '')
  // The last playback start survives edits and pauses until a new cue is chosen.
  const [cue, setCue] = useState<{ index: number; seconds?: number }>()
  const [selectedBar, setSelectedBar] = useState<string | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [draftError, setDraftError] = useState('')
  const [mode, setMode] = useState<'degrees' | 'letters'>('degrees')
  const [targetKey, setTargetKey] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [lastAudition, setLastAudition] = useState<{ tonic: number, chord: Chord }>()
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [gridCollapsed, setCollapsed] = useState<boolean>()
  const [audioError, setAudioError] = useState('')
  const [importing, setImporting] = useState(false)
  const [emptyBarId, setEmptyBarId] = useState(makeId)
  const [playback, setPlayback] = useState<SequenceState>({ playing: false, barId: null, chordId: null, error: null })
  const mixer = useRef<{ toggleChords: () => void }>(null)
  const sync = useRef<SynchronizedPlayer | null>(null)
  const sequencer = useRef<ChartSequencer | null>(null)
  const player = useRef<ChordPlayer | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const barButtons = useRef(new Map<string, HTMLButtonElement>())
  const returnFocus = useRef<string | null>(null)
  const scrollOnTab = useRef(false)
  // A stable ref runs only when the inline field mounts, never on text updates.
  const focusEditor = useCallback((element: HTMLTextAreaElement | null) => {
    if (!element) return
    element.focus({ preventScroll: true })
    // Replacing chords on entry should preserve the section's row break.
    const prefix = /^(?:\^ )?(?:T=\d+\/\d+ )?/.exec(element.value)![0]
    element.setSelectionRange(prefix.length, element.value.length)
    if (scrollOnTab.current) {
      scrollOnTab.current = false
      element.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    }
  }, [])
  const [showCorrections, setShowCorrections] = useState(false)
  const chart = charts.find(item => item.id === chartId)
  const sortedCharts = [...charts].sort((a, b) => chartNames.compare(a.name, b.name))
  const reviewed = chart?.bars.some(item => item.originalText !== undefined || item.referenceText !== undefined)
  const hasAnalysis = chart?.bars.some(item => item.referenceNote)
  const practice = chart?.bars.some(item => item.referenceText !== undefined)
  const ungraded = (item: Bar) => practice && item.referenceText === undefined && item.originalText === undefined
  const collapsed = gridCollapsed ?? !!reviewed
  const [editing, setEditing] = useState(false)
  const explicitEdit = !!chart?.timing || !!reviewed
  const readOnly = explicitEdit && !editing
  const forPlayback = (source: Chart) => reviewed ? playbackVersion(source, showCorrections) : source
  const visibleBars: Bar[] = chart?.bars.length ? chart.bars : [{ id: emptyBarId, chords: [] }]
  const bar = chart ? visibleBars.find(item => item.id === selectedBar) : undefined
  const melodyBars = melodyCoverage(chart?.bars ?? [], chart?.timeSignature)
  const key = mode === 'letters' ? targetKey ?? chart?.sourceKey ?? 0 : chart?.sourceKey ?? 0

  const meters = barMeters(visibleBars, chart?.timeSignature)
  const keys = barKeys(visibleBars, key)
  const selectedIndex = bar ? visibleBars.indexOf(bar) : -1
  const explicitMeter = bar?.timeSignature ?? (selectedIndex === 0 ? chart?.timeSignature : undefined)
  const startIndex = cue?.index ?? selectedIndex
  const startPosition = cue?.seconds ?? chart?.timing?.bars[startIndex]?.start ?? 0
  let barNumber = selectedIndex + 1
  if (!bar && chart?.timing) {
    const position = playback.position ?? startPosition
    const next = chart.timing.bars.findIndex(item => item.start > position)
    barNumber = next < 0 ? visibleBars.length : next
  }
  const auditionKey = keys[Math.max(0, selectedIndex)] ?? key

  useEffect(() => { if (!active) { void autosave.flush(); sync.current?.stop(); sequencer.current?.stop(); player.current?.stop() } }, [active, autosave])
  useEffect(() => {
    const stop = () => { if (document.hidden) { void autosave.flush(); sync.current?.stop(); sequencer.current?.stop(); player.current?.stop() } }
    const leave = () => { void autosave.flush() }
    window.addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', stop)
    return () => { leave(); window.removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', stop); sync.current?.dispose(); sync.current = null; sequencer.current?.dispose(); sequencer.current = null; player.current?.dispose(); player.current = null }
  }, [autosave])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      void autosave.flush()
      if (draftError || autosave.dirty) { event.preventDefault(); event.returnValue = '' }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [draftError, autosave])

  useEffect(() => {
    if (selectedBar === null && returnFocus.current) {
      const target = barButtons.current.get(returnFocus.current) ?? [...barButtons.current.values()].at(-1)
      target?.focus({ preventScroll: true })
      returnFocus.current = null
    }
  }, [selectedBar])

  const pendingJump = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const cancelJump = useCallback(() => {
    clearTimeout(pendingJump.current)
    pendingJump.current = undefined
  }, [])
  useEffect(() => cancelJump, [active, chartId, playback.playing, playback.paused, chart, cancelJump])

  const stopPlayback = () => { sync.current?.stop(); sequencer.current?.stop(); player.current?.stop(); player.current?.stopMelody() }
  const synchronizedPlayer = () => sync.current ??= new SynchronizedPlayer(setPlayback)
  const playChart = (index: number, paused = playback.paused, seconds?: number) => {
    if (!chart || draftError) return
    setCue({ index, seconds })
    if (chart.timing) {
      player.current?.stop(true)
      void synchronizedPlayer().play(forPlayback(chart), key, seconds ?? chart.timing.bars[index]?.start ?? 0, paused)
      return
    }
    player.current ??= new ChordPlayer()
    sequencer.current ??= new ChartSequencer(player.current, setPlayback)
    setAudioError('')
    void sequencer.current.play(forPlayback(chart), key, chart.bars[index]?.id)
    if (paused) sequencer.current.pause()
  }

  const toggleCorrections = () => {
    if (!chart) return
    if (playback.playing && !playback.paused) {
      const next = playbackVersion(chart, !showCorrections)
      if (chart.timing) sync.current?.refresh(next, key)
      else sequencer.current?.refresh(next, key)
    }
    setShowCorrections(!showCorrections)
  }

  const toggleMetronome = (enabled: boolean) => {
    if (!chart) return
    const apply = (items: Chart[]) => items.map(item => item.id === chart.id ? { ...item, metronome: enabled } : item)
    try {
      setCharts(apply(charts))
      if (chart.timing) sync.current?.setMetronome(enabled)
      else sequencer.current?.setMetronome(enabled)
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not change the metronome.') }
  }

  const togglePlayback = (repeatPassage = false) => {
    if (!chart?.bars.length || (draftError && (!playback.playing || playback.paused))) return
    // Space or Play can arrive before the double-click window closes.
    if (playback.paused && pendingJump.current !== undefined) {
      cancelJump()
      return playChart(selectedIndex, false)
    }
    if (repeatPassage && playback.playing && !playback.paused) {
      cancelJump()
      return stopPlayback()
    }
    if (!playback.playing || repeatPassage) return playChart(startIndex, false, cue?.seconds)
    if (chart.timing) {
      if (playback.paused) void synchronizedPlayer().play(forPlayback(chart), key, playback.position ?? 0)
      else sync.current?.pause()
    } else if (playback.paused) void sequencer.current?.resume(forPlayback(chart), key)
    else sequencer.current?.pause()
  }

  const previewNotes = (notes: number[]) => {
    player.current ??= new ChordPlayer()
    setAudioError('')
    void player.current.play(notes).catch(error => setAudioError(error instanceof Error ? error.message : 'Audio could not play. Try again.'))
  }

  const audition = (value: Chord) => {
    if (playback.playing) return
    setLastAudition({ tonic: auditionKey, chord: value })
    previewNotes(chordMidi(value, auditionKey))
  }

  const commitCharts = (next: Chart[], chordEdit = false) => {
    try {
      serializeCharts(next)
      if (!chordEdit) stopPlayback()
      else if (playback.playing && chart?.timing) {
        const revised = next.find(item => item.id === chart.id)!
        sync.current?.refresh(forPlayback(revised), key)
      }
      setCharts(next)
      return true
    }
    catch (error) { setMessage(error instanceof Error ? error.message : 'This change exceeds the chart limits.'); return false }
  }
  const update = (fn: (current: Chart) => Chart) => commitCharts(charts.map(item => item.id === chartId ? fn(item) : item))
  const updateBar = (fn: (current: Bar) => Bar, openingKey?: number, signature = explicitMeter) => {
    const meterChanged = (signature || undefined) !== explicitMeter
    const edited = charts.map(current => {
      if (current.id !== chartId) return current
      const sourceKey = openingKey ?? current.sourceKey
      const bars = current.bars.map(item => {
        if (item.id === selectedBar) return fn(item)
        // Rebase later markers so their absolute pitches survive a new opening key.
        if (sourceKey === current.sourceKey || item.keyOffset === undefined) return item
        return { ...item, keyOffset: (item.keyOffset + current.sourceKey - sourceKey + 12) % 12 }
      })
      if (!bars.length && selectedBar === emptyBarId) {
        const first = fn({ id: emptyBarId, chords: [] })
        if (first.chords.length || first.note || first.newRow || openingKey !== undefined || signature) bars.push(first)
      }
      const next = { ...current, sourceKey, bars }
      return trimTrailingBars(meterChanged ? changeMeter(next, selectedIndex, signature || undefined) : next, selectedBar)
    })
    const current = edited.find(item => item.id === chartId)
    const last = current?.bars.at(-1)
    if (current && !current.timing && last?.id === selectedBar && last.chords.length > 0) {
      if (current.bars.length + 8 <= MAX_BARS_PER_CHART) {
        const expanded = edited.map(item => item.id === chartId
          ? { ...item, bars: [...item.bars, ...Array.from({ length: 8 }, () => ({ id: makeId(), chords: [] }))] }
          : item)
        try {
          // Check the whole backup too, so auto-growth never rejects an otherwise valid edit.
          serializeCharts(expanded)
          return commitCharts(expanded, !meterChanged)
        } catch { /* Save the entered chord even if eight more bars cannot fit. */ }
      }
      const saved = commitCharts(edited, !meterChanged)
      if (saved) setMessage('Bar updated. Eight more bars would exceed the chart or backup size limit.')
      return saved
    }
    return commitCharts(edited, !meterChanged)
  }
  const clearDraftWarning = () => setMessage(previous => previous === DRAFT_WARNING ? '' : previous)
  const clearDraft = () => { setDraft(null); setDraftError(''); clearDraftWarning() }
  const canLeaveDraft = () => {
    if (!draftError) return true
    setMessage(DRAFT_WARNING)
    return false
  }
  const priorChords = useRef<Chord[]>([])
  const chooseBar = (id: string | null, edit = !explicitEdit) => {
    if (!canLeaveDraft()) return
    cancelJump()
    if (!playback.playing && !readOnly && selectedBar && chart) {
      const trimmed = trimTrailingBars(chart, id)
      if (trimmed !== chart) commitCharts(charts.map(item => item.id === chartId ? trimmed : item))
    }
    if (id === null) returnFocus.current = selectedBar
    priorChords.current = visibleBars.find(item => item.id === id)?.chords ?? []
    if (!playback.playing) setCue(undefined)
    setEditing(id !== null && edit)
    setSelectedBar(id); clearDraft()
  }
  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!active || importing || conflicts.length || event.defaultPrevented || event.isComposing ||
        event.metaKey || event.altKey || (event.ctrlKey && event.shiftKey)) return
    const target = event.target instanceof HTMLElement ? event.target : null
    if (target?.isContentEditable || target?.closest('textarea, select, input:not([type=range]):not([type=checkbox])')) return
    const digit = /^Digit[1-7]$/.test(event.code) ? event.code.slice(-1) : event.key
    if (/^[1-7]$/.test(digit) && !playback.playing && !target?.closest('input')) {
      event.preventDefault()
      if (event.repeat) return
      const index = Number(digit) - 1
      const normal = scaleQualities[index]
      const alternate = normal === 'major' ? 'minor' : 'major'
      audition({ id: '', root: scaleRoots[index], quality: event.ctrlKey ? 'dominant' : event.shiftKey ? alternate : normal })
      return
    }
    if (!chart || event.shiftKey || event.ctrlKey) return
    if (event.key.toLowerCase() === 'a' && (reviewed || hasAnalysis) && !draftError) {
      event.preventDefault()
      if (!event.repeat) toggleCorrections()
      return
    }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key) &&
        (!target || target === document.body || target.closest('button.tx-bar, button.tx-review'))) {
      const current = target?.closest<HTMLElement>('button.tx-bar') ?? (selectedBar && barButtons.current.get(selectedBar))
      const next = current ? adjacentBar(current, event.key) : barButtons.current.get(visibleBars[0].id)
      event.preventDefault()
      if (!next?.dataset.barId || !canLeaveDraft()) return
      chooseBar(next.dataset.barId, false)
      next.focus({ preventScroll: true })
      next.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      return
    }
    const space = event.key === ' ' || event.code === 'Space'
    const toggleChords = chart.timing && event.key === '`'
    if (!space && !toggleChords && event.key.toLowerCase() !== 'c') return
    // Enter activates a focused editor button. Space stays with the transport.
    if (space && target?.closest('a, input[type=checkbox], button') &&
        !target.closest('.transcription button')) return
    event.preventDefault()
    if (event.repeat) return
    if (space) togglePlayback(true)
    else if (toggleChords) mixer.current?.toggleChords()
    else toggleMetronome(chart.metronome === false)
  })
  useEffect(() => {
    window.addEventListener('keydown', onShortcut)
    return () => window.removeEventListener('keydown', onShortcut)
  }, [])

  const chooseChart = (id: string) => {
    if (!canLeaveDraft()) return updateChartLink(chartId)
    setEditing(false)
    setCue(undefined)
    setLibraryOpen(false)
    setCollapsed(undefined)
    setShowCorrections(false); setEmptyBarId(makeId()); setChartId(id); setSelectedBar(null); clearDraft(); setTargetKey(null); stopPlayback()
    sync.current?.dispose()
    sync.current = null
  }
  useEffect(() => {
    if (active) updateChartLink(chartId)
  }, [active, chartId])
  const receiveCharts = useEffectEvent((next: Chart[]) => {
    updateCharts(next)
    const revised = next.find(item => item.id === chartId)
    if (!revised) {
      chooseChart(next[0]?.id ?? '')
      return
    }
    const selected = revised.bars.find(item => item.id === selectedBar)
    if (bar && !draftError) {
      if (!selected) {
        setSelectedBar(null)
        setEditing(false)
        clearDraft()
      } else if (barText(selected) !== barText(bar) || selected.newRow !== bar.newRow ||
                 selected.keyOffset !== bar.keyOffset || selected.timeSignature !== bar.timeSignature ||
                 (selectedIndex === 0 && revised.timeSignature !== chart?.timeSignature)) {
        priorChords.current = selected.chords
        clearDraft()
      }
    }
    if (playback.playing && JSON.stringify(chart) !== JSON.stringify(revised)) {
      if (!chart || chart.timeSignature !== revised.timeSignature ||
          revised.bars.some((item, i) => item.timeSignature !== chart.bars[i]?.timeSignature)) {
        stopPlayback()
        return
      }
      const tonic = mode === 'letters' ? targetKey ?? revised.sourceKey : revised.sourceKey
      const current = playbackVersion(revised, showCorrections)
      if (revised.timing) {
        sync.current?.refresh(current, tonic)
        sync.current?.setMetronome(revised.metronome !== false)
      } else {
        sequencer.current?.refresh(current, tonic)
        sequencer.current?.setMetronome(revised.metronome !== false)
      }
    }
  })
  useEffect(() => autosave.subscribe(next => receiveCharts(next)), [autosave])

  useEffect(() => {
    if (!active || importing || draftError) return
    return watchLibrary(autosave)
  }, [active, importing, draftError, autosave])

  const followChartLink = useEffectEvent(() => {
    const hash = window.location.hash
    if (hash !== '#transcription' && !hash.startsWith('#transcription/')) return
    const linked = linkedChart(charts)
    if (linked && linked.id !== chartId) chooseChart(linked.id)
    else updateChartLink(chartId)
  })
  useEffect(() => {
    const navigate = () => followChartLink()
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const editBarText = (text: string) => {
    setDraft(text)
    try {
      const { newRow, key: marker, timeSignature, chords } = parseBarPrefix(text)
      // A bare prefix is a command. Typing its initial "1" may already have
      // replaced the selected chord text, so use the pre-edit chords.
      const prefixOnly = (newRow || marker !== undefined || !!timeSignature) && !chords.trim()
      const entries = prefixOnly ? priorChords.current : parseBarText(chords, !!chart?.timing)
      const opening = selectedIndex === 0
      const saved = updateBar(current => {
        const next = { ...current, chords: entries, newRow: newRow || (prefixOnly && timeSignature ? current.newRow : undefined) }
        if (marker !== undefined && !opening) next.keyOffset = (marker - chart!.sourceKey + 12) % 12
        else if (marker !== undefined || (!opening && !(prefixOnly && timeSignature))) delete next.keyOffset
        return next
      }, opening ? marker : undefined, timeSignature ?? (prefixOnly && marker !== undefined ? explicitMeter : ''))
      if (!saved) throw new Error('This edit exceeds the chart limits. Shorten it before saving.')
      setDraftError(''); clearDraftWarning()
    } catch (error) { setDraftError(error instanceof Error ? error.message : 'Check the chord text.') }
  }
  const clickBar = (item: Bar, index: number, clicks: number) => {
    cancelJump()
    if (clicks > 1) return
    if (!playback.playing) return chooseBar(explicitEdit && item.id === selectedBar ? null : item.id)
    if (draftError) { setMessage(DRAFT_WARNING); return }
    chooseBar(item.id)
    if (!clicks) return playChart(index)
    // Leave time for the second click before seeking the recording.
    pendingJump.current = setTimeout(() => {
      pendingJump.current = undefined
      playChart(index)
    }, 280)
  }
  const addChord = (root: number, quality: Quality) => {
    if (playback.playing) return
    const value: Chord = { id: makeId(), root, quality }
    audition(value)
    if (!readOnly && bar && canLeaveDraft() && updateBar(current => ({ ...current, chords: [...current.chords, value] }))) clearDraft()
  }
  const deleteChart = () => {
    if (!chart || !canLeaveDraft()) return
    if (!window.confirm(`Delete “${chart.name}” ${chart.timing ? 'and its audio and timing map ' : ''}from the server? This cannot be undone.`)) return
    const index = sortedCharts.indexOf(chart)
    const remaining = charts.filter(item => item.id !== chart.id)
    if (!commitCharts(remaining)) return
    chooseChart(sortedCharts[index + 1]?.id ?? sortedCharts[index - 1]?.id ?? '')
    setMessage('')
    setAudioError('')
  }
  const exportFile = async () => {
    if (!canLeaveDraft()) return
    try {
      let blob: Blob
      let filename: string
      if (chart?.timing) {
        const audio = new Uint8Array(await fetchRecording(chart.id))
        blob = new Blob([Uint8Array.from(pack(chart, audio))], { type: 'application/zip' })
        filename = chart.name + '.zip'
      } else {
        const plain = charts.filter(item => !item.timing)
        blob = new Blob([serializeCharts(plain)], { type: 'application/json' })
        filename = 'vanarana-transcriptions.json'
      }
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a'); link.href = url; link.download = filename; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Export failed.') }
  }
  const importFile = async (file?: File) => {
    if (!file) return
    if (!canLeaveDraft()) { if (fileInput.current) fileInput.current.value = ''; return }
    stopPlayback()
    setImporting(true)
    try {
      if (/\.zip$/i.test(file.name) || file.type === 'application/zip') {
        if (file.size > MAX_PACKAGE) throw Error('Choose a package smaller than 36 MB.')
        // Give immediate map errors before uploading. The server decodes the
        // entire recording with the playback decoder before publishing the chart.
        unpack(new Uint8Array(await file.arrayBuffer()))
        const next = await autosave.importPackage(file)
        updateCharts(next)
        chooseChart(next[next.length - 1].id)
        setMessage('Imported recording and timing map. Existing work was kept.')
      } else {
        if (file.size > 2_000_000) throw new Error('Choose a JSON backup smaller than 2 MB.')
        const imported = parseCharts(await file.text()).map(copyChart)
        if (imported.some(item => item.timing)) throw Error('Use the ZIP package to include the recording.')
        if (!commitCharts([...charts, ...imported])) return
        if (imported[0]) chooseChart(imported[0].id)
        setMessage(`Imported ${imported.length} transcription${imported.length === 1 ? '' : 's'}. Existing work was kept.`)
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'That backup could not be imported.') }
    finally {
      setImporting(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }
  const playLabel = startIndex >= 0 ? `Play from bar ${startIndex + 1}` : 'Play chart'
  const pausing = playback.playing && !playback.paused
  const action = !playback.playing ? playLabel : pausing ? 'Pause' : 'Resume'
  const transport = chart && <div className="tx-playback" role="group" aria-label="Playback">
    <button className="tx-primary tx-play" title={playback.playing ? action : `${action} (Space)`}
      disabled={!chart.bars.length || (!!draftError && !pausing) || playback.audioReady === false} onClick={() => togglePlayback()}>
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
        <path d={pausing ? 'M3 2h4v12H3zM9 2h4v12H9z' : 'M3 1l11 7-11 7z'} />
      </svg>
      <span className="tx-sr-only">{action}</span>
    </button>
    <button className="tx-stop" title="Stop and return to start (Space)"
      disabled={!playback.playing} onClick={stopPlayback}>
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="currentColor"><rect width="12" height="12" rx="2" /></svg>
      <span className="tx-sr-only">Stop playback</span>
    </button>
  </div>
  const saveStatus = <span className={status === 'saved' ? 'tx-save-status tx-sr-only' : 'tx-save-status'} role="status">{status === 'saved' ? 'Saved on server' : status === 'saving' ? 'Saving…' : status === 'conflict' ? 'Saving paused' : 'Not saved'}</span>
  const metronome = chart && <button className="tx-toggle tx-metronome" aria-label="Metronome"
    aria-keyshortcuts="C" title="Toggle metronome (C)" aria-pressed={chart.metronome !== false}
    onClick={() => toggleMetronome(chart.metronome === false)}>
    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 7l-1-4h-4L5 21h14l-2-8M12 17l8-12M6 17h12M15 9l4 3" /></svg>
    <span className={chart.timing ? 'tx-sr-only' : undefined}>Metronome</span>
  </button>
  const versions = chartVersions(visibleBars)
  const grades = bar && !draftError ? versions[selectedIndex].levels : []
  const grade = grades.includes('major') ? 'major' : bar && ungraded(bar) ? 'ungraded' : grades.includes('minor') ? 'minor' : grades.includes('missing') ? 'missing' : grades[0]
  const gradeLabel = (level: string) => level === 'ungraded' ? 'Ungraded · No chord reference'
    : level === 'missing' ? 'Missing chord' : level === 'correct' ? 'Correct' : `${level} correction`
  const reviewNotes = new Map<string, string[]>()
  versions.forEach(({ overrides, automatic }, index) => {
    if (!overrides.size) return
    const notes = Array.from(overrides, ([i, review]) => {
      const grade = review.level === 'minor' ? 'partial credit' : gradeLabel(review.level)
      const detail = showCorrections
        ? [`Automatic grade · ${automatic[i] ?? 'correct'}`, review.reason].filter(Boolean).join(' — ')
        : 'Turn on Show corrections for details.'
      return `Slot ${review.slot} · Reviewed · ${grade}\n${detail}`
    })
    reviewNotes.set(visibleBars[index].id, notes)
  })
  const selectedReviews = bar && reviewNotes.get(bar.id)
  const noteLabel = bar?.note ? 'Edit note' : selectedReviews || bar?.referenceNote ? 'Notes' : 'Add note'
  const visibleNote = (item: Bar) => [
    item.note && `My note · ${item.note}`,
    ...(reviewNotes.get(item.id) ?? []),
    showCorrections && item.referenceNote && `Analysis · ${item.referenceNote}`,
  ].filter(Boolean).join('\n\n')
  const noteProps = (item: Bar, index: number) => {
    const note = visibleNote(item)
    const bassSlots = versions[index].bassWarnings.flatMap((warning, i) => warning ? [i + 1] : [])
    const description = [
      item.repeatOf && `Repeat of bar ${item.repeatOf}`,
      bassSlots.length && `Check the bass in slot${bassSlots.length > 1 ? 's' : ''} ${bassSlots.join(', ')}`,
    ].filter(Boolean).join(' · ')
    if (!note && item.referenceNote) {
      const hint = [description, 'Turn on Show corrections to read the analysis.'].filter(Boolean).join(' · ')
      return { 'data-has-note': 'hidden', 'aria-description': hint, title: hint }
    }
    if (!note) return description ? { 'aria-description': description } : {}
    return {
      'data-has-note': true,
      'aria-description': [description, note].filter(Boolean).join(' · '),
      onMouseEnter: positionNote,
      onFocus: positionNote,
    }
  }
  const previewNote = (item: Bar) => {
    const note = visibleNote(item)
    return note && <span className="tx-note-preview" role="tooltip">{note}</span>
  }
  const renderEntries = (item: Bar, barIndex: number, hidden = false, reveal = showCorrections) => {
    const { answer, reference, hasExtra, levels, overrides, holdHints, bassWarnings } = versions[barIndex]
    const key = keys[barIndex]
    const shown = reveal ? reference : answer
    const missing = !reveal && levels.length > answer.length
    return <span className="tx-bar-entries" aria-hidden={hidden || undefined}>
      {(barIndex === 0 || item.keyOffset !== undefined || item.timeSignature) && <strong className="tx-bar-markers">
        {(barIndex === 0 || item.keyOffset !== undefined) && <span className="tx-key-change">1={KEYS[key]}</span>}
        {(barIndex === 0 || item.timeSignature) && <span className="tx-meter-change">{meters[barIndex].signature}</span>}
      </strong>}
      {hasExtra && reveal && <del>{answer.map(c => chordLabel(c, mode, key)).join(' ') || '—'} </del>}
      {shown.length ? shown.map((value, index) => {
        const prior = answer[index]
        const level = value.unknown ? 'major' : ungraded(item) ? 'ungraded' : levels[index]
        const sharedHold = reveal && !hasExtra && prior?.hold && value.hold
        const continuation = sharedHold && index > 0 && level === levels[index - 1] && !overrides.has(index)
        return <span key={item.chords[index]?.id ?? index} className={playback.chordId === (item.chords[index]?.id ?? `${item.id}-original-${index}`) ? 'is-sounding' : ''}>
          {index > 0 && ' '}
          {reveal && (level === 'minor' || level === 'major') && prior && !value.unknown && !hasExtra && !sharedHold && <del>{chordLabel(prior, mode, key)} </del>}
          <span data-reviewed={overrides.has(index) || undefined}
            data-continuation={continuation || undefined}
            data-bass-warning={bassWarnings[index] || undefined}
            title={bassWarnings[index] ? 'Partial credit · Check the bass note' : value.unknown ? 'Unknown chord' : level && gradeLabel(level)}
            className={level && `tx-${level}`}>{chordLabel(value, mode, key)}</span>
        </span>
      }) : !missing && <span className={hasExtra ? 'tx-major' : ungraded(item) ? 'tx-blank tx-ungraded' : 'tx-blank'}
        title={ungraded(item) ? gradeLabel('ungraded') : undefined}>{item.repeatOf ? <span className="tx-repeat">↺ {item.repeatOf}</span> : '—'}</span>}
      {missing && levels.slice(answer.length).map((_, i) => {
        const hold = i < holdHints
        const hint = hold ? 'Missing chord · Hold the last chord with . for full or partial credit' : 'Missing chord'
        return <span key={i} className="tx-missing" data-hold-hint={hold || undefined}
          title={hint} aria-label={hint}>{hold ? '.' : '?'}</span>
      })}
    </span>
  }
  // Measure both views together, then detach the sizing grid so hidden answers
  // stay out of page text, browser search and the accessibility tree.
  const grid = useRef<HTMLDivElement>(null)
  const [sizing] = useState(() => {
    const element = document.createElement('div')
    element.className = 'tx-bars tx-sizing'
    element.inert = true
    return element
  })
  useLayoutEffect(() => {
    const target = grid.current
    if (!target || !active) return
    // Clearing rows between edits briefly collapses the chart and can clamp
    // the page scroll position before the replacement heights are measured.
    if (!reviewed) {
      target.style.gridTemplateRows = ''
      return
    }
    const measure = () => {
      const width = target.getBoundingClientRect().width
      if (!width) return
      sizing.style.setProperty('width', width + 'px')
      target.after(sizing)
      const rows = getComputedStyle(sizing).gridTemplateRows
      sizing.remove()
      target.style.gridTemplateRows = rows
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(target)
    window.addEventListener('resize', measure)
    document.fonts?.addEventListener('loadingdone', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
      document.fonts?.removeEventListener('loadingdone', measure)
    }
  }, [active, reviewed, chart, key, mode, sizing])
  return <main className="transcription content" inert={importing}>
    <header className="tx-header">
      <h1>Transcription</h1>
      {chart && <>
        <select aria-label="Transcriptions" value={chartId} onChange={event => chooseChart(event.target.value)}>
          {sortedCharts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <button aria-expanded={libraryOpen} aria-controls="tx-library"
          onClick={() => setLibraryOpen(!libraryOpen)}>Library</button>
      </>}
    </header>
    <fieldset id="tx-library" className="tx-library tx-lockable" hidden={!!chart && !libraryOpen}>
      <form className="tx-create" onSubmit={event => { event.preventDefault(); if (!name.trim() || !canLeaveDraft()) return; const next = createChart(name.trim()); if (commitCharts([...charts, next])) { chooseChart(next.id); setName('') } }}>
        <label>New transcription<input aria-label="New transcription name" value={name} maxLength={120} onChange={event => setName(event.target.value)} placeholder="Song title" required /></label><button className="tx-primary" type="submit">Create</button>
      </form>
      <div className="tx-backups">
        <button disabled={!charts.length} onClick={exportFile}>{chart?.timing ? 'Export ZIP' : charts.some(item => item.timing) ? 'Export plain charts' : 'Export'}</button>
        <button onClick={() => fileInput.current?.click()}>{importing ? 'Importing…' : 'Import'}</button>
        <button className="tx-delete" disabled={!chart} onClick={deleteChart}>Delete</button>
        <input ref={fileInput} type="file" accept=".json,.zip,application/json,application/zip" aria-label="Import transcription backup" hidden onChange={event => void importFile(event.target.files?.[0])} />
      </div>
    </fieldset>
    {status === 'failed' && <p className="tx-notice" role="alert">Server save failed. Export a backup before leaving. <button onClick={autosave.flush}>Retry save</button></p>}
    {active && conflicts.length > 0 && <ConflictDialog conflicts={conflicts} resolve={choices => autosave.resolve(choices)} />}
    {!chart && status === 'saving' && <p role="status">Saving…</p>}
    {message && <p className="tx-notice" role="status">{message}<button aria-label="Dismiss notice" onClick={() => setMessage('')}>×</button></p>}
    {chart ? <>
      <section className="tx-chart" aria-label="Chord chart">
        <fieldset className={`tx-settings tx-lockable ${chart.timing ? 'has-recording' : ''} ${mode === 'letters' ? 'with-target' : ''}`}>
        <div className="tx-chart-heading"><label className="tx-title"><span>Title{saveStatus}</span><input aria-label="Transcription title" value={chart.name} maxLength={120} onChange={event => update(current => ({ ...current, name: event.target.value.trim() ? event.target.value : 'Untitled' }))} onBlur={() => { if (!chart.name.trim()) update(current => ({ ...current, name: 'Untitled' })) }} /></label>
          <label>Notation<select aria-label="Notation" value={mode} onChange={event => { setMode(event.target.value as typeof mode); stopPlayback() }}><option value="degrees">Scale degrees</option><option value="letters">Letter chords</option></select></label>
          {mode === 'letters' && <label className="tx-target-key">{chart.timing ? 'Chord key (audio unchanged)' : 'Render & play in'}<select aria-label="Render and play in" value={key} onChange={event => { setTargetKey(Number(event.target.value)); stopPlayback() }}>{KEYS.map((label, index) => <option value={index} key={label}>{label} major</option>)}</select></label>}
        </div>
        <div className="tx-transport" aria-label="Chart playback">
          {!chart.timing && <label className="tx-tempo">Tempo (BPM)<input aria-label="Tempo (BPM)" type="number" min={MIN_BPM} max={MAX_BPM} step="1" defaultValue={chart.bpm ?? DEFAULT_BPM} key={`${chart.id}:${chart.bpm}`} onBlur={event => {
            const value = Number(event.target.value)
            const bpm = Number.isFinite(value) ? Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(value))) : DEFAULT_BPM
            event.target.value = String(bpm)
            if (bpm !== (chart.bpm ?? DEFAULT_BPM)) update(current => ({ ...current, bpm }))
          }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} /></label>}
          {!chart.timing && metronome}
        </div>
        <div className="tx-chart-actions" aria-label="Chart actions">
          {!chart.timing && transport}
          {!explicitEdit && <button disabled={!bar} onClick={() => chooseBar(null)}>Done editing</button>}
          <div className="tx-chart-info">
            <div className="tx-action-label">
              <span>{barNumber ? `Bar ${barNumber} of ${visibleBars.length}` : `${visibleBars.length} bars`}</span>
              {bar?.repeatOf && <span>Repeat of bar {bar.repeatOf}</span>}
            </div>
            {(bar || chart.timing) && <button className="tx-toggle" disabled={!bar} popoverTarget="tx-bar-note" title={noteLabel}>
              <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 4h16v12H9l-5 4zM8 8h8m-8 4h5" /></svg>
              <span className="tx-sr-only">{noteLabel}</span>
            </button>}
            {bar && (
              <div key={bar.id} id="tx-bar-note" popover="auto">
                {selectedReviews?.map(text => <p key={text} className="tx-reviewed-note">{text}</p>)}
                {showCorrections && bar.referenceNote && <p><strong>Analysis</strong> · {bar.referenceNote}</p>}
                <label>Bar {selectedIndex + 1} · My note
                  <textarea rows={3} maxLength={MAX_BAR_NOTE} value={bar.note ?? ''} placeholder="Add a short listening cue"
                    onChange={event => {
                      const note = event.target.value.replace(/[\r\n\t]+/g, ' ')
                      updateBar(current => ({ ...current, note: note || undefined }))
                    }} />
                </label>
                <div>
                  <span>{bar.note?.length ?? 0} / {MAX_BAR_NOTE}</span>
                  <button popoverTarget="tx-bar-note" popoverTargetAction="hide">Done</button>
                </div>
              </div>
            )}
            {(reviewed || hasAnalysis) && <button className="tx-toggle tx-review" aria-keyshortcuts="A" title="Show corrections (A)" aria-pressed={showCorrections} disabled={!!draftError}
              onClick={toggleCorrections}>
              <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>
              <span className="tx-sr-only">Show corrections</span>
            </button>}
          </div>
        </div>
        </fieldset>
        {chart.timing && <RecordingControls ref={mixer} metronome={metronome} key={chart.id} chart={chart} startPosition={startPosition} playback={playback}
          transport={transport}
          seek={(position, paused) => {
            if (!canLeaveDraft()) return
            cancelJump()
            playChart(-1, paused, position)
          }}
          setBass={enabled => synchronizedPlayer().setBass(enabled)}
          setOctave={enabled => void synchronizedPlayer().setOctave(enabled, forPlayback(chart), key)}
          setSpeed={speed => void synchronizedPlayer().setSpeed(speed, forPlayback(chart), key)}
          mix={(recording, chords) => synchronizedPlayer().mix(recording, chords)} />}
        {playback.error && <p className="tx-notice" role="alert">{playback.error}</p>}
        {reviewed && createPortal(visibleBars.map((item, index) =>
          <div className="tx-bar" key={item.id} data-new-row={item.newRow}>
            {renderEntries(item, index, true, false)}
            {renderEntries(item, index, true, true)}
          </div>), sizing)}
        <div className="tx-bars" ref={grid}>{visibleBars.map((item, index) => item.id === selectedBar && editing && (explicitEdit || !playback.playing)
          ? <div className={`tx-bar is-selected ${item.id === playback.barId ? 'is-playing' : ''} ${melodyBars.has(item.id) ? 'has-melody' : ''}`} key={item.id} data-new-row={item.newRow} data-repeat-of={item.repeatOf} {...noteProps(item, index)} aria-label={`Bar ${index + 1} editor`}>
              {previewNote(item)}
              {renderEntries(item, index, true)}
              {grade && <span role="status" className="tx-sr-only">{gradeLabel(grade)}</span>}
              <textarea ref={focusEditor} data-grade={grade} aria-label="Bar chord text" aria-describedby={`tx-inline-help${draftError ? ' tx-text-error' : ''}`} aria-invalid={Boolean(draftError)}
                value={draft ?? (item.newRow ? '^ ' : '') + (explicitMeter ? `T=${explicitMeter} ` : '') + (item.keyOffset === undefined ? '' : `1=${KEYS[(chart.sourceKey + item.keyOffset) % 12]} `) + barText(item)} onInput={event => editBarText(event.currentTarget.value)} rows={1} maxLength={4096} spellCheck={false} autoCapitalize="off" autoCorrect="off"
                placeholder="T=3/4 1 . 5/7" onKeyDown={event => {
                  if (event.nativeEvent.isComposing) return
                  if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) {
                    const next = visibleBars[index + (event.shiftKey ? -1 : 1)]
                    if (!next || draftError) return
                    event.preventDefault()
                    scrollOnTab.current = true
                    chooseBar(next.id, true)
                    return
                  }
                  if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Escape') { event.preventDefault(); chooseBar(null) }
                }} />
            </div>
          : <button className={`tx-bar ${melodyBars.has(item.id) ? 'has-melody' : ''} ${item.id === selectedBar ? 'is-selected' : ''} ${item.id === playback.barId ? 'is-playing' : ''}`} key={item.id} data-new-row={item.newRow} data-repeat-of={item.repeatOf}
              data-bar-id={item.id} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Enter F2"
              ref={element => { if (element) barButtons.current.set(item.id, element); else barButtons.current.delete(item.id) }}
              title={visibleNote(item) ? undefined : `Bar ${index + 1}${item.repeatOf ? ` · Repeat of bar ${item.repeatOf}` : ''} · Double-click or press Enter to edit`}
              {...noteProps(item, index)}
              onDoubleClick={() => chooseBar(item.id, true)}
              onKeyDown={event => {
                if ((event.key === 'Enter' || event.key === 'F2') && !event.nativeEvent.isComposing &&
                    !event.metaKey && !event.altKey && !event.ctrlKey && !event.shiftKey) {
                  event.preventDefault()
                  if (!event.repeat) chooseBar(item.id, true)
                }
              }}
              aria-label={`Select bar ${index + 1}`} aria-pressed={item.id === selectedBar} onClick={event => clickBar(item, index, event.detail)}>
              {previewNote(item)}
              {renderEntries(item, index)}
            </button>)}</div>
        <p id="tx-inline-help" className="tx-sr-only">Edit in scale degrees. Start with ^ for a new row, then optionally T=3/4 to change meter and 1=Eb to change key. A dot holds the previous chord. Use ? for an unknown chord. Tab moves forward, Shift+Tab moves back. Enter to finish. Outside the editor, use arrows to move, Enter to edit and A to toggle corrections.</p>
        {draftError && <p id="tx-text-error" className="tx-text-error" role="alert">{draftError} Last valid bar unchanged.<button onClick={clearDraft}>Discard unfinished edit</button></p>}
      </section>
    </> : <div className="tx-welcome"><h2>Start with a song title</h2><p>Create a transcription above, or audition chords below.</p></div>}
    <section className="tx-audition" aria-label="Chord audition grid">
      <div className="tx-grid-heading">
        <div><h2>Find a chord</h2>
          <p><button className="tx-grid-help" popoverTarget="tx-grid-tips" aria-label={`${KEYS[auditionKey]} major, chord audition tips`}>
            {KEYS[auditionKey]} major <span aria-hidden="true">ⓘ</span>
          </button>
            <span className="tx-grid-instruction"> · {playback.playing
              ? 'Stop playback to preview chords.'
              : readOnly ? 'Preview without editing.' : bar
                ? `Click to add to bar ${selectedIndex + 1}.` : 'Select a bar to add chords.'}</span>
          </p>
        </div>
        {!playback.playing && <button onClick={stopPlayback}>Stop sound</button>}
        <button className="tx-grid-toggle" aria-expanded={!collapsed} aria-controls="tx-chords"
          onClick={() => setCollapsed(!collapsed)}>{collapsed ? 'Show chords' : 'Hide chords'}</button>
      </div>
      {audioError && <p role="alert" className="tx-notice">{audioError}</p>}
      <div id="tx-chords" className={collapsed ? 'is-collapsed' : undefined}>
        <AuditionPiano mode={mode} tonic={auditionKey} disabled={playback.playing && !chart?.timing} onPlay={previewNotes} />
        <div className="tx-grid-scroll">
          <AuditionGrid mode={mode} tonic={auditionKey} adding={Boolean(bar && !readOnly)} disabled={playback.playing}
            last={lastAudition?.tonic === auditionKey ? lastAudition.chord : undefined} onPlay={addChord} />
        </div>
      </div>
      <div id="tx-grid-tips" popover="auto">
        Chords play in root position. Shaded chords are in {KEYS[auditionKey]} major.
        Press 1–7 to preview a chord. Hold Shift for an alternate quality or Ctrl for a dominant seventh.
        In a bar, combine qualities, extensions and a slash bass, as in 2mM7, 57b9b13 or 1maj9/3.
        {!chart?.timing && ' Play your reference track separately.'}
      </div>
    </section>
  </main>
}
