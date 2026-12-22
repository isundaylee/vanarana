import AnswerPiano from './AnswerPiano'
import { labels } from './bass'
import { guidedPhrase, voiceName, voicePitch, voiceExplanation, type VoicePrompt } from './voicePractice'
import type { usePlayback } from './usePractice'

export default function VoiceBreakdown({ prompt, audio }: {
  prompt: VoicePrompt; audio: ReturnType<typeof usePlayback>
}) {
  const { phrase: [before, notes], voice } = prompt.question
  const change = prompt.settings.stage === 'change'
  const pitch = (n: number) => voicePitch(prompt, n)
  const sound = (phrase: number[][]) => audio.play(player => player.playPhrase(phrase))
  return <>
    <p>{voiceExplanation(prompt)}</p>
    {change && <AnswerPiano pitches={before} spell={pitch} highlight={before[voice]} label="First chord" />}
    <AnswerPiano pitches={notes} spell={pitch} highlight={notes[voice]} label={change ? 'Second chord' : 'Target voicing'} />
    <h3>Hear each voice</h3>
    <div className="mistake-groups">
      {notes.map((n, i) => <button key={n} disabled={audio.loading} aria-pressed={i === voice}
        onClick={() => sound(change ? [[before[i]], [n]] : [[n]])}>
        {change ? pitch(before[i]).name + ' → ' + pitch(n).name : pitch(n).name + ' · ' + labels[pitch(n).degree]}
      </button>)}
    </div>
    <div className="dc-actions voice-actions">
      <button disabled={audio.loading} onClick={() => sound(change ? [before, notes] : [notes])}>{change ? 'Equal levels' : 'Chord only · equal levels'}</button>
      {notes.length === 2 && <button disabled={audio.loading}
        onClick={() => sound([[notes[0], notes[1] + 12], notes])}>Widen by an octave → original</button>}
      {!change && <button disabled={audio.loading} onClick={() => sound(guidedPhrase(prompt))}>Chord → {voiceName(prompt).toLowerCase()} → chord</button>}
    </div>
  </>
}
