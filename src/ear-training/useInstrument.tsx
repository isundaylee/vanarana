import { useState } from 'react'
import { instrumentPrograms, type Instrument } from '../data/samples'

const storageKey = 'vanarana.earTraining.instrument'

function loadInstrument(): Instrument {
  try {
    const saved = window.localStorage.getItem(storageKey)
    if (saved && Object.hasOwn(instrumentPrograms, saved)) return saved as Instrument
  } catch {
    // Storage may be disabled.
  }
  return 'Piano'
}

/** Keep the sound preference independent of lesson selection and quiz progress. */
export function useInstrument(initial?: Instrument) {
  const [instrument, setInstrument] = useState(() => initial ?? loadInstrument())
  function change(next: Instrument) {
    setInstrument(next)
    try {
      window.localStorage.setItem(storageKey, next)
    } catch {
      // Keep the selection for this visit.
    }
  }
  const instrumentSelect = <label>Instrument<select value={instrument} onChange={e => change(e.target.value as Instrument)}>
    {Object.keys(instrumentPrograms).map(name => <option key={name}>{name}</option>)}
  </select></label>
  return { instrument, instrumentSelect, changeInstrument: change }
}
