import type { Instrument } from '../data/samples'
import ListeningMix from './ListeningMix'
import { KEYS } from '../transcription/model'
import { buildTrack } from './dominantTrack'
import { isSecondary, type Settings } from './dominantVoicings'

type Playback = { settings: Settings; instrument: Instrument }

export default function DominantListen({ settings, instrument }: Playback) {
  return <ListeningMix title="Dominant Colors" settings={settings} instrument={instrument} build={buildTrack}
    label={cue => `${cue.cadence === 'isolated' ? 'Root' : isSecondary(cue.cadence) ? 'Beat 6 ·' : 'Middle chord'} ${KEYS[cue.root]}`}
    answer={cue => cue.answer.join(' + ') || 'Plain 7'}>
    {settings.context === 'isolated' ? 'Listen to each dominant chord.' : settings.context === 'secondary' ? 'The home ii–V–I starts on beat 1. Listen for the dominant on beat 6 of 7.' : settings.context === 'tonic' ? 'Listen to the middle chord.' : 'Name the solo chord, the middle of three, or beat 6 of seven.'} You have three seconds to name the colors before the spoken answer.
  </ListeningMix>
}
