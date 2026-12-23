import { z } from 'zod'
import { practiceTracks, type TrackId } from './practicePlanData.ts'

// Stable IDs, in teaching order. Completed entries must remain a prefix.
export const curriculum = practiceTracks.map(({ id, title, drills }) => ({
  id, title, steps: drills.flatMap(({ milestone, ...drill }) => milestone ? [{ id: milestone, ...drill }] : []),
}))

const trackId = z.enum(curriculum.map(track => track.id))
export const milestoneState = z.strictObject({
  revision: z.int().nonnegative(),
  completed: z.partialRecord(trackId, z.array(z.strictObject({ id: z.string(), at: z.iso.datetime() }))),
}).refine(state => curriculum.every(({ id, steps }) =>
  state.completed[id]?.every((entry, i, all) =>
    entry.id === steps[i]?.id && (!i || Date.parse(entry.at) >= Date.parse(all[i - 1].at))) ?? true))

export type MilestoneState = z.infer<typeof milestoneState>
export const initialMilestones: MilestoneState = { revision: 0, completed: {} }
export const milestoneChange = z.strictObject({
  revision: z.int().nonnegative(), track: trackId, action: z.enum(['advance', 'undo']), milestone: z.string(),
})

export function milestonesFor(id: TrackId, state = initialMilestones) {
  const completed = state.completed[id] ?? []
  return curriculum.find(track => track.id === id)!.steps.map((step, index) => ({
    ...step, index,
    status: index < completed.length ? 'Completed' : index === completed.length ? 'Active' : 'Upcoming',
    start: index === 0 ? -Infinity : completed[index - 1] ? Date.parse(completed[index - 1].at) : Infinity,
    end: completed[index] ? Date.parse(completed[index].at) : Infinity,
  }))
}

export function changeMilestone(state: MilestoneState, change: z.infer<typeof milestoneChange>, at: string) {
  const { track, action, milestone, revision } = change
  if (revision !== state.revision) return
  const done = state.completed[track] ?? []
  const expected = action === 'advance' ? milestonesFor(track, state)[done.length] : done.at(-1)
  if (expected?.id !== milestone) return
  const next = action === 'advance' ? [...done, { id: milestone, at }] : done.slice(0, -1)
  return milestoneState.parse({ revision: revision + 1, completed: { ...state.completed, [track]: next } })
}
