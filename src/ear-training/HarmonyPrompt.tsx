import AnswerPiano from './AnswerPiano'
import { analysis, compare, hint, label, options, pianoNote, type Prompt } from './harmony'
import type { usePlayback } from './usePractice'

type Playback = ReturnType<typeof usePlayback>

export function Breakdown({ prompt, audio }: { prompt: Prompt; audio: Playback }) {
  const notes = prompt.question.phrase.at(-1)!
  return <>
    <p>{analysis(prompt)}</p>
    <AnswerPiano pitches={notes} spell={pitch => pianoNote(prompt, pitch)} />
    <div className="dc-actions">
      <button disabled={audio.loading} onClick={() => audio.play(p => p.playPhrase([[notes[0]]]))}>Bass only</button>
      <button disabled={audio.loading} onClick={() => audio.play(p => p.playPhrase([notes], [0]))}>Arpeggiate</button>
    </div>
  </>
}

export default function HarmonyPrompt({ prompt, audio, heard, guess, listen, submit, next, last }: {
  prompt: Prompt; audio: Playback; heard: boolean; guess?: string
  listen: () => void; submit: (choice: string) => void; next: () => void; last: boolean
}) {
  const { settings, expected } = prompt
  const { error, loading } = audio
  const degree = 'task' in settings && settings.task === 'degree'
  return <>
    <h2>{'pool' in settings ? 'What quality is this chord?' : degree ? 'What scale degree is in the bass?' : 'Which chord tone is in the bass?'}</h2>
    <p>{'pool' in settings ? 'Listen for how the notes relate to the root.' : degree
      ? 'Hear the tonic chord, then sing the lowest note of the second chord.'
      : 'Sing the lowest note and relate it to the chord root.'}</p>
    <div className="ear-player ear-player-row">
      <button aria-keyshortcuts="Space" className="ear-play" disabled={loading} onClick={listen}>{loading ? 'Loading…' : heard ? 'Replay' : 'Play'}</button>
      <span>{hint(prompt)}</span>
    </div>
    {error && <p role="alert" className="ear-error">{error}</p>}
    <div className="ear-answers piano-colors">
      {options(settings).map((choice, i) => {
        const state = !guess ? '' : choice === expected ? ' correct' : choice === guess ? ' wrong' : ''
        return <button key={choice} aria-keyshortcuts={String(i + 1)} className={'ear-answer' + state} disabled={loading || !heard}
          onClick={() => {
            if (!guess) return submit(choice)
            const example = choice === expected ? prompt : compare(prompt, choice)
            void audio.play(p => p.playPhrase(example.question.phrase))
          }}>{label(settings, choice)}</button>
      })}
    </div>
    {guess && <>
      <div role="status" className={'ear-feedback' + (guess === expected ? '' : ' missed')}>
        <h3>{guess === expected ? '✓ Correct' : 'You chose ' + label(settings, guess) + '. Answer'} · {label(settings, expected)}</h3>
        <Breakdown prompt={prompt} audio={audio} />
        <p>Play any answer above to compare.</p>
      </div>
      <button className="ear-primary" aria-keyshortcuts="Enter" disabled={loading} onClick={next}>{last ? 'See results' : 'Play next'}</button>
    </>}
  </>
}
