import { mockLibrary } from './mock-library.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'
import { SynchronizedPlayer } from '../src/transcription/synchronized.ts'
import Transcription from '../src/transcription/Transcription.tsx'
import { createChart, parseBarText, serializeCharts, parseCharts, MAX_BARS_PER_CHART, MAX_IMPORT_CHARACTERS } from '../src/transcription/model.ts'

test('inline bar editor supports focus, audition-only, slash edits, transposition and persistence', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://test.example', pretendToBeVisual: true })
  const { window } = dom
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const chart = createChart('Lustrous Stars')
  chart.bars[0].section = 'Legacy introduction'
  chart.bars[0].time = '0:42'
  const library = mockLibrary(serializeCharts([chart]))
  // Initialize React's DOM support after jsdom exists so autofocus uses native input events.
  const { createRoot } = await import('react-dom/client')
  const root = createRoot(document.getElementById('root'))
  const click = async element => { assert.ok(element); await act(async () => element.click()) }
  const byLabel = label => document.querySelector(`[aria-label="${label}"]`)
  const byText = text => [...document.querySelectorAll('button')].find(item => item.textContent === text)
  const select = async (label, value) => act(async () => { const element = byLabel(label); element.value = value; element.dispatchEvent(new window.Event('change', { bubbles: true })) })
  const saved = () => parseCharts(library.read())[0]
  const enter = async (text, cursor = text.length) => act(async () => {
    const field = byLabel('Bar chord text')
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(field, text)
    field.setSelectionRange(cursor, cursor)
    field.dispatchEvent(new window.Event('input', { bubbles: true }))
    field.dispatchEvent(new window.Event('change', { bubbles: true }))
  })
  const pressEditorKey = async key => act(async () => {
    byLabel('Bar chord text').dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
  const assertLegacyHidden = () => {
    assert.equal(document.querySelector('.tx-section'), null)
    assert.equal(document.querySelector('input[placeholder="Intro"]'), null)
    assert.equal(document.querySelector('input[placeholder="0:00"]'), null)
    assert.equal(document.querySelector('.tx-bars').textContent.includes('Legacy introduction'), false)
    assert.equal(document.querySelector('.tx-bars').textContent.includes('0:42'), false)
  }
  try {
    await act(async () => root.render(React.createElement(Transcription, { saveDelay: 0, active: true })))
    assert.equal(document.querySelectorAll('.tx-grid tbody tr').length, 12)
    assert.equal(document.querySelectorAll('.tx-grid td button').length, 60)
    assert.equal(byLabel('Select bar 1').textContent.includes('Bar 1'), false, 'compact bars have no separate titles')
    assertLegacyHidden()
    assert.equal(document.querySelectorAll('.tx-grid .is-diatonic').length, 8)
    await click(byLabel('Play 1'))
    assert.equal(byLabel('Play 1').getAttribute('aria-current'), 'true')
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
    await act(async () => root.render(React.createElement(Transcription, { saveDelay: 0, active: true })))
    assert.deepEqual([...document.querySelectorAll('.tx-grid tbody th')].map(th => th.textContent),
      ['Major', 'Minor', 'Dominant seventh', 'Half-diminished', 'Diminished seventh'])
    assert.deepEqual([...document.querySelectorAll('.tx-grid thead th')].slice(1).map(th => th.textContent),
      ['1', '2', '3', '4', '5', '6', '7', 'b2', 'b3', 'b5', 'b6', 'b7'])
    assert.equal(document.querySelectorAll('.tx-grid td button').length, 60)
    assert.equal(saved().bars[0].chords.length, 0)
    await click(byLabel('Select bar 1'))
    const field = byLabel('Bar chord text')
    assert.equal(document.activeElement, field, 'selecting a bar focuses its inline editor')
    assert.equal(field.closest('.tx-bar'), byLabel('Bar 1 editor'))
    assert.ok(field.closest('.tx-bar').classList.contains('is-selected'))
    assert.equal(document.querySelectorAll('.tx-bars textarea').length, 1)
    assert.equal(document.querySelector('.tx-edit'), null, 'there is no detached editor panel')
    assert.equal(byLabel('Select bar 1'), null, 'the selected bar becomes the editor')
    assert.match(field.getAttribute('aria-describedby').split(/\s+/).map(id => document.getElementById(id)?.textContent ?? '').join(' '), /scale[ -]degrees?/i)
    assert.ok(byText('Done editing').closest('.tx-chart-actions'))
    assert.equal(byText('Remove bar'), undefined)
    assert.equal(byText('+ Add bar'), undefined)
    assert.equal(byText('Undo removal'), undefined)
    assert.equal(byText('Move earlier'), undefined)
    assert.equal(byText('Move later'), undefined)
    assertLegacyHidden()
    await pressEditorKey('6')
    assert.equal(byLabel('Play and add 1').getAttribute('aria-current'), 'true')
    for (const shiftKey of [false, true]) {
      await act(async () => { window.dispatchEvent(new window.KeyboardEvent('keydown', { code: 'Digit6', shiftKey })) })
      assert.equal(document.querySelector('.tx-grid [aria-current]').textContent, shiftKey ? '6' : '6m')
      assert.equal(saved().bars[0].chords.length, 0, 'keyboard previews never append')
    }
    await click(byLabel('Play and add 1'))
    await click(byLabel('Play and add 6m'))
    assert.equal(saved().bars[0].chords.length, 2)
    assert.notDeepEqual([field.selectionStart, field.selectionEnd], [0, field.value.length], 'appending grid chords does not select all text')
    await enter('1 . 5/7 6m', 4)
    assert.equal(byLabel('Bar chord text'), field, 'typing does not replace the focused editor')
    assert.equal(document.activeElement, field)
    assert.deepEqual([field.selectionStart, field.selectionEnd], [4, 4], 'typing preserves the ordinary insertion cursor')
    field.setSelectionRange(2, 2)
    await act(async () => root.render(React.createElement(Transcription, { saveDelay: 0, active: true })))
    assert.equal(byLabel('Bar chord text'), field)
    assert.deepEqual([field.selectionStart, field.selectionEnd], [2, 2], 'rerendering an existing editor does not select its text again')
    await act(async () => {
      field.blur()
      field.setSelectionRange(3, 3)
      field.focus()
      field.click()
    })
    assert.deepEqual([field.selectionStart, field.selectionEnd], [3, 3], 'refocusing or clicking an existing editor permits ordinary caret placement')
    assert.equal(saved().bars[0].chords.length, 4)
    assert.equal(saved().bars[0].chords[1].hold, true)
    assert.equal(saved().bars[0].chords[2].bass, 11)
    assert.equal(saved().bars[0].section, 'Legacy introduction', 'hidden legacy section metadata survives text edits')
    assert.equal(saved().bars[0].time, '0:42', 'hidden legacy timing metadata survives text edits')
    await select('Notation', 'letters')
    await select('Render and play in', '2')
    assert.equal(byLabel('Bar chord text').value, '1 . 5/7 6m', 'inline editing always uses degree syntax')
    assert.equal(byLabel('Bar 1 editor').querySelector('.tx-bar-entries').getAttribute('aria-hidden'), 'true', 'the layout-preserving chord rendering is hidden from assistive technology')
    await click(byText('Done editing'))
    assert.equal(byLabel('Bar chord text'), null)
    assert.match(byLabel('Select bar 1').textContent, /A\/C#\s+Bm/)
    assertLegacyHidden()
    await click(byLabel('Select bar 1'))
    assert.equal(byLabel('Bar chord text').value, '1 . 5/7 6m', 'reopening a transposed bar restores its degree text')
    assert.equal(document.activeElement, byLabel('Bar chord text'))
    assert.deepEqual([byLabel('Bar chord text').selectionStart, byLabel('Bar chord text').selectionEnd], [0, '1 . 5/7 6m'.length], 'entering a nonempty bar editor selects all text for replacement')
    await enter('1 . 5/')
    assert.equal(byLabel('Bar chord text').getAttribute('aria-invalid'), 'true')
    assert.equal(saved().bars[0].chords.length, 4, 'invalid partial input never overwrites saved entries')
    await click(byLabel('Select bar 2'))
    assert.equal(document.querySelector('.tx-bar.is-selected'), byLabel('Bar 1 editor'), 'cannot silently discard invalid text by selecting another bar')
    assert.equal(byLabel('Bar chord text').value, '1 . 5/')
    await click(byText('Done editing'))
    assert.ok(byLabel('Bar 1 editor'), 'cannot silently discard invalid text by ending editing')
    for (const key of ['Enter', 'Escape']) {
      await pressEditorKey(key)
      assert.equal(byLabel('Bar chord text').value, '1 . 5/', `${key} cannot discard an unfinished edit`)
    }
    assert.equal(saved().bars.length, 4, 'unfinished text does not change the bar count')
    assert.match(document.querySelector('[role="status"]').textContent, /Finish the bar text or discard the unfinished edit first/)
    await click(byText('Discard unfinished edit'))
    assert.equal(byLabel('Bar chord text').value, '1 . 5/7 6m')
    assert.equal(byLabel('Bar chord text').getAttribute('aria-invalid'), 'false')
    assert.equal(document.getElementById('tx-text-error'), null, 'discarding unfinished text removes its error message')
    assert.equal(byLabel('Bar chord text').getAttribute('aria-describedby').includes('tx-text-error'), false)
    assert.equal(document.querySelector('[role="status"]')?.textContent.includes('Finish the bar text') ?? false, false, 'discarding unfinished text clears the stale blocked-action notice')
    await select('Notation', 'degrees')
    byLabel('Bar chord text').setSelectionRange(3, 3)
    await click(byLabel('Play and add 17'))
    assert.equal(saved().bars[0].chords.length, 5)
    assert.equal(byLabel('Bar chord text').value, '1 . 5/7 6m 17')
    assert.notDeepEqual([byLabel('Bar chord text').selectionStart, byLabel('Bar chord text').selectionEnd], [0, byLabel('Bar chord text').value.length], 'appending to a nonempty editor never selects all existing text')
    await click(byText('Done editing'))
    assert.equal(saved().bars.length, 4)
    assert.equal(byLabel('Bar chord text'), null)
    assert.equal(saved().bars[0].chords.length, 5)
    assert.equal(saved().bars[0].section, 'Legacy introduction')
    assert.equal(saved().bars[0].time, '0:42')
    await click(byLabel('Select bar 1'))
    assert.equal(byLabel('Bar chord text').value, '1 . 5/7 6m 17')
    assert.deepEqual([byLabel('Bar chord text').selectionStart, byLabel('Bar chord text').selectionEnd], [0, '1 . 5/7 6m 17'.length], 'reentering the editor selects the complete updated bar text')
    await click(byLabel('Select bar 2'))
    assert.equal(document.activeElement, byLabel('Bar chord text'), 'switching bars focuses the newly selected inline editor')
    assert.equal(byLabel('Bar chord text').closest('.tx-bar'), byLabel('Bar 2 editor'))
    assert.equal(byLabel('Bar chord text').value, '')
    await pressEditorKey('Enter')
    assert.equal(byLabel('Bar chord text'), null, 'Enter finishes a valid inline edit')
    await click(byLabel('Select bar 1'))
    await pressEditorKey('Escape')
    assert.equal(byLabel('Bar chord text'), null, 'Escape finishes a valid inline edit without losing saved chords')
    await click(byLabel('Play 17'))
    assert.equal(saved().bars[0].chords.length, 5, 'auditioning without a selected bar does not append')
    assert.equal(saved().bars[1].chords.length, 0)
    await act(async () => root.render(React.createElement(Transcription, { saveDelay: 0, active: false })))
  } finally { await act(async () => root.unmount()); dom.window.close() }
})

test('corrupt storage is preserved and a visible recovery warning is shown', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://test.example' })
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const library = mockLibrary('{broken')
  // Initialize React's DOM support after jsdom exists so autofocus uses native input events.
  const { createRoot } = await import('react-dom/client')
  const root = createRoot(document.getElementById('root'))
  try {
    await act(async () => root.render(React.createElement(Transcription, { saveDelay: 0, active: true })))
    assert.match(document.querySelector('[role="status"]').textContent, /could not be read/)
    assert.equal(library.read(), '{broken')
  } finally { await act(async () => root.unmount()); dom.window.close() }
})

test('chart transport starts at the selected bar, preserves selection and stops on navigation', async () => {
  const { ChordPlayer } = await import('../src/transcription/player.ts')
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://test.example', pretendToBeVisual: true })
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const chart = createChart('Transport')
  chart.bars[0].chords = [{ id: 'first-chord', root: 0, quality: 'major' }]
  chart.bars[1].chords = [{ id: 'second-chord', root: 7, quality: 'major' }]
  const library = mockLibrary(serializeCharts([chart]))
  const original = { prepare: ChordPlayer.prototype.prepare, play: ChordPlayer.prototype.play, stop: ChordPlayer.prototype.stop, startMetronome: ChordPlayer.prototype.startMetronome, stopMetronome: ChordPlayer.prototype.stopMetronome }
  const played = []
  const metronomeStarts = []
  let metronomeStops = 0
  let stops = 0
  ChordPlayer.prototype.prepare = async () => {}
  ChordPlayer.prototype.play = async notes => { played.push(notes) }
  ChordPlayer.prototype.stop = () => { stops++ }
  ChordPlayer.prototype.startMetronome = (bpm, durationSeconds) => { metronomeStarts.push({ bpm, durationSeconds }) }
  ChordPlayer.prototype.stopMetronome = () => { metronomeStops++ }
  // Initialize React's DOM support after jsdom exists so autofocus uses native input events.
  const { createRoot } = await import('react-dom/client')
  const root = createRoot(document.getElementById('root'))
  const button = text => [...document.querySelectorAll('button')].find(item => item.textContent === text)
  const click = async element => act(async () => element.click())
  try {
    await act(async () => root.render(React.createElement(Transcription, { saveDelay: 0, active: true })))
    const metronome = document.querySelector('[aria-label="Metronome"]')
    assert.ok(metronome.closest('.tx-settings'))
    assert.equal(metronome.getAttribute('aria-pressed'), 'true', 'legacy charts enable the metronome by default')
    await click(document.querySelector('[aria-label="Select bar 2"]'))
    assert.ok(document.querySelector('[aria-label="Bar 2 editor"] textarea'))
    const initialEditor = document.querySelector('[aria-label="Bar chord text"]')
    assert.deepEqual([initialEditor.selectionStart, initialEditor.selectionEnd], [0, initialEditor.value.length], 'the initial mount selects all existing chord text')
    const tempo = document.querySelector('[aria-label="Tempo (BPM)"]')
    await act(async () => { tempo.value = '200'; tempo.dispatchEvent(new dom.window.FocusEvent('focusout', { bubbles: true })) })
    assert.equal(parseCharts(library.read())[0].bpm, 200)
    const beforePreview = library.read()
    await click(document.querySelector('.tx-piano [aria-label="Play Db4 · degree b2"]'))
    await click(document.querySelector('.tx-piano [aria-label="Play C5 · degree 1"]'))
    assert.deepEqual(played.splice(0), [[61], [72]])
    assert.equal(library.read(), beforePreview, 'piano previews leave the selected bar unchanged')
    await click(button('Play from bar 2'))
    assert.deepEqual(played[0], [67, 71, 74])
    assert.deepEqual(metronomeStarts, [{ bpm: 200, durationSeconds: 3.6 }], 'playback starts the metronome at the selected tempo for the remaining chart')
    assert.equal(document.querySelector('[aria-label="Bar chord text"]'), null, 'playback shows rendered bars instead of editors')
    assert.equal(document.querySelectorAll('.tx-bar.is-playing').length, 1)
    assert.equal(document.querySelector('.tx-bar.is-playing').getAttribute('aria-label'), 'Select bar 2')
    assert.equal(document.querySelector('.tx-grid button').disabled, true)
    await click(document.querySelector('.tx-grid button'))
    assert.equal(parseCharts(library.read())[0].bars[1].chords.length, 1)
    assert.equal(document.querySelector('[aria-label="Select bar 2"]').getAttribute('aria-pressed'), 'true')
    await click(button('Stop playback'))
    assert.equal(document.querySelectorAll('.tx-bar.is-playing').length, 0)
    assert.ok(button('Play from bar 2'))
    assert.ok(document.querySelector('[aria-label="Bar 2 editor"] textarea'), 'stopping playback restores the selected inline editor')
    assert.equal(document.activeElement, document.querySelector('[aria-label="Bar chord text"]'))
    const restoredEditor = document.querySelector('[aria-label="Bar chord text"]')
    assert.deepEqual([restoredEditor.selectionStart, restoredEditor.selectionEnd], [0, restoredEditor.value.length], 'returning from playback selects the restored editor text')
    await click(button('Play from bar 2'))
    assert.equal(metronomeStarts.length, 2)
    const stopsBeforeToggle = metronomeStops
    await click(metronome)
    assert.equal(metronome.getAttribute('aria-pressed'), 'false')
    assert.equal(parseCharts(library.read())[0].metronome, false, 'the toggle is persisted on the chart')
    assert.equal(document.querySelector('.tx-bar.is-playing').ariaLabel, 'Select bar 2')
    await click(document.querySelector('[aria-label="Select bar 3"]'))
    assert.equal(document.querySelector('.tx-bar.is-playing').ariaLabel, 'Select bar 3')
    assert.equal(document.querySelector('[aria-label="Bar chord text"]'), null)
    await click(button('Stop playback'))
    assert.ok(metronomeStops > stopsBeforeToggle, 'changing the toggle also cancels scheduled metronome beats')
    assert.ok(button('Play from bar 3'))
    await click(button('Play from bar 3'))
    assert.equal(metronomeStarts.length, 2, 'playback with the toggle off does not start another metronome')
    assert.equal(document.querySelectorAll('.tx-bar.is-playing').length, 1, 'the chart still plays when the metronome is off')
    await act(async () => root.render(React.createElement(Transcription, { saveDelay: 0, active: false })))
    assert.equal(document.querySelectorAll('.tx-bar.is-playing').length, 0)
    assert.ok(stops > 0)
    const boundedTempo = document.querySelector('[aria-label="Tempo (BPM)"]')
    await act(async () => { boundedTempo.value = '999'; boundedTempo.dispatchEvent(new dom.window.FocusEvent('focusout', { bubbles: true })) })
    assert.equal(parseCharts(library.read())[0].bpm, 240)
  } finally {
    await act(async () => root.unmount())
    Object.assign(ChordPlayer.prototype, original)
    dom.window.close()
  }
})


// Keep the auto-growth checks independent from the editor's broader interaction tests.
async function mountAutoGrowthEditor(charts) {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://test.example', pretendToBeVisual: true })
  const { window } = dom
  for (const name of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, name, { configurable: true, value: window[name] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const library = mockLibrary(serializeCharts(charts))
  const { writes } = library
  const { createRoot } = await import('react-dom/client')
  let root = createRoot(document.getElementById('root'))
  const render = async () => act(async () => root.render(React.createElement(Transcription, { saveDelay: 0, active: true })))
  await render()
  writes.length = 0
  const byLabel = label => document.querySelector(`[aria-label="${label}"]`)
  return {
    window,
    writes,
    byLabel,
    press: (element, key) => act(async () => {
      element.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    }),
    saved: () => parseCharts(library.read()),
    click: async element => { assert.ok(element); await act(async () => element.click()) },
    enter: async (text, cursor = text.length) => act(async () => {
      const field = byLabel('Bar chord text')
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(field, text)
      field.setSelectionRange(cursor, cursor)
      field.dispatchEvent(new window.Event('input', { bubbles: true }))
      field.dispatchEvent(new window.Event('change', { bubbles: true }))
    }),
    reload: async () => {
      await act(async () => root.unmount())
      root = createRoot(document.getElementById('root'))
      await render()
    },
    close: async () => {
      await act(async () => root.unmount())
      window.close()
    },
  }
}

function assertUniqueChartIds(charts) {
  const ids = charts.flatMap(chart => [chart.id, ...chart.bars.flatMap(bar => [bar.id, ...bar.chords.map(chord => chord.id)])])
  assert.equal(new Set(ids).size, ids.length, 'every chart, bar and chord has a unique ID')
}

test('typing in the current last bar appends exactly eight empty bars atomically and keeps the editor stable', async () => {
  const chart = createChart('Growing chart')
  chart.bars[3].chords = [{ id: 'loaded-final-chord', root: 0, quality: 'major' }]
  const originalBarIds = chart.bars.map(bar => bar.id)
  const editor = await mountAutoGrowthEditor([chart])
  const { byLabel, click, enter, saved, writes } = editor
  try {
    assert.equal(saved()[0].bars.length, 4, 'loading a nonempty final bar does not append')
    await click(byLabel('Select bar 4'))
    const field = byLabel('Bar chord text')
    assert.equal(saved()[0].bars.length, 4, 'selecting a nonempty final bar does not append')
    assert.equal(writes.length, 0, 'selection does not persist an unsolicited expansion')

    await enter('5/')
    assert.equal(field.getAttribute('aria-invalid'), 'true')
    assert.deepEqual(saved()[0].bars[3].chords, chart.bars[3].chords, 'invalid input keeps the last valid entries')
    assert.equal(saved()[0].bars.length, 4)
    assert.equal(writes.length, 0, 'invalid input cannot save or grow the chart')

    await enter('   ')
    assert.equal(saved()[0].bars.length, 4, 'whitespace-only input does not append')
    assert.deepEqual(saved()[0].bars[3].chords, [])
    writes.length = 0
    await enter('.', 0)
    assert.equal(writes.length, 1, 'the valid edit and all eight new bars are saved in one update')
    assert.equal(writes[0][0].bars.length, 12)
    assert.equal(writes[0][0].bars[3].chords[0].hold, true, 'a dot alone counts as nonempty valid content')
    assert.deepEqual(saved()[0].bars.slice(0, 4).map(bar => bar.id), originalBarIds)
    assert.ok(saved()[0].bars.slice(4).every(bar => bar.chords.length === 0))
    assert.equal(document.querySelectorAll('.tx-bars .tx-bar').length, 12)
    assert.equal(byLabel('Bar chord text'), field, 'growth does not replace the textarea')
    assert.equal(field.closest('.tx-bar'), byLabel('Bar 4 editor'), 'growth keeps the original bar selected')
    assert.equal(document.activeElement, field)
    assert.deepEqual([field.selectionStart, field.selectionEnd], [0, 0], 'growth preserves the insertion cursor')
    assert.equal(field.getAttribute('aria-invalid'), 'false')
    assertUniqueChartIds(saved())

    await enter('. 5/7', 3)
    assert.equal(saved()[0].bars.length, 12, 'subsequent edits to the former last bar do not append again')
    assert.equal(saved()[0].bars[3].chords.length, 2)
    assert.equal(byLabel('Bar chord text'), field)
    assert.deepEqual([field.selectionStart, field.selectionEnd], [3, 3])
    await enter('')
    assert.equal(saved()[0].bars.length, 12, 'clearing the former last bar does not grow or remove trailing bars')
    await enter('1')
    assert.equal(saved()[0].bars.length, 12, 'refilling the former last bar still does not append')

    await click(byLabel('Select bar 12'))
    await enter('6m')
    assert.equal(saved()[0].bars.length, 20, 'editing the new last bar can append the next group of eight')
    assert.ok(saved()[0].bars.slice(12).every(bar => bar.chords.length === 0))
    assertUniqueChartIds(saved())
    const persisted = saved()
    await editor.reload()
    assert.deepEqual(saved(), persisted, 'the entered chords and every appended bar survive reloading')
    assert.equal(document.querySelectorAll('.tx-bars .tx-bar').length, 20)
  } finally { await editor.close() }
})

test('importing and selecting a chart with a filled final bar never auto-appends', async () => {
  const chart = createChart('Existing chart')
  const imported = createChart('Imported chart')
  imported.bars[3].chords = [{ id: 'imported-final-chord', root: 7, quality: 'major' }]
  const backup = serializeCharts([imported])
  const editor = await mountAutoGrowthEditor([chart])
  try {
    const fileInput = editor.byLabel('Import transcription backup')
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [{ size: backup.length, text: async () => backup }] })
    await act(async () => fileInput.dispatchEvent(new editor.window.Event('change', { bubbles: true })))
    const saved = editor.saved()
    assert.equal(saved.length, 2)
    assert.equal(saved[0].bars.length, 4)
    assert.equal(saved[1].bars.length, 4, 'import preserves the supplied number of bars')
    assert.equal(saved[1].bars[3].chords.length, 1)
    assert.equal(editor.byLabel('Transcriptions').value, saved[1].id)
    editor.writes.length = 0
    await editor.click(editor.byLabel('Select bar 4'))
    assert.equal(editor.byLabel('Bar chord text').value, '5')
    assert.equal(editor.saved()[1].bars.length, 4)
    assert.equal(editor.writes.length, 0)
    assertUniqueChartIds(editor.saved())
  } finally { await editor.close() }
})

test('grid insertion in the last bar appends eight empty bars once in the same persisted update', async () => {
  const chart = createChart('Grid growth')
  const editor = await mountAutoGrowthEditor([chart])
  try {
    await editor.click(editor.byLabel('Play 1'))
    assert.equal(editor.saved()[0].bars.length, 4, 'audition-only does not grow a chart')
    assert.equal(editor.writes.length, 0)
    await editor.click(editor.byLabel('Select bar 4'))
    const field = editor.byLabel('Bar chord text')
    await editor.click(editor.byLabel('Play and add 6m'))
    assert.equal(editor.writes.length, 1)
    assert.equal(editor.writes[0][0].bars.length, 12)
    assert.equal(editor.writes[0][0].bars[3].chords.length, 1)
    assert.ok(editor.saved()[0].bars.slice(4).every(bar => bar.chords.length === 0))
    assert.equal(editor.byLabel('Bar chord text'), field)
    assert.equal(document.activeElement, field)
    assert.equal(field.closest('.tx-bar'), editor.byLabel('Bar 4 editor'))
    assert.equal(field.value, '6m')
    assert.equal(field.selectionStart, field.selectionEnd, 'grid insertion does not select all editor text')
    await editor.click(editor.byLabel('Play and add 5'))
    assert.equal(editor.saved()[0].bars.length, 12, 'another grid insertion in the former last bar does not append')
    assert.equal(editor.saved()[0].bars[3].chords.length, 2)
    assertUniqueChartIds(editor.saved())
  } finally { await editor.close() }
})

test('automatic growth respects the 1,000-bar limit without dropping valid edits or appending a partial group', async () => {
  for (const count of [MAX_BARS_PER_CHART - 8, MAX_BARS_PER_CHART - 7, MAX_BARS_PER_CHART]) {
    const chart = createChart(`Boundary ${count}`)
    chart.bars = Array.from({ length: count }, (_, index) => ({ id: `boundary-${count}-bar-${index}`, chords: [] }))
    const editor = await mountAutoGrowthEditor([chart])
    try {
      await editor.click(editor.byLabel(`Select bar ${count}`))
      const field = editor.byLabel('Bar chord text')
      await editor.enter('5/7', 1)
      const saved = editor.saved()[0]
      const expectedCount = count + 8 <= MAX_BARS_PER_CHART ? count + 8 : count
      assert.equal(saved.bars.length, expectedCount, `${count} bars must gain either all eight bars or none`)
      assert.equal(editor.writes.length, 1)
      assert.equal(editor.writes[0][0].bars.length, expectedCount)
      assert.equal(saved.bars[count - 1].chords[0].bass, 11, 'the valid edit is saved even when growth cannot fit')
      assert.equal(field.getAttribute('aria-invalid'), 'false')
      assert.equal(editor.byLabel('Bar chord text'), field)
      assert.equal(document.activeElement, field)
      assert.deepEqual([field.selectionStart, field.selectionEnd], [1, 1])
      assertUniqueChartIds(editor.saved())
      if (expectedCount === count) {
        assert.match(document.querySelector('[role="status"]').textContent, /bar updated.*eight.*limit/i)
      } else {
        assert.ok(saved.bars.slice(count).every(bar => bar.chords.length === 0))
      }
    } finally { await editor.close() }
  }
})

function chartsNearSerializationLimit() {
  const active = createChart('Backup size boundary')
  const fillerBars = Array.from({ length: 6_000 }, (_, index) => ({
    id: `filler-${String(index).padStart(5, '0')}-${'x'.repeat(70)}`,
    chords: [],
    section: 's'.repeat(120),
    time: 't'.repeat(32),
  }))
  const chartsWithBars = count => [active, ...Array.from({ length: Math.ceil(count / MAX_BARS_PER_CHART) }, (_, index) => ({
    id: `filler-chart-${index}`,
    name: 'Stored background chart',
    sourceKey: 0,
    bars: fillerBars.slice(index * MAX_BARS_PER_CHART, Math.min(count, (index + 1) * MAX_BARS_PER_CHART)),
  }))]
  // Leave enough room for the user's chord, but not a group of eight empty bars.
  let low = 0
  let high = fillerBars.length
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    const length = JSON.stringify({ version: 1, charts: chartsWithBars(mid) }, null, 2).length
    if (length <= MAX_IMPORT_CHARACTERS - 300) low = mid
    else high = mid - 1
  }
  return chartsWithBars(low)
}

test('backup-size growth failure saves the last-bar edit and shows a notice without partial appended bars', async () => {
  const charts = chartsNearSerializationLimit()
  const edited = structuredClone(charts)
  edited[0].bars[3].chords = [{ id: 'c'.repeat(128), root: 0, quality: 'major' }]
  assert.doesNotThrow(() => serializeCharts(edited), 'the fixture allows even the largest valid chord ID to be saved')
  const expanded = structuredClone(edited)
  expanded[0].bars.push(...Array.from({ length: 8 }, (_, index) => ({ id: `new-${index}-${'x'.repeat(30)}`, chords: [] })))
  assert.throws(() => serializeCharts(expanded), /too large/, 'the fixture rejects the complete eight-bar expansion')
  const editor = await mountAutoGrowthEditor(charts)
  try {
    await editor.click(editor.byLabel('Select bar 4'))
    const field = editor.byLabel('Bar chord text')
    await editor.enter('1', 0)
    const saved = editor.saved()
    assert.equal(saved[0].bars.length, 4, 'no partial group is appended when the aggregate backup is too large')
    assert.equal(saved[0].bars[3].chords[0].root, 0)
    assert.equal(saved[0].bars[3].chords.length, 1)
    assert.deepEqual(saved.slice(1), charts.slice(1), 'other saved charts remain intact')
    assert.equal(editor.writes.length, 1)
    assert.equal(editor.writes[0][0].bars.length, 4)
    assert.equal(field.getAttribute('aria-invalid'), 'false', 'a growth failure never marks the valid chord as invalid')
    assert.equal(editor.byLabel('Bar chord text'), field)
    assert.equal(document.activeElement, field)
    assert.deepEqual([field.selectionStart, field.selectionEnd], [0, 0])
    assert.match(document.querySelector('[role="status"]').textContent, /bar updated.*eight.*limit/i)
    assertUniqueChartIds(saved)
  } finally { await editor.close() }
})


function chartWithBarCount(name, count) {
  const chart = createChart(name)
  chart.bars = Array.from({ length: count }, (_, index) => ({ id: `${chart.id}-bar-${index}`, chords: [] }))
  return chart
}

test('clearing content trims redundant trailing eight-bar groups while retaining a working blank block', async () => {
  const chart = chartWithBarCount('Trim trailing bars', 20)
  chart.bars[3].chords = [{ id: 'trim-keep-chord', root: 0, quality: 'major' }]
  chart.bars[11].chords = [{ id: 'trim-clear-chord', root: 7, quality: 'major' }]
  const editor = await mountAutoGrowthEditor([chart])
  try {
    await editor.click(editor.byLabel('Select bar 12'))
    const field = editor.byLabel('Bar chord text')
    await editor.enter('')
    assert.equal(editor.saved()[0].bars.length, 12, 'sixteen trailing empty bars shrink to one block of eight')
    assert.equal(editor.writes.length, 1, 'clearing and trimming are persisted together')
    assert.deepEqual(editor.saved()[0].bars.slice(0, 4), chart.bars.slice(0, 4), 'earlier bars and chords stay intact')
    assert.ok(editor.saved()[0].bars.slice(4).every(bar => bar.chords.length === 0))
    assert.equal(editor.byLabel('Bar chord text'), field, 'trimming keeps the current textarea mounted')
    assert.equal(field.closest('.tx-bar'), editor.byLabel('Bar 12 editor'))
    assert.equal(document.activeElement, field)
    assert.deepEqual([field.selectionStart, field.selectionEnd], [0, 0])
    await editor.enter('   ')
    assert.equal(editor.saved()[0].bars.length, 12, 'another empty edit does not trim below the working block')
    await editor.enter('1')
    assert.equal(editor.saved()[0].bars.length, 20, 'the same final cell grows once when filled again')
    await editor.enter('')
    assert.equal(editor.saved()[0].bars.length, 12, 'clearing returns to the same stable working block')
    assertUniqueChartIds(editor.saved())
  } finally { await editor.close() }
})

test('trimming protects the focused tail cell until editing finishes', async () => {
  const chart = chartWithBarCount('Protect focused bar', 20)
  chart.bars[3].chords = [{ id: 'protected-keep-chord', root: 0, quality: 'major' }]
  chart.bars[19].chords = [{ id: 'protected-clear-chord', root: 7, quality: 'major' }]
  const editor = await mountAutoGrowthEditor([chart])
  try {
    await editor.click(editor.byLabel('Select bar 20'))
    const field = editor.byLabel('Bar chord text')
    await editor.enter('')
    assert.equal(editor.saved()[0].bars.length, 20, 'trimming cannot remove the bar currently being edited')
    assert.equal(editor.byLabel('Bar chord text'), field)
    assert.equal(document.activeElement, field)
    const done = [...document.querySelectorAll('button')].find(button => button.textContent === 'Done editing')
    await editor.click(done)
    assert.equal(editor.byLabel('Bar chord text'), null)
    assert.equal(editor.saved()[0].bars.length, 12, 'Done editing releases the surplus tail block')
    assert.equal(document.activeElement, editor.byLabel('Select bar 12'), 'focus returns to the last remaining bar when its previous cell is trimmed')
    assert.ok(editor.saved()[0].bars.slice(4).every(bar => bar.chords.length === 0))
    assert.equal(editor.saved()[0].bars[3].chords[0].id, 'protected-keep-chord')
    const persisted = editor.saved()
    await editor.reload()
    assert.deepEqual(editor.saved(), persisted)
  } finally { await editor.close() }
})

test('switching editors preserves the destination bar and trims safe trailing blocks', async () => {
  const chart = chartWithBarCount('Protect selected destination', 24)
  const editor = await mountAutoGrowthEditor([chart])
  try {
    assert.equal(editor.saved()[0].bars.length, 24, 'loading trailing blanks does not mutate the chart')
    await editor.click(editor.byLabel('Select bar 24'))
    assert.equal(editor.saved()[0].bars.length, 24, 'initial selection alone does not trim')
    assert.equal(editor.writes.length, 0)
    await editor.click(editor.byLabel('Select bar 18'))
    assert.equal(editor.saved()[0].bars.length, 24, 'finishing one editor cannot trim away its selected destination')
    assert.equal(editor.byLabel('Bar chord text').closest('.tx-bar'), editor.byLabel('Bar 18 editor'))
    await editor.click(editor.byLabel('Select bar 1'))
    assert.equal(editor.saved()[0].bars.length, 8, 'switching to a safe destination removes every redundant eight-bar block')
    assert.equal(editor.byLabel('Bar chord text').closest('.tx-bar'), editor.byLabel('Bar 1 editor'))
    assert.equal(document.activeElement, editor.byLabel('Bar chord text'))
    assert.ok(editor.saved()[0].bars.every(bar => bar.chords.length === 0))
  } finally { await editor.close() }
})

test('a legacy zero-bar chart offers an editable blank cell without manual controls or unsolicited storage changes', async () => {
  const chart = createChart('Legacy empty chart')
  chart.bars = []
  const editor = await mountAutoGrowthEditor([chart])
  try {
    const buttonTexts = [...document.querySelectorAll('button')].map(button => button.textContent)
    for (const label of ['+ Add bar', 'Remove bar', 'Undo removal']) assert.equal(buttonTexts.includes(label), false)
    assert.deepEqual(editor.saved()[0].bars, [], 'loading a legacy empty chart does not create persisted bars')
    await editor.click(editor.byLabel('Select bar 1'))
    const field = editor.byLabel('Bar chord text')
    assert.ok(field)
    assert.deepEqual(editor.saved()[0].bars, [], 'selecting the recovery cell does not create persisted bars')
    assert.equal(editor.writes.length, 0)
    await editor.enter('   ')
    assert.deepEqual(editor.saved()[0].bars, [], 'empty recovery-cell input does not create a real bar')
    await editor.enter('5/')
    assert.deepEqual(editor.saved()[0].bars, [], 'invalid recovery-cell input does not create a real bar')
    editor.writes.length = 0
    await editor.enter('1')
    const saved = editor.saved()
    assert.equal(saved[0].bars.length, 9, 'the first valid entry saves its bar and eight new empty bars')
    assert.equal(editor.writes.length, 1)
    assert.equal(editor.writes[0][0].bars.length, 9)
    assert.equal(saved[0].bars[0].chords.length, 1)
    assert.ok(saved[0].bars.slice(1).every(bar => bar.chords.length === 0))
    assert.equal(editor.byLabel('Bar chord text'), field, 'the virtual cell becomes real without replacing its textarea')
    assert.equal(document.activeElement, field)
    assert.equal(field.getAttribute('aria-invalid'), 'false')
    assertUniqueChartIds(saved)
  } finally { await editor.close() }
})

test('inline row breaks survive editing and reload without inserting timed bars', async () => {
  const chart = createChart('Short rows')
  chart.timing = { version: 1, title: 'Study', url: '', duration: 8, end: 8,
    bars: chart.bars.map((bar, i) => ({ id: bar.id, start: i * 2 })) }
  const editor = await mountAutoGrowthEditor([chart])
  const { byLabel, enter, window } = editor
  const edit = () => act(async () => byLabel('Select bar 3').dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true })))
  try {
    await edit()
    await enter('^6m')
    assert.equal(byLabel('Bar 3 editor').dataset.newRow, 'true')
    await enter('^ 1=Eb 6m')
    await editor.reload()
    assert.equal(byLabel('Select bar 3').dataset.newRow, 'true')
    await edit()
    const field = byLabel('Bar chord text')
    assert.equal(field.value, '^ 1=Eb 6m')
    assert.equal(field.value.slice(0, field.selectionStart), '^ ')
    assert.equal(field.selectionEnd, field.value.length)
    await enter('1=Eb 6m')
    assert.equal(editor.saved()[0].bars[2].newRow, undefined)
    assert.deepEqual(editor.saved()[0].timing.bars, chart.timing.bars)
  } finally { await editor.close() }
})

test('automatic trimming preserves otherwise empty bars with layout or legacy metadata', async () => {
  for (const metadata of [{ section: 'Legacy coda' }, { time: '1:24' }, { newRow: true }]) {
    const chart = chartWithBarCount('Keep legacy metadata', 24)
    Object.assign(chart.bars[23], metadata)
    const editor = await mountAutoGrowthEditor([chart])
    try {
      await editor.click(editor.byLabel('Select bar 1'))
      await editor.enter('1')
      assert.equal(editor.saved()[0].bars.length, 24, 'metadata makes a trailing bar meaningful even without chords')
      assert.deepEqual(editor.saved()[0].bars[23], chart.bars[23])
      const done = [...document.querySelectorAll('button')].find(button => button.textContent === 'Done editing')
      await editor.click(done)
      assert.equal(editor.saved()[0].bars.length, 24, 'finishing an edit also preserves the legacy bar')
      assert.deepEqual(editor.saved()[0].bars[23], chart.bars[23])
    } finally { await editor.close() }
  }
})


test('recovering multiple legacy zero-bar charts gives each real starter bar a unique ID', async () => {
  const charts = [createChart('First legacy chart'), createChart('Second legacy chart')]
  for (const chart of charts) chart.bars = []
  const editor = await mountAutoGrowthEditor(charts)
  try {
    await editor.click(editor.byLabel('Select bar 1'))
    await editor.enter('1')
    assert.equal(editor.saved()[0].bars.length, 9)
    assert.equal(editor.saved()[1].bars.length, 0)
    await act(async () => {
      const select = editor.byLabel('Transcriptions')
      select.value = charts[1].id
      select.dispatchEvent(new editor.window.Event('change', { bubbles: true }))
    })
    assert.equal(editor.saved()[1].bars.length, 0)
    await editor.click(editor.byLabel('Select bar 1'))
    await editor.enter('2')
    const saved = editor.saved()
    assert.equal(saved[0].bars.length, 9)
    assert.equal(saved[1].bars.length, 9)
    assert.equal(saved[0].bars[0].chords[0].root, 0)
    assert.equal(saved[1].bars[0].chords[0].root, 2)
    assert.notEqual(saved[0].bars[0].id, saved[1].bars[0].id)
    assertUniqueChartIds(saved)
    assert.equal(editor.byLabel('Bar chord text').getAttribute('aria-invalid'), 'false')
  } finally { await editor.close() }
})


test('opening the inline editor retains cell content geometry and toolbar without scrolling focus', async () => {
  const chart = createChart('Stable edit layout')
  chart.bars[0].chords = [
    { id: 'layout-first', root: 0, quality: 'major' },
    { id: 'layout-second', root: 9, quality: 'minor' },
    { id: 'layout-third', root: 7, quality: 'major', bass: 11 },
  ]
  const editor = await mountAutoGrowthEditor([chart])
  const focusCalls = []
  const originalFocus = editor.window.HTMLElement.prototype.focus
  editor.window.HTMLTextAreaElement.prototype.focus = function (options) {
    focusCalls.push({ element: this, options })
    return originalFocus.call(this, options)
  }
  try {
    const button = editor.byLabel('Select bar 1')
    const renderedText = button.querySelector('.tx-bar-entries').textContent
    const byText = text => [...document.querySelectorAll('button')].find(item => item.textContent === text)
    const settings = document.querySelector('.tx-settings')
    const actions = document.querySelector('.tx-chart-actions')
    const bars = document.querySelector('.tx-bars')
    assert.ok(settings)
    assert.ok(actions)
    assert.equal(document.querySelectorAll('.tx-settings').length, 1, 'the chart has one top settings panel')
    assert.equal(actions.closest('.tx-settings'), settings, 'all chart actions belong to the top settings panel')
    assert.ok(settings.compareDocumentPosition(bars) & editor.window.Node.DOCUMENT_POSITION_FOLLOWING, 'settings and actions precede the chart')
    const controls = ['Notation', 'Tempo (BPM)', 'Metronome'].map(label => {
      const control = editor.byLabel(label)
      assert.ok(control, `${label} remains accessible by name`)
      assert.equal(control.closest('.tx-settings'), settings, `${label} is in the unified panel`)
      assert.ok(control.textContent === label || [...control.labels].some(item => item.textContent.includes(label)), `${label} has an associated visible label`)
      return control
    })
    const play = byText('Play chart')
    const done = byText('Done editing')
    for (const action of [play, done]) {
      assert.ok(action, 'each main action stays mounted before a bar is selected')
      assert.equal(action.closest('.tx-chart-actions'), actions)
    }
    const savedStatus = settings.querySelector('.tx-title [role=status]')
    assert.equal(savedStatus.textContent, 'Saved on server')
    assert.equal(document.querySelector('.tx-melody-controls'), null, 'there is no second recording-controls row below the chart')
    assert.equal(document.querySelector('.tx-chart').textContent.includes('Select a bar · one-bar count-in'), false, 'the old lower-row helper is removed')
    const assertToolbarStable = () => {
      assert.equal(document.querySelector('.tx-settings'), settings)
      assert.equal(document.querySelector('.tx-chart-actions'), actions)
      assert.equal(document.querySelector('.tx-bars'), bars)
      for (const control of controls) assert.equal(editor.byLabel(control.getAttribute('aria-label')), control, 'selection keeps the same labeled control mounted')
      assert.equal(byText('Done editing'), done)
      assert.ok(actions.contains(play), 'the same Play button stays in the action row')
      assert.equal(settings.querySelector('.tx-title [role=status]'), savedStatus, 'save status stays beside the title')
      assert.equal(document.querySelector('.tx-melody-controls'), null)
    }
    assert.ok(done, 'the toolbar action reserves space even before editing starts')
    assert.equal(done.disabled, true)
    await editor.click(button)
    assertToolbarStable()
    assert.equal(play.textContent, 'Play from bar 1')
    const field = editor.byLabel('Bar chord text')
    const ghost = editor.byLabel('Bar 1 editor').querySelector('.tx-bar-entries')
    assert.equal(ghost.textContent, renderedText, 'the selected cell retains its original layout content')
    assert.equal(ghost.getAttribute('aria-hidden'), 'true')
    assert.equal(field.rows, 1, 'the editor does not add a second text row to the cell')
    const helper = document.getElementById('tx-inline-help')
    assert.ok(helper.classList.contains('tx-sr-only'), 'syntax help remains accessible without adding a visible line below the chart')
    assert.match(helper.textContent, /scale degrees/)
    assert.ok(field.getAttribute('aria-describedby').split(/\s+/).includes(helper.id))
    assert.equal(document.querySelector('.tx-text-help'), null)
    assert.equal([...document.querySelectorAll('button')].find(item => item.textContent === 'Done editing'), done, 'entering edit mode keeps the same toolbar button mounted')
    assert.equal(done.disabled, false)
    assert.equal(focusCalls.length, 1)
    assert.equal(focusCalls[0].element, field)
    assert.deepEqual(focusCalls[0].options, { preventScroll: true })
    assert.equal(document.activeElement, field)
    assert.deepEqual([field.selectionStart, field.selectionEnd], [0, field.value.length])
    await editor.enter('1 . 5/7', 4)
    assertToolbarStable()
    assert.equal(editor.byLabel('Bar chord text'), field)
    assert.equal(focusCalls.length, 1, 'ordinary text updates do not refocus or scroll the editor')
    assert.deepEqual([field.selectionStart, field.selectionEnd], [4, 4])
    await editor.click(done)
    assertToolbarStable()
    assert.equal(editor.byLabel('Bar chord text'), null)
    assert.equal([...document.querySelectorAll('button')].find(item => item.textContent === 'Done editing'), done, 'leaving edit mode keeps the toolbar mounted')
    assert.equal(done.disabled, true)
    assert.equal(play.textContent, 'Play chart')
  } finally {
    delete editor.window.HTMLTextAreaElement.prototype.focus
    await editor.close()
  }
})


test('the metronome defaults on and its per-chart toggle survives reloads', async () => {
  const charts = [createChart('Default metronome'), createChart('Independent metronome')]
  const editor = await mountAutoGrowthEditor(charts)
  try {
    assert.equal(editor.byLabel('Metronome').tagName, 'BUTTON')
    assert.equal(editor.byLabel('Metronome').getAttribute('aria-pressed'), 'true')
    assert.equal(editor.saved()[0].metronome, undefined, 'loading a legacy chart need not rewrite its optional setting')
    await editor.click(editor.byLabel('Metronome'))
    assert.equal(editor.byLabel('Metronome').getAttribute('aria-pressed'), 'false')
    assert.equal(editor.saved()[0].metronome, false)
    assert.equal(editor.saved()[1].metronome, undefined, 'the toggle changes only the active chart')
    assert.equal(editor.writes.length, 1)
    await editor.reload()
    assert.equal(editor.byLabel('Metronome').getAttribute('aria-pressed'), 'false', 'the off setting is restored from storage')
    await editor.click(editor.byLabel('Metronome'))
    assert.equal(editor.saved()[0].metronome, true)
    await editor.reload()
    assert.equal(editor.byLabel('Metronome').getAttribute('aria-pressed'), 'true', 'the on setting is restored from storage')
  } finally { await editor.close() }
})

test('editing a key change keeps degrees, updates later audition and supports removal after reload', async () => {
  const song = createChart('Modulation')
  song.sourceKey = 2
  const editor = await mountAutoGrowthEditor([song])
  const { byLabel, click, saved, enter, window } = editor
  const select = (label, value) => act(async () => {
    const field = byLabel(label)
    field.value = value
    field.dispatchEvent(new window.Event('change', { bubbles: true }))
  })
  try {
    await click(byLabel('Select bar 1'))
    await enter('3/#5')
    await click(byLabel('Select bar 2'))
    await enter('1=Eb')
    await click(byLabel('Select bar 3'))
    await enter('3/#5')
    assert.equal(saved()[0].bars[1].keyOffset, 1)
    await editor.reload()
    const keyMarkers = () => Array.from(document.querySelectorAll('.tx-key-change'), marker => marker.textContent)
    assert.deepEqual(keyMarkers(), ['1=D', '1=Eb'])
    assert.equal(byLabel('Select bar 3').textContent, '3/#5')
    await select('Notation', 'letters')
    assert.equal(byLabel('Select bar 1').querySelector('.tx-bar-entries > span').textContent, 'F#/A#')
    assert.equal(byLabel('Select bar 3').textContent, 'G/B')
    await click(byLabel('Select bar 3'))
    assert.ok(byLabel('Play and add Eb'))
    await select('Render and play in', '0')
    assert.deepEqual(keyMarkers(), ['1=C', '1=Db'])
    assert.ok(byLabel('Play and add Db'))
    await click(byLabel('Select bar 2'))
    assert.equal(byLabel('Bar chord text').value.trim(), '1=Eb')
    await enter('')
    assert.equal(saved()[0].bars[1].keyOffset, undefined)
    assert.equal(byLabel('Select bar 3').textContent, 'E/G#')
  } finally { await editor.close() }
})

test('Delete confirms the selected chart, keeps its neighbors and handles an empty library', async () => {
  const first = createChart('First')
  const second = createChart('Second')
  const editor = await mountAutoGrowthEditor([first, second])
  const { click, window, saved, byLabel } = editor
  const remove = () => [...document.querySelectorAll('.tx-backups button')].find(button => button.textContent === 'Delete')
  try {
    window.confirm = message => { assert.match(message, /First/); return false }
    await click(remove())
    assert.deepEqual(saved(), [first, second])
    window.confirm = () => true
    await click(remove())
    assert.equal(byLabel('Transcriptions').value, second.id)
    await editor.reload()
    assert.deepEqual(saved(), [second])
    await click(remove())
    assert.deepEqual(saved(), [])
    assert.equal(remove().disabled, true)
    assert.equal(byLabel('Transcription title'), null)
  } finally { await editor.close() }
})

test('C toggles the metronome once per press and shortcuts leave text editing alone', async () => {
  const editor = await mountAutoGrowthEditor([createChart('Keyboard')])
  const press = async (target, key, options = {}) => {
    const event = new editor.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
    await act(async () => { target.dispatchEvent(event) })
    return event.defaultPrevented
  }
  try {
    assert.equal(await press(document.body, '6', { ctrlKey: true }), true)
    assert.equal(document.querySelector('.tx-grid [aria-current]').textContent, '67')
    assert.equal(await press(document.body, '5', { ctrlKey: true, shiftKey: true }), false)
    assert.equal(await press(editor.byLabel('Transcription title'), '5', { ctrlKey: true }), false)
    assert.equal(await press(document.body, 'c'), true)
    assert.equal(editor.byLabel('Metronome').getAttribute('aria-pressed'), 'false')
    await press(document.body, 'c', { repeat: true })
    await press(document.body, 'c', { ctrlKey: true })
    assert.equal(await press(editor.byLabel('Transcription title'), 'c'), false)
    await editor.click(editor.byLabel('Select bar 1'))
    assert.equal(await press(editor.byLabel('Bar chord text'), ' '), false)
    assert.equal(await press(editor.byLabel('Bar chord text'), 'x', { ctrlKey: true }), false)
    assert.equal(editor.writes.length, 1)
  } finally { await editor.close() }
})

test('Space controls playback after clicking transcription buttons without toggling them again', async t => {
  const chart = createChart('Playback shortcuts')
  chart.bars[0].referenceText = '5sus4'
  chart.timing = { version: 1, title: 'Study', duration: 8, end: 8,
    bars: chart.bars.map((bar, i) => ({ id: bar.id, start: i * 2 })) }
  const editor = await mountAutoGrowthEditor([chart])
  const play = t.mock.method(SynchronizedPlayer.prototype, 'play', async () => {})
  try {
    const buttons = [document.querySelector('.tx-review'), editor.byLabel('Mute chords'),
      editor.byLabel('Mute recording'), editor.byLabel('Metronome'), document.querySelector('[aria-controls="tx-library"]')]
    for (const button of buttons) {
      await editor.click(button)
      button.focus()
      const pressed = button.getAttribute('aria-pressed')
      const space = new editor.window.KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
      await act(async () => document.activeElement.dispatchEvent(space))
      assert.equal(space.defaultPrevented, true)
      assert.equal(button.getAttribute('aria-pressed'), pressed)
    }
    assert.equal(play.mock.callCount(), buttons.length)
  } finally { await editor.close() }
})

test('backtick toggles only chords while preserving slider settings', async () => {
  const chart = createChart('Mixer')
  chart.timing = {version: 1, title: 'Study', duration: 8, end: 8, bars: chart.bars.map((bar,i) => ({id:bar.id, start:i*2}))}
  const editor = await mountAutoGrowthEditor([chart])
  const toggle = async (target = document.body, repeat = false) => act(async () => {
    target.dispatchEvent(new editor.window.KeyboardEvent('keydown', {key:'`', bubbles:true, repeat}))
  })
  const muted = () => ['Mute recording', 'Mute chords'].map(label => editor.byLabel(label).getAttribute('aria-pressed') === 'true')
  try {
    await toggle(editor.byLabel('Transcription title'))
    assert.deepEqual(muted(), [false,false])
    await toggle()
    await toggle(document.body, true)
    assert.deepEqual(muted(), [false,true])
    await toggle()
    assert.deepEqual(muted(), [false,false])
    await editor.click(editor.byLabel('Mute recording'))
    await toggle()
    assert.deepEqual(muted(), [true,true])
    await toggle()
    assert.deepEqual(muted(), [true,false])
    assert.equal(editor.byLabel('Recording volume').value, '75')
    assert.equal(editor.byLabel('Chords volume').value, '100')
    assert.equal(editor.writes.length, 0)
  } finally { await editor.close() }
})

test('bar previews reveal analysis only with corrections and keep learner notes visible', async () => {
  const chart = createChart()
  chart.bars[0].referenceNote = 'Picardy third'
  chart.bars[1].note = 'Listen again'
  chart.bars[1].referenceNote = 'Cadence'
  const editor = await mountAutoGrowthEditor([chart])
  try {
    const toggle = document.querySelector('.tx-review')
    const preview = n => editor.byLabel('Select bar ' + n).querySelector('[role=tooltip]')?.textContent
    assert.equal(preview(1), undefined)
    const marker = n => editor.byLabel('Select bar ' + n).getAttribute('data-has-note')
    assert.equal(marker(1), 'hidden')
    assert.equal(marker(2), 'true')
    assert.equal(marker(3), null)
    assert.doesNotMatch(editor.byLabel('Select bar 1').outerHTML, /Picardy third/)
    assert.equal(preview(2), 'My note · Listen again')
    await editor.click(toggle)
    assert.equal(marker(1), 'true')
    assert.match(preview(1), /Picardy third/)
    assert.match(preview(2), /Listen again[\s\S]*Cadence/)
    await editor.click(toggle)
    assert.equal(preview(1), undefined)
    assert.equal(marker(1), 'hidden')
    assert.equal(editor.writes.length, 0)
  } finally { await editor.close() }
})

test('review starts with hints and reveals answers without changing the library', async () => {
  const chart = createChart()
  chart.bars[0].originalText = '1 2m'
  chart.bars[0].chords = [
    { id: 'inversion', root: 0, quality: 'major', bass: 4 },
    { id: 'replacement', root: 7, quality: 'dominant' },
  ]
  const editor = await mountAutoGrowthEditor([chart])
  const { byLabel, click, writes } = editor
  try {
    const toggle = document.querySelector('.tx-review')
    const first = () => byLabel('Select bar 1')
    assert.equal(toggle.textContent, 'Show corrections')
    assert.equal(toggle.getAttribute('aria-pressed'), 'false')
    assert.equal(first().querySelector('.tx-minor').textContent, '1')
    assert.equal(first().querySelector('.tx-major').textContent, '2m')
    assert.doesNotMatch(first().textContent, /1\/3|57/)
    await click(first())
    assert.equal(byLabel('Bar chord text'), null)
    await click(toggle)
    assert.equal(toggle.getAttribute('aria-pressed'), 'true')
    assert.equal(toggle.textContent, 'Show corrections')
    assert.equal(first().querySelector('.tx-minor').textContent, '1/3')
    assert.equal(first().querySelector('.tx-major').textContent, '57')
    await click(toggle)
    assert.equal(toggle.getAttribute('aria-pressed'), 'false')
    assert.doesNotMatch(first().textContent, /1\/3|57/)
    assert.equal(writes.length, 0)
  } finally { await editor.close() }
})

test('double-click edits just one revised bar without revealing other corrections or changing timing', async () => {
  const chart = createChart('Review')
  chart.timing = { version: 1, title: 'Review', url: '', duration: 8, end: 8,
    bars: chart.bars.map((bar, i) => ({ id: bar.id, start: i * 2 })) }
  for (const bar of chart.bars) {
    bar.originalText = '1'
    bar.chords = [{ id: bar.id + '-chord', root: 7, quality: 'dominant' }]
  }
  const editor = await mountAutoGrowthEditor([chart])
  const { byLabel, click, saved, window } = editor
  try {
    assert.equal(document.querySelector('.tx-sync form'), null)
    assert.equal(byLabel('Major-key reference'), null)
    const cell = byLabel('Select bar 2')
    await click(cell)
    assert.equal(byLabel('Bar chord text'), null)
    await act(async () => cell.dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true })))
    assert.equal(byLabel('Bar chord text').value, '57')
    assert.equal(byLabel('Select bar 3').textContent, '1')
    await editor.enter('4m')
    await editor.press(byLabel('Bar chord text'), 'Enter')
    assert.equal(byLabel('Select bar 2').textContent, '1')
    assert.equal(saved()[0].bars[1].originalText, '1')
    assert.equal(saved()[0].bars[1].chords[0].quality, 'minor')
    assert.deepEqual(saved()[0].timing, chart.timing)
    await click(document.querySelector('.tx-review'))
    assert.equal(byLabel('Select bar 2').querySelector('.tx-major').textContent, '4m')
  } finally { await editor.close() }
})

test('changing bar one leaves later explicit keys at the same pitch', async () => {
  const chart = createChart('Modulation')
  chart.sourceKey = 2
  chart.bars[2].keyOffset = 1
  const editor = await mountAutoGrowthEditor([chart])
  try {
    assert.equal(editor.byLabel('Key from this bar'), null)
    await editor.click(editor.byLabel('Select bar 1'))
    await editor.enter('1=F 5 6m')
    assert.equal(editor.saved()[0].bars[0].chords.length, 2)
    assert.equal(editor.saved()[0].sourceKey, 5)
    assert.equal(editor.saved()[0].bars[2].keyOffset, 10)
    assert.equal(editor.byLabel('Select bar 3').querySelector('.tx-key-change').textContent, '1=Eb')
  } finally { await editor.close() }
})

test('a paused jump moves the selection and sets the next playback start', async () => {
  const chart = createChart('Paused selection')
  chart.timing = { version: 1, title: 'Study', duration: 8, end: 8,
    bars: chart.bars.map((bar, i) => ({ id: bar.id, start: i * 2 })) }
  const editor = await mountAutoGrowthEditor([chart])
  const { byLabel, click, window } = editor
  try {
    await click(byLabel('Select bar 2'))
    const seek = byLabel('Recording position')
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(seek, '3')
      seek.dispatchEvent(new window.Event('input', { bubbles: true }))
    })
    assert.equal(document.querySelector('.tx-play').textContent, 'Resume')
    await act(async () => byLabel('Select bar 4').dispatchEvent(new window.MouseEvent('click', { bubbles: true, detail: 1 })))
    assert.equal(document.querySelector('.tx-bar.is-selected'), byLabel('Select bar 4'))
    assert.equal(byLabel('Select bar 2').getAttribute('aria-pressed'), 'false')
    await act(async () => new Promise(resolve => setTimeout(resolve, 320)))
    assert.equal(seek.value, '6')
    await click(document.querySelector('.tx-stop'))
    assert.equal(document.querySelector('.tx-play').textContent, 'Play from bar 4')
    assert.equal(editor.writes.length, 0)
  } finally { await editor.close() }
})


test('typing a key alone retains chords and a combined edit accepts sharps and rejects malformed keys', async () => {
  const chart = createChart('New key')
  chart.bars[1].chords = [{ id: 'existing', root: 7, quality: 'dominant' }]
  const editor = await mountAutoGrowthEditor([chart])
  try {
    await editor.click(editor.byLabel('Select bar 2'))
    for (const text of ['1', '1=', '1=E', '1=Eb']) await editor.enter(text)
    const bar = () => editor.saved()[0].bars[1]
    assert.equal(bar().keyOffset, 3)
    assert.deepEqual(bar().chords, chart.bars[1].chords)
    await editor.enter('1=H 6m')
    assert.equal(editor.byLabel('Bar chord text').getAttribute('aria-invalid'), 'true')
    assert.equal(bar().keyOffset, 3)
    await editor.enter('1=F# 1 . 6m')
    assert.equal(bar().keyOffset, 6)
    assert.equal(bar().chords.length, 3)
    await editor.enter('1 . 6m')
    assert.equal(bar().keyOffset, undefined)
    assert.equal(bar().chords.length, 3)
  } finally { await editor.close() }
})

test('Tab and Shift+Tab select the full adjacent bar and follow automatic chart growth', async () => {
  const chart = createChart('Continuous entry')
  const editor = await mountAutoGrowthEditor([chart])
  const { byLabel, click, enter, window, saved } = editor
  const tab = async (shiftKey = false) => {
    const event = new window.KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true })
    await act(async () => { byLabel('Bar chord text').dispatchEvent(event) })
    return event.defaultPrevented
  }
  const check = (n, text) => {
    const field = byLabel('Bar chord text')
    assert.equal(document.activeElement, field)
    assert.equal(field.closest('.tx-bar'), byLabel(`Bar ${n} editor`))
    assert.equal(field.value, text)
    assert.deepEqual([field.selectionStart, field.selectionEnd], [0, text.length])
  }
  try {
    await click(byLabel('Select bar 1'))
    assert.equal(await tab(true), false)
    for (let n = 1; n <= 8; n++) {
      await enter('6m 5/7')
      assert.equal(await tab(), true)
      check(n + 1, '')
    }
    await tab(true)
    check(8, '6m 5/7')
    await enter('4')
    await tab()
    check(9, '')
    assert.equal(saved()[0].bars[7].chords.length, 1)
    assert.equal(saved()[0].bars[7].chords[0].root, 5)
  } finally { await editor.close() }
})

test('editing a reviewed bar keeps the measured row heights during layout reads', async () => {
  const chart = createChart('Long chart')
  chart.bars[3].referenceText = '1maj7 2m7 3m7 4maj7'
  const editor = await mountAutoGrowthEditor([chart])
  try {
    const cell = editor.byLabel('Select bar 4')
    await editor.click(cell)
    await editor.press(cell, 'F2')
    const grid = document.querySelector('.tx-bars')
    // jsdom has no layout. Simulate the previous measurement and inspect
    // the grid when the editor forces layout to read its width again.
    grid.style.gridTemplateRows = '120px'
    const measured = []
    grid.getBoundingClientRect = () => {
      measured.push(grid.style.gridTemplateRows)
      return { width: 0 }
    }
    await editor.enter('1')
    await editor.enter('1 5')
    assert.ok(measured.length >= 2)
    assert.ok(measured.every(rows => rows === '120px'))
  } finally { await editor.close() }
})

test('Tab keeps reviewed charts in edit mode and leaves incomplete drafts untouched', async () => {
  const chart = createChart('Review')
  chart.bars[3].originalText = '4'
  chart.bars[3].keyOffset = 3
  chart.bars[3].chords = [{ id: 'revised', root: 7, quality: 'dominant' }]
  const editor = await mountAutoGrowthEditor([chart])
  const { byLabel, click, enter, window } = editor
  const tab = async () => {
    const event = new window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    await act(async () => { byLabel('Bar chord text').dispatchEvent(event) })
    return event.defaultPrevented
  }
  try {
    await click(byLabel('Select bar 3'))
    await editor.press(byLabel('Select bar 3'), 'F2')
    await enter('5/')
    assert.equal(await tab(), false)
    assert.equal(byLabel('Bar chord text').value, '5/')
    await enter('5/7')
    assert.equal(await tab(), true)
    const field = byLabel('Bar chord text')
    assert.equal(field.value, '1=Eb 57')
    assert.deepEqual([field.selectionStart, field.selectionEnd], [0, field.value.length])
    assert.equal(await tab(), false)
  } finally { await editor.close() }
})


test('Space immediately after a paused bar click starts from the new selection', async t => {
  const chart = createChart('Quick resume')
  chart.timing = { version: 1, title: 'Study', duration: 8, end: 8,
    bars: chart.bars.map((bar, i) => ({ id: bar.id, start: i * 2 })) }
  const editor = await mountAutoGrowthEditor([chart])
  const { byLabel, window } = editor
  try {
    const seek = byLabel('Recording position')
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(seek, '3')
      seek.dispatchEvent(new window.Event('input', { bubbles: true }))
    })
    const play = t.mock.method(SynchronizedPlayer.prototype, 'play', async () => {})
    const cell = byLabel('Select bar 4')
    await act(async () => cell.dispatchEvent(new window.MouseEvent('click', { bubbles: true, detail: 1 })))
    await act(async () => cell.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, key: ' ' })))
    assert.deepEqual(play.mock.calls[0].arguments.slice(2), [6, false])
    await act(async () => new Promise(resolve => setTimeout(resolve, 320)))
    assert.equal(play.mock.callCount(), 1, 'a delayed seek must not pause the new playback')
  } finally { await editor.close() }
})

test('Space returns to the last seek point while the transport still pauses and resumes', async t => {
  const chart = createChart('Repeat listening')
  chart.timing = { version: 1, title: 'Study', duration: 8, end: 8,
    bars: chart.bars.map((bar, i) => ({ id: bar.id, start: i * 2 })) }
  const editor = await mountAutoGrowthEditor([chart])
  const { byLabel, click, window } = editor
  const starts = []
  t.mock.method(SynchronizedPlayer.prototype, 'play', function (_, __, position, paused = false) {
    starts.push(position)
    this.report({ playing: true, paused, position: paused ? position : position + 1 })
  })
  t.mock.method(SynchronizedPlayer.prototype, 'pause', function () {
    this.report({ playing: true, paused: true, position: 4.25 })
  })
  const space = () => act(async () => {
    byLabel('Mute chords').dispatchEvent(new window.KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }))
  })
  try {
    const seek = byLabel('Recording position')
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(seek, '3.25')
      seek.dispatchEvent(new window.Event('input', { bubbles: true }))
    })
    await space()
    await click(document.querySelector('.tx-play'))
    await click(document.querySelector('.tx-play'))
    assert.equal(seek.value, '5.25')
    await space()
    assert.equal(seek.value, '3.25')
    await space()
    assert.deepEqual(starts, [3.25, 3.25, 4.25, 3.25])
    await space()
    await click(byLabel('Select bar 4'))
    await space()
    assert.equal(starts.at(-1), 6)
  } finally { await editor.close() }
})

test('empty practice bars hide the answer, grade as typed and retain the attempt after reveal', async () => {
  const chart = createChart('Practice')
  chart.bars[0].referenceText = '4maj7'
  chart.bars[1].referenceText = '5/7'
  chart.bars[2].referenceText = '1'
  const editor = await mountAutoGrowthEditor([chart])
  const { byLabel, click, enter, saved } = editor
  const field = () => byLabel('Bar chord text')
  const reveal = () => click(document.querySelector('.tx-review'))
  try {
    assert.equal(document.querySelectorAll('.tx-bars .tx-blank').length, 4)
    assert.equal(document.querySelectorAll('.tx-bars .tx-major').length, 0)
    assert.doesNotMatch(document.querySelector('.tx-bars').textContent, /4maj7|5\/7/)
    await editor.press(byLabel('Select bar 1'), 'Enter')
    assert.equal(field().value, '')
    await enter('1')
    assert.equal(field().dataset.grade, 'major')
    await enter('4')
    assert.equal(field().dataset.grade, 'minor')
    await enter('4maj7')
    assert.equal(field().dataset.grade, 'correct')
    await editor.press(field(), 'Enter')
    assert.ok(byLabel('Select bar 1').querySelector('.tx-correct'))
    await click(byLabel('Select bar 2'))
    await editor.press(byLabel('Select bar 2'), 'Enter')
    await enter('5')
    await editor.press(field(), 'Enter')
    await reveal()
    assert.equal(byLabel('Select bar 2').querySelector('.tx-minor').textContent, '5/7')
    assert.equal(byLabel('Select bar 3').textContent, '1')
    assert.ok(!byLabel('Select bar 3').querySelector('.tx-major'))
    await editor.reload()
    assert.equal(byLabel('Select bar 2').textContent, '5')
    assert.equal(saved()[0].bars[1].referenceText, '5/7')
    assert.equal(saved()[0].bars[2].chords.length, 0)
    assert.equal(document.querySelectorAll('.tx-bars .tx-ungraded').length, 1)
    assert.ok(byLabel('Select bar 4').querySelector('.tx-ungraded'))
    await click(byLabel('Select bar 4'))
    await editor.press(byLabel('Select bar 4'), 'Enter')
    await enter('2m')
    assert.equal(field().dataset.grade, 'ungraded')
    await editor.press(field(), 'Enter')
    await reveal()
    assert.equal(byLabel('Select bar 4').querySelector('.tx-ungraded').textContent, '2m')
    assert.equal(byLabel('Select bar 4').textContent, '2m')
  } finally { await editor.close() }
})

test('the transcription picker sorts names naturally and keeps the selected chart', async () => {
  const charts = ['Study 2', 'Andante', 'study 10'].map(name => createChart(name))
  const editor = await mountAutoGrowthEditor(charts)
  try {
    const picker = editor.byLabel('Transcriptions')
    assert.deepEqual([...picker.options].map(option => option.text), ['Andante', 'Study 2', 'study 10'])
    assert.equal(picker.value, charts[0].id)
    assert.equal(editor.writes.length, 0)
    editor.window.confirm = () => true
    await editor.click(document.querySelector('.tx-delete'))
    assert.equal(picker.value, charts[2].id)
    assert.deepEqual(editor.saved().map(chart => chart.id), [charts[1].id, charts[2].id])
  } finally { await editor.close() }
})

test('song links survive refresh and follow direct links without writing the library', async () => {
  const charts = [createChart('First'), createChart('Second')]
  const editor = await mountAutoGrowthEditor(charts)
  const { window, byLabel } = editor
  const selected = () => byLabel('Transcriptions')
  try {
    await act(async () => {
      selected().value = charts[1].id
      selected().dispatchEvent(new window.Event('change', { bubbles: true }))
    })
    assert.equal(window.location.hash, '#transcription/' + charts[1].id)
    await editor.reload()
    assert.equal(selected().value, charts[1].id)
    await act(async () => {
      window.history.replaceState(null, '', '#transcription/' + charts[0].id)
      window.dispatchEvent(new window.HashChangeEvent('hashchange'))
    })
    assert.equal(selected().value, charts[0].id)
    window.history.replaceState(null, '', '#transcription/missing')
    await editor.reload()
    assert.equal(window.location.hash, '#transcription/' + charts[0].id)
    assert.equal(editor.writes.length, 0)
  } finally { await editor.close() }
})

test('partial answers keep their grades and mark missing chords without revealing them', async () => {
  const chart = createChart('Partial')
  chart.bars[0].referenceText = '1 5/7 6m'
  chart.bars[0].chords = parseBarText('1')
  const editor = await mountAutoGrowthEditor([chart])
  const bar = () => editor.byLabel('Select bar 1')
  const missing = () => [...bar().querySelectorAll('.tx-missing')].map(el => el.textContent)
  try {
    assert.equal(bar().querySelector('.tx-correct').textContent, '1')
    assert.equal(bar().querySelector('.tx-major'), null)
    assert.deepEqual(missing(), ['?', '?'])
    assert.doesNotMatch(bar().textContent, /5\/7|6m/)
    await editor.click(document.querySelector('.tx-review'))
    assert.deepEqual(missing(), ['5/7', '6m'])
    assert.equal(bar().querySelector('del'), null)
    assert.equal(editor.writes.length, 0)
  } finally { await editor.close() }
})

test('explicit unknowns stay red across reload and reveal, even without a reference', async () => {
  const chart = createChart('Attempted')
  chart.bars[0].referenceText = '1 169/3 5'
  const editor = await mountAutoGrowthEditor([chart])
  const { click, byLabel, enter, reload } = editor
  const bar = n => byLabel('Select bar ' + n)
  try {
    for (const [n, text] of [[1, '1 ?'], [2, '?']]) {
      await click(bar(n))
      await editor.press(bar(n), 'Enter')
      await enter(text)
      await editor.press(byLabel('Bar chord text'), 'Enter')
    }
    await reload()
    assert.equal(bar(1).querySelector('.tx-correct').textContent, '1')
    assert.equal(bar(1).querySelector('.tx-major').textContent, '?')
    assert.equal(bar(1).querySelectorAll('.tx-missing').length, 1)
    assert.equal(bar(2).querySelector('.tx-major').textContent, '?')
    await click(document.querySelector('.tx-review'))
    assert.equal(bar(1).querySelector('.tx-major').textContent, '169/3')
    assert.equal(bar(2).textContent, '?')
    assert.equal(bar(2).querySelector('.tx-major').textContent, '?')
    assert.equal(editor.saved()[0].bars[0].chords[1].unknown, true)
  } finally { await editor.close() }
})

test('reviewed grades mark only matching slots and hide the reason until correction reveal', async () => {
  const chart = createChart('Reviewed grade')
  const bar = chart.bars[0]
  bar.chords = parseBarText('2m b2aug', true)
  bar.referenceText = '2m7 2mM7/#1'
  bar.gradeOverrides = [{slot: 2, answer: 'b2aug', reference: '2mM7/#1', level: 'minor', reason: 'Shared descending bass.'}]
  const editor = await mountAutoGrowthEditor([chart])
  try {
    const first = () => editor.byLabel('Select bar 1')
    const mark = () => first().querySelector('[data-reviewed]')
    assert.equal(first().querySelectorAll('[data-reviewed]').length, 1)
    assert.equal(mark().textContent, 'b2aug')
    assert.ok(mark().classList.contains('tx-minor'))
    assert.match(first().getAttribute('aria-description'), /Slot 2 · Reviewed · partial credit/)
    await editor.click(first())
    assert.doesNotMatch(document.querySelector('.tx-chart').innerHTML, /Shared descending bass|2mM7|Automatic grade/)
    await editor.click(document.querySelector('.tx-review'))
    assert.equal(mark().textContent, '2mM7/#1')
    assert.match(first().getAttribute('aria-description'), /Automatic grade · major.*Shared descending bass/)
    assert.match(document.querySelector('#tx-bar-note').textContent, /Shared descending bass/)
    assert.equal(editor.writes.length, 0)
  } finally { await editor.close() }
})

test('matching holds keep their timing dots without repeating the correction', async () => {
  const chart = createChart('Shared holds')
  chart.bars[0].chords = parseBarText('3m . . 27/#4 . . . .', true)
  chart.bars[0].referenceText = '3m7 . . 1m6/b3 . . . .'
  const editor = await mountAutoGrowthEditor([chart])
  try {
    const bar = () => editor.byLabel('Select bar 1')
    assert.equal(bar().querySelector('[data-continuation]'), null)
    await editor.click(document.querySelector('.tx-review'))
    assert.deepEqual(Array.from(bar().querySelectorAll('del'), el => el.textContent.trim()), ['3m', '27/#4'])
    assert.equal(bar().querySelectorAll('.tx-minor[data-continuation]').length, 2)
    assert.equal(bar().querySelectorAll('.tx-major[data-continuation]').length, 4)
    assert.equal(editor.writes.length, 0)
  } finally { await editor.close() }
})

test('corrections show a sustained reference with separate grades for each answer slot', async () => {
  const chart = createChart('Sustained reference')
  chart.bars[0].chords = parseBarText('513sus4 5')
  chart.bars[0].referenceText = '59sus4'
  const editor = await mountAutoGrowthEditor([chart])
  try {
    const labels = selector => Array.from(editor.byLabel('Select bar 1').querySelectorAll(selector), el => el.textContent.trim())
    assert.deepEqual(labels('.tx-minor'), ['513sus4', '5'])
    await editor.click(document.querySelector('.tx-review'))
    assert.deepEqual(labels('.tx-minor'), ['59sus4', '.'])
    assert.deepEqual(labels('del'), ['513sus4', '5'])
    assert.equal(editor.writes.length, 0)
  } finally { await editor.close() }
})

test('skippable bars show their origin and keep their own hidden reference and blank answer', async () => {
  const chart = createChart('Reprise')
  chart.bars[0].referenceText = '1'
  chart.bars[0].chords = parseBarText('5')
  chart.bars[2].referenceText = '1add9'
  chart.bars[2].repeatOf = 1
  const editor = await mountAutoGrowthEditor([chart])
  try {
    const repeat = () => editor.byLabel('Select bar 3')
    assert.equal(repeat().dataset.repeatOf, '1')
    assert.equal(repeat().getAttribute('aria-description'), 'Repeat of bar 1')
    assert.equal(repeat().textContent, '↺ 1')
    assert.equal(editor.byLabel('Select bar 1').dataset.repeatOf, undefined)
    await editor.click(document.querySelector('.tx-review'))
    assert.equal(repeat().textContent, '1add9')
    await editor.click(document.querySelector('.tx-review'))
    await editor.click(repeat())
    assert.match(document.querySelector('.tx-chart-info').textContent, /Repeat of bar 1/)
    assert.equal(editor.writes.length, 0)
  } finally { await editor.close() }
})

test('a dashed hold hint distinguishes repeatable omissions without revealing or filling them', async () => {
  const chart = createChart('Hold hint')
  chart.bars[0].referenceText = '4 4maj7 5'
  chart.bars[0].chords = parseBarText('4')
  const editor = await mountAutoGrowthEditor([chart])
  try {
    const bar = () => editor.byLabel('Select bar 1')
    const missing = () => [...bar().querySelectorAll('.tx-missing')].map(el => el.textContent)
    assert.deepEqual(missing(), ['.', '?'])
    assert.match(bar().querySelector('[data-hold-hint]').getAttribute('aria-label'), /Hold the last chord/)
    assert.doesNotMatch(bar().innerHTML, /4maj7/)
    await editor.click(document.querySelector('.tx-review'))
    assert.deepEqual(missing(), ['4maj7', '5'])
    assert.equal(bar().querySelector('[data-hold-hint]'), null)
    assert.equal(editor.writes.length, 0)
  } finally { await editor.close() }
})

test('opening and inherited time signatures can be changed, reset and removed without editing answers', async () => {
  const song = createChart('Waltz')
  song.bars[0].chords = parseBarText('3/4')
  const editor = await mountAutoGrowthEditor([song])
  const { byLabel, click, saved, enter } = editor
  try {
    await click(byLabel('Select bar 1'))
    assert.equal(byLabel('Time signature'), null)
    await enter('T=3/4')
    await click(byLabel('Select bar 2'))
    await enter('^ 1=Eb T=6/8 3/4')
    await click(byLabel('Select bar 4'))
    await enter('T=3/4')
    await editor.reload()
    assert.deepEqual(Array.from(document.querySelectorAll('.tx-meter-change'), el => el.textContent), ['3/4', '6/8', '3/4'])
    await click(byLabel('Select bar 1'))
    assert.equal(byLabel('Bar chord text').value, 'T=3/4 3/4')
    await click(byLabel('Select bar 2'))
    assert.equal(byLabel('Bar chord text').value, '^ T=6/8 1=Eb 3/4')
    for (const input of ['T=3/', 'T=4/3', 'T=6/8 T=4/4']) {
      await enter(input)
      assert.equal(byLabel('Bar chord text').getAttribute('aria-invalid'), 'true')
      assert.equal(saved()[0].bars[1].timeSignature, '6/8')
    }
    await enter('^ 1=Eb 3/4')
    assert.equal(saved()[0].bars[1].keyOffset, 3)
    assert.equal(saved()[0].bars[1].timeSignature, undefined)
    assert.equal(saved()[0].timeSignature, '3/4')
    assert.deepEqual(saved()[0].bars[0].chords, song.bars[0].chords)
  } finally { await editor.close() }
})

test('partial credit distinguishes bass mistakes before and after revealing corrections', async () => {
  const chart = createChart('Bass hints')
  chart.bars[0].chords = parseBarText('4 4/6 .')
  chart.bars[0].referenceText = '4maj7 4maj7/6 4'
  chart.bars[0].note = 'Listen again'
  const editor = await mountAutoGrowthEditor([chart])
  try {
    const first = () => editor.byLabel('Select bar 1')
    const marked = () => first().querySelector('[data-bass-warning]')
    assert.equal(first().querySelectorAll('.tx-minor').length, 3)
    assert.equal(first().querySelectorAll('[data-bass-warning]').length, 1)
    assert.equal(marked().textContent, '.')
    assert.match(marked().title, /bass note/)
    assert.match(first().getAttribute('aria-description'), /bass in slot 3.*Listen again/)
    assert.doesNotMatch(first().innerHTML, /4maj7/)
    await editor.click(document.querySelector('.tx-review'))
    assert.equal(marked().textContent, '4')
    assert.equal(first().querySelectorAll('.tx-minor').length, 3)
    assert.equal(editor.writes.length, 0)
  } finally { await editor.close() }
})

test('arrows navigate rendered rows, Enter edits and A toggles corrections outside text fields', async () => {
  const chart = createChart('Key navigation')
  chart.bars[0].referenceText = '4maj7'
  chart.bars[2].newRow = true
  const editor = await mountAutoGrowthEditor([chart])
  const { byLabel, window } = editor
  const button = n => byLabel('Select bar ' + n)
  const press = async (key, options = {}) => {
    const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
    await act(async () => document.activeElement.dispatchEvent(event))
    return event.defaultPrevented
  }
  try {
    for (let i = 0; i < 4; i++) Object.defineProperties(button(i + 1), {
      offsetTop: { value: Math.floor(i / 2) * 60 }, offsetLeft: { value: i % 2 * 100 },
    })
    await press('ArrowRight')
    assert.equal(document.activeElement, button(1))
    await press('ArrowRight')
    await press('ArrowDown')
    assert.equal(document.activeElement, button(4))
    await press('ArrowLeft')
    await press('ArrowUp')
    assert.equal(document.activeElement, button(1))
    await press('a')
    assert.match(button(1).textContent, /4maj7/)
    await press('a', {repeat: true})
    assert.match(button(1).textContent, /4maj7/)
    await press('a')
    assert.doesNotMatch(button(1).textContent, /4maj7/)
    await press('Enter')
    assert.equal(document.activeElement, byLabel('Bar chord text'))
    assert.equal(await press('a'), false)
    assert.equal(await press('ArrowRight'), false)
    await press('Enter')
    assert.equal(document.activeElement, button(1))
    await press('ArrowRight')
    assert.equal(document.activeElement, button(2))
    assert.equal(editor.writes.length, 0)
  } finally { await editor.close() }
})

test('arrows on a plain chart move focus without entering the next editor', async () => {
  const editor = await mountAutoGrowthEditor([createChart('Plain')])
  const press = key => act(async () => document.activeElement.dispatchEvent(
    new editor.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))
  try {
    await editor.click(editor.byLabel('Select bar 1'))
    await press('Enter')
    await press('ArrowRight')
    assert.equal(document.activeElement, editor.byLabel('Select bar 2'))
    await press('Enter')
    assert.equal(document.activeElement, editor.byLabel('Bar chord text'))
    assert.equal(editor.writes.length, 0)
  } finally { await editor.close() }
})
