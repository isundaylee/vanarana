import VoiceBreakdown from './VoiceBreakdown'
import { ResetAnswerButton } from './PracticeControls'
import { ascending, isolate, voiceName, voicePitch } from './voicePractice'
import { directions } from './bass'
import { directions as chromaticDirections } from './chromatic'
import AnswerPiano from './AnswerPiano'
import { analysis, compare, hint, isChromatic, isVoice, label, options, pianoNote, playPrompt, upperVoice, type Prompt } from './harmony'
import type { usePlayback } from './usePractice'

type Playback = ReturnType<typeof usePlayback>

export function Breakdown({ prompt, audio }: { prompt: Prompt; audio: Playback }) {
  if (isVoice(prompt)) return <VoiceBreakdown prompt={prompt} audio={audio} />
  const notes = prompt.question.phrase.at(-1)!
  const line = 'stage' in prompt.settings && prompt.settings.stage === 'line'
  const bass = line ? prompt.question.phrase.map(([pitch]) => [pitch]) : [[notes[0]]]
  return <>
    <p>{analysis(prompt)}</p>
    <AnswerPiano onPlay={audio.playNote} label={line ? 'Final chord' : notes.length === 1 ? 'Target note' : 'Target voicing'} pitches={notes} spell={pitch => pianoNote(prompt, pitch)} />
    {notes.length > 1 && <div className="dc-actions">
      <button disabled={audio.loading} onClick={() => audio.play(p => p.playPhrase(bass))}>{line ? 'Bass line only' : 'Bass only'}</button>
      <button disabled={audio.loading} onClick={() => audio.play(p => p.playPhrase([notes], [0]))}>{line ? 'Arpeggiate last chord' : 'Arpeggiate'}</button>
    </div>}
  </>
}

export default function HarmonyPrompt({ prompt, audio, heard, guess, listen, replayLocked, submit, reset, next, last }: {
  prompt: Prompt; audio: Playback; heard: boolean; guess?: string
  reset?: () => void
  replayLocked?: boolean
  listen: () => void; submit: (choice: string, reveal: () => void) => void; next: () => void; last: boolean
}) {
  const { settings, expected } = prompt
  const { error, loading } = audio
  const voice = guess && upperVoice(prompt, guess)
  const degree = 'task' in settings && settings.task === 'degree'
  const ordering = isVoice(prompt) && prompt.settings.stage === 'order'
  const changing = isVoice(prompt) && prompt.settings.stage === 'change'
  const otherVoice = isVoice(prompt) && !ordering && !changing && guess && guess !== expected &&
    prompt.question.phrase[1].some(note => voicePitch(prompt, note).degree === guess)
  const title = isChromatic(prompt) ? 'Which syllable did you hear?'
    : ordering ? 'Where was the single note in the chord?'
    : isVoice(prompt) ? (changing ? 'Which voice moved?' : 'Sing the ' + voiceName(prompt).toLowerCase() + ' note')
    : 'pool' in settings ? 'What quality is this chord?'
    : !degree ? 'Which chord tone is in the bass?'
    : settings.stage === 'line' ? 'Where does the bass line end?' : 'What scale degree is in the bass?'
  return <>
    <h2>{title}</h2>
    <p>{isChromatic(prompt) ? chromaticDirections(prompt.settings)
      : ordering ? 'Hear three notes together, then one of them alone. After you answer, hear all three from low to high.'
      : isVoice(prompt) ? (changing ? 'Compare both chords. Count the voices from bottom to top.' :
      'Hear the tonic chord, then identify the requested note by scale degree.')
      : 'pool' in settings ? 'Listen for how the notes relate to the root.' : degree
      ? directions(settings)
      : 'Sing the lowest note and relate it to the chord root.'}</p>
    <div className="ear-player ear-player-row">
      <button aria-keyshortcuts="Space" className="ear-play" disabled={loading || replayLocked} onClick={listen}>{loading ? 'Loading…' : heard ? 'Replay' : 'Play'}</button>
      <span>{hint(prompt)}</span>
    </div>
    {error && <p role="alert" className="ear-error">{error}</p>}
    <div className="ear-answers piano-colors">
      {options(settings).map((choice, i) => {
        const state = !guess ? '' : choice === expected ? ' correct' : choice === guess ? ' wrong' : ''
        return <button key={choice} aria-keyshortcuts={isVoice(prompt) ? choice : '1234567890-='[i]} className={'ear-answer' + state} disabled={loading || !heard}
          onClick={() => {
            if (!guess) {
              submit(choice, () => {
                if (ordering) void audio.play(p => p.playPhrase(ascending(prompt)))
              })
              return
            }
            if (isVoice(prompt)) return void audio.play(p => p.playPhrase(isolate(prompt, choice)))
            const example = choice === expected ? prompt : compare(prompt, choice)
            void audio.play(p => playPrompt(p, example))
          }}>{label(settings, choice)}</button>
      })}
    </div>
    {guess && <>
      {reset && <ResetAnswerButton reset={reset} />}
      <div role="status" className={'ear-feedback' + (guess === expected ? '' : ' missed')}>
        <h3>{guess === expected ? '✓ Correct' : 'You chose ' + label(settings, guess) + '. Answer'} · {label(settings, expected)}</h3>
        {otherVoice && <p>You heard another note in the same voicing. Sing the highlighted note and replay them together.</p>}
        {voice && <p>Your answer matches the {voice}. Sing the lowest note with the bass alone, then replay the chord.</p>}
        <Breakdown prompt={prompt} audio={audio} />
        <p>{isVoice(prompt) ? 'Tap an answer to hear it in isolation.' : 'Play any answer above to compare.'}</p>
      </div>
      <button className="ear-primary" aria-keyshortcuts="Enter" disabled={loading} onClick={next}>{last ? 'See results' : 'Play next'}</button>
    </>}
  </>
}
