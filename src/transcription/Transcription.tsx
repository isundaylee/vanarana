import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react'
import { originalChords, correctionLevel, barKeys, KEYS, QUALITIES, DEFAULT_BPM, MIN_BPM, MAX_BPM, MAX_BARS_PER_CHART, createChart, copyChart, makeId, degreeName, noteName, chordLabel, chordMidi, parseCharts, serializeCharts, parseBarText, barText, type Chart, type Bar, type Chord, type Quality } from './model'
import { ChordPlayer } from './player'
import { ChartSequencer, type SequenceState } from './sequencer'
import { replaceMelodyTake, sourceMelodyPitch, type RecordedMelodyNote } from './melody'
import MelodyKeyboard from './MelodyKeyboard'
import RecordingDialog from './RecordingDialog'
import { Autosave, fetchRecording, loadLibrary, type SaveStatus } from './library'
import { MAX_PACKAGE, pack, unpack } from './package'
import { SynchronizedPlayer } from './synchronized'
import RecordingControls from './RecordingControls'
import './transcription.css'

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
function melodyCoverage(bars: Bar[]): Set<string> {
  const changes = Array(bars.length + 1).fill(0) as number[]
  bars.forEach((bar, index) => bar.melody?.forEach(note => {
    changes[index]++
    changes[Math.min(bars.length, index + Math.ceil((note.offset + note.duration) / 4))]--
  }))
  let active = 0
  return new Set(bars.filter((_, index) => { active += changes[index]; return active > 0 }).map(bar => bar.id))
}
/** Retain a working trailing block; never remove the cell currently being edited. */
function trimTrailingBars(chart: Chart, protectedId: string | null): Chart {
  if (chart.timing) return chart
  const melodyBars = melodyCoverage(chart.bars)
  let end = chart.bars.length
  let empty = 0
  for (let index = end - 1; index >= 0; index--) {
    const bar = chart.bars[index]
    if (bar.originalText !== undefined || bar.chords.length || melodyBars.has(bar.id) || bar.keyOffset !== undefined || bar.section || bar.time) break
    empty++
  }
  const protectedIndex = chart.bars.findIndex(bar => bar.id === protectedId)
  while (empty >= 16 && end - 8 > protectedIndex) { end -= 8; empty -= 8 }
  return end === chart.bars.length ? chart : { ...chart, bars: chart.bars.slice(0, end) }
}

type Take = { chart: Chart; charts: Chart[]; key: number; start: number; notes: RecordedMelodyNote[]; held: Map<string, { pitch: number; startBeat: number }>; lastBeat: number }

type Props = { active: boolean; saveDelay?: number }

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
  const [autosave] = useState(() => new Autosave(initial.revision, setStatus, saveDelay))
  const setCharts = useCallback((next: Chart[]) => {
    autosave.queue(next)
    updateCharts(next)
  }, [autosave])
  const [chartId, setChartId] = useState(initial.charts[0]?.id ?? '')
  const [selectedBar, setSelectedBar] = useState<string | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [draftError, setDraftError] = useState('')
  const [mode, setMode] = useState<'degrees' | 'letters'>('degrees')
  const [targetKey, setTargetKey] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [recordingNotice, setRecordingNotice] = useState('')
  const [lastAudition, setLastAudition] = useState<{ tonic: number, chord: Chord }>()
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [gridCollapsed, setCollapsed] = useState<boolean>()
  const [audioError, setAudioError] = useState('')
  const [takeFailed, setTakeFailed] = useState(false)
  const [importing, setImporting] = useState(false)
  const [recording, setRecording] = useState(false)
  const [undoTake, setUndoTake] = useState<Chart[] | null>(null)
  const take = useRef<Take | null>(null)
  const recordButton = useRef<HTMLButtonElement>(null)
  const restoreRecordFocus = useRef(false)
  const [emptyBarId, setEmptyBarId] = useState(makeId)
  const [playback, setPlayback] = useState<SequenceState>({ playing: false, barId: null, chordId: null, error: null })
  const mixer = useRef<{ cycleMix: () => void }>(null)
  const sync = useRef<SynchronizedPlayer | null>(null)
  const sequencer = useRef<ChartSequencer | null>(null)
  const player = useRef<ChordPlayer | null>(null)
  const finishRecording = useCallback((finalBeat?: number) => {
    const current = take.current
    if (!current) return
    const beat = sequencer.current?.getRecordingBeat() ?? finalBeat ?? current.lastBeat
    current.lastBeat = beat
    take.current = null
    for (const [id, held] of current.held) {
      player.current?.stopMelodyNote(id)
      if (beat > held.startBeat) current.notes.push({ ...held, duration: beat - held.startBeat, velocity: 0.8 })
    }
    current.held.clear()
    sequencer.current?.stop()
    player.current?.stopMelody()
    restoreRecordFocus.current = true
    setRecording(false)
    setTakeFailed(false)
    if (beat <= 0) { setRecordingNotice('Count-in cancelled. Melody unchanged.'); return }
    try {
      let recorded = trimTrailingBars(replaceMelodyTake(current.chart, current.start, beat, current.notes), current.chart.bars[current.start]?.id ?? null)
      // Keep the usual empty workspace available after a take reaches the end.
      if (current.start + Math.ceil(beat / 4) >= recorded.bars.length && melodyCoverage(recorded.bars).has(recorded.bars.at(-1)!.id) && recorded.bars.length + 8 <= MAX_BARS_PER_CHART) {
        const expanded = { ...recorded, bars: [...recorded.bars, ...Array.from({ length: 8 }, () => ({ id: makeId(), chords: [] }))] }
        try { serializeCharts(current.charts.map(item => item.id === recorded.id ? expanded : item)); recorded = expanded } catch { /* Keep the take when an extra block cannot fit. */ }
      }
      const next = current.charts.map(item => item.id === recorded.id ? recorded : item)
      setCharts(next)
      setUndoTake(current.charts)
      void autosave.flush()
      setRecordingNotice(`Melody replaced in ${Math.ceil(beat / 4)} bar${Math.ceil(beat / 4) === 1 ? '' : 's'}.`)
    } catch (error) {
      // Keep a recoverable take in memory rather than silently dropping it.
      take.current = current
      setRecording(true)
      setTakeFailed(true)
      setAudioError(error instanceof Error ? error.message : 'The take could not be saved. Stop to try again.')
    }
  }, [setCharts, autosave])
  const receivePlayback = useCallback((state: SequenceState) => {
    setPlayback(state)
    if (take.current) {
      if (state.elapsedBeats !== undefined) take.current.lastBeat = Math.max(0, state.elapsedBeats)
      if (!state.playing) finishRecording(state.elapsedBeats)
    }
  }, [finishRecording])
  const fileInput = useRef<HTMLInputElement>(null)
  const barButtons = useRef(new Map<string, HTMLButtonElement>())
  const returnFocus = useRef<string | null>(null)
  // A stable ref runs only when the inline field mounts, never on text updates.
  const focusEditor = useCallback((element: HTMLTextAreaElement | null) => {
    if (element) { element.focus({ preventScroll: true }); element.select() }
  }, [])
  const [showCorrections, setShowCorrections] = useState(false)
  const chart = charts.find(item => item.id === chartId)
  const reviewed = chart?.bars.some(item => item.originalText !== undefined)
  const collapsed = gridCollapsed ?? !!reviewed
  const hints = reviewed && !showCorrections
  const forPlayback = (source: Chart): Chart => hints ? {
    ...source,
    bars: source.bars.map(item => item.originalText === undefined ? item : {
      ...item,
      chords: originalChords(item.originalText).map((chord, i) => ({
        ...chord, id: item.chords[i]?.id ?? `${item.id}-original-${i}`,
      })),
    }),
  } : source
  const storedBars = chart?.bars.length ? chart.bars : [{ id: emptyBarId, chords: [] }]
  const recordingBarCount = recording ? Math.min(MAX_BARS_PER_CHART, Math.max(storedBars.length, (playback.barIndex ?? 0) + 1)) : storedBars.length
  const visibleBars: Bar[] = [...storedBars, ...Array.from({ length: recordingBarCount - storedBars.length }, (_, offset) => ({ id: `recording-bar-${storedBars.length + offset}`, chords: [] }))]
  const bar = chart ? visibleBars.find(item => item.id === selectedBar) : undefined
  const melodyBars = melodyCoverage(chart?.bars ?? [])
  const key = mode === 'letters' ? targetKey ?? chart?.sourceKey ?? 0 : chart?.sourceKey ?? 0

  const keys = barKeys(visibleBars, key)
  const selectedIndex = bar ? visibleBars.indexOf(bar) : -1
  const auditionKey = keys[selectedIndex] ?? key

  useEffect(() => { if (!active) { finishRecording(); void autosave.flush(); sync.current?.stop(); sequencer.current?.stop(); player.current?.stop() } }, [active, finishRecording, autosave])
  useEffect(() => {
    const stop = () => { if (document.hidden) { finishRecording(); void autosave.flush(); sync.current?.stop(); sequencer.current?.stop(); player.current?.stop() } }
    const leave = () => { finishRecording(); void autosave.flush() }
    window.addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', stop)
    return () => { leave(); window.removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', stop); sync.current?.dispose(); sync.current = null; sequencer.current?.dispose(); sequencer.current = null; player.current?.dispose(); player.current = null }
  }, [finishRecording, autosave])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      finishRecording()
      void autosave.flush()
      if (draftError || take.current || autosave.dirty) { event.preventDefault(); event.returnValue = '' }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [draftError, autosave, finishRecording])

  useEffect(() => {
    if (selectedBar === null && returnFocus.current) {
      const target = barButtons.current.get(returnFocus.current) ?? [...barButtons.current.values()].at(-1)
      target?.focus({ preventScroll: true })
      returnFocus.current = null
    }
  }, [selectedBar])

  useEffect(() => {
    if (!recording && restoreRecordFocus.current) {
      restoreRecordFocus.current = false
      if (active) recordButton.current?.focus({ preventScroll: true })
    }
  }, [recording, active])

  const stopPlayback = () => { finishRecording(); sync.current?.stop(); sequencer.current?.stop(); player.current?.stop(); player.current?.stopMelody() }
  const synchronizedPlayer = () => sync.current ??= new SynchronizedPlayer(receivePlayback)
  const playChart = (index = selectedIndex) => {
    if (!chart || draftError) return
    if (chart.timing) {
      player.current?.stop(true)
      void synchronizedPlayer().play(forPlayback(chart), key, chart.timing.bars[index]?.start ?? 0, playback.paused)
      return
    }
    player.current ??= new ChordPlayer()
    sequencer.current ??= new ChartSequencer(player.current, receivePlayback)
    setAudioError('')
    void sequencer.current.play(forPlayback(chart), key, chart.bars[index]?.id)
    if (playback.paused) sequencer.current.pause()
  }

  const toggleMetronome = (enabled: boolean) => {
    if (!chart || recording) return
    const apply = (items: Chart[]) => items.map(item => item.id === chart.id ? { ...item, metronome: enabled } : item)
    try {
      setCharts(apply(charts))
      if (undoTake) setUndoTake(apply(undoTake))
      if (chart.timing) sync.current?.setMetronome(enabled)
      else sequencer.current?.setMetronome(enabled)
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not change the metronome.') }
  }

  const togglePlayback = () => {
    if (!chart?.bars.length || draftError) return
    if (!playback.playing) return playChart()
    if (chart.timing) {
      if (playback.paused) void synchronizedPlayer().play(forPlayback(chart), key, playback.position ?? 0)
      else sync.current?.pause()
    } else if (playback.paused) void sequencer.current?.resume(forPlayback(chart), key)
    else sequencer.current?.pause()
  }

  const audition = (value: Chord) => {
    if (playback.playing || recording) return
    setLastAudition({ tonic: auditionKey, chord: value })
    player.current ??= new ChordPlayer()
    setAudioError('')
    void player.current.play(chordMidi(value, auditionKey)).catch(error => setAudioError(error instanceof Error ? error.message : 'Audio could not play. Try again.'))
  }

  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!active || recording || importing || event.defaultPrevented || event.isComposing ||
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
    const space = event.key === ' ' || event.code === 'Space'
    const cycle = chart.timing && event.key === '`'
    if (!space && !cycle && event.key.toLowerCase() !== 'c') return
    if (space && target?.closest('a, input[type=checkbox], button:not(.tx-play):not(.tx-bar):not(.tx-pause)')) return
    event.preventDefault()
    if (event.repeat) return
    if (space) togglePlayback()
    else if (cycle) mixer.current?.cycleMix()
    else toggleMetronome(chart.metronome === false)
  })
  useEffect(() => {
    window.addEventListener('keydown', onShortcut)
    return () => window.removeEventListener('keydown', onShortcut)
  }, [])

  const startRecording = () => {
    if (!chart || !bar || draftError || recording) return
    player.current ??= new ChordPlayer()
    sequencer.current ??= new ChartSequencer(player.current, receivePlayback)
    const source = chart.bars.length ? chart : { ...chart, bars: [bar] }
    take.current = { chart: source, charts, key, start: source.bars.findIndex(item => item.id === bar.id), notes: [], held: new Map(), lastBeat: 0 }
    setRecording(true); setTakeFailed(false); setRecordingNotice('')
    void sequencer.current.play(source, key, bar.id, { countIn: true, muteMelody: true, extendForRecording: true, recordingRate: chart.recordingRate ?? 1 })
  }
  const melodyOn = (id: string, pitch: number) => {
    player.current ??= new ChordPlayer()
    const current = take.current
    const beat = sequencer.current?.getRecordingBeat() ?? null
    if (current && !current.held.has(id)) {
      // Count-in attacks are monitored now and owned by beat zero only if
      // still held when the recording starts. No new attack at that boundary.
      current.lastBeat = beat ?? 0
      current.held.set(id, { pitch: sourceMelodyPitch(pitch, current.chart.sourceKey, current.key), startBeat: beat ?? 0 })
    }
    void player.current.startMelodyNote(id, pitch).catch(error => setAudioError(error instanceof Error ? error.message : 'Melody audio could not play.'))
  }
  const melodyOff = (id: string) => {
    player.current?.stopMelodyNote(id)
    const current = take.current
    const held = current?.held.get(id)
    if (!current || !held) return
    const beat = sequencer.current?.getRecordingBeat() ?? current.lastBeat
    current.lastBeat = beat
    if (beat > held.startBeat) current.notes.push({ ...held, duration: beat - held.startBeat, velocity: 0.8 })
    current.held.delete(id)
  }

  const commitCharts = (next: Chart[]) => {
    try { serializeCharts(next); stopPlayback(); setUndoTake(null); setCharts(next); return true }
    catch (error) { setMessage(error instanceof Error ? error.message : 'This change exceeds the chart limits.'); return false }
  }
  const update = (fn: (current: Chart) => Chart) => commitCharts(charts.map(item => item.id === chartId ? fn(item) : item))
  const updateBar = (fn: (current: Bar) => Bar) => {
    const edited = charts.map(current => {
      if (current.id !== chartId) return current
      if (!current.bars.length && selectedBar === emptyBarId) {
        const first = fn({ id: emptyBarId, chords: [] })
        return first.chords.length ? { ...current, bars: [first] } : current
      }
      return trimTrailingBars({ ...current, bars: current.bars.map(item => item.id === selectedBar ? fn(item) : item) }, selectedBar)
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
          return commitCharts(expanded)
        } catch { /* Save the entered chord even if eight more bars cannot fit. */ }
      }
      const saved = commitCharts(edited)
      if (saved) setMessage('Bar updated. Eight more bars would exceed the chart or backup size limit.')
      return saved
    }
    return commitCharts(edited)
  }
  const clearDraftWarning = () => setMessage(previous => previous === DRAFT_WARNING ? '' : previous)
  const clearDraft = () => { setDraft(null); setDraftError(''); clearDraftWarning() }
  const canLeaveDraft = () => {
    if (!draftError) return true
    setMessage(DRAFT_WARNING)
    return false
  }
  const chooseBar = (id: string | null) => {
    if (!canLeaveDraft()) return
    if (!hints && selectedBar && chart) {
      const trimmed = trimTrailingBars(chart, id)
      if (trimmed !== chart) commitCharts(charts.map(item => item.id === chartId ? trimmed : item))
    }
    if (id === null) returnFocus.current = selectedBar
    setSelectedBar(id); clearDraft()
  }
  const chooseChart = (id: string) => {
    if (!canLeaveDraft()) return
    setLibraryOpen(false)
    setCollapsed(undefined)
    setShowCorrections(false); finishRecording(); setUndoTake(null); setEmptyBarId(makeId()); setChartId(id); setSelectedBar(null); clearDraft(); setTargetKey(null); stopPlayback()
    sync.current?.dispose()
    sync.current = null
  }
  const editBarText = (text: string) => {
    setDraft(text)
    try {
      const entries = parseBarText(text, !!chart?.timing)
      if (!updateBar(current => ({ ...current, chords: entries }))) throw new Error('This edit exceeds the chart limits. Shorten it before saving.')
      setDraftError(''); clearDraftWarning()
    } catch (error) { setDraftError(error instanceof Error ? error.message : 'Check the chord text.') }
  }
  const changeKey = (value: string) => {
    if (!bar || !canLeaveDraft()) return
    update(current => ({
      ...current,
      bars: current.bars.map(item => {
        if (item.id !== bar.id) return item
        const next = { ...item }
        if (value === '') delete next.keyOffset
        else next.keyOffset = (Number(value) - key + 12) % 12
        return next
      }),
    }))
  }
  const addChord = (root: number, quality: Quality) => {
    if (playback.playing || recording) return
    const value: Chord = { id: makeId(), root, quality }
    audition(value)
    if (!hints && bar && canLeaveDraft() && updateBar(current => ({ ...current, chords: [...current.chords, value] }))) clearDraft()
  }
  const deleteChart = () => {
    if (!chart || !canLeaveDraft()) return
    if (!window.confirm(`Delete “${chart.name}” and its ${chart.timing ? 'audio and timing map' : 'recorded melody'} from the server? This cannot be undone.`)) return
    const index = charts.indexOf(chart)
    const remaining = charts.filter(item => item.id !== chart.id)
    if (!commitCharts(remaining)) return
    chooseChart(remaining[index]?.id ?? remaining[index - 1]?.id ?? '')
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
  const metronome = chart && <label className="tx-metronome">
    {!chart.timing && 'Metronome'}
    <span>
      <input aria-label="Metronome" aria-keyshortcuts="C" title="Toggle metronome (C)" type="checkbox" checked={chart.metronome !== false} onChange={event => toggleMetronome(event.target.checked)} />
      {chart.timing ? 'Metronome' : chart.metronome !== false ? 'On' : 'Off'}
    </span>
  </label>
  const renderEntries = (item: Bar, barIndex: number, hidden = false) => {
    const original = item.originalText === undefined ? undefined : originalChords(item.originalText)
    const key = keys[barIndex]
    const shown = hints && original ? original : item.chords
    const resized = original && original.length !== item.chords.length
    return <span className="tx-bar-entries" aria-hidden={hidden || undefined}>
      {(barIndex === 0 || item.keyOffset !== undefined) && <strong className="tx-key-change">1={KEYS[key]}</strong>}
      {resized && !hints && <del>{original.map(c => chordLabel(c, mode, key)).join(' ') || '—'} </del>}
      {shown.length ? shown.map((value, index) => {
        const prior = original?.[index]
        const level = resized ? 'major' : original && correctionLevel(prior, item.chords[index])
        return <span key={item.chords[index]?.id ?? index} className={playback.chordId === (item.chords[index]?.id ?? `${item.id}-original-${index}`) ? 'is-sounding' : ''}>
          {index > 0 && ' '}
          {!hints && level && prior && !resized && <del>{chordLabel(prior, mode, key)} </del>}
          <span title={level && `${level} correction`} className={level && `tx-${level}`}>{chordLabel(value, mode, key)}</span>
        </span>
      }) : <span className={resized ? 'tx-major' : 'tx-blank'}>—</span>}
    </span>
  }
  return <main className="transcription content" inert={importing}>
    <header className="tx-header">
      <h1>Transcription</h1>
      {chart && <>
        <select aria-label="Transcriptions" disabled={recording} value={chartId} onChange={event => chooseChart(event.target.value)}>
          {charts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <button disabled={recording} aria-expanded={libraryOpen} aria-controls="tx-library"
          onClick={() => setLibraryOpen(!libraryOpen)}>Library {libraryOpen ? '−' : '+'}</button>
      </>}
    </header>
    <fieldset id="tx-library" className="tx-library tx-lockable" hidden={!!chart && !libraryOpen} disabled={recording}>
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
    {status === 'conflict' && <p className="tx-notice" role="alert">The library changed elsewhere. Saving paused. Export your edits, then reload to see the server copy.</p>}
    {!chart && status === 'saving' && <p role="status">Saving…</p>}
    {message && <p className="tx-notice" role="status">{message}<button aria-label="Dismiss notice" onClick={() => setMessage('')}>×</button></p>}
    {chart ? <>
      <section className="tx-chart" aria-label="Chord chart">
        <fieldset disabled={recording} className={`tx-settings tx-lockable ${chart.timing ? 'has-recording' : ''} ${mode === 'letters' ? 'with-target' : ''}`}>
        <div className="tx-chart-heading"><label className="tx-title">Title<input aria-label="Transcription title" value={chart.name} maxLength={120} onChange={event => update(current => ({ ...current, name: event.target.value.trim() ? event.target.value : 'Untitled' }))} onBlur={() => { if (!chart.name.trim()) update(current => ({ ...current, name: 'Untitled' })) }} /></label>
          <label>Major-key reference<select aria-label="Major-key reference" value={chart.sourceKey} onChange={event => { update(current => { const sourceKey = Number(event.target.value); return { ...current, sourceKey, bars: current.bars.map(item => ({ ...item, ...(item.melody ? { melody: item.melody.map(note => ({ ...note, pitch: note.pitch + sourceKey - current.sourceKey })) } : {}) })) } }); stopPlayback() }}>{KEYS.map((label, index) => <option value={index} key={label}>1={label}</option>)}</select></label>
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
          {!chart.timing && playback.playing && !recording && <span className="tx-play-status" aria-live="polite"><button className="tx-pause" onClick={togglePlayback}>{playback.paused ? 'Resume' : 'Pause'}</button>{playback.paused ? 'Paused' : playback.countInBeatsRemaining ? `Count in: ${playback.countInBeatsRemaining}` : `Playing bar ${(playback.barIndex ?? chart.bars.findIndex(item => item.id === playback.barId)) + 1}`}</span>}
        </div>
          {!chart.timing && <label className="tx-recording-rate">Recording speed<select aria-label="Recording speed" disabled={recording || playback.playing} value={chart.recordingRate ?? 1} onChange={event => update(current => ({ ...current, recordingRate: Number(event.target.value) as 1 | 0.5 }))}><option value={1}>1×</option><option value={0.5}>½×</option></select></label>}
        <div className="tx-chart-actions" aria-label="Chart actions">
          <button className="tx-primary tx-play" title="Space to play, pause or resume" disabled={!chart.bars.length || Boolean(draftError)} onClick={playback.playing ? stopPlayback : () => playChart()}>{playback.playing ? 'Stop playback' : selectedBar ? `Play from bar ${visibleBars.findIndex(item => item.id === selectedBar) + 1}` : 'Play chart'}</button>
          {!chart.timing && <button ref={recordButton} className="tx-primary" disabled={hints || !bar || Boolean(draftError) || playback.playing || recording} onClick={startRecording}>Record melody</button>}
          <button disabled={!bar || playback.playing || recording} onClick={() => chooseBar(null)}>{hints ? 'Clear selection' : 'Done editing'}</button>
          {!chart.timing && <button disabled={!undoTake || playback.playing || recording} onClick={() => { if (!undoTake) return; stopPlayback(); setCharts(undoTake); setUndoTake(null); setRecordingNotice('Previous melody restored.') }}>Undo take</button>}
          {!hints && bar && (selectedIndex > 0 || bar.keyOffset !== undefined) && <label className="tx-key-picker">
            Key from bar {selectedIndex + 1}
            <select aria-label="Key from this bar" value={bar.keyOffset === undefined ? '' : auditionKey}
              disabled={playback.playing || Boolean(draftError)} onChange={event => changeKey(event.target.value)}>
              <option value="">Continue in {KEYS[keys[selectedIndex - 1] ?? key]}</option>
              {KEYS.map((name, index) => <option key={name} value={index}>1={name}</option>)}
            </select>
          </label>}
          <span>{status === 'saved' ? 'Saved on server' : status === 'saving' ? 'Saving…' : 'Not saved'}</span>
        </div>
        </fieldset>
        {chart.timing && <RecordingControls ref={mixer} metronome={metronome} key={chart.id} chart={chart} selected={selectedIndex} playback={playback}
          togglePlayback={togglePlayback}
          seek={(position, paused) => {
            if (!canLeaveDraft()) return
            player.current?.stop(true)
            void synchronizedPlayer().play(forPlayback(chart), key, position, paused)
          }}
          mix={(recording, chords) => synchronizedPlayer().mix(recording, chords)}
          save={next => { if (canLeaveDraft()) update(() => next) }} />}
        {playback.error && <p className="tx-notice" role="alert">{playback.error}</p>}
        <div className="tx-chart-info">
          <span>{selectedIndex >= 0 ? `Bar ${selectedIndex + 1} of ${visibleBars.length}` : `${visibleBars.length} bars`}</span>
          {reviewed && <label className="tx-review">
            Show corrections
            <input type="checkbox" role="switch" checked={showCorrections} disabled={recording || !!draftError}
              onChange={event => { stopPlayback(); chooseBar(null); setShowCorrections(event.target.checked) }} />
          </label>}
        </div>
        <div className="tx-bars">{visibleBars.map((item, index) => !hints && item.id === selectedBar && !playback.playing && !recording
          ? <div className={`tx-bar is-selected ${melodyBars.has(item.id) ? 'has-melody' : ''}`} key={item.id} aria-label={`Bar ${index + 1} editor`}>
              {renderEntries(item, index, true)}
              <textarea ref={focusEditor} aria-label="Bar chord text" aria-describedby={`tx-inline-help${draftError ? ' tx-text-error' : ''}`} aria-invalid={Boolean(draftError)}
                value={draft ?? barText(item)} onInput={event => editBarText(event.currentTarget.value)} rows={1} maxLength={4096} spellCheck={false} autoCapitalize="off" autoCorrect="off"
                placeholder="1 . 5/7 6m" onKeyDown={event => {
                  if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Escape') { event.preventDefault(); chooseBar(null) }
                }} />
            </div>
          : <button className={`tx-bar ${melodyBars.has(item.id) ? 'has-melody' : ''} ${item.id === selectedBar ? 'is-selected' : ''} ${item.id === playback.barId ? 'is-playing' : ''}`} key={item.id}
              ref={element => { if (element) barButtons.current.set(item.id, element); else barButtons.current.delete(item.id) }}
              title={chart.timing && !playback.playing ? `Bar ${index + 1} · Select to adjust downbeat` : undefined}
              disabled={recording} aria-label={`Select bar ${index + 1}`} aria-pressed={item.id === selectedBar} onClick={() => playback.playing ? playChart(index) : chooseBar(item.id)}>
              {renderEntries(item, index)}
            </button>)}</div>
        <p id="tx-inline-help" className="tx-sr-only">Edit in scale degrees: 1 . 5/7 6m. A dot holds the previous chord. Enter to finish.</p>
        {draftError && <p id="tx-text-error" className="tx-text-error" role="alert">{draftError} Last valid bar unchanged.<button onClick={clearDraft}>Discard unfinished edit</button></p>}
        <span className="tx-sr-only" role="status">{recordingNotice}</span>
        {takeFailed && <div className="tx-notice" role="alert">The take is still in memory. Download it before leaving, or discard it to keep the old melody.
          <button onClick={() => {
            const pending = take.current
            if (!pending) return
            const url = URL.createObjectURL(new Blob([JSON.stringify({ chart: pending.chart, startBar: pending.start, elapsedBeats: pending.lastBeat, notes: pending.notes }, null, 2)], { type: 'application/json' }))
            const link = document.createElement('a'); link.href = url; link.download = 'vanarana-melody-take.json'; link.click()
            setTimeout(() => URL.revokeObjectURL(url), 1000)
          }}>Download take</button>
          <button onClick={() => { take.current = null; setRecording(false); setTakeFailed(false); setAudioError(''); setRecordingNotice('Take discarded. Previous melody kept.') }}>Discard take</button>
        </div>}
        {recording && !takeFailed && <RecordingDialog onStop={() => finishRecording()} status={playback.audioReady !== true ? 'Preparing audio…' : playback.countInBeatsRemaining ? `Count in: ${playback.countInBeatsRemaining}` : 'Recording'}>
          <MelodyKeyboard disabled={playback.audioReady !== true} onNoteOn={melodyOn} onNoteOff={melodyOff} />
        </RecordingDialog>}
      </section>
    </> : <div className="tx-welcome"><h2>Start with a song title</h2><p>Create a transcription above, or audition chords below.</p></div>}
    <section className="tx-audition" aria-label="Chord audition grid">
      <div className="tx-grid-heading">
        <div><h2>Find a chord</h2>
          <p><button className="tx-grid-help" popoverTarget="tx-grid-tips" aria-label={`${KEYS[auditionKey]} major, chord audition tips`}>
            {KEYS[auditionKey]} major <span aria-hidden="true">ⓘ</span>
          </button>
            {!recording && <span className="tx-grid-instruction"> · {playback.playing
              ? 'Stop playback to preview chords.'
              : hints ? 'Preview without editing.' : bar
                ? `Click to add to bar ${selectedIndex + 1}.` : 'Select a bar to add chords.'}</span>}
          </p>
        </div>
        <button onClick={stopPlayback}>Stop sound</button>
        <button className="tx-grid-toggle" aria-expanded={!collapsed} aria-controls="tx-chords"
          onClick={() => setCollapsed(!collapsed)}>{collapsed ? 'Show chords' : 'Hide chords'}</button>
      </div>
      {audioError && <p role="alert" className="tx-notice">{audioError}</p>}
      <div id="tx-chords" className={collapsed ? 'is-collapsed' : undefined}>
        <div className="tx-grid-scroll">
          <AuditionGrid mode={mode} tonic={auditionKey} adding={Boolean(bar && !hints)} disabled={playback.playing || recording}
            last={lastAudition?.tonic === auditionKey ? lastAudition.chord : undefined} onPlay={addChord} />
        </div>
      </div>
      <div id="tx-grid-tips" popover="auto">
        Chords play in root position. Shaded chords are in {KEYS[auditionKey]} major.
        Press 1–7 to preview a chord. Hold Shift for an alternate quality or Ctrl for a dominant seventh.
        {!chart?.timing && ' Play your reference track separately.'}
      </div>
    </section>
  </main>
}
