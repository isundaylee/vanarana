import familyData from '../../content/chords/families.json' with { type: 'json' }
import voicings from '../../content/chords/voicings.json' with { type: 'json' }

export const topNotes = [
  '1',
  'b2',
  '2',
  'b3',
  '3',
  '4',
  'b5',
  '5',
  'b6',
  '6',
  'b7',
  '7',
] as const

export type TopNote = (typeof topNotes)[number]
const familyIds = ['minor', 'major', 'half-diminished', 'dominant', 'suspended'] as const
export type FamilyId = (typeof familyIds)[number]

export type Voicing = {
  /** Each string is one staff/hand grouping, rendered on its own line. */
  stacks: string[]
}

const topNoteAliases: Record<string, TopNote> = {
  '1': '1',
  '#1': 'b2',
  'b2': 'b2',
  '2': '2',
  '#2': 'b3',
  'b3': 'b3',
  '3': '3',
  'b4': '3',
  '#3': '4',
  '4': '4',
  '#4': 'b5',
  'b5': 'b5',
  '5': '5',
  '#5': 'b6',
  'b6': 'b6',
  '6': '6',
  '#6': 'b7',
  'b7': 'b7',
  '7': '7',
}

export function getTopNote(voicing: Voicing): TopNote {
  const lastStack = voicing.stacks.at(-1)
  const lastNote = lastStack?.trim().split(/\s+/).at(-1)
  const topNote = lastNote ? topNoteAliases[lastNote] : undefined

  if (!topNote) {
    throw new Error(`Cannot derive a top note from: ${voicing.stacks.join(' / ')}`)
  }

  return topNote
}

export type ChordShape = {
  id: string
  chord: string
  /** Optional conventional name for the voicing, such as "So What". */
  name: string
  technique?: string
  voicings: Voicing[]
}

export function inferChordFamily(chord: string): FamilyId | null {
  const normalized = chord.trim().toLowerCase()

  if (/^m\d+b5(?=$|[\s(])/.test(normalized)) return 'half-diminished'
  if (/^maj(?=$|[\d\s(])/.test(normalized)) return 'major'
  if (/^(?:min(?=$|[\d\s(])|mm7(?=$|[\s(]))/.test(normalized)) return 'minor'
  if (/^sus[24](?=$|[\s(])/.test(normalized)) return 'suspended'
  if (/^alt(?=$|[\s(])/.test(normalized) || /^(?:7|9|13)(?=$|\D)/.test(normalized)) return 'dominant'

  return null
}

export function getChordFamily(chord: string): FamilyId {
  const family = inferChordFamily(chord)
  if (!family) throw new Error(`Cannot infer a chord family from: ${chord}`)
  return family
}

export const families = familyData.map(family => {
  const id = familyIds.find(value => value === family.id)
  if (!id) throw new Error(`Unknown chord family: ${family.id}`)
  return { ...family, id }
})

export const chordShapes: ChordShape[] = voicings
